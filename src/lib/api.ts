import type {
  AdminAuditLog,
  AdminFundOverview,
  AppRole,
  FundDetail,
  FundLimitRequestRecord,
  FundPeriod,
  FundRemovalMode,
  FundSummary,
  Language,
  MemberInviteRecord,
  SuperAdminStatus,
  ThemePresetId,
  UserFundQuota,
  UserProfile,
} from '../shared/types';

export class ApiError extends Error {
  code?: string;
  quota?: UserFundQuota;
  constructor(message: string, code?: string, quota?: UserFundQuota) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.quota = quota;
  }
}

function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = 15000, signal: externalSignal, headers, ...fetchOptions } = options;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    typeof window !== 'undefined' && timeoutMs > 0
      ? window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      ...fetchOptions,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-App-Context': isEmbeddedIframe() ? 'iframe' : 'top-level',
        ...(headers || {}),
      },
    });
  } catch {
    if (timedOut) {
      throw new Error('Request timed out. Please check your internet connection.');
    }
    throw new Error('Network connection error. Unable to reach the server.');
  } finally {
    if (timer !== null) window.clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }

  const rawText = await res.text().catch(() => '');
  let data: { error?: unknown; code?: unknown; quota?: unknown } = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText) as { error?: unknown; code?: unknown; quota?: unknown };
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const code = typeof data.code === 'string' ? data.code : undefined;
    const quota =
      data.quota && typeof data.quota === 'object'
        ? (data.quota as UserFundQuota)
        : undefined;
    if (typeof data.error === 'string' && data.error.trim()) {
      throw new ApiError(data.error, code, quota);
    }
    throw new ApiError(`Request failed (HTTP ${res.status})`, code, quota);
  }
  return data as T;
}

