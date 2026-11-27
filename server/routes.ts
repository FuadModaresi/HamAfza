import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  adminAddMemberToFund,
  adminRemoveMemberFromFund,
  adminReplaceMemberInFund,
  claimSuperAdminPasscode,
  createMemberInviteForFund,
  createSuperAdminSession,
  createUserSession,
  db,
  deleteSession,
  deleteSuperAdminSession,
  generateUniqueInviteCode,
  getFundDetailForUser,
  getSuperAdminConfigState,
  getSuperAdminSession,
  getUserBySessionToken,
  hardDeleteFundById,
  hashPassword,
  listAdminAuditLogs,
  listAllFundsForSuperAdmin,
  listUserFunds,
  redeemMemberInvite,
  restoreFundById,
  revokeMemberInviteForFund,
  setSessionActiveRole,
  softDeleteFundById,
  updateUserProfile,
  updateUserTheme,
  verifyPassword,
  verifySuperAdminPasscode,
} from './db.ts';
import { generateAssistantReplyStream } from './ai.ts';
import {
  buildLotteryCommitmentPayload,
  getEligibleCandidates,
  isValidAppRole,
  matchesFundDeleteConfirmation,
  resolveDrawSelection,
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

function setSessionCookie(res: Response, rawToken: string): void {
  const maxAge = 7 * 24 * 60 * 60;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function setSuperAdminCookie(res: Response, rawToken: string): void {
  const maxAge = 12 * 60 * 60;
  res.setHeader(
    'Set-Cookie',
    `${SUPER_ADMIN_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`
  );
}

function clearSuperAdminCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SUPER_ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function resolveActorLabel(req: Request): string {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  const user = rawToken ? getUserBySessionToken(rawToken) : null;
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

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: 'لطفاً ابتدا وارد حساب کاربری خود شوید.' });
    return;
  }

  const user = getUserBySessionToken(rawToken);
  if (!user) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.' });
    return;
  }

  req.user = user;
  req.sessionToken = rawToken;
  next();
}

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

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SUPER_ADMIN_COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ error: 'دسترسی مدیر کل فعال نیست. لطفاً رمز مدیر کل را وارد کنید.' });
    return;
  }

  const session = getSuperAdminSession(rawToken);
  if (!session) {
    clearSuperAdminCookie(res);
    res.status(401).json({ error: 'نشست مدیر کل منقضی شده است.' });
    return;
  }

  req.superAdminActor = session.actorLabel;
  req.superAdminToken = rawToken;
  next();
}

