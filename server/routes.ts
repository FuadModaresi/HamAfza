import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  adminAddMemberToFund,
  adminRemoveMemberFromFund,
  adminReplaceMemberInFund,
  claimSuperAdminPasscode,
  confirmMemberContribution,
  createFundLimitRequest,
  createFundWithAdmin,
  createMemberInviteForFund,
  createSuperAdminSession,
  createUserRecord,
  createUserSession,
  decideFundLimitRequest,
  deleteFundByOwner,
  deleteSession,
  deleteSuperAdminSession,
  ensureDbReady,
  findUserForLogin,
  findUserIdByEmail,
  getCoParticipantUserIdsForUser,
  getFundDetailForUser,
  getFundParticipantUserIds,
  getFundSummaryForSuperAdmin,
  getLatestRealtimeSeq,
  getSuperAdminConfigState,
  getSuperAdminSession,
  getUserBySessionToken,
  getUserFundQuota,
  hardDeleteFundById,
  hashPassword,
  listAdminAuditLogs,
  listAllFundsForSuperAdmin,
  listFundLimitRequestsForSuperAdmin,
  listRealtimeEventsSince,
  listUserFunds,
  recordDrawForFund,
  redeemMemberInvite,
  restoreFundById,
  revokeMemberInviteForFund,
  setSessionActiveRole,
  softDeleteFundById,
  updateUserProfile,
  updateUserTheme,
  verifyContributionsForFund,
  verifyPassword,
  verifySuperAdminPasscode,
} from './db.ts';
import { emitFundRealtimeEvent, registerSseClient } from './realtime.ts';
import { DatabaseConfigError } from './dbClient.ts';
import { generateAssistantReplyStream } from './ai.ts';
import { sendSMSNotification } from './smsService.ts';
import {
  buildLotteryCommitmentPayload,
  getEligibleCandidates,
  isSuperAdminEmail,
  isValidAppRole,
  matchesFundDeleteConfirmation,
  resolveDrawSelection,
  validateFundLimitRequestInput,
} from '../src/shared/roscaRules.ts';
import { validateAndNormalizeProfileInput } from '../src/shared/profileUtils.ts';
import { DEFAULT_THEME_ID, isValidThemePreset, resolveThemePreset } from '../src/shared/themes.ts';
import type { FundPeriod, Language, UserProfile } from '../src/shared/types.ts';

interface AuthedRequest extends Request {
  user?: UserProfile;
  sessionToken?: string;
  superAdminActor?: string;
  superAdminToken?: string;
}

const SESSION_COOKIE_NAME = 'hamafza_session';
const SUPER_ADMIN_COOKIE_NAME = 'hamafza_super_admin';

function asyncHandler<T extends Request = Request>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<void> | void
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function buildCookieOptions(req: Request, maxAge: number): string {
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  const isEmbeddedContext =
    req.get('sec-fetch-dest') === 'iframe' ||
    req.get('sec-fetch-site') === 'cross-site' ||
    req.get('x-app-context') === 'iframe';

  if (isEmbeddedContext) {
    return `Path=/; HttpOnly;${isHttps ? ' Secure;' : ''} SameSite=None;${isHttps ? ' Partitioned;' : ''} Max-Age=${maxAge}`;
  }
  return `Path=/; HttpOnly;${isHttps ? ' Secure;' : ''} SameSite=Lax; Max-Age=${maxAge}`;
}

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAge = 7 * 24 * 60 * 60;
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${buildCookieOptions(req, maxAge)}`
  );
}

function clearSessionCookie(req: Request, res: Response): void {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; ${buildCookieOptions(req, 0)}`
  );
}

function setSuperAdminCookie(req: Request, res: Response, rawToken: string): void {
  const maxAge = 12 * 60 * 60;
  res.append(
    'Set-Cookie',
    `${SUPER_ADMIN_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${buildCookieOptions(req, maxAge)}`
  );
}

function clearSuperAdminCookie(req: Request, res: Response): void {
  res.append(
    'Set-Cookie',
    `${SUPER_ADMIN_COOKIE_NAME}=; ${buildCookieOptions(req, 0)}`
  );
}

async function resolveActorLabel(req: Request): Promise<string> {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  const user = rawToken ? await getUserBySessionToken(rawToken) : null;
  return user ? `${user.name} (${user.email})` : 'Platform Super Admin';
}

function verifyMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const customHeader = req.get('X-Requested-With');
  const origin = req.get('Origin');
  const host = req.get('X-Forwarded-Host') || req.get('Host');

  let originMatches = false;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      originMatches = parsed.host === host;
    } catch {
      originMatches = false;
    }
  }

  if (customHeader === 'XMLHttpRequest' || originMatches) {
    next();
    return;
  }

  res.status(403).json({ error: 'درخواست نامعتبر است (بررسی مبدا)' });
}

const requireAuth = asyncHandler<AuthedRequest>(async (req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: 'لطفاً ابتدا وارد حساب کاربری خود شوید.' });
    return;
  }

  const user = await getUserBySessionToken(rawToken);
  if (!user) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.' });
    return;
  }

  req.user = user;
  req.sessionToken = rawToken;
  next();
});

function requireSelectedRole(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user?.activeRole) {
    res.status(403).json({ error: 'لطفاً ابتدا نقش خود (مدیر یا عضو) را انتخاب کنید.' });
    return;
  }
  next();
}

function requireAdminRole(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.user?.activeRole !== 'admin') {
    res.status(403).json({ error: 'این عملیات فقط در نقش مدیر صندوق مجاز است.' });
    return;
  }
  next();
}

function requireMemberRole(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.user?.activeRole !== 'member') {
    res.status(403).json({ error: 'عضویت با کد دعوت فقط در نقش عضو صندوق مجاز است.' });
    return;
  }
  next();
}

function requireAllowedSuperAdminUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || !isSuperAdminEmail(req.user.email)) {
    clearSuperAdminCookie(req, res);
    res.status(403).json({
      error: 'دسترسی مدیریت کل پلتفرم فقط برای حساب مجاز پلتفرم فعال است.',
    });
    return;
  }
  next();
}