export const api = {
  getMe: () => request<{ user: UserProfile | null }>('/api/auth/me', { timeoutMs: 8000 }),

  login: (email: string, password: string) =>
    request<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: { name: string; email: string; phone: string; password: string }) =>
    request<{ user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  selectRole: (role: AppRole) =>
    request<{ user: UserProfile }>('/api/auth/role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateTheme: (theme: ThemePresetId) =>
    request<{ user: UserProfile }>('/api/auth/theme', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    }),

  updateProfile: (payload: { name: string; phone: string; bio: string; avatarUrl: string }) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listFunds: () => request<{ funds: FundSummary[] }>('/api/funds'),

  getFundQuota: () => request<{ quota: UserFundQuota }>('/api/funds/quota'),

  submitFundLimitRequest: (payload: { requestedLimit: number; reason: string }) =>
    request<{ quota: UserFundQuota }>('/api/funds/limit-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getFund: (fundId: string) =>
    request<{ fund: FundDetail }>(`/api/funds/${encodeURIComponent(fundId)}`),

  createFund: (payload: {
    name: string;
    description: string;
    contributionAmount: number;
    period: FundPeriod;
    startDate: string;
    maxMembers: number;
  }) =>
    request<{ fund: FundDetail; quota?: UserFundQuota }>('/api/funds', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFund: (fundId: string, confirmName: string) =>
    request<{ ok: boolean }>(`/api/funds/${encodeURIComponent(fundId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmName }),
    }),

  joinFund: (inviteCode: string) =>
    request<{ fund: FundDetail }>('/api/funds/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    }),

  createInvitation: (
    fundId: string,
    payload: { targetName: string; targetEmail: string; targetPhone: string }
  ) =>
    request<{ invite: MemberInviteRecord; fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/invitations`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  revokeInvitation: (fundId: string, inviteId: string) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/invitations/${encodeURIComponent(inviteId)}`,
      {
        method: 'DELETE',
      }
    ),

  addMember: (
    fundId: string,
    payload: { name: string; email: string; phone: string }
  ) =>
    request<{
      mode: 'added_directly' | 'invite_created';
      inviteCode?: string;
      invite?: MemberInviteRecord;
      fund: FundDetail;
    }>(`/api/funds/${encodeURIComponent(fundId)}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeMember: (fundId: string, memberUserId: string) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/members/${encodeURIComponent(memberUserId)}`,
      {
        method: 'DELETE',
      }
    ),

  replaceMember: (
    fundId: string,
    memberUserId: string,
    payload: {
      newName: string;
      newEmail: string;
      newPhone: string;
      transferCurrentPayment?: boolean;
    }
  ) =>
    request<{
      mode: 'replaced_directly' | 'replaced_with_invite';
      inviteCode?: string;
      invite?: MemberInviteRecord;
      fund: FundDetail;
    }>(
      `/api/funds/${encodeURIComponent(fundId)}/members/${encodeURIComponent(memberUserId)}/replace`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  confirmOwnPayment: (fundId: string) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/contributions/confirm`,
      {
        method: 'POST',
      }
    ),

  verifyMemberPayment: (fundId: string, payload: { memberUserId?: string; verifyAll?: boolean }) =>
    request<{ fund: FundDetail }>(
      `/api/funds/${encodeURIComponent(fundId)}/contributions/verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  runDraw: (fundId: string) =>
    request<{
      fund: FundDetail;
      draw: FundDetail['draws'][number];
      cycleCompleted: boolean;
    }>(`/api/funds/${encodeURIComponent(fundId)}/draw`, {
      method: 'POST',
    }),

  chatAi: (payload: {
    message: string;
    fundId: string | null;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    lang: Language;
  }) =>
    request<{ reply: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 35000,
    }),

  getSuperAdminStatus: () => request<SuperAdminStatus>('/api/super-admin/status'),

  claimSuperAdmin: (passcode: string) =>
    request<{ ok: boolean; status: SuperAdminStatus }>('/api/super-admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  loginSuperAdmin: (passcode: string) =>
    request<{ ok: boolean; status: SuperAdminStatus }>('/api/super-admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  lockSuperAdmin: () =>
    request<{ ok: boolean; status: SuperAdminStatus }>('/api/super-admin/lock', {
      method: 'POST',
    }),

  listSuperAdminFunds: () =>
    request<{
      funds: AdminFundOverview[];
      auditLogs: AdminAuditLog[];
      limitRequests?: FundLimitRequestRecord[];
    }>('/api/super-admin/funds'),

  listSuperAdminLimitRequests: () =>
    request<{ requests: FundLimitRequestRecord[]; auditLogs: AdminAuditLog[] }>(
      '/api/super-admin/limit-requests'
    ),

  decideSuperAdminLimitRequest: (
    requestId: string,
    payload: { decision: 'approve' | 'reject'; approvedLimit?: number; reviewNote?: string }
  ) =>
    request<{ ok: boolean; requests: FundLimitRequestRecord[]; auditLogs: AdminAuditLog[] }>(
      `/api/super-admin/limit-requests/${encodeURIComponent(requestId)}/decide`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  removeFundAsSuperAdmin: (
    fundId: string,
    payload: { mode: FundRemovalMode; confirmName: string; reason?: string }
  ) =>
    request<{ ok: boolean; funds: AdminFundOverview[]; auditLogs: AdminAuditLog[] }>(
      `/api/super-admin/funds/${encodeURIComponent(fundId)}`,
      {
        method: 'DELETE',
        body: JSON.stringify(payload),
      }
    ),

  restoreFundAsSuperAdmin: (fundId: string, reason?: string) =>
    request<{ ok: boolean; funds: AdminFundOverview[]; auditLogs: AdminAuditLog[] }>(
      `/api/super-admin/funds/${encodeURIComponent(fundId)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason || '' }),
      }
    ),

  sendSms: (payload: { to: string; message: string; priority?: string }) =>
    request<{ id: string; status: string; to: string; timestamp: string }>('/api/sms/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSmsStatus: () => request<{ enabled: boolean; provider: string }>('/api/sms/status'),
};