export function createApiRouter() {
  const router = express.Router();
  router.use(verifyMutationOrigin);

  router.get('/auth/me', (req: AuthedRequest, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    const user = rawToken ? getUserBySessionToken(rawToken) : null;
    if (!user) {
      res.json({ user: null });
      return;
    }
    res.json({ user });
  });

  router.post('/auth/register', (req: Request, res: Response) => {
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

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(cleanEmail) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: 'این ایمیل قبلاً ثبت شده است.' });
      return;
    }

    const id = `user-${crypto.randomUUID()}`;
    const { hash, salt } = hashPassword(cleanPassword);
    const createdAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (id, name, email, phone, bio, avatar_url, password_hash, salt, is_demo, theme, created_at)
       VALUES (?, ?, ?, ?, '', '', ?, ?, 0, ?, ?)`
    ).run(id, cleanName, cleanEmail, cleanPhone, hash, salt, DEFAULT_THEME_ID, createdAt);

    const { rawToken } = createUserSession(id);
    setSessionCookie(res, rawToken);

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
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'ایمیل و رمز عبور الزامی است.' });
      return;
    }

    const row = db
      .prepare(
        'SELECT id, name, email, phone, bio, avatar_url, password_hash, salt, theme FROM users WHERE email = ?'
      )
      .get(cleanEmail) as
      | {
          id: string;
          name: string;
          email: string;
          phone: string;
          bio: string;
          avatar_url: string;
          password_hash: string;
          salt: string;
          theme: string;
        }
      | undefined;

    if (!row || !verifyPassword(cleanPassword, row.password_hash, row.salt)) {
      res.status(401).json({ error: 'ایمیل یا رمز عبور نادرست است.' });
      return;
    }

    const { rawToken } = createUserSession(row.id);
    setSessionCookie(res, rawToken);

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
  });

  router.post('/auth/role', requireAuth, (req: AuthedRequest, res: Response) => {
    const { role } = req.body ?? {};
    if (!isValidAppRole(role)) {
      res.status(400).json({ error: 'نقش انتخاب‌شده معتبر نیست (فقط مدیر یا عضو).' });
      return;
    }
    const updatedUser = setSessionActiveRole(req.sessionToken!, role);
    if (!updatedUser) {
      res.status(401).json({ error: 'نشست کاربری نامعتبر است.' });
      return;
    }
    res.json({ user: updatedUser });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const validation = validateAndNormalizeProfileInput(req.body ?? {});
    if (!validation.ok) {
      const messages: Record<typeof validation.errorCode, string> = {
        NAME_REQUIRED: 'نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد.',
        NAME_TOO_LONG: 'نام نمی‌تواند بیشتر از ۸۰ کاراکتر باشد.',
        PHONE_TOO_LONG: 'شماره تماس معتبر نیست.',
        BIO_TOO_LONG: 'توضیحات پروفایل نباید بیشتر از ۲۴۰ کاراکتر باشد.',
        INVALID_AVATAR: 'تصویر پروفایل انتخاب‌شده معتبر یا مجاز نیست (PNG، JPG یا WebP حداکثر ۱۳۵ کیلوبایت).',
      };
      res.status(400).json({ error: messages[validation.errorCode] });
      return;
    }

    const updatedUser = updateUserProfile(
      req.user!.id,
      validation.data,
      req.user!.activeRole
    );
    if (!updatedUser) {
      res.status(404).json({ error: 'کاربر یافت نشد.' });
      return;
    }
    res.json({ user: updatedUser });
  });

  router.patch('/auth/theme', requireAuth, (req: AuthedRequest, res: Response) => {
    const { theme } = req.body ?? {};
    if (!isValidThemePreset(theme)) {
      res.status(400).json({ error: 'پالت رنگ انتخاب‌شده معتبر نیست.' });
      return;
    }
    const updatedUser = updateUserTheme(req.user!.id, theme, req.user!.activeRole);
    if (!updatedUser) {
      res.status(404).json({ error: 'کاربر یافت نشد.' });
      return;
    }
    res.json({ user: updatedUser });
  });

  router.post('/auth/logout', (req: AuthedRequest, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (rawToken) deleteSession(rawToken);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/funds', requireAuth, requireSelectedRole, (req: AuthedRequest, res: Response) => {
    const funds = listUserFunds(req.user!.id, req.user!.activeRole);
    res.json({ funds });
  });

  router.get('/funds/:id', requireAuth, requireSelectedRole, (req: AuthedRequest, res: Response) => {
    const fundId = String(req.params.id || '');
    const fund = getFundDetailForUser(fundId, req.user!.id, req.user!.activeRole);
    if (!fund) {
      res.status(404).json({ error: 'صندوق یافت نشد یا در این نقش دسترسی به آن ندارید.' });
      return;
    }
    res.json({ fund });
  });

  router.post('/funds', requireAuth, requireAdminRole, (req: AuthedRequest, res: Response) => {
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
    const internalFundCode = generateUniqueInviteCode('FND');
    const createdAt = new Date().toISOString();
    const userId = req.user!.id;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO funds (id, name, description, contribution_amount, period, start_date, max_members, invite_code, admin_id, current_cycle, current_period, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'active', ?)`
      ).run(
        fundId,
        cleanName,
        cleanDesc,
        Math.round(amount),
        cleanPeriod,
        cleanStartDate,
        cleanMaxMembers,
        internalFundCode,
        userId,
        createdAt
      );

      db.prepare(
        'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(`mem-${crypto.randomUUID()}`, fundId, userId, 'admin', '', createdAt);

      db.prepare(
        `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
         VALUES (?, ?, ?, 1, 1, ?, 'pending')`
      ).run(`c-${crypto.randomUUID()}`, fundId, userId, Math.round(amount));

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const fund = getFundDetailForUser(fundId, userId, 'admin');
    res.status(201).json({ fund });
  });

  router.post('/funds/join', requireAuth, requireMemberRole, (req: AuthedRequest, res: Response) => {
    const { inviteCode } = req.body ?? {};
    const rawCode = typeof inviteCode === 'string' ? inviteCode : '';
    const result = redeemMemberInvite({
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

    const fund = getFundDetailForUser(result.fundId, req.user!.id, 'member');
    res.status(201).json({ fund });
  });

  // --- Admin-only Member Invitation & Roster Management ---
  router.post(
    '/funds/:id/invitations',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const { targetName, targetEmail, targetPhone } = req.body ?? {};
      const result = createMemberInviteForFund({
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

      const fund = getFundDetailForUser(fundId, req.user!.id, 'admin');
      res.status(201).json({ invite: result.invite, fund });
    }
  );

  router.delete(
    '/funds/:id/invitations/:inviteId',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const inviteId = String(req.params.inviteId || '');
      const result = revokeMemberInviteForFund({
        fundId,
        inviteId,
        adminUserId: req.user!.id,
      });

      if (!result.ok) {
        res.status(404).json({ error: 'دعوت‌نامه فعال یافت نشد یا مجاز به لغو آن نیستید.' });
        return;
      }

      const fund = getFundDetailForUser(fundId, req.user!.id, 'admin');
      res.json({ fund });
    }
  );

  router.post(
    '/funds/:id/members',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const { name, email, phone } = req.body ?? {};
      const result = adminAddMemberToFund({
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

      const fund = getFundDetailForUser(fundId, req.user!.id, 'admin');
      if (result.mode === 'added_directly') {
        res.status(201).json({ mode: result.mode, inviteCode: result.inviteCode, fund });
        return;
      }
      res.status(201).json({ mode: result.mode, invite: result.invite, fund });
    }
  );

  router.delete(
    '/funds/:id/members/:memberUserId',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const memberUserId = String(req.params.memberUserId || '');
      const result = adminRemoveMemberFromFund({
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

      const fund = getFundDetailForUser(fundId, req.user!.id, 'admin');
      res.json({ fund });
    }
  );

  router.post(
    '/funds/:id/members/:memberUserId/replace',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const oldMemberUserId = String(req.params.memberUserId || '');
      const { newName, newEmail, newPhone, transferCurrentPayment } = req.body ?? {};
      const result = adminReplaceMemberInFund({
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

      const fund = getFundDetailForUser(fundId, req.user!.id, 'admin');
      if (result.mode === 'replaced_directly') {
        res.json({ mode: result.mode, inviteCode: result.inviteCode, fund });
        return;
      }
      res.json({ mode: result.mode, invite: result.invite, fund });
    }
  );

  router.post(
    '/funds/:id/contributions/confirm',
    requireAuth,
    requireSelectedRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const userId = req.user!.id;
      const fund = getFundDetailForUser(fundId, userId, req.user!.activeRole);
      if (!fund) {
        res.status(404).json({ error: 'صندوق یافت نشد.' });
        return;
      }

      const now = new Date().toISOString();
      const existing = db
        .prepare(
          `SELECT id, status FROM contributions
           WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?`
        )
        .get(fundId, userId, fund.currentCycle, fund.currentPeriod) as
        | { id: string; status: string }
        | undefined;

      if (existing?.status === 'admin_verified') {
        res.json({ fund });
        return;
      }

      if (existing) {
        db.prepare(
          `UPDATE contributions
           SET status = 'member_confirmed', member_confirmed_at = ?
           WHERE id = ?`
        ).run(now, existing.id);
      } else {
        db.prepare(
          `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status, member_confirmed_at)
           VALUES (?, ?, ?, ?, ?, ?, 'member_confirmed', ?)`
        ).run(
          `c-${crypto.randomUUID()}`,
          fundId,
          userId,
          fund.currentCycle,
          fund.currentPeriod,
          fund.contributionAmount,
          now
        );
      }

      const updated = getFundDetailForUser(fundId, userId, req.user!.activeRole);
      res.json({ fund: updated });
    }
  );

  router.post(
    '/funds/:id/contributions/verify',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const adminUserId = req.user!.id;
      const { memberUserId, verifyAll } = req.body ?? {};

      const fund = getFundDetailForUser(fundId, adminUserId, 'admin');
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

      if (targetIds.length === 0) {
        res.json({ fund });
        return;
      }

      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const targetUserId of targetIds) {
          const isMember = fund.members.some((m) => m.userId === targetUserId);
          if (!isMember) continue;

          const existing = db
            .prepare(
              `SELECT id, member_confirmed_at FROM contributions
               WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?`
            )
            .get(fundId, targetUserId, fund.currentCycle, fund.currentPeriod) as
            | { id: string; member_confirmed_at: string | null }
            | undefined;

          if (existing) {
            db.prepare(
              `UPDATE contributions
               SET status = 'admin_verified',
                   member_confirmed_at = COALESCE(member_confirmed_at, ?),
                   admin_verified_at = ?
               WHERE id = ?`
            ).run(now, now, existing.id);
          } else {
            db.prepare(
              `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status, member_confirmed_at, admin_verified_at)
               VALUES (?, ?, ?, ?, ?, ?, 'admin_verified', ?, ?)`
            ).run(
              `c-${crypto.randomUUID()}`,
              fundId,
              targetUserId,
              fund.currentCycle,
              fund.currentPeriod,
              fund.contributionAmount,
              now,
              now
            );
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const updated = getFundDetailForUser(fundId, adminUserId, 'admin');
      res.json({ fund: updated });
    }
  );

  router.post(
    '/funds/:id/draw',
    requireAuth,
    requireAdminRole,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const adminUserId = req.user!.id;

      const fund = getFundDetailForUser(fundId, adminUserId, 'admin');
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

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO draws (id, fund_id, cycle_number, period_number, winner_user_id, pot_amount, eligible_user_ids_json, nonce_hex, proof_hash, drawn_by_user_id, drawn_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          drawId,
          fund.id,
          fund.currentCycle,
          fund.currentPeriod,
          drawResult.winner.userId,
          potAmount,
          JSON.stringify(eligibleUserIds),
          nonceHex,
          proofHash,
          adminUserId,
          drawnAt
        );

        db.prepare('UPDATE funds SET current_cycle = ?, current_period = ? WHERE id = ?').run(
          drawResult.nextCycle,
          drawResult.nextPeriod,
          fund.id
        );

        for (const m of fund.members) {
          db.prepare(
            `INSERT OR IGNORE INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`
          ).run(
            `c-${crypto.randomUUID()}`,
            fund.id,
            m.userId,
            drawResult.nextCycle,
            drawResult.nextPeriod,
            fund.contributionAmount
          );
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const updated = getFundDetailForUser(fundId, adminUserId, 'admin');
      const recordedDraw = updated?.draws.find((d) => d.id === drawId) ?? null;
      res.status(201).json({
        fund: updated,
        draw: recordedDraw,
        cycleCompleted: drawResult.cycleCompleted,
      });
    }
  );

  router.post('/ai/chat', requireAuth, requireSelectedRole, async (req: AuthedRequest, res: Response) => {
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
        ? getFundDetailForUser(fundId, req.user!.id, req.user!.activeRole)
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
  });

  // --- Platform Super Admin Routes ---
  router.get('/super-admin/status', (req: Request, res: Response) => {
    const config = getSuperAdminConfigState();
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SUPER_ADMIN_COOKIE_NAME];
    const session = rawToken ? getSuperAdminSession(rawToken) : null;
    if (rawToken && !session) {
      clearSuperAdminCookie(res);
    }
    res.json({
      ...config,
      isSuperAdmin: Boolean(session),
    });
  });

  router.post('/super-admin/claim', (req: Request, res: Response) => {
    const { passcode } = req.body ?? {};
    const cleanPasscode = typeof passcode === 'string' ? passcode.trim() : '';
    const actorLabel = resolveActorLabel(req);
    const result = claimSuperAdminPasscode(cleanPasscode, actorLabel);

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

    const { rawToken } = createSuperAdminSession(actorLabel);
    setSuperAdminCookie(res, rawToken);
    res.status(201).json({
      ok: true,
      status: {
        ...getSuperAdminConfigState(),
        isSuperAdmin: true,
      },
    });
  });

  router.post('/super-admin/login', (req: Request, res: Response) => {
    const { passcode } = req.body ?? {};
    const cleanPasscode = typeof passcode === 'string' ? passcode : '';
    const config = getSuperAdminConfigState();

    if (!config.configuredViaEnv && !config.claimed) {
      res.status(400).json({ error: 'ابتدا رمز مدیر کل را در راه‌اندازی اولیه تعریف کنید.' });
      return;
    }

    if (!verifySuperAdminPasscode(cleanPasscode)) {
      res.status(401).json({ error: 'رمز مدیر کل نادرست است.' });
      return;
    }

    const actorLabel = resolveActorLabel(req);
    const { rawToken } = createSuperAdminSession(actorLabel);
    setSuperAdminCookie(res, rawToken);
    res.json({
      ok: true,
      status: {
        ...config,
        isSuperAdmin: true,
      },
    });
  });

  router.post('/super-admin/lock', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SUPER_ADMIN_COOKIE_NAME];
    if (rawToken) deleteSuperAdminSession(rawToken);
    clearSuperAdminCookie(res);
    res.json({
      ok: true,
      status: {
        ...getSuperAdminConfigState(),
        isSuperAdmin: false,
      },
    });
  });

  router.get('/super-admin/funds', requireSuperAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({
      funds: listAllFundsForSuperAdmin(),
      auditLogs: listAdminAuditLogs(50),
    });
  });

  router.delete('/super-admin/funds/:id', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const fundId = String(req.params.id || '');
    const { mode, confirmName, reason } = req.body ?? {};
    const cleanMode = mode === 'hard' ? 'hard' : 'soft';
    const cleanConfirmName = typeof confirmName === 'string' ? confirmName : '';
    const cleanReason = typeof reason === 'string' ? reason.slice(0, 300) : '';

    const targetFund = db
      .prepare('SELECT id, name, deleted_at FROM funds WHERE id = ?')
      .get(fundId) as { id: string; name: string; deleted_at: string | null } | undefined;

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

    const actorLabel = req.superAdminActor || 'Platform Super Admin';
    const ok =
      cleanMode === 'hard'
        ? hardDeleteFundById(fundId, actorLabel, cleanReason)
        : softDeleteFundById(fundId, actorLabel, cleanReason);

    if (!ok) {
      res.status(404).json({ error: 'صندوق مورد نظر یافت نشد.' });
      return;
    }

    res.json({
      ok: true,
      funds: listAllFundsForSuperAdmin(),
      auditLogs: listAdminAuditLogs(50),
    });
  });

  router.post(
    '/super-admin/funds/:id/restore',
    requireSuperAdmin,
    (req: AuthedRequest, res: Response) => {
      const fundId = String(req.params.id || '');
      const { reason } = req.body ?? {};
      const cleanReason = typeof reason === 'string' ? reason.slice(0, 300) : '';
      const actorLabel = req.superAdminActor || 'Platform Super Admin';

      const ok = restoreFundById(fundId, actorLabel, cleanReason);
      if (!ok) {
        res.status(404).json({ error: 'صندوق مورد نظر یافت نشد.' });
        return;
      }

      res.json({
        ok: true,
        funds: listAllFundsForSuperAdmin(),
        auditLogs: listAdminAuditLogs(50),
      });
    }
  );

  return router;
}
