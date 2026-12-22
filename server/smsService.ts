/**
 * SMS Gateway Integration Service
 * Supports TwinSMS and Twilio providers configured via environment variables.
 *
 * Environment:
 *   SMS_GATEWAY_ENABLED=true|false  (default: false)
 *   SMS_GATEWAY_PROVIDER=twinsms|twilio
 *   SMS_API_KEY / SMS_SECRET_KEY
 *   TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER
 */

export type SmsPriority = 'low' | 'normal' | 'high' | 'urgent';

export type SmsErrorCode =
  | 'GATEWAY_DISABLED'
  | 'UNSUPPORTED_PROVIDER'
  | 'AUTH_FAILED'
  | 'API_QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'MESSAGE_TOO_LONG'
  | 'PHONE_NUMBER_INVALID'
  | 'NETWORK_ERROR';

export interface SmsRequest {
  to: string;
  message: string;
  priority?: string;
  actorLabel?: string;
}

export interface SmsSuccess {
  ok: true;
  provider: string;
  data: {
    id: string;
    status: string;
    to: string;
    timestamp: string;
  };
}

export interface SmsFailure {
  ok: false;
  code: SmsErrorCode;
  provider: string;
  error?: string;
}

export type SmsResult = SmsSuccess | SmsFailure;

function getProvider(): string {
  return (process.env.SMS_GATEWAY_PROVIDER || 'twinsms').trim().toLowerCase();
}

function isEnabled(): boolean {
  return process.env.SMS_GATEWAY_ENABLED === 'true';
}

/** Normalize 09xxxxxxxxx or +98xxxxxxxxxx to an E.164-ish 9-digit core. */
export function normalizePhone(phone: string): string | null {
  let clean = phone.replace(/[\s\-()]/g, '');
  if (clean.startsWith('+98')) clean = clean.slice(3);
  else if (clean.startsWith('0098')) clean = clean.slice(4);
  else if (clean.startsWith('98')) clean = clean.slice(2);
  else if (clean.startsWith('0')) clean = clean.slice(1);
  if (/^\d{9}$/.test(clean)) return clean;
  return null;
}

class SmsError extends Error {
  code: SmsErrorCode;
  provider: string;
  constructor(code: SmsErrorCode, message = '', provider = getProvider()) {
    super(message || code);
    this.code = code;
    this.provider = provider;
  }
}

async function sendViaTwilio(params: {
  to: string;
  message: string;
}): Promise<SmsSuccess> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    throw new SmsError('AUTH_FAILED', 'Twilio credentials are not configured.');
  }

  const body = new URLSearchParams({
    To: `+98${params.to}`,
    From: fromNumber,
    Body: params.message,
  });

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    }
  );

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    if (response.status === 401) throw new SmsError('AUTH_FAILED', text);
    if (response.status === 429) throw new SmsError('RATE_LIMITED', text);
    if (response.status === 400 && /invalid|not.*verified|phone/i.test(text)) {
      throw new SmsError('PHONE_NUMBER_INVALID', text);
    }
    throw new SmsError('NETWORK_ERROR', `Twilio error ${response.status}: ${text}`);
  }

  const payload = (await response.json()) as { sid?: string; status?: string };
  return {
    ok: true,
    provider: 'twilio',
    data: {
      id: payload.sid || `twilio-${Date.now()}`,
      status: payload.status || 'queued',
      to: params.to,
      timestamp: new Date().toISOString(),
    },
  };
}

async function sendViaTwinSms(params: {
  to: string;
  message: string;
  priority?: string;
}): Promise<SmsSuccess> {
  const apiKey = process.env.SMS_API_KEY;
  const secretKey = process.env.SMS_SECRET_KEY;

  if (!apiKey || !secretKey) {
    throw new SmsError('AUTH_FAILED', 'TwinSMS credentials are not configured.');
  }

  // TwinSMS (twinsms.ir) compatible API request.
  const body = new URLSearchParams({
    api_key: apiKey,
    sender: secretKey,
    message: params.message,
    receptor: `98${params.to}`,
    priority: params.priority || 'normal',
  });

  const response = await fetch('https://api.twinsms.ir/api/sms/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new SmsError('AUTH_FAILED', text);
    }
    if (response.status === 429) throw new SmsError('RATE_LIMITED', text);
    if (response.status === 400) throw new SmsError('PHONE_NUMBER_INVALID', text);
    throw new SmsError('NETWORK_ERROR', `TwinSMS error ${response.status}: ${text}`);
  }

  const payload = (await response.json().catch(() => ({}))) as {
    id?: string | number;
    status?: string;
    message_id?: string | number;
  };

  return {
    ok: true,
    provider: 'twinsms',
    data: {
      id: String(payload.id ?? payload.message_id ?? `twinsms-${Date.now()}`),
      status: payload.status || 'sent',
      to: params.to,
      timestamp: new Date().toISOString(),
    },
  };
}

export async function sendSMSNotification(req: SmsRequest): Promise<SmsResult> {
  const provider = getProvider();

  if (!isEnabled()) {
    return { ok: false, code: 'GATEWAY_DISABLED', provider };
  }

  if (provider !== 'twinsms' && provider !== 'twilio') {
    return { ok: false, code: 'UNSUPPORTED_PROVIDER', provider };
  }

  const cleanPhone = normalizePhone(req.to);
  if (!cleanPhone) {
    return { ok: false, code: 'PHONE_NUMBER_INVALID', provider };
  }

  if (!req.message || req.message.length === 0) {
    return { ok: false, code: 'MESSAGE_TOO_LONG', provider, error: 'Empty message' };
  }
  if (req.message.length > 480) {
    return { ok: false, code: 'MESSAGE_TOO_LONG', provider };
  }

  try {
    if (provider === 'twilio') {
      return await sendViaTwilio({ to: cleanPhone, message: req.message });
    }
    return await sendViaTwinSms({
      to: cleanPhone,
      message: req.message,
      priority: req.priority,
    });
  } catch (err) {
    if (err instanceof SmsError) {
      return { ok: false, code: err.code, provider: err.provider, error: err.message };
    }
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      provider,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