const requireSuperAdmin = asyncHandler<AuthedRequest>(async (req, res, next) => {
  if (!req.user || !isSuperAdminEmail(req.user.email)) {
    clearSuperAdminCookie(req, res);
    res.status(403).json({
      error: 'دسترسی مدیریت کل پلتفرم فقط برای حساب مجاز پلتفرم فعال است.',
    });
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SUPER_ADMIN_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: 'دسترسی مدیر کل فعال نیست. لطفاً رمز مدیر کل را وارد کنید.' });
    return;
  }

  const session = await getSuperAdminSession(rawToken);
  if (!session) {
    clearSuperAdminCookie(req, res);
    res.status(401).json({ error: 'نشست مدیر کل منقضی شده است.' });
    return;
  }

  req.superAdminActor = session.actorLabel;
  req.superAdminToken = rawToken;
  next();
});

export function createApiRouter() {
  const router = express.Router();
  router.use(verifyMutationOrigin);

  router.use(
    asyncHandler(async (_req, _res, next) => {
      await ensureDbReady();
      next();
    })
  );

  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      await ensureDbReady();
      res.json({ ok: true });
    })
  );

  router.get(
    '/auth/me',
    asyncHandler<AuthedRequest>(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      const user = rawToken ? await getUserBySessionToken(rawToken) : null;
      if (!user) {
        res.json({ user: null });
        return;
      }
      res.json({ user });
    })
  );

  router.post(
    '/auth/register',
    asyncHandler(async (req, res) => {
      const { name, email, phone, password } = req.body ?? {};
      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
      const cleanPassword = typeof password === 'string' ? password : '';

      if (!cleanName || !cleanEmail || cleanPassword.length < 6) {
        res.status(400).json({
          error: 'نام، ایمیل معتبر و رمز عبور حداقل ۶ کاراکتری الزامی است.',
        });
        return;
      }

      const existing = await findUserIdByEmail(cleanEmail);
      if (existing) {
        res.status(409).json({ error: 'این ایمیل قبلاً ثبت شده است.' });
        return;
      }

      const id = `user-${crypto.randomUUID()}`;
      const { hash, salt } = hashPassword(cleanPassword);
      const createdAt = new Date().toISOString();

      await createUserRecord({
        id,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        passwordHash: hash,
        salt,
        createdAt,
      });

      const { rawToken } = await createUserSession(id);
      setSessionCookie(req, res, rawToken);

      res.status(201).json({
        user: {
          id,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          bio: '',
          avatarUrl: '',
          activeRole: null,
          theme: DEFAULT_THEME_ID,
        },
      });
    })
  );

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      const { email, password } = req.body ?? {};
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanPassword = typeof password === 'string' ? password : '';

      if (!cleanEmail || !cleanPassword) {
        res.status(400).json({ error: 'ایمیل و رمز عبور الزامی است.' });
        return;
      }

      const row = await findUserForLogin(cleanEmail);
      if (!row || !verifyPassword(cleanPassword, row.password_hash, row.salt)) {
        res.status(401).json({ error: 'ایمیل یا رمز عبور نادرست است.' });
        return;
      }

      const { rawToken } = await createUserSession(row.id);
      setSessionCookie(req, res, rawToken);

      res.json({
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          phone: row.phone,
          bio: row.bio ?? '',
          avatarUrl: row.avatar_url ?? '',
          activeRole: null,
          theme: resolveThemePreset(row.theme),
        },
      });
    })
  );

  router.post(
    '/auth/role',
    requireAuth,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { role } = req.body ?? {};
      if (!isValidAppRole(role)) {
        res.status(400).json({ error: 'نقش انتخاب‌شده معتبر نیست (فقط مدیر یا عضو).' });
        return;
      }
      const updatedUser = await setSessionActiveRole(req.sessionToken!, role);
      if (!updatedUser) {
        res.status(401).json({ error: 'نشست کاربری نامعتبر است.' });
        return;
      }
      res.json({ user: updatedUser });
    })
  );

  router.patch(
    '/auth/profile',
    requireAuth,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const validation = validateAndNormalizeProfileInput(req.body ?? {});
      if (!validation.ok) {
        const messages: Record<typeof validation.errorCode, string> = {
          NAME_REQUIRED: 'نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد.',
          NAME_TOO_LONG: 'نام نمی‌تواند بیشتر از ۸۰ کاراکتر باشد.',
          PHONE_TOO_LONG: 'شماره تماس معتبر نیست.',
          BIO_TOO_LONG: 'توضیحات پروفایل نباید بیشتر از ۲۴۰ کاراکتر باشد.',
          INVALID_AVATAR:
            'تصویر پروفایل انتخاب‌شده معتبر یا مجاز نیست (PNG، JPG یا WebP حداکثر ۱۳۵ کیلوبایت).',
        };
        res.status(400).json({ error: messages[validation.errorCode] });
        return;
      }

      const updatedUser = await updateUserProfile(
        req.user!.id,
        validation.data,
        req.user!.activeRole
      );
      if (!updatedUser) {
        res.status(404).json({ error: 'کاربر یافت نشد.' });
        return;
      }
      res.json({ user: updatedUser });
      const coParticipants = await getCoParticipantUserIdsForUser(req.user!.id);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId: '*',
        kind: 'profile',
        targetUserIds: coParticipants,
        actorUserId: req.user!.id,
      });
    })
  );

  router.patch(
    '/auth/theme',
    requireAuth,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { theme } = req.body ?? {};
      if (!isValidThemePreset(theme)) {
        res.status(400).json({ error: 'پالت رنگ انتخاب‌شده معتبر نیست.' });
        return;
      }
      const updatedUser = await updateUserTheme(req.user!.id, theme, req.user!.activeRole);
      if (!updatedUser) {
        res.status(404).json({ error: 'کاربر یافت نشد.' });
        return;
      }
      res.json({ user: updatedUser });
    })
  );

  router.post(
    '/auth/logout',
    asyncHandler<AuthedRequest>(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      const superToken = cookies[SUPER_ADMIN_COOKIE_NAME];
      if (rawToken) await deleteSession(rawToken);
      if (superToken) await deleteSuperAdminSession(superToken);
      clearSessionCookie(req, res);
      clearSuperAdminCookie(req, res);
      res.json({ ok: true });
    })
  );

  router.get(
    '/events',
    requireAuth,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const userId = req.user!.id;
      const mode = typeof req.query.mode === 'string' ? req.query.mode : '';
      const lastEventHeader = req.get('Last-Event-ID');
      const sinceRaw =
        typeof req.query.since === 'string'
          ? req.query.since
          : typeof lastEventHeader === 'string'
            ? lastEventHeader
            : '';
      const sinceSeq = sinceRaw ? Number(sinceRaw) : Number.NaN;

      if (mode === 'catchup') {
        const result = await listRealtimeEventsSince(
          Number.isFinite(sinceSeq) ? sinceSeq : 0,
          userId
        );
        res.json(result);
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
      res.write('retry: 2500\n\n');

      if (Number.isFinite(sinceSeq)) {
        const { latestSeq, events } = await listRealtimeEventsSince(sinceSeq, userId);
        for (const evt of events) {
          res.write(`id: ${evt.seq ?? evt.eventId}\nevent: fund_event\ndata: ${JSON.stringify(evt)}\n\n`);
        }
        res.write(`event: connected\ndata: ${JSON.stringify({ seq: latestSeq })}\n\n`);
      } else {
        const latestSeq = await getLatestRealtimeSeq();
        res.write(`event: connected\ndata: ${JSON.stringify({ seq: latestSeq })}\n\n`);
      }

      const unregister = registerSseClient(userId, res);
      const keepalive = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch {
          // Ignore closed connection
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(keepalive);
        unregister();
      });
    })
  );

  router.get(
    '/funds',
    requireAuth,
    requireSelectedRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const funds = await listUserFunds(req.user!.id, req.user!.activeRole);
      res.json({ funds });
    })
  );

  router.get(
    '/funds/quota',
    requireAuth,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const quota = await getUserFundQuota(req.user!.id);
      res.json({ quota });
    })
  );

  router.post(
    '/funds/limit-requests',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { requestedLimit, reason } = req.body ?? {};
      const currentQuota = await getUserFundQuota(req.user!.id);

      if (currentQuota.isUnlimited) {
        res.status(400).json({ error: 'حساب شما هم‌اکنون بدون محدودیت ایجاد صندوق است.' });
        return;
      }

      const validation = validateFundLimitRequestInput({
        requestedLimit,
        reason,
        currentLimit: currentQuota.maxFunds,
      });

      if (!validation.ok) {
        const msg =
          validation.errorCode === 'REASON_TOO_SHORT' || validation.errorCode === 'REASON_TOO_LONG'
            ? 'لطفاً دلیل نیاز به صندوق بیشتر را بین ۵ تا ۴۰۰ کاراکتر بنویسید.'
            : 'سقف درخواستی باید عددی صحیح، بیشتر از سقف فعلی و حداکثر ۵۰ باشد.';
        res.status(400).json({ error: msg });
        return;
      }

      const created = await createFundLimitRequest({
        userId: req.user!.id,
        requestedLimit: validation.requestedLimit,
        reason: validation.reason,
      });

      if (!created.ok) {
        const errorMsg =
          created.code === 'ALREADY_PENDING'
            ? 'شما هم‌اکنون یک درخواست در انتظار تأیید مدیر کل دارید.'
            : created.code === 'LIMIT_NOT_HIGHER'
              ? 'سقف درخواستی باید از سقف فعلی شما بیشتر باشد.'
              : 'حساب شما نامحدود است.';
        res.status(409).json({ error: errorMsg, quota: created.quota });
        return;
      }

      res.status(201).json({ quota: created.quota });
    })
  );

  router.get(
    '/funds/:id',
    requireAuth,
    requireSelectedRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const fund = await getFundDetailForUser(fundId, req.user!.id, req.user!.activeRole);
      if (!fund) {
        res.status(404).json({ error: 'صندوق یافت نشد یا در این نقش دسترسی به آن ندارید.' });
        return;
      }
      res.json({ fund });
    })
  );

  router.post(
    '/funds',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { name, description, contributionAmount, period, startDate, maxMembers } =
        req.body ?? {};

      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanDesc = typeof description === 'string' ? description.trim() : '';
      const amount = Number(contributionAmount);
      const cleanPeriod: FundPeriod = period === 'weekly' ? 'weekly' : 'monthly';
      const cleanStartDate =
        typeof startDate === 'string' && startDate.trim()
          ? startDate.trim()
          : new Date().toISOString().slice(0, 10);
      const cleanMaxMembers = Number(maxMembers);

      if (
        !cleanName ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        !Number.isInteger(cleanMaxMembers) ||
        cleanMaxMembers < 2 ||
        cleanMaxMembers > 50
      ) {
        res.status(400).json({
          error: 'نام صندوق، مبلغ سهم مثبت و تعداد اعضای بین ۲ تا ۵۰ الزامی است.',
        });
        return;
      }

      const fundId = `fund-${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      const userId = req.user!.id;

      const creation = await createFundWithAdmin({
        fundId,
        name: cleanName,
        description: cleanDesc,
        contributionAmount: Math.round(amount),
        period: cleanPeriod,
        startDate: cleanStartDate,
        maxMembers: cleanMaxMembers,
        adminUserId: userId,
        createdAt,
      });

      if (!creation.ok) {
        res.status(403).json({
          error:
            'حساب رایگان مجاز به ایجاد حداکثر ۱ صندوق فعال است. برای ساخت صندوق‌های بیشتر درخواست افزایش سقف ثبت کنید تا پس از تأیید مدیر کل فعال شود.',
          code: 'FUND_LIMIT_REACHED',
          quota: creation.quota,
        });
        return;
      }

      const quota = await getUserFundQuota(userId);
      res.status(201).json({ fund: creation.fund, quota });
      await emitFundRealtimeEvent({
        type: 'funds:changed',
        fundId,
        kind: 'fund_created',
        targetUserIds: [userId],
        actorUserId: userId,
      });
    })
  );

  router.delete(
    '/funds/:id',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const { confirmName } = req.body ?? {};
      const cleanConfirmName = typeof confirmName === 'string' ? confirmName : '';

      const existing = await getFundSummaryForSuperAdmin(fundId);
      if (!existing || existing.deleted_at !== null) {
        res.status(404).json({ error: 'صندوق مورد نظر یافت نشد.' });
        return;
      }

      const detail = await getFundDetailForUser(fundId, req.user!.id, 'admin');
      if (!detail || detail.adminId !== req.user!.id) {
        res.status(403).json({ error: 'فقط سازنده این صندوق مجاز به حذف آن است.' });
        return;
      }

      if (!matchesFundDeleteConfirmation(cleanConfirmName, existing.name)) {
        res.status(400).json({ error: 'نام واردشده با نام دقیق صندوق مطابقت ندارد.' });
        return;
      }

      const participantsBeforeDelete = await getFundParticipantUserIds(fundId);
      const actorLabel = `${req.user!.name} (${req.user!.email})`;
      const result = await deleteFundByOwner({
        fundId,
        adminUserId: req.user!.id,
        actorLabel,
      });

      if (!result.ok) {
        res
          .status(result.code === 'FORBIDDEN' ? 403 : 404)
          .json({
            error:
              result.code === 'FORBIDDEN'
                ? 'فقط سازنده این صندوق مجاز به حذف آن است.'
                : 'صندوق مورد نظر یافت نشد.',
          });
        return;
      }

      res.json({ ok: true });
      await emitFundRealtimeEvent({
        type: 'fund:deleted',
        fundId,
        kind: 'fund_deleted',
        targetUserIds: participantsBeforeDelete,
        actorUserId: req.user!.id,
      });
    })
  );

  router.post(
    '/funds/join',
    requireAuth,
    requireMemberRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { inviteCode } = req.body ?? {};
      const rawCode = typeof inviteCode === 'string' ? inviteCode : '';
      const result = await redeemMemberInvite({
        rawCode,
        userId: req.user!.id,
        userEmail: req.user!.email,
      });

      if (!result.ok) {
        const statusMap: Record<typeof result.code, { status: number; message: string }> = {
          INVALID_CODE: { status: 400, message: 'کد یا لینک دعوت اختصاصی خود را وارد کنید.' },
          NOT_FOUND: {
            status: 404,
            message: 'این کد دعوت نامعتبر است، منقضی شده یا قبلاً استفاده شده است.',
          },
          EMAIL_MISMATCH: {
            status: 403,
            message: 'این کد دعوت اختصاصی برای ایمیل دیگری صادر شده است.',
          },
          ALREADY_MEMBER: { status: 409, message: 'شما هم‌اکنون عضو این صندوق هستید.' },
          ADMIN_CANNOT_JOIN: {
            status: 403,
            message: 'مدیر صندوق نمی‌تواند با کد دعوت به صندوق خودش به‌عنوان عضو بپیوندد.',
          },
          CAPACITY_FULL: { status: 400, message: 'ظرفیت این صندوق تکمیل شده است.' },
        };
        const mapped = statusMap[result.code];
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const fund = await getFundDetailForUser(result.fundId, req.user!.id, 'member');
      res.status(201).json({ fund });
      const participants = await getFundParticipantUserIds(result.fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId: result.fundId,
        kind: 'member',
        targetUserIds: participants,
        actorUserId: req.user!.id,
      });
    })
  );

  router.post(
    '/funds/:id/invitations',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const { targetName, targetEmail, targetPhone } = req.body ?? {};
      const result = await createMemberInviteForFund({
        fundId,
        adminUserId: req.user!.id,
        targetName: typeof targetName === 'string' ? targetName : '',
        targetEmail: typeof targetEmail === 'string' ? targetEmail : '',
        targetPhone: typeof targetPhone === 'string' ? targetPhone : '',
      });

      if (!result.ok) {
        if (result.code === 'NOT_FOUND') {
          res.status(404).json({ error: 'صندوق یافت نشد.' });
          return;
        }
        if (result.code === 'FORBIDDEN') {
          res.status(403).json({ error: 'فقط مدیر این صندوق می‌تواند کد دعوت صادر کند.' });
          return;
        }
        if (result.code === 'ALREADY_MEMBER') {
          res.status(409).json({ error: 'کاربر با این ایمیل هم‌اکنون عضو صندوق است.' });
          return;
        }
        res.status(400).json({
          error: 'ظرفیت صندوق یا تعداد دعوت‌نامه‌های فعال به حداکثر رسیده است.',
        });
        return;
      }

      const fund = await getFundDetailForUser(fundId, req.user!.id, 'admin');
      res.status(201).json({ invite: result.invite, fund });
      const participants = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'invite',
        targetUserIds: participants,
        actorUserId: req.user!.id,
      });

      // Optional SMS notification with the invite code (no-op when gateway disabled).
      if (result.invite.targetPhone) {
        void sendSMSNotification({
          to: result.invite.targetPhone,
          message: `هم‌افزا: شما به صندوق «${fund?.name ?? ''}» دعوت شده‌اید. کد دعوت: ${result.invite.inviteCode}`,
          priority: 'normal',
          actorLabel: 'Invite System',
        }).catch(() => {});
      }
    })
  );

  router.delete(
    '/funds/:id/invitations/:inviteId',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const inviteId = String(req.params.inviteId || '');
      const result = await revokeMemberInviteForFund({
        fundId,
        inviteId,
        adminUserId: req.user!.id,
      });

      if (!result.ok) {
        res.status(404).json({ error: 'دعوت‌نامه فعال یافت نشد یا مجاز به لغو آن نیستید.' });
        return;
      }

      const fund = await getFundDetailForUser(fundId, req.user!.id, 'admin');
      res.json({ fund });
      const participants = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'invite',
        targetUserIds: participants,
        actorUserId: req.user!.id,
      });
    })
  );

  router.post(
    '/funds/:id/members',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const { name, email, phone } = req.body ?? {};
      const result = await adminAddMemberToFund({
        fundId,
        adminUserId: req.user!.id,
        name: typeof name === 'string' ? name : '',
        email: typeof email === 'string' ? email : '',
        phone: typeof phone === 'string' ? phone : '',
      });

      if (!result.ok) {
        const map: Record<typeof result.code, { status: number; message: string }> = {
          NOT_FOUND: { status: 404, message: 'صندوق یافت نشد.' },
          FORBIDDEN: { status: 403, message: 'فقط مدیر این صندوق مجاز به افزودن عضو است.' },
          INVALID_INPUT: { status: 400, message: 'ایمیل معتبر عضو را وارد کنید.' },
          ALREADY_MEMBER: { status: 409, message: 'این کاربر هم‌اکنون عضو صندوق است.' },
          CAPACITY_FULL: {
            status: 400,
            message: 'ظرفیت اعضای صندوق یا دعوت‌نامه‌های در انتظار تکمیل است.',
          },
        };
        const mapped = map[result.code];
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const fund = await getFundDetailForUser(fundId, req.user!.id, 'admin');
      if (result.mode === 'added_directly') {
        res.status(201).json({ mode: result.mode, inviteCode: result.inviteCode, fund });
      } else {
        res.status(201).json({ mode: result.mode, invite: result.invite, fund });
      }
      const participants = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: result.mode === 'added_directly' ? 'member' : 'invite',
        targetUserIds: participants,
        actorUserId: req.user!.id,
      });
    })
  );

  router.delete(
    '/funds/:id/members/:memberUserId',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const memberUserId = String(req.params.memberUserId || '');
      const participantsBeforeRemoval = await getFundParticipantUserIds(fundId);
      const result = await adminRemoveMemberFromFund({
        fundId,
        adminUserId: req.user!.id,
        memberUserId,
      });

      if (!result.ok) {
        const map: Record<typeof result.code, { status: number; message: string }> = {
          NOT_FOUND: { status: 404, message: 'صندوق یافت نشد.' },
          FORBIDDEN: { status: 403, message: 'فقط مدیر این صندوق مجاز به حذف عضو است.' },
          CANNOT_REMOVE_ADMIN: { status: 400, message: 'مدیر صندوق نمی‌تواند خودش را حذف کند.' },
          MEMBER_NOT_FOUND: { status: 404, message: 'عضو مورد نظر در این صندوق یافت نشد.' },
        };
        const mapped = map[result.code];
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const fund = await getFundDetailForUser(fundId, req.user!.id, 'admin');
      res.json({ fund });
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'member',
        targetUserIds: [...participantsBeforeRemoval, memberUserId],
        actorUserId: req.user!.id,
      });
    })
  );

  router.post(
    '/funds/:id/members/:memberUserId/replace',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const oldMemberUserId = String(req.params.memberUserId || '');
      const participantsBeforeReplace = await getFundParticipantUserIds(fundId);
      const { newName, newEmail, newPhone, transferCurrentPayment } = req.body ?? {};
      const result = await adminReplaceMemberInFund({
        fundId,
        adminUserId: req.user!.id,
        oldMemberUserId,
        newName: typeof newName === 'string' ? newName : '',
        newEmail: typeof newEmail === 'string' ? newEmail : '',
        newPhone: typeof newPhone === 'string' ? newPhone : '',
        transferCurrentPayment: Boolean(transferCurrentPayment),
      });

      if (!result.ok) {
        const map: Record<typeof result.code, { status: number; message: string }> = {
          NOT_FOUND: { status: 404, message: 'صندوق یافت نشد.' },
          FORBIDDEN: { status: 403, message: 'فقط مدیر این صندوق مجاز به جایگزینی عضو است.' },
          CANNOT_REPLACE_ADMIN: { status: 400, message: 'مدیر صندوق قابل جایگزینی نیست.' },
          MEMBER_NOT_FOUND: { status: 404, message: 'عضو قبلی در این صندوق یافت نشد.' },
          INVALID_INPUT: { status: 400, message: 'ایمیل معتبر عضو جایگزین را وارد کنید.' },
          ALREADY_MEMBER: {
            status: 409,
            message: 'کاربر جایگزین هم‌اکنون در این صندوق عضو است.',
          },
        };
        const mapped = map[result.code];
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const fund = await getFundDetailForUser(fundId, req.user!.id, 'admin');
      if (result.mode === 'replaced_directly') {
        res.json({ mode: result.mode, inviteCode: result.inviteCode, fund });
      } else {
        res.json({ mode: result.mode, invite: result.invite, fund });
      }
      const participantsAfterReplace = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'member',
        targetUserIds: [
          ...participantsBeforeReplace,
          ...participantsAfterReplace,
          oldMemberUserId,
        ],
        actorUserId: req.user!.id,
      });
    })
  );

  router.post(
    '/funds/:id/contributions/confirm',
    requireAuth,
    requireSelectedRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const userId = req.user!.id;
      const fund = await getFundDetailForUser(fundId, userId, req.user!.activeRole);
      if (!fund) {
        res.status(404).json({ error: 'صندوق یافت نشد.' });
        return;
      }

      await confirmMemberContribution({
        fundId,
        userId,
        cycleNumber: fund.currentCycle,
        periodNumber: fund.currentPeriod,
        amount: fund.contributionAmount,
      });

      const updated = await getFundDetailForUser(fundId, userId, req.user!.activeRole);
      res.json({ fund: updated });
      const participants = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'contribution',
        targetUserIds: participants,
        actorUserId: userId,
      });
    })
  );

  router.post(
    '/funds/:id/contributions/verify',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const adminUserId = req.user!.id;
      const { memberUserId, verifyAll } = req.body ?? {};

      const fund = await getFundDetailForUser(fundId, adminUserId, 'admin');
      if (!fund) {
        res.status(404).json({ error: 'صندوق یافت نشد.' });
        return;
      }
      if (fund.myRole !== 'admin') {
        res.status(403).json({ error: 'فقط مدیر صندوق مجاز به تأیید دریافت واریزهاست.' });
        return;
      }

      const targetIds = verifyAll
        ? fund.members
            .filter((m) => m.contributionStatus !== 'admin_verified')
            .map((m) => m.userId)
        : typeof memberUserId === 'string' && memberUserId
          ? [memberUserId]
          : [];

      const validTargetIds = targetIds.filter((id) => fund.members.some((m) => m.userId === id));
      if (validTargetIds.length === 0) {
        res.json({ fund });
        return;
      }

      await verifyContributionsForFund({
        fundId,
        cycleNumber: fund.currentCycle,
        periodNumber: fund.currentPeriod,
        amount: fund.contributionAmount,
        targetUserIds: validTargetIds,
      });

      const updated = await getFundDetailForUser(fundId, adminUserId, 'admin');
      res.json({ fund: updated });
      const participants = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'verify',
        targetUserIds: participants,
        actorUserId: adminUserId,
      });
    })
  );

  router.post(
    '/funds/:id/draw',
    requireAuth,
    requireAdminRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const adminUserId = req.user!.id;

      const fund = await getFundDetailForUser(fundId, adminUserId, 'admin');
      if (!fund) {
        res.status(404).json({ error: 'صندوق یافت نشد.' });
        return;
      }
      if (fund.myRole !== 'admin') {
        res.status(403).json({ error: 'فقط مدیر صندوق می‌تواند قرعه‌کشی را اجرا کند.' });
        return;
      }

      const unpaid = fund.members.filter((m) => m.contributionStatus !== 'admin_verified');
      if (unpaid.length > 0) {
        res.status(400).json({
          error: `پیش از قرعه‌کشی باید واریز همه اعضا تأیید شود (${unpaid.length} عضو باقی‌مانده).`,
        });
        return;
      }

      const eligible = getEligibleCandidates(fund.members, fund.draws, fund.currentCycle);
      if (eligible.length === 0) {
        res.status(400).json({ error: 'عضو واجد شرایطی در این دور باقی نمانده است.' });
        return;
      }

      const randomIndex = crypto.randomInt(0, eligible.length);
      const drawResult = resolveDrawSelection({
        eligibleCandidates: eligible,
        currentCycle: fund.currentCycle,
        currentPeriod: fund.currentPeriod,
        totalMembers: fund.members.length,
        randomIndex,
      });

      const nonceHex = crypto.randomBytes(16).toString('hex');
      const drawnAt = new Date().toISOString();
      const eligibleUserIds = eligible.map((e) => e.userId);
      const payload = buildLotteryCommitmentPayload({
        fundId: fund.id,
        cycleNumber: fund.currentCycle,
        periodNumber: fund.currentPeriod,
        eligibleUserIds,
        winnerUserId: drawResult.winner.userId,
        nonceHex,
        drawnAt,
      });
      const proofHash = crypto.createHash('sha256').update(payload).digest('hex');
      const potAmount = fund.members.length * fund.contributionAmount;
      const drawId = `draw-${crypto.randomUUID()}`;

      await recordDrawForFund({
        drawId,
        fundId: fund.id,
        cycleNumber: fund.currentCycle,
        periodNumber: fund.currentPeriod,
        winnerUserId: drawResult.winner.userId,
        potAmount,
        eligibleUserIds,
        nonceHex,
        proofHash,
        drawnByUserId: adminUserId,
        drawnAt,
        nextCycle: drawResult.nextCycle,
        nextPeriod: drawResult.nextPeriod,
        memberUserIds: fund.members.map((m) => m.userId),
        contributionAmount: fund.contributionAmount,
      });

      const updated = await getFundDetailForUser(fundId, adminUserId, 'admin');
      const recordedDraw = updated?.draws.find((d) => d.id === drawId) ?? null;
      res.status(201).json({
        fund: updated,
        draw: recordedDraw,
        cycleCompleted: drawResult.cycleCompleted,
      });
      const participants = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'fund:updated',
        fundId,
        kind: 'draw',
        drawId,
        targetUserIds: participants,
        actorUserId: adminUserId,
      });

      // Optional SMS notification to the draw winner (no-op when gateway disabled).
      const winnerMember = fund.members.find((m) => m.userId === drawResult.winner.userId);
      if (winnerMember?.phone) {
        void sendSMSNotification({
          to: winnerMember.phone,
          message: `هم‌افزا: تبریک! شما برنده قرعه‌کشی صندوق «${fund.name}» به مبلغ ${potAmount} تومان شدید.`,
          priority: 'high',
          actorLabel: 'Draw System',
        }).catch(() => {});
      }
    })
  );

  router.post(
    '/ai/chat',
    requireAuth,
    requireSelectedRole,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { message, fundId, history, lang } = req.body ?? {};
      const cleanMessage = typeof message === 'string' ? message.trim() : '';
      if (!cleanMessage) {
        res.status(400).json({ error: 'متن پیام نمی‌تواند خالی باشد.' });
        return;
      }

      const cleanHistory = Array.isArray(history)
        ? history
            .filter(
              (h): h is { role: 'user' | 'assistant'; content: string } =>
                Boolean(h) &&
                (h.role === 'user' || h.role === 'assistant') &&
                typeof h.content === 'string'
            )
            .slice(-8)
        : [];

      const cleanLang: Language = lang === 'en' ? 'en' : 'fa';
      const fund =
        typeof fundId === 'string' && fundId
          ? await getFundDetailForUser(fundId, req.user!.id, req.user!.activeRole)
          : null;

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      try {
        await generateAssistantReplyStream({
          message: cleanMessage,
          history: cleanHistory,
          fund,
          user: req.user!,
          lang: cleanLang,
          onChunk: (chunk) => {
            res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
          },
        });
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI_ERROR';
        const errorText =
          msg === 'GEMINI_API_KEY_MISSING'
            ? cleanLang === 'fa'
              ? 'کلید سرویس هوش مصنوعی (GEMINI_API_KEY) در تنظیمات سرور ثبت نشده است. لطفاً از بخش Settings > Secrets آن را اضافه کنید.'
              : 'GEMINI_API_KEY is not configured in Settings > Secrets.'
            : cleanLang === 'fa'
              ? 'دریافت پاسخ از دستیار هوشمند با خطا مواجه شد. لطفاً لحظاتی دیگر تلاش کنید.'
              : 'Unable to reach AI assistant right now. Please try again.';

        if (msg !== 'GEMINI_API_KEY_MISSING') {
          console.error('AI chat error:', err);
        }
        res.write(`data: ${JSON.stringify({ error: errorText })}\n\n`);
        res.end();
      }
    })
  );

  // --- Platform Super Admin Routes (strictly restricted to authorized super admin email) ---
  router.get(
    '/super-admin/status',
    requireAuth,
    requireAllowedSuperAdminUser,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const config = await getSuperAdminConfigState();
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[SUPER_ADMIN_COOKIE_NAME];
      const session = rawToken ? await getSuperAdminSession(rawToken) : null;
      if (rawToken && !session) {
        clearSuperAdminCookie(req, res);
      }
      res.json({
        ...config,
        isSuperAdmin: Boolean(session),
      });
    })
  );

  router.post(
    '/super-admin/claim',
    requireAuth,
    requireAllowedSuperAdminUser,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { passcode } = req.body ?? {};
      const cleanPasscode = typeof passcode === 'string' ? passcode.trim() : '';
      const actorLabel = `${req.user!.name} (${req.user!.email})`;
      const result = await claimSuperAdminPasscode(cleanPasscode, actorLabel);

      if (!result.ok) {
        if (result.reason === 'TOO_SHORT') {
          res.status(400).json({ error: 'رمز مدیر کل باید حداقل ۸ کاراکتر باشد.' });
          return;
        }
        res.status(409).json({
          error: 'رمز مدیر کل قبلاً ثبت شده یا از طریق تنظیمات سرور پیکربندی شده است.',
        });
        return;
      }

      const { rawToken } = await createSuperAdminSession(actorLabel);
      setSuperAdminCookie(req, res, rawToken);
      res.status(201).json({
        ok: true,
        status: {
          ...(await getSuperAdminConfigState()),
          isSuperAdmin: true,
        },
      });
    })
  );

  router.post(
    '/super-admin/login',
    requireAuth,
    requireAllowedSuperAdminUser,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { passcode } = req.body ?? {};
      const cleanPasscode = typeof passcode === 'string' ? passcode : '';
      const config = await getSuperAdminConfigState();

      if (!config.configuredViaEnv && !config.claimed) {
        res.status(400).json({ error: 'ابتدا رمز مدیر کل را در راه‌اندازی اولیه تعریف کنید.' });
        return;
      }

      if (!(await verifySuperAdminPasscode(cleanPasscode))) {
        res.status(401).json({ error: 'رمز مدیر کل نادرست است.' });
        return;
      }

      const actorLabel = `${req.user!.name} (${req.user!.email})`;
      const { rawToken } = await createSuperAdminSession(actorLabel);
      setSuperAdminCookie(req, res, rawToken);
      res.json({
        ok: true,
        status: {
          ...config,
          isSuperAdmin: true,
        },
      });
    })
  );

  router.post(
    '/super-admin/lock',
    requireAuth,
    requireAllowedSuperAdminUser,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[SUPER_ADMIN_COOKIE_NAME];
      if (rawToken) await deleteSuperAdminSession(rawToken);
      clearSuperAdminCookie(req, res);
      res.json({
        ok: true,
        status: {
          ...(await getSuperAdminConfigState()),
          isSuperAdmin: false,
        },
      });
    })
  );

  router.get(
    '/super-admin/funds',
    requireAuth,
    requireSuperAdmin,
    asyncHandler<AuthedRequest>(async (_req, res) => {
      res.json({
        funds: await listAllFundsForSuperAdmin(),
        auditLogs: await listAdminAuditLogs(50),
        limitRequests: await listFundLimitRequestsForSuperAdmin(),
      });
    })
  );

  router.get(
    '/super-admin/limit-requests',
    requireAuth,
    requireSuperAdmin,
    asyncHandler<AuthedRequest>(async (_req, res) => {
      res.json({
        requests: await listFundLimitRequestsForSuperAdmin(),
        auditLogs: await listAdminAuditLogs(50),
      });
    })
  );

  router.post(
    '/super-admin/limit-requests/:id/decide',
    requireAuth,
    requireSuperAdmin,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const requestId = String(req.params.id || '');
      const { decision, approvedLimit, reviewNote } = req.body ?? {};
      if (decision !== 'approve' && decision !== 'reject') {
        res.status(400).json({ error: 'نوع تصمیم باید تأیید یا رد باشد.' });
        return;
      }

      const parsedApprovedLimit =
        approvedLimit !== undefined && approvedLimit !== null && approvedLimit !== ''
          ? Number(approvedLimit)
          : undefined;
      const cleanNote = typeof reviewNote === 'string' ? reviewNote : '';
      const actorLabel = req.superAdminActor || 'Platform Super Admin';

      const result = await decideFundLimitRequest({
        requestId,
        decision,
        approvedLimit: parsedApprovedLimit,
        reviewNote: cleanNote,
        actorLabel,
      });

      if (!result.ok) {
        if (result.code === 'NOT_FOUND') {
          res.status(404).json({ error: 'درخواست مورد نظر یافت نشد.' });
          return;
        }
        if (result.code === 'ALREADY_DECIDED') {
          res.status(409).json({ error: 'این درخواست قبلاً بررسی و تعیین‌تکلیف شده است.' });
          return;
        }
        res.status(400).json({ error: 'سقف تأییدی باید عددی صحیح بین ۲ تا ۱۰۰ باشد.' });
        return;
      }

      res.json({
        ok: true,
        requests: result.requests,
        auditLogs: result.auditLogs,
      });

      await emitFundRealtimeEvent({
        type: 'funds:changed',
        fundId: '*',
        kind: 'quota_updated',
        targetUserIds: [result.targetUserId],
        actorUserId: req.user?.id,
      });
    })
  );

  router.delete(
    '/super-admin/funds/:id',
    requireAuth,
    requireSuperAdmin,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const { mode, confirmName, reason } = req.body ?? {};
      const cleanMode = mode === 'hard' ? 'hard' : 'soft';
      const cleanConfirmName = typeof confirmName === 'string' ? confirmName : '';
      const cleanReason = typeof reason === 'string' ? reason.slice(0, 300) : '';

      const targetFund = await getFundSummaryForSuperAdmin(fundId);
      if (!targetFund) {
        res.status(404).json({ error: 'صندوق مورد نظر یافت نشد.' });
        return;
      }

      if (!matchesFundDeleteConfirmation(cleanConfirmName, targetFund.name)) {
        res.status(400).json({
          error: 'نام واردشده با نام دقیق صندوق مطابقت ندارد.',
        });
        return;
      }

      const participantsBeforeDelete = await getFundParticipantUserIds(fundId);
      const actorLabel = req.superAdminActor || 'Platform Super Admin';
      const ok =
        cleanMode === 'hard'
          ? await hardDeleteFundById(fundId, actorLabel, cleanReason)
          : await softDeleteFundById(fundId, actorLabel, cleanReason);

      if (!ok) {
        res.status(404).json({ error: 'صندوق مورد نظر یافت نشد.' });
        return;
      }

      res.json({
        ok: true,
        funds: await listAllFundsForSuperAdmin(),
        auditLogs: await listAdminAuditLogs(50),
      });
      await emitFundRealtimeEvent({
        type: 'fund:deleted',
        fundId,
        kind: 'fund_deleted',
        targetUserIds: participantsBeforeDelete,
        actorUserId: req.user?.id,
      });
    })
  );

  router.post(
    '/super-admin/funds/:id/restore',
    requireAuth,
    requireSuperAdmin,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const fundId = String(req.params.id || '');
      const { reason } = req.body ?? {};
      const cleanReason = typeof reason === 'string' ? reason.slice(0, 300) : '';
      const actorLabel = req.superAdminActor || 'Platform Super Admin';

      const ok = await restoreFundById(fundId, actorLabel, cleanReason);
      if (!ok) {
        res.status(404).json({ error: 'صندوق مورد نظر یافت نشد.' });
        return;
      }

      res.json({
        ok: true,
        funds: await listAllFundsForSuperAdmin(),
        auditLogs: await listAdminAuditLogs(50),
      });
      const participantsAfterRestore = await getFundParticipantUserIds(fundId);
      await emitFundRealtimeEvent({
        type: 'funds:changed',
        fundId,
        kind: 'fund_restored',
        targetUserIds: participantsAfterRestore,
        actorUserId: req.user?.id,
      });
    })
  );

  router.get(
    '/sms/status',
    requireAuth,
    asyncHandler<AuthedRequest>(async (_req, res) => {
      res.json({
        enabled: process.env.SMS_GATEWAY_ENABLED === 'true',
        provider: (process.env.SMS_GATEWAY_PROVIDER || 'twinsms').trim().toLowerCase(),
      });
    })
  );

  router.post(
    '/sms/send',
    requireAuth,
    asyncHandler<AuthedRequest>(async (req, res) => {
      const { to, message, priority = 'normal' } = req.body ?? {};

      const cleanTo = typeof to === 'string' ? to.trim() : '';
      const cleanMessage = typeof message === 'string' ? message.slice(0, 480).trim() : '';

      if (!cleanTo) {
        res.status(400).json({ error: 'شماره تلفن مقصد الزامی است.' });
        return;
      }
      if (!cleanMessage) {
        res.status(400).json({ error: 'متن پیام نمی‌تواند خالی باشد.' });
        return;
      }

      const result = await sendSMSNotification({
        to: cleanTo,
        message: cleanMessage,
        priority,
        actorLabel: req.user?.name || 'HamAfza System',
      });

      if (!result.ok) {
        const statusMap: Record<typeof result.code, { status: number; message: string }> = {
          GATEWAY_DISABLED: {
            status: 423,
            message: 'پورت SMS غیرفعال است. از تنظیمات سرور فعال کنید (SMS_GATEWAY_ENABLED=true).',
          },
          UNSUPPORTED_PROVIDER: {
            status: 501,
            message: `مزود فعلی پشتیبانی نمی‌شود: ${result.provider}. لطفاً از twinsms یا twilio استفاده کنید.`,
          },
          AUTH_FAILED: { status: 401, message: 'خطای احراز هویت با مزود SMS.' },
          API_QUOTA_EXCEEDED: { status: 429, message: 'سقف API مزود فرا رسیده است.' },
          RATE_LIMITED: { status: 429, message: 'ارسال پیام‌ها بسیار سریع انجام شد.' },
          MESSAGE_TOO_LONG: { status: 400, message: 'پیام از سقف کاراکتر مزود تجاوز کرده است.' },
          PHONE_NUMBER_INVALID: { status: 400, message: 'شماره تلفن مقصد معتبر نیست.' },
          NETWORK_ERROR: { status: 502, message: 'ارتباط با سرور مزود ناموفق بود.' },
        };

        res
          .status(statusMap[result.code]?.status || 500)
          .json({ error: statusMap[result.code]?.message || 'خطای نامشخص در ارسال SMS' });
        return;
      }

      res.json(result.data);
    })
  );

  // Express 4 error middleware so async database/config errors return clear JSON instead of HTML 500
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API route error:', err);
    if (res.headersSent) return;

    if (err instanceof DatabaseConfigError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    const pgCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (pgCode === '23505') {
      res.status(409).json({ error: 'این رکورد قبلاً ثبت شده است.' });
      return;
    }

    if (
      pgCode === 'ECONNREFUSED' ||
      pgCode === 'ENOTFOUND' ||
      pgCode === 'ETIMEDOUT' ||
      pgCode === '28P01'
    ) {
      res.status(503).json({
        error:
          'اتصال به پایگاه‌داده برقرار نشد. لطفاً رشته اتصال Supabase PostgreSQL و رمز آن را در تنظیمات سرور بررسی کنید.',
      });
      return;
    }

    res.status(500).json({ error: 'خطای داخلی سرور رخ داد. لطفاً لحظاتی دیگر دوباره تلاش کنید.' });
  });

  return router;
}
