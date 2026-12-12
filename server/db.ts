import crypto from 'node:crypto';
import {
  dbAll,
  dbGet,
  dbRun,
  ensureDbReady,
  withTransaction,
  type DbExecutor,
} from './dbClient.ts';
import {
  canAdminCreateAnotherFund,
  canViewFundInRole,
  computeEffectiveFundLimit,
  DEFAULT_FREE_MAX_FUNDS,
  deriveMemberDisplayStatus,
  isSuperAdminEmail,
  isValidAppRole,
  normalizeInviteCode,
} from '../src/shared/roscaRules.ts';
import { DEFAULT_THEME_ID, resolveThemePreset } from '../src/shared/themes.ts';
import type {
  AdminAuditLog,
  AdminFundOverview,
  AppRole,
  ContributionStatus,
  DrawRecord,
  FundDetail,
  FundLimitRequestRecord,
  FundLimitRequestStatus,
  FundMemberDetail,
  FundPeriod,
  FundSummary,
  MemberInviteRecord,
  ThemePresetId,
  UserFundQuota,
  UserProfile,
} from '../src/shared/types.ts';
import type {
  RealtimeEventKind,
  RealtimeEventMessage,
  RealtimeEventType,
} from '../src/shared/realtimeEvents.ts';

export { ensureDbReady };

const SETTING_SESSION_HMAC_SECRET = 'session_hmac_secret';
const SETTING_PASSCODE_HASH = 'super_admin_passcode_hash';
const SETTING_PASSCODE_SALT = 'super_admin_passcode_salt';

let cachedSessionSecret: string | null = process.env.SESSION_SECRET?.trim() || null;

async function resolveSessionSecret(): Promise<string> {
  if (cachedSessionSecret) return cachedSessionSecret;

  await ensureDbReady();
  const existing = await dbGet<{ value: string }>(
    'SELECT value FROM system_settings WHERE key = ?',
    SETTING_SESSION_HMAC_SECRET
  );
  if (existing?.value) {
    cachedSessionSecret = existing.value;
    return existing.value;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT (key) DO NOTHING`,
    SETTING_SESSION_HMAC_SECRET,
    generated,
    now
  );

  const stored = await dbGet<{ value: string }>(
    'SELECT value FROM system_settings WHERE key = ?',
    SETTING_SESSION_HMAC_SECRET
  );
  cachedSessionSecret = stored?.value || generated;
  return cachedSessionSecret;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export async function hashSessionToken(rawToken: string): Promise<string> {
  const secret = await resolveSessionSecret();
  return crypto.createHmac('sha256', secret).update(rawToken).digest('hex');
}

export async function findUserIdByEmail(email: string): Promise<string | null> {
  const row = await dbGet<{ id: string }>(
    'SELECT id FROM users WHERE LOWER(email) = ?',
    email.trim().toLowerCase()
  );
  return row?.id ?? null;
}

export async function createUserRecord(params: {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}): Promise<void> {
  await dbRun(
    `INSERT INTO users (id, name, email, phone, bio, avatar_url, password_hash, salt, is_demo, theme, created_at)
     VALUES (?, ?, ?, ?, '', '', ?, ?, 0, ?, ?)`,
    params.id,
    params.name,
    params.email,
    params.phone,
    params.passwordHash,
    params.salt,
    DEFAULT_THEME_ID,
    params.createdAt
  );
}

export async function findUserForLogin(email: string): Promise<{
  id: string;
  name: string;
  email: string;
  phone: string;
  bio: string;
  avatar_url: string;
  password_hash: string;
  salt: string;
  theme: string;
} | null> {
  const row = await dbGet<{
    id: string;
    name: string;
    email: string;
    phone: string;
    bio: string;
    avatar_url: string;
    password_hash: string;
    salt: string;
    theme: string;
  }>(
    'SELECT id, name, email, phone, bio, avatar_url, password_hash, salt, theme FROM users WHERE LOWER(email) = ?',
    email.trim().toLowerCase()
  );
  return row ?? null;
}

export async function createUserSession(
  userId: string
): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = await hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await dbRun(
    'INSERT INTO sessions (token_hash, user_id, active_role, expires_at, created_at) VALUES (?, ?, NULL, ?, ?)',
    tokenHash,
    userId,
    expiresAt,
    now.toISOString()
  );

  return { rawToken, expiresAt };
}

export async function getUserBySessionToken(rawToken: string): Promise<UserProfile | null> {
  if (!rawToken) return null;
  const tokenHash = await hashSessionToken(rawToken);
  const row = await dbGet<{
    id: string;
    name: string;
    email: string;
    phone: string;
    bio: string;
    avatar_url: string;
    theme: string;
    active_role: string | null;
    expires_at: string;
  }>(
    `SELECT u.id, u.name, u.email, u.phone, u.bio, u.avatar_url, u.theme, s.active_role, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    tokenHash
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await dbRun('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    bio: row.bio ?? '',
    avatarUrl: row.avatar_url ?? '',
    activeRole: isValidAppRole(row.active_role) ? row.active_role : null,
    theme: resolveThemePreset(row.theme),
  };
}

export async function setSessionActiveRole(
  rawToken: string,
  role: AppRole
): Promise<UserProfile | null> {
  if (!rawToken || !isValidAppRole(role)) return null;
  const tokenHash = await hashSessionToken(rawToken);
  await dbRun('UPDATE sessions SET active_role = ? WHERE token_hash = ?', role, tokenHash);
  return getUserBySessionToken(rawToken);
}

async function getUserProfileById(
  userId: string,
  activeRole: AppRole | null = null
): Promise<UserProfile | null> {
  const row = await dbGet<{
    id: string;
    name: string;
    email: string;
    phone: string;
    bio: string;
    avatar_url: string;
    theme: string;
  }>('SELECT id, name, email, phone, bio, avatar_url, theme FROM users WHERE id = ?', userId);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    bio: row.bio ?? '',
    avatarUrl: row.avatar_url ?? '',
    activeRole,
    theme: resolveThemePreset(row.theme),
  };
}

export async function updateUserTheme(
  userId: string,
  theme: ThemePresetId,
  activeRole: AppRole | null
): Promise<UserProfile | null> {
  const safeTheme = resolveThemePreset(theme);
  await dbRun('UPDATE users SET theme = ? WHERE id = ?', safeTheme, userId);
  return getUserProfileById(userId, activeRole);
}

export async function updateUserProfile(
  userId: string,
  payload: { name: string; phone: string; bio: string; avatarUrl: string },
  activeRole: AppRole | null
): Promise<UserProfile | null> {
  await dbRun(
    'UPDATE users SET name = ?, phone = ?, bio = ?, avatar_url = ? WHERE id = ?',
    payload.name,
    payload.phone,
    payload.bio,
    payload.avatarUrl,
    userId
  );
  return getUserProfileById(userId, activeRole);
}

export async function deleteSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await hashSessionToken(rawToken);
  await dbRun('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
}

export async function generateUniqueInviteCode(
  prefix = 'HAF',
  tx?: DbExecutor
): Promise<string> {
  const queryGet = tx
    ? <T>(sql: string, ...params: unknown[]) => tx.get<T>(sql, ...params)
    : <T>(sql: string, ...params: unknown[]) => dbGet<T>(sql, ...params);

  for (let i = 0; i < 20; i += 1) {
    const randomPart = crypto.randomBytes(4).toString('hex').toUpperCase();
    const candidate = `${prefix}-${randomPart}`;
    const inInvites = await queryGet(
      'SELECT 1 FROM member_invites WHERE invite_code = ?',
      candidate
    );
    const inFunds = await queryGet('SELECT 1 FROM funds WHERE invite_code = ?', candidate);
    if (!inInvites && !inFunds) return candidate;
  }
  return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

export async function listUserFunds(
  userId: string,
  activeRole: AppRole | null
): Promise<FundSummary[]> {
  if (!activeRole) return [];

  const query =
    activeRole === 'admin'
      ? `SELECT f.id, f.name, f.description, f.contribution_amount, f.period, f.start_date,
                f.max_members, f.admin_id, admin_u.name as admin_name,
                f.current_cycle, f.current_period, f.status, f.created_at,
                my_m.role as my_role,
                (SELECT COUNT(*) FROM memberships mc WHERE mc.fund_id = f.id) as member_count
         FROM memberships my_m
         JOIN funds f ON f.id = my_m.fund_id
         JOIN users admin_u ON admin_u.id = f.admin_id
         WHERE my_m.user_id = ?
           AND my_m.role = 'admin'
           AND f.admin_id = ?
           AND f.deleted_at IS NULL
         ORDER BY f.created_at DESC`
      : `SELECT f.id, f.name, f.description, f.contribution_amount, f.period, f.start_date,
                f.max_members, f.admin_id, admin_u.name as admin_name,
                f.current_cycle, f.current_period, f.status, f.created_at,
                my_m.role as my_role,
                (SELECT COUNT(*) FROM memberships mc WHERE mc.fund_id = f.id) as member_count
         FROM memberships my_m
         JOIN funds f ON f.id = my_m.fund_id
         JOIN users admin_u ON admin_u.id = f.admin_id
         WHERE my_m.user_id = ?
           AND my_m.role = 'member'
           AND f.deleted_at IS NULL
         ORDER BY f.created_at DESC`;

  type FundSummaryRow = {
    id: string;
    name: string;
    description: string;
    contribution_amount: number | string;
    period: FundPeriod;
    start_date: string;
    max_members: number | string;
    admin_id: string;
    admin_name: string;
    current_cycle: number | string;
    current_period: number | string;
    status: 'active' | 'completed';
    created_at: string;
    my_role: 'admin' | 'member';
    member_count: number | string;
  };

  const rows =
    activeRole === 'admin'
      ? await dbAll<FundSummaryRow>(query, userId, userId)
      : await dbAll<FundSummaryRow>(query, userId);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    contributionAmount: Number(r.contribution_amount),
    period: r.period,
    startDate: r.start_date,
    maxMembers: Number(r.max_members),
    adminId: r.admin_id,
    adminName: r.admin_name,
    currentCycle: Number(r.current_cycle),
    currentPeriod: Number(r.current_period),
    status: r.status,
    createdAt: r.created_at,
    myRole: r.my_role,
    memberCount: Number(r.member_count),
  }));
}

export async function createFundWithAdmin(params: {
  fundId: string;
  name: string;
  description: string;
  contributionAmount: number;
  period: FundPeriod;
  startDate: string;
  maxMembers: number;
  adminUserId: string;
  createdAt: string;
}): Promise<
  | { ok: true; fund: FundDetail | null }
  | { ok: false; code: 'LIMIT_REACHED'; quota: UserFundQuota }
> {
  const txResult = await withTransaction(async (tx) => {
    // Acquire write lock on the admin's user row before counting active funds so concurrent requests cannot bypass quota.
    await tx.run('UPDATE users SET max_funds = max_funds WHERE id = ?', params.adminUserId);
    const userRow = await tx.get<{ email: string; max_funds: number | string }>(
      'SELECT email, max_funds FROM users WHERE id = ?',
      params.adminUserId
    );
    const activeCountRow = await tx.get<{ cnt: number | string }>(
      'SELECT COUNT(*) as cnt FROM funds WHERE admin_id = ? AND deleted_at IS NULL',
      params.adminUserId
    );
    const activeCount = Number(activeCountRow?.cnt ?? 0);
    if (!canAdminCreateAnotherFund(activeCount, Number(userRow?.max_funds ?? DEFAULT_FREE_MAX_FUNDS), userRow?.email)) {
      return { ok: false as const };
    }

    const internalFundCode = await generateUniqueInviteCode('FND', tx);
    await tx.run(
      `INSERT INTO funds (id, name, description, contribution_amount, period, start_date, max_members, invite_code, admin_id, current_cycle, current_period, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'active', ?)`,
      params.fundId,
      params.name,
      params.description,
      params.contributionAmount,
      params.period,
      params.startDate,
      params.maxMembers,
      internalFundCode,
      params.adminUserId,
      params.createdAt
    );

    await tx.run(
      'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)',
      `mem-${crypto.randomUUID()}`,
      params.fundId,
      params.adminUserId,
      'admin',
      '',
      params.createdAt
    );

    await tx.run(
      `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
       VALUES (?, ?, ?, 1, 1, ?, 'pending')`,
      `c-${crypto.randomUUID()}`,
      params.fundId,
      params.adminUserId,
      params.contributionAmount
    );
    return { ok: true as const };
  });

  if (!txResult.ok) {
    const quota = await getUserFundQuota(params.adminUserId);
    return { ok: false, code: 'LIMIT_REACHED', quota };
  }

  const fund = await getFundDetailForUser(params.fundId, params.adminUserId, 'admin');
  return { ok: true, fund };
}

export async function getFundDetailForUser(
  fundId: string,
  userId: string,
  activeRole: AppRole | null
): Promise<FundDetail | null> {
  if (!activeRole) return null;

  const summary = await dbGet<{
    id: string;
    name: string;
    description: string;
    contribution_amount: number | string;
    period: FundPeriod;
    start_date: string;
    max_members: number | string;
    admin_id: string;
    admin_name: string;
    current_cycle: number | string;
    current_period: number | string;
    status: 'active' | 'completed';
    created_at: string;
    my_role: 'admin' | 'member';
    member_count: number | string;
  }>(
    `SELECT f.id, f.name, f.description, f.contribution_amount, f.period, f.start_date,
            f.max_members, f.admin_id, admin_u.name as admin_name,
            f.current_cycle, f.current_period, f.status, f.created_at,
            my_m.role as my_role,
            (SELECT COUNT(*) FROM memberships mc WHERE mc.fund_id = f.id) as member_count
     FROM memberships my_m
     JOIN funds f ON f.id = my_m.fund_id
     JOIN users admin_u ON admin_u.id = f.admin_id
     WHERE f.id = ? AND my_m.user_id = ? AND f.deleted_at IS NULL`,
    fundId,
    userId
  );

  if (!summary) return null;

  const allowed = canViewFundInRole({
    fundAdminId: summary.admin_id,
    viewerUserId: userId,
    activeRole,
    membershipRole: summary.my_role,
  });
  if (!allowed) return null;

  const currentCycle = Number(summary.current_cycle);
  const currentPeriod = Number(summary.current_period);

  const drawRows = await dbAll<{
    id: string;
    fund_id: string;
    cycle_number: number | string;
    period_number: number | string;
    winner_user_id: string;
    winner_name: string;
    winner_avatar_url: string;
    pot_amount: number | string;
    eligible_user_ids_json: string;
    nonce_hex: string;
    proof_hash: string;
    drawn_by_user_id: string;
    drawn_by_name: string;
    drawn_at: string;
  }>(
    `SELECT d.id, d.fund_id, d.cycle_number, d.period_number, d.winner_user_id,
            w.name as winner_name, w.avatar_url as winner_avatar_url, d.pot_amount, d.eligible_user_ids_json,
            d.nonce_hex, d.proof_hash, d.drawn_by_user_id, by_u.name as drawn_by_name, d.drawn_at
     FROM draws d
     JOIN users w ON w.id = d.winner_user_id
     JOIN users by_u ON by_u.id = d.drawn_by_user_id
     WHERE d.fund_id = ?
     ORDER BY d.cycle_number DESC, d.period_number DESC`,
    fundId
  );

  const draws: DrawRecord[] = drawRows.map((d) => ({
    id: d.id,
    fundId: d.fund_id,
    cycleNumber: Number(d.cycle_number),
    periodNumber: Number(d.period_number),
    winnerUserId: d.winner_user_id,
    winnerName: d.winner_name,
    winnerAvatarUrl: d.winner_avatar_url ?? '',
    potAmount: Number(d.pot_amount),
    eligibleUserIds: JSON.parse(d.eligible_user_ids_json) as string[],
    nonceHex: d.nonce_hex,
    proofHash: d.proof_hash,
    drawnByUserId: d.drawn_by_user_id,
    drawnByName: d.drawn_by_name,
    drawnAt: d.drawn_at,
  }));

  const currentCycleWinners = new Map<string, number>();
  for (const draw of draws) {
    if (draw.cycleNumber === currentCycle) {
      currentCycleWinners.set(draw.winnerUserId, draw.periodNumber);
    }
  }

  const memberRows = await dbAll<{
    user_id: string;
    name: string;
    email: string;
    phone: string;
    bio: string;
    avatar_url: string;
    role: 'admin' | 'member';
    invite_code: string;
    joined_at: string;
    contrib_status: ContributionStatus | null;
    member_confirmed_at: string | null;
    admin_verified_at: string | null;
  }>(
    `SELECT m.user_id, u.name, u.email, u.phone, u.bio, u.avatar_url, m.role, m.invite_code, m.joined_at,
            c.status as contrib_status, c.member_confirmed_at, c.admin_verified_at
     FROM memberships m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN contributions c
       ON c.fund_id = m.fund_id
      AND c.user_id = m.user_id
      AND c.cycle_number = ?
      AND c.period_number = ?
     WHERE m.fund_id = ?
     ORDER BY CASE WHEN m.role = 'admin' THEN 0 ELSE 1 END, m.joined_at ASC`,
    currentCycle,
    currentPeriod,
    fundId
  );

  const isFundAdmin = activeRole === 'admin' && summary.admin_id === userId;

  const members: FundMemberDetail[] = memberRows.map((m) => {
    const contributionStatus: ContributionStatus = m.contrib_status ?? 'pending';
    const wonPeriod = currentCycleWinners.get(m.user_id) ?? null;
    const hasWonCurrentCycle = wonPeriod !== null;
    return {
      userId: m.user_id,
      name: m.name,
      email: m.email,
      phone: m.phone,
      bio: m.bio ?? '',
      avatarUrl: m.avatar_url ?? '',
      inviteCode: isFundAdmin || m.user_id === userId ? (m.invite_code ?? '') : '',
      role: m.role,
      joinedAt: m.joined_at,
      hasWonCurrentCycle,
      wonInPeriod: wonPeriod,
      contributionStatus,
      memberConfirmedAt: m.member_confirmed_at,
      adminVerifiedAt: m.admin_verified_at,
      displayStatus: deriveMemberDisplayStatus(hasWonCurrentCycle, contributionStatus),
    };
  });

  let invites: MemberInviteRecord[] = [];
  if (isFundAdmin) {
    const inviteRows = await dbAll<{
      id: string;
      fund_id: string;
      invite_code: string;
      target_name: string;
      target_email: string;
      target_phone: string;
      status: 'pending' | 'accepted' | 'revoked';
      accepted_by_user_id: string | null;
      accepted_by_name: string | null;
      created_at: string;
      accepted_at: string | null;
    }>(
      `SELECT i.id, i.fund_id, i.invite_code, i.target_name, i.target_email, i.target_phone,
              i.status, i.accepted_by_user_id, u.name as accepted_by_name, i.created_at, i.accepted_at
       FROM member_invites i
       LEFT JOIN users u ON u.id = i.accepted_by_user_id
       WHERE i.fund_id = ?
       ORDER BY CASE WHEN i.status = 'pending' THEN 0 WHEN i.status = 'accepted' THEN 1 ELSE 2 END, i.created_at DESC`,
      fundId
    );

    invites = inviteRows.map((inv) => ({
      id: inv.id,
      fundId: inv.fund_id,
      inviteCode: inv.invite_code,
      targetName: inv.target_name,
      targetEmail: inv.target_email,
      targetPhone: inv.target_phone,
      status: inv.status,
      acceptedByUserId: inv.accepted_by_user_id,
      acceptedByName: inv.accepted_by_name,
      createdAt: inv.created_at,
      acceptedAt: inv.accepted_at,
    }));
  }

  return {
    id: summary.id,
    name: summary.name,
    description: summary.description,
    contributionAmount: Number(summary.contribution_amount),
    period: summary.period,
    startDate: summary.start_date,
    maxMembers: Number(summary.max_members),
    adminId: summary.admin_id,
    adminName: summary.admin_name,
    currentCycle,
    currentPeriod,
    status: summary.status,
    createdAt: summary.created_at,
    myRole: summary.my_role,
    memberCount: Number(summary.member_count),
    members,
    draws,
    invites,
  };
}

export async function confirmMemberContribution(params: {
  fundId: string;
  userId: string;
  cycleNumber: number;
  periodNumber: number;
  amount: number;
}): Promise<void> {
  const now = new Date().toISOString();
  const existing = await dbGet<{ id: string; status: string }>(
    `SELECT id, status FROM contributions
     WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?`,
    params.fundId,
    params.userId,
    params.cycleNumber,
    params.periodNumber
  );

  if (existing?.status === 'admin_verified') return;

  if (existing) {
    await dbRun(
      `UPDATE contributions
       SET status = 'member_confirmed', member_confirmed_at = ?
       WHERE id = ?`,
      now,
      existing.id
    );
  } else {
    await dbRun(
      `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status, member_confirmed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'member_confirmed', ?)`,
      `c-${crypto.randomUUID()}`,
      params.fundId,
      params.userId,
      params.cycleNumber,
      params.periodNumber,
      params.amount,
      now
    );
  }
}

export async function verifyContributionsForFund(params: {
  fundId: string;
  cycleNumber: number;
  periodNumber: number;
  amount: number;
  targetUserIds: string[];
}): Promise<void> {
  const now = new Date().toISOString();
  await withTransaction(async (tx) => {
    for (const targetUserId of params.targetUserIds) {
      const existing = await tx.get<{ id: string; member_confirmed_at: string | null }>(
        `SELECT id, member_confirmed_at FROM contributions
         WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?`,
        params.fundId,
        targetUserId,
        params.cycleNumber,
        params.periodNumber
      );

      if (existing) {
        await tx.run(
          `UPDATE contributions
           SET status = 'admin_verified',
               member_confirmed_at = COALESCE(member_confirmed_at, ?),
               admin_verified_at = ?
           WHERE id = ?`,
          now,
          now,
          existing.id
        );
      } else {
        await tx.run(
          `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status, member_confirmed_at, admin_verified_at)
           VALUES (?, ?, ?, ?, ?, ?, 'admin_verified', ?, ?)`,
          `c-${crypto.randomUUID()}`,
          params.fundId,
          targetUserId,
          params.cycleNumber,
          params.periodNumber,
          params.amount,
          now,
          now
        );
      }
    }
  });
}

export async function recordDrawForFund(params: {
  drawId: string;
  fundId: string;
  cycleNumber: number;
  periodNumber: number;
  winnerUserId: string;
  potAmount: number;
  eligibleUserIds: string[];
  nonceHex: string;
  proofHash: string;
  drawnByUserId: string;
  drawnAt: string;
  nextCycle: number;
  nextPeriod: number;
  memberUserIds: string[];
  contributionAmount: number;
}): Promise<void> {
  await withTransaction(async (tx) => {
    await tx.run(
      `INSERT INTO draws (id, fund_id, cycle_number, period_number, winner_user_id, pot_amount, eligible_user_ids_json, nonce_hex, proof_hash, drawn_by_user_id, drawn_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params.drawId,
      params.fundId,
      params.cycleNumber,
      params.periodNumber,
      params.winnerUserId,
      params.potAmount,
      JSON.stringify(params.eligibleUserIds),
      params.nonceHex,
      params.proofHash,
      params.drawnByUserId,
      params.drawnAt
    );

    await tx.run(
      'UPDATE funds SET current_cycle = ?, current_period = ? WHERE id = ?',
      params.nextCycle,
      params.nextPeriod,
      params.fundId
    );

    for (const memberUserId of params.memberUserIds) {
      await tx.run(
        `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')
         ON CONFLICT (fund_id, user_id, cycle_number, period_number) DO NOTHING`,
        `c-${crypto.randomUUID()}`,
        params.fundId,
        memberUserId,
        params.nextCycle,
        params.nextPeriod,
        params.contributionAmount
      );
    }
  });
}

export async function createMemberInviteForFund(params: {
  fundId: string;
  adminUserId: string;
  targetName: string;
  targetEmail: string;
  targetPhone: string;
}): Promise<
  | { ok: true; invite: MemberInviteRecord }
  | { ok: false; code: 'NOT_FOUND' | 'FORBIDDEN' | 'CAPACITY_FULL' | 'ALREADY_MEMBER' }
> {
  const { fundId, adminUserId, targetName, targetEmail, targetPhone } = params;
  const cleanEmail = targetEmail.trim().toLowerCase();
  const cleanName = targetName.trim();
  const cleanPhone = targetPhone.trim();

  return withTransaction(async (tx) => {
    const fund = await tx.get<{ id: string; admin_id: string; max_members: number | string }>(
      'SELECT id, admin_id, max_members FROM funds WHERE id = ? AND deleted_at IS NULL',
      fundId
    );

    if (!fund) {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }
    if (fund.admin_id !== adminUserId) {
      return { ok: false as const, code: 'FORBIDDEN' as const };
    }

    if (cleanEmail) {
      const existingMember = await tx.get(
        `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
         WHERE m.fund_id = ? AND LOWER(u.email) = ?`,
        fundId,
        cleanEmail
      );
      if (existingMember) {
        return { ok: false as const, code: 'ALREADY_MEMBER' as const };
      }
    }

    const currentMembersRow = await tx.get<{ c: number | string }>(
      'SELECT COUNT(*) as c FROM memberships WHERE fund_id = ?',
      fundId
    );
    const pendingInvitesRow = await tx.get<{ c: number | string }>(
      "SELECT COUNT(*) as c FROM member_invites WHERE fund_id = ? AND status = 'pending'",
      fundId
    );

    const currentMembers = Number(currentMembersRow?.c ?? 0);
    const pendingInvites = Number(pendingInvitesRow?.c ?? 0);

    if (currentMembers + pendingInvites >= Number(fund.max_members)) {
      return { ok: false as const, code: 'CAPACITY_FULL' as const };
    }

    const inviteId = `inv-${crypto.randomUUID()}`;
    const inviteCode = await generateUniqueInviteCode('HAF', tx);
    const now = new Date().toISOString();

    await tx.run(
      `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      inviteId,
      fundId,
      inviteCode,
      cleanName,
      cleanEmail,
      cleanPhone,
      adminUserId,
      now
    );

    return {
      ok: true as const,
      invite: {
        id: inviteId,
        fundId,
        inviteCode,
        targetName: cleanName,
        targetEmail: cleanEmail,
        targetPhone: cleanPhone,
        status: 'pending' as const,
        acceptedByUserId: null,
        acceptedByName: null,
        createdAt: now,
        acceptedAt: null,
      },
    };
  });
}

export async function revokeMemberInviteForFund(params: {
  fundId: string;
  inviteId: string;
  adminUserId: string;
}): Promise<{ ok: boolean }> {
  const fund = await dbGet<{ admin_id: string }>(
    'SELECT admin_id FROM funds WHERE id = ? AND deleted_at IS NULL',
    params.fundId
  );
  if (!fund || fund.admin_id !== params.adminUserId) return { ok: false };

  const res = await dbRun(
    "UPDATE member_invites SET status = 'revoked' WHERE id = ? AND fund_id = ? AND status = 'pending'",
    params.inviteId,
    params.fundId
  );
  return { ok: res.changes > 0 };
}

export async function redeemMemberInvite(params: {
  rawCode: string;
  userId: string;
  userEmail: string;
}): Promise<
  | { ok: true; fundId: string }
  | {
      ok: false;
      code:
        | 'INVALID_CODE'
        | 'NOT_FOUND'
        | 'EMAIL_MISMATCH'
        | 'ALREADY_MEMBER'
        | 'ADMIN_CANNOT_JOIN'
        | 'CAPACITY_FULL';
    }
> {
  const cleanCode = normalizeInviteCode(params.rawCode);
  if (!cleanCode) return { ok: false, code: 'INVALID_CODE' };

  return withTransaction(async (tx) => {
    const invite = await tx.get<{
      id: string;
      fund_id: string;
      invite_code: string;
      target_email: string;
      status: string;
      admin_id: string;
      max_members: number | string;
      contribution_amount: number | string;
      current_cycle: number | string;
      current_period: number | string;
      deleted_at: string | null;
    }>(
      `SELECT i.id, i.fund_id, i.invite_code, i.target_email, i.status,
              f.admin_id, f.max_members, f.contribution_amount, f.current_cycle, f.current_period, f.deleted_at
       FROM member_invites i
       JOIN funds f ON f.id = i.fund_id
       WHERE UPPER(i.invite_code) = ?`,
      cleanCode
    );

    if (!invite || invite.deleted_at !== null || invite.status !== 'pending') {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }

    if (invite.admin_id === params.userId) {
      return { ok: false as const, code: 'ADMIN_CANNOT_JOIN' as const };
    }

    if (
      invite.target_email &&
      invite.target_email.trim().toLowerCase() !== params.userEmail.trim().toLowerCase()
    ) {
      return { ok: false as const, code: 'EMAIL_MISMATCH' as const };
    }

    const already = await tx.get<{ id: string }>(
      'SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?',
      invite.fund_id,
      params.userId
    );
    if (already) {
      return { ok: false as const, code: 'ALREADY_MEMBER' as const };
    }

    const countRow = await tx.get<{ c: number | string }>(
      'SELECT COUNT(*) as c FROM memberships WHERE fund_id = ?',
      invite.fund_id
    );
    const currentCount = Number(countRow?.c ?? 0);

    if (currentCount >= Number(invite.max_members)) {
      return { ok: false as const, code: 'CAPACITY_FULL' as const };
    }

    const now = new Date().toISOString();
    await tx.run(
      "UPDATE member_invites SET status = 'accepted', accepted_by_user_id = ?, accepted_at = ? WHERE id = ?",
      params.userId,
      now,
      invite.id
    );

    await tx.run(
      'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)',
      `mem-${crypto.randomUUID()}`,
      invite.fund_id,
      params.userId,
      'member',
      invite.invite_code,
      now
    );

    await tx.run(
      `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')
       ON CONFLICT (fund_id, user_id, cycle_number, period_number) DO NOTHING`,
      `c-${crypto.randomUUID()}`,
      invite.fund_id,
      params.userId,
      Number(invite.current_cycle),
      Number(invite.current_period),
      Number(invite.contribution_amount)
    );

    return { ok: true as const, fundId: invite.fund_id };
  });
}

export async function adminAddMemberToFund(params: {
  fundId: string;
  adminUserId: string;
  name: string;
  email: string;
  phone: string;
}): Promise<
  | { ok: true; mode: 'added_directly'; inviteCode: string }
  | { ok: true; mode: 'invite_created'; invite: MemberInviteRecord }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_INPUT' | 'ALREADY_MEMBER' | 'CAPACITY_FULL';
    }
> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();
  const cleanPhone = params.phone.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  return withTransaction(async (tx) => {
    const fund = await tx.get<{
      id: string;
      admin_id: string;
      max_members: number | string;
      contribution_amount: number | string;
      current_cycle: number | string;
      current_period: number | string;
    }>(
      'SELECT id, admin_id, max_members, contribution_amount, current_cycle, current_period FROM funds WHERE id = ? AND deleted_at IS NULL',
      params.fundId
    );

    if (!fund) {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }
    if (fund.admin_id !== params.adminUserId) {
      return { ok: false as const, code: 'FORBIDDEN' as const };
    }

    const existingUser = await tx.get<{
      id: string;
      name: string;
      email: string;
      phone: string;
    }>('SELECT id, name, email, phone FROM users WHERE LOWER(email) = ?', cleanEmail);

    const currentMembersRow = await tx.get<{ c: number | string }>(
      'SELECT COUNT(*) as c FROM memberships WHERE fund_id = ?',
      params.fundId
    );
    const currentMembers = Number(currentMembersRow?.c ?? 0);
    const maxMembers = Number(fund.max_members);

    if (existingUser) {
      const alreadyInFund = await tx.get(
        'SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?',
        params.fundId,
        existingUser.id
      );
      if (alreadyInFund) {
        return { ok: false as const, code: 'ALREADY_MEMBER' as const };
      }
      if (currentMembers >= maxMembers) {
        return { ok: false as const, code: 'CAPACITY_FULL' as const };
      }

      const inviteCode = await generateUniqueInviteCode('HAF', tx);
      const now = new Date().toISOString();

      await tx.run(
        `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, accepted_by_user_id, created_at, accepted_at)
         VALUES (?, ?, ?, ?, ?, ?, 'accepted', ?, ?, ?, ?)`,
        `inv-${crypto.randomUUID()}`,
        params.fundId,
        inviteCode,
        existingUser.name,
        existingUser.email,
        existingUser.phone,
        params.adminUserId,
        existingUser.id,
        now,
        now
      );

      await tx.run(
        'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)',
        `mem-${crypto.randomUUID()}`,
        params.fundId,
        existingUser.id,
        'member',
        inviteCode,
        now
      );

      await tx.run(
        `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')
         ON CONFLICT (fund_id, user_id, cycle_number, period_number) DO NOTHING`,
        `c-${crypto.randomUUID()}`,
        params.fundId,
        existingUser.id,
        Number(fund.current_cycle),
        Number(fund.current_period),
        Number(fund.contribution_amount)
      );

      return { ok: true as const, mode: 'added_directly' as const, inviteCode };
    }

    const pendingRow = await tx.get<{ c: number | string }>(
      "SELECT COUNT(*) as c FROM member_invites WHERE fund_id = ? AND status = 'pending'",
      params.fundId
    );
    const pendingInvites = Number(pendingRow?.c ?? 0);

    if (currentMembers + pendingInvites >= maxMembers) {
      return { ok: false as const, code: 'CAPACITY_FULL' as const };
    }

    const inviteId = `inv-${crypto.randomUUID()}`;
    const inviteCode = await generateUniqueInviteCode('HAF', tx);
    const now = new Date().toISOString();

    await tx.run(
      `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      inviteId,
      params.fundId,
      inviteCode,
      cleanName,
      cleanEmail,
      cleanPhone,
      params.adminUserId,
      now
    );

    return {
      ok: true as const,
      mode: 'invite_created' as const,
      invite: {
        id: inviteId,
        fundId: params.fundId,
        inviteCode,
        targetName: cleanName,
        targetEmail: cleanEmail,
        targetPhone: cleanPhone,
        status: 'pending' as const,
        acceptedByUserId: null,
        acceptedByName: null,
        createdAt: now,
        acceptedAt: null,
      },
    };
  });
}

export async function adminRemoveMemberFromFund(params: {
  fundId: string;
  adminUserId: string;
  memberUserId: string;
}): Promise<
  | { ok: true }
  | { ok: false; code: 'NOT_FOUND' | 'FORBIDDEN' | 'CANNOT_REMOVE_ADMIN' | 'MEMBER_NOT_FOUND' }
> {
  return withTransaction(async (tx) => {
    const fund = await tx.get<{
      id: string;
      admin_id: string;
      current_cycle: number | string;
      current_period: number | string;
    }>(
      'SELECT id, admin_id, current_cycle, current_period FROM funds WHERE id = ? AND deleted_at IS NULL',
      params.fundId
    );

    if (!fund) {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }
    if (fund.admin_id !== params.adminUserId) {
      return { ok: false as const, code: 'FORBIDDEN' as const };
    }
    if (params.memberUserId === fund.admin_id) {
      return { ok: false as const, code: 'CANNOT_REMOVE_ADMIN' as const };
    }

    const mem = await tx.get<{ id: string }>(
      'SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?',
      params.fundId,
      params.memberUserId
    );

    if (!mem) {
      return { ok: false as const, code: 'MEMBER_NOT_FOUND' as const };
    }

    await tx.run('DELETE FROM memberships WHERE id = ?', mem.id);
    await tx.run(
      'DELETE FROM contributions WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?',
      params.fundId,
      params.memberUserId,
      Number(fund.current_cycle),
      Number(fund.current_period)
    );

    return { ok: true as const };
  });
}

export async function adminReplaceMemberInFund(params: {
  fundId: string;
  adminUserId: string;
  oldMemberUserId: string;
  newName: string;
  newEmail: string;
  newPhone: string;
  transferCurrentPayment?: boolean;
}): Promise<
  | { ok: true; mode: 'replaced_directly'; inviteCode: string }
  | { ok: true; mode: 'replaced_with_invite'; invite: MemberInviteRecord }
  | {
      ok: false;
      code:
        | 'NOT_FOUND'
        | 'FORBIDDEN'
        | 'CANNOT_REPLACE_ADMIN'
        | 'MEMBER_NOT_FOUND'
        | 'INVALID_INPUT'
        | 'ALREADY_MEMBER';
    }
> {
  const cleanEmail = params.newEmail.trim().toLowerCase();
  const cleanName = params.newName.trim();
  const cleanPhone = params.newPhone.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  return withTransaction(async (tx) => {
    const fund = await tx.get<{
      id: string;
      admin_id: string;
      contribution_amount: number | string;
      current_cycle: number | string;
      current_period: number | string;
    }>(
      'SELECT id, admin_id, contribution_amount, current_cycle, current_period FROM funds WHERE id = ? AND deleted_at IS NULL',
      params.fundId
    );

    if (!fund) {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }
    if (fund.admin_id !== params.adminUserId) {
      return { ok: false as const, code: 'FORBIDDEN' as const };
    }
    if (params.oldMemberUserId === fund.admin_id) {
      return { ok: false as const, code: 'CANNOT_REPLACE_ADMIN' as const };
    }

    const oldMem = await tx.get<{ id: string }>(
      'SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?',
      params.fundId,
      params.oldMemberUserId
    );
    if (!oldMem) {
      return { ok: false as const, code: 'MEMBER_NOT_FOUND' as const };
    }

    const existingTargetUser = await tx.get<{
      id: string;
      name: string;
      email: string;
      phone: string;
    }>('SELECT id, name, email, phone FROM users WHERE LOWER(email) = ?', cleanEmail);

    if (existingTargetUser) {
      if (existingTargetUser.id === params.oldMemberUserId) {
        return { ok: false as const, code: 'ALREADY_MEMBER' as const };
      }
      const alreadyInFund = await tx.get(
        'SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?',
        params.fundId,
        existingTargetUser.id
      );
      if (alreadyInFund) {
        return { ok: false as const, code: 'ALREADY_MEMBER' as const };
      }
    }

    const currentCycle = Number(fund.current_cycle);
    const currentPeriod = Number(fund.current_period);
    const contributionAmount = Number(fund.contribution_amount);

    const oldContrib = await tx.get<{
      status: ContributionStatus;
      member_confirmed_at: string | null;
      admin_verified_at: string | null;
    }>(
      'SELECT status, member_confirmed_at, admin_verified_at FROM contributions WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?',
      params.fundId,
      params.oldMemberUserId,
      currentCycle,
      currentPeriod
    );

    await tx.run('DELETE FROM memberships WHERE id = ?', oldMem.id);
    await tx.run(
      'DELETE FROM contributions WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?',
      params.fundId,
      params.oldMemberUserId,
      currentCycle,
      currentPeriod
    );

    const now = new Date().toISOString();
    const inviteCode = await generateUniqueInviteCode('HAF', tx);

    if (existingTargetUser) {
      await tx.run(
        `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, accepted_by_user_id, created_at, accepted_at)
         VALUES (?, ?, ?, ?, ?, ?, 'accepted', ?, ?, ?, ?)`,
        `inv-${crypto.randomUUID()}`,
        params.fundId,
        inviteCode,
        existingTargetUser.name,
        existingTargetUser.email,
        existingTargetUser.phone,
        params.adminUserId,
        existingTargetUser.id,
        now,
        now
      );

      await tx.run(
        'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)',
        `mem-${crypto.randomUUID()}`,
        params.fundId,
        existingTargetUser.id,
        'member',
        inviteCode,
        now
      );

      const carryVerified = Boolean(
        params.transferCurrentPayment && oldContrib?.status === 'admin_verified'
      );
      await tx.run(
        `INSERT INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status, member_confirmed_at, admin_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (fund_id, user_id, cycle_number, period_number) DO NOTHING`,
        `c-${crypto.randomUUID()}`,
        params.fundId,
        existingTargetUser.id,
        currentCycle,
        currentPeriod,
        contributionAmount,
        carryVerified ? 'admin_verified' : 'pending',
        carryVerified ? oldContrib?.member_confirmed_at ?? now : null,
        carryVerified ? oldContrib?.admin_verified_at ?? now : null
      );

      return { ok: true as const, mode: 'replaced_directly' as const, inviteCode };
    }

    const inviteId = `inv-${crypto.randomUUID()}`;
    await tx.run(
      `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      inviteId,
      params.fundId,
      inviteCode,
      cleanName,
      cleanEmail,
      cleanPhone,
      params.adminUserId,
      now
    );

    return {
      ok: true as const,
      mode: 'replaced_with_invite' as const,
      invite: {
        id: inviteId,
        fundId: params.fundId,
        inviteCode,
        targetName: cleanName,
        targetEmail: cleanEmail,
        targetPhone: cleanPhone,
        status: 'pending' as const,
        acceptedByUserId: null,
        acceptedByName: null,
        createdAt: now,
        acceptedAt: null,
      },
    };
  });
}

async function getSetting(key: string, tx?: DbExecutor): Promise<string | null> {
  const row = tx
    ? await tx.get<{ value: string }>('SELECT value FROM system_settings WHERE key = ?', key)
    : await dbGet<{ value: string }>('SELECT value FROM system_settings WHERE key = ?', key);
  return row ? row.value : null;
}

export async function getSuperAdminConfigState(): Promise<{
  configuredViaEnv: boolean;
  claimed: boolean;
}> {
  const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  const hash = await getSetting(SETTING_PASSCODE_HASH);
  const salt = await getSetting(SETTING_PASSCODE_SALT);
  return {
    configuredViaEnv: envPasscode.length > 0,
    claimed: Boolean(hash && salt),
  };
}

export async function claimSuperAdminPasscode(
  passcode: string,
  actorLabel: string
): Promise<{ ok: true } | { ok: false; reason: 'ALREADY_CONFIGURED' | 'TOO_SHORT' }> {
  const cleanPasscode = passcode.trim();
  if (cleanPasscode.length < 8) {
    return { ok: false, reason: 'TOO_SHORT' };
  }

  const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) {
    return { ok: false, reason: 'ALREADY_CONFIGURED' };
  }

  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(cleanPasscode);

  return withTransaction(async (tx) => {
    const existingHash = await getSetting(SETTING_PASSCODE_HASH, tx);
    if (existingHash) {
      return { ok: false as const, reason: 'ALREADY_CONFIGURED' as const };
    }

    await tx.run(
      'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)',
      SETTING_PASSCODE_HASH,
      hash,
      now
    );
    await tx.run(
      'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)',
      SETTING_PASSCODE_SALT,
      salt,
      now
    );

    await tx.run(
      `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
       VALUES (?, 'claim_passcode', 'platform', 'Platform Super Admin', ?, 'Initial first-run passcode claim', ?)`,
      `audit-${crypto.randomUUID()}`,
      actorLabel,
      now
    );

    return { ok: true as const };
  });
}

export async function verifySuperAdminPasscode(passcode: string): Promise<boolean> {
  const cleanPasscode = passcode.trim();
  if (!cleanPasscode) return false;

  const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) {
    const a = crypto.createHash('sha256').update(cleanPasscode).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const storedHash = await getSetting(SETTING_PASSCODE_HASH);
  const storedSalt = await getSetting(SETTING_PASSCODE_SALT);
  if (!storedHash || !storedSalt) return false;
  return verifyPassword(cleanPasscode, storedHash, storedSalt);
}

export async function createSuperAdminSession(
  actorLabel: string
): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = await hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();

  await dbRun(
    'INSERT INTO super_admin_sessions (token_hash, actor_label, expires_at, created_at) VALUES (?, ?, ?, ?)',
    tokenHash,
    actorLabel,
    expiresAt,
    now.toISOString()
  );

  return { rawToken, expiresAt };
}

export async function getSuperAdminSession(
  rawToken: string
): Promise<{ actorLabel: string } | null> {
  if (!rawToken) return null;
  const tokenHash = await hashSessionToken(rawToken);
  const row = await dbGet<{ actor_label: string; expires_at: string }>(
    'SELECT actor_label, expires_at FROM super_admin_sessions WHERE token_hash = ?',
    tokenHash
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await dbRun('DELETE FROM super_admin_sessions WHERE token_hash = ?', tokenHash);
    return null;
  }

  return { actorLabel: row.actor_label };
}

export async function deleteSuperAdminSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await hashSessionToken(rawToken);
  await dbRun('DELETE FROM super_admin_sessions WHERE token_hash = ?', tokenHash);
}

export async function getFundSummaryForSuperAdmin(
  fundId: string
): Promise<{ id: string; name: string; deleted_at: string | null } | null> {
  const row = await dbGet<{ id: string; name: string; deleted_at: string | null }>(
    'SELECT id, name, deleted_at FROM funds WHERE id = ?',
    fundId
  );
  return row ?? null;
}

export async function listAllFundsForSuperAdmin(): Promise<AdminFundOverview[]> {
  const rows = await dbAll<{
    id: string;
    name: string;
    description: string;
    contribution_amount: number | string;
    period: FundPeriod;
    start_date: string;
    max_members: number | string;
    invite_code: string;
    admin_id: string;
    admin_name: string;
    admin_email: string;
    current_cycle: number | string;
    current_period: number | string;
    status: 'active' | 'completed';
    created_at: string;
    deleted_at: string | null;
    member_count: number | string;
    draw_count: number | string;
    verified_count: number | string;
  }>(
    `SELECT f.id, f.name, f.description, f.contribution_amount, f.period, f.start_date,
            f.max_members, f.invite_code, f.admin_id, admin_u.name as admin_name,
            admin_u.email as admin_email, f.current_cycle, f.current_period, f.status,
            f.created_at, f.deleted_at,
            (SELECT COUNT(*) FROM memberships mc WHERE mc.fund_id = f.id) as member_count,
            (SELECT COUNT(*) FROM draws dr WHERE dr.fund_id = f.id) as draw_count,
            (SELECT COUNT(*) FROM contributions ct
             WHERE ct.fund_id = f.id
               AND ct.cycle_number = f.current_cycle
               AND ct.period_number = f.current_period
               AND ct.status = 'admin_verified') as verified_count
     FROM funds f
     JOIN users admin_u ON admin_u.id = f.admin_id
     ORDER BY CASE WHEN f.deleted_at IS NULL THEN 0 ELSE 1 END, f.created_at DESC`
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    contributionAmount: Number(r.contribution_amount),
    period: r.period,
    startDate: r.start_date,
    maxMembers: Number(r.max_members),
    inviteCode: r.invite_code,
    adminId: r.admin_id,
    adminName: r.admin_name,
    adminEmail: r.admin_email,
    currentCycle: Number(r.current_cycle),
    currentPeriod: Number(r.current_period),
    status: r.status,
    createdAt: r.created_at,
    deletedAt: r.deleted_at,
    memberCount: Number(r.member_count),
    drawCount: Number(r.draw_count),
    verifiedCount: Number(r.verified_count),
  }));
}

export async function listAdminAuditLogs(limit = 50): Promise<AdminAuditLog[]> {
  const rows = await dbAll<{
    id: string;
    action: AdminAuditLog['action'];
    target_fund_id: string;
    target_fund_name: string;
    actor_label: string;
    reason: string;
    created_at: string;
  }>(
    `SELECT id, action, target_fund_id, target_fund_name, actor_label, reason, created_at
     FROM admin_audit_logs
     ORDER BY created_at DESC
     LIMIT ?`,
    limit
  );

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    targetFundId: r.target_fund_id,
    targetFundName: r.target_fund_name,
    actorLabel: r.actor_label,
    reason: r.reason,
    createdAt: r.created_at,
  }));
}

export async function softDeleteFundById(
  fundId: string,
  actorLabel: string,
  reason: string
): Promise<boolean> {
  const now = new Date().toISOString();
  return withTransaction(async (tx) => {
    const fund = await tx.get<{ id: string; name: string; deleted_at: string | null }>(
      'SELECT id, name, deleted_at FROM funds WHERE id = ?',
      fundId
    );
    if (!fund) return false;

    if (!fund.deleted_at) {
      await tx.run('UPDATE funds SET deleted_at = ? WHERE id = ?', now, fundId);
      await tx.run(
        `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
         VALUES (?, 'soft_delete', ?, ?, ?, ?, ?)`,
        `audit-${crypto.randomUUID()}`,
        fund.id,
        fund.name,
        actorLabel,
        reason.trim(),
        now
      );
    }
    return true;
  });
}

export async function restoreFundById(
  fundId: string,
  actorLabel: string,
  reason: string
): Promise<boolean> {
  const now = new Date().toISOString();
  return withTransaction(async (tx) => {
    const fund = await tx.get<{ id: string; name: string; deleted_at: string | null }>(
      'SELECT id, name, deleted_at FROM funds WHERE id = ?',
      fundId
    );
    if (!fund) return false;

    if (fund.deleted_at) {
      await tx.run('UPDATE funds SET deleted_at = NULL WHERE id = ?', fundId);
      await tx.run(
        `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
         VALUES (?, 'restore', ?, ?, ?, ?, ?)`,
        `audit-${crypto.randomUUID()}`,
        fund.id,
        fund.name,
        actorLabel,
        reason.trim(),
        now
      );
    }
    return true;
  });
}

export async function hardDeleteFundById(
  fundId: string,
  actorLabel: string,
  reason: string
): Promise<boolean> {
  const now = new Date().toISOString();
  return withTransaction(async (tx) => {
    const fund = await tx.get<{ id: string; name: string }>(
      'SELECT id, name FROM funds WHERE id = ?',
      fundId
    );
    if (!fund) return false;

    await tx.run('DELETE FROM funds WHERE id = ?', fundId);
    await tx.run(
      `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
       VALUES (?, 'hard_delete', ?, ?, ?, ?, ?)`,
      `audit-${crypto.randomUUID()}`,
      fund.id,
      fund.name,
      actorLabel,
      reason.trim(),
      now
    );
    return true;
  });
}

export async function deleteFundByOwner(params: {
  fundId: string;
  adminUserId: string;
  actorLabel: string;
}): Promise<
  | { ok: true; fundName: string }
  | { ok: false; code: 'NOT_FOUND' | 'FORBIDDEN'; fundName?: string }
> {
  const now = new Date().toISOString();
  return withTransaction(async (tx) => {
    const fund = await tx.get<{
      id: string;
      name: string;
      admin_id: string;
      deleted_at: string | null;
    }>('SELECT id, name, admin_id, deleted_at FROM funds WHERE id = ?', params.fundId);

    if (!fund || fund.deleted_at !== null) {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }

    if (fund.admin_id !== params.adminUserId) {
      return { ok: false as const, code: 'FORBIDDEN' as const };
    }

    await tx.run('DELETE FROM funds WHERE id = ?', params.fundId);
    await tx.run(
      `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
       VALUES (?, 'hard_delete', ?, ?, ?, ?, ?)`,
      `audit-${crypto.randomUUID()}`,
      fund.id,
      fund.name,
      params.actorLabel,
      'Deleted by fund admin',
      now
    );

    return { ok: true as const, fundName: fund.name };
  });
}

export async function getFundParticipantUserIds(fundId: string): Promise<string[]> {
  if (!fundId) return [];
  const fundRow = await dbGet<{ admin_id: string }>(
    'SELECT admin_id FROM funds WHERE id = ? AND deleted_at IS NULL',
    fundId
  );
  const memberRows = await dbAll<{ user_id: string }>(
    'SELECT user_id FROM memberships WHERE fund_id = ?',
    fundId
  );
  const set = new Set<string>();
  if (fundRow?.admin_id) set.add(fundRow.admin_id);
  for (const row of memberRows) {
    if (row.user_id) set.add(row.user_id);
  }
  return Array.from(set);
}

export async function getCoParticipantUserIdsForUser(userId: string): Promise<string[]> {
  if (!userId) return [];
  const rows = await dbAll<{ participant_id: string }>(
    `SELECT DISTINCT m2.user_id AS participant_id
     FROM memberships m1
     JOIN memberships m2 ON m2.fund_id = m1.fund_id
     JOIN funds f ON f.id = m1.fund_id
     WHERE m1.user_id = ? AND f.deleted_at IS NULL
     UNION
     SELECT DISTINCT f.admin_id AS participant_id
     FROM memberships m1
     JOIN funds f ON f.id = m1.fund_id
     WHERE m1.user_id = ? AND f.deleted_at IS NULL`,
    userId,
    userId
  );
  const set = new Set<string>([userId]);
  for (const row of rows) {
    if (row.participant_id) set.add(row.participant_id);
  }
  return Array.from(set);
}

export async function insertRealtimeEvent(params: {
  eventId: string;
  type: RealtimeEventType;
  fundId: string;
  kind: RealtimeEventKind;
  drawId?: string;
  targetUserIds: string[];
  actorUserId?: string;
  createdAt: string;
}): Promise<number> {
  const uniqueTargets = Array.from(new Set(params.targetUserIds.filter(Boolean)));
  await dbRun(
    `INSERT INTO realtime_events
     (event_id, event_type, fund_id, kind, draw_id, target_user_ids_json, actor_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params.eventId,
    params.type,
    params.fundId,
    params.kind,
    params.drawId ?? null,
    JSON.stringify(uniqueTargets),
    params.actorUserId ?? null,
    params.createdAt
  );

  const row = await dbGet<{ seq: number | string }>(
    'SELECT seq FROM realtime_events WHERE event_id = ?',
    params.eventId
  );

  // Prune events older than 10 minutes to keep the event table compact
  const cutoffIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await dbRun('DELETE FROM realtime_events WHERE created_at < ?', cutoffIso).catch(() => {});

  return Number(row?.seq ?? 0);
}

export async function getLatestRealtimeSeq(): Promise<number> {
  const row = await dbGet<{ max_seq: number | string | null }>(
    'SELECT COALESCE(MAX(seq), 0) AS max_seq FROM realtime_events'
  );
  return Number(row?.max_seq ?? 0);
}

export async function listRealtimeEventsSince(
  sinceSeq: number,
  userId: string
): Promise<{ latestSeq: number; events: RealtimeEventMessage[] }> {
  const safeSince = Number.isFinite(sinceSeq) && sinceSeq >= 0 ? Math.floor(sinceSeq) : 0;
  const rows = await dbAll<{
    seq: number | string;
    event_id: string;
    event_type: string;
    fund_id: string;
    kind: string;
    draw_id: string | null;
    target_user_ids_json: string;
    actor_user_id: string | null;
    created_at: string;
  }>(
    `SELECT seq, event_id, event_type, fund_id, kind, draw_id, target_user_ids_json, actor_user_id, created_at
     FROM realtime_events
     WHERE seq > ?
     ORDER BY seq ASC
     LIMIT 100`,
    safeSince
  );

  const latestSeq =
    rows.length > 0 ? Number(rows[rows.length - 1].seq) : await getLatestRealtimeSeq();

  const events: RealtimeEventMessage[] = [];
  for (const row of rows) {
    let targets: string[] = [];
    try {
      const parsed = JSON.parse(row.target_user_ids_json);
      if (Array.isArray(parsed)) targets = parsed.map(String);
    } catch {
      targets = [];
    }
    if (!targets.includes(userId)) continue;

    events.push({
      seq: Number(row.seq),
      eventId: row.event_id,
      type: row.event_type as RealtimeEventType,
      fundId: row.fund_id,
      kind: row.kind as RealtimeEventKind,
      drawId: row.draw_id ?? undefined,
      actorUserId: row.actor_user_id ?? undefined,
      timestamp: row.created_at,
    });
  }

  return { latestSeq, events };
}

type LimitRequestJoinedRow = {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  current_active_funds: number | string;
  current_max_funds: number | string;
  requested_limit: number | string;
  reason: string;
  status: FundLimitRequestStatus;
  approved_limit: number | string | null;
  review_note: string;
  reviewed_by_label: string;
  created_at: string;
  reviewed_at: string | null;
};

function mapFundLimitRequestRow(r: LimitRequestJoinedRow): FundLimitRequestRecord {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    userEmail: r.user_email,
    currentActiveFunds: Number(r.current_active_funds ?? 0),
    currentMaxFunds: Math.max(DEFAULT_FREE_MAX_FUNDS, Number(r.current_max_funds ?? DEFAULT_FREE_MAX_FUNDS)),
    requestedLimit: Number(r.requested_limit),
    reason: r.reason,
    status: r.status,
    approvedLimit: r.approved_limit !== null && r.approved_limit !== undefined ? Number(r.approved_limit) : null,
    reviewNote: r.review_note ?? '',
    reviewedByLabel: r.reviewed_by_label ?? '',
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at ?? null,
  };
}

export async function getUserFundQuota(userId: string): Promise<UserFundQuota> {
  const userRow = await dbGet<{ email: string; max_funds: number | string }>(
    'SELECT email, max_funds FROM users WHERE id = ?',
    userId
  );
  const countRow = await dbGet<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM funds WHERE admin_id = ? AND deleted_at IS NULL',
    userId
  );
  const latestRow = await dbGet<LimitRequestJoinedRow>(
    `SELECT r.id, r.user_id, u.name as user_name, u.email as user_email,
            (SELECT COUNT(*) FROM funds f WHERE f.admin_id = r.user_id AND f.deleted_at IS NULL) as current_active_funds,
            u.max_funds as current_max_funds,
            r.requested_limit, r.reason, r.status, r.approved_limit, r.review_note,
            r.reviewed_by_label, r.created_at, r.reviewed_at
     FROM fund_limit_requests r
     JOIN users u ON u.id = r.user_id
     WHERE r.user_id = ?
     ORDER BY r.created_at DESC
     LIMIT 1`,
    userId
  );

  const activeAdminFunds = Number(countRow?.cnt ?? 0);
  const { isUnlimited, maxFunds } = computeEffectiveFundLimit(
    Number(userRow?.max_funds ?? DEFAULT_FREE_MAX_FUNDS),
    userRow?.email
  );
  const canCreateMore = canAdminCreateAnotherFund(
    activeAdminFunds,
    Number(userRow?.max_funds ?? DEFAULT_FREE_MAX_FUNDS),
    userRow?.email
  );

  return {
    activeAdminFunds,
    maxFunds,
    isUnlimited,
    canCreateMore,
    latestRequest: latestRow ? mapFundLimitRequestRow(latestRow) : null,
  };
}

export async function createFundLimitRequest(params: {
  userId: string;
  requestedLimit: number;
  reason: string;
}): Promise<
  | { ok: true; quota: UserFundQuota }
  | { ok: false; code: 'ALREADY_PENDING' | 'UNLIMITED' | 'LIMIT_NOT_HIGHER'; quota: UserFundQuota }
> {
  const now = new Date().toISOString();
  const txResult = await withTransaction(async (tx) => {
    await tx.run('UPDATE users SET max_funds = max_funds WHERE id = ?', params.userId);
    const userRow = await tx.get<{ email: string; max_funds: number | string }>(
      'SELECT email, max_funds FROM users WHERE id = ?',
      params.userId
    );
    if (!userRow) {
      return { ok: false as const, code: 'UNLIMITED' as const };
    }
    if (isSuperAdminEmail(userRow.email)) {
      return { ok: false as const, code: 'UNLIMITED' as const };
    }

    const { maxFunds } = computeEffectiveFundLimit(Number(userRow.max_funds), userRow.email);
    if (params.requestedLimit <= maxFunds) {
      return { ok: false as const, code: 'LIMIT_NOT_HIGHER' as const };
    }

    const pendingRow = await tx.get<{ id: string }>(
      "SELECT id FROM fund_limit_requests WHERE user_id = ? AND status = 'pending' LIMIT 1",
      params.userId
    );
    if (pendingRow) {
      return { ok: false as const, code: 'ALREADY_PENDING' as const };
    }

    await tx.run(
      `INSERT INTO fund_limit_requests
       (id, user_id, requested_limit, reason, status, approved_limit, review_note, reviewed_by_label, created_at, reviewed_at)
       VALUES (?, ?, ?, ?, 'pending', NULL, '', '', ?, NULL)`,
      `flr-${crypto.randomUUID()}`,
      params.userId,
      params.requestedLimit,
      params.reason,
      now
    );

    return { ok: true as const };
  });

  const quota = await getUserFundQuota(params.userId);
  if (!txResult.ok) {
    return { ok: false, code: txResult.code, quota };
  }
  return { ok: true, quota };
}

export async function listFundLimitRequestsForSuperAdmin(): Promise<FundLimitRequestRecord[]> {
  const rows = await dbAll<LimitRequestJoinedRow>(
    `SELECT r.id, r.user_id, u.name as user_name, u.email as user_email,
            (SELECT COUNT(*) FROM funds f WHERE f.admin_id = r.user_id AND f.deleted_at IS NULL) as current_active_funds,
            u.max_funds as current_max_funds,
            r.requested_limit, r.reason, r.status, r.approved_limit, r.review_note,
            r.reviewed_by_label, r.created_at, r.reviewed_at
     FROM fund_limit_requests r
     JOIN users u ON u.id = r.user_id
     ORDER BY CASE WHEN r.status = 'pending' THEN 0 WHEN r.status = 'rejected' THEN 1 ELSE 2 END, r.created_at DESC`
  );
  return rows.map(mapFundLimitRequestRow);
}

export async function decideFundLimitRequest(params: {
  requestId: string;
  decision: 'approve' | 'reject';
  approvedLimit?: number;
  reviewNote: string;
  actorLabel: string;
}): Promise<
  | {
      ok: true;
      targetUserId: string;
      requests: FundLimitRequestRecord[];
      auditLogs: AdminAuditLog[];
    }
  | { ok: false; code: 'NOT_FOUND' | 'ALREADY_DECIDED' | 'INVALID_LIMIT' }
> {
  const now = new Date().toISOString();
  const txResult = await withTransaction(async (tx) => {
    const reqRow = await tx.get<{
      id: string;
      user_id: string;
      requested_limit: number | string;
      reason: string;
      status: FundLimitRequestStatus;
      user_name: string;
      user_email: string;
      max_funds: number | string;
    }>(
      `SELECT r.id, r.user_id, r.requested_limit, r.reason, r.status, u.name as user_name, u.email as user_email, u.max_funds
       FROM fund_limit_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = ?`,
      params.requestId
    );

    if (!reqRow) {
      return { ok: false as const, code: 'NOT_FOUND' as const };
    }
    if (reqRow.status !== 'pending') {
      return { ok: false as const, code: 'ALREADY_DECIDED' as const };
    }

    const cleanNote = params.reviewNote.trim().slice(0, 300);

    if (params.decision === 'approve') {
      const requested = Number(reqRow.requested_limit);
      const nextLimit =
        params.approvedLimit !== undefined ? Number(params.approvedLimit) : requested;
      if (!Number.isInteger(nextLimit) || nextLimit < 2 || nextLimit > 100) {
        return { ok: false as const, code: 'INVALID_LIMIT' as const };
      }

      const finalMaxFunds = Math.max(Number(reqRow.max_funds ?? 1), nextLimit);
      await tx.run('UPDATE users SET max_funds = ? WHERE id = ?', finalMaxFunds, reqRow.user_id);
      await tx.run(
        `UPDATE fund_limit_requests
         SET status = 'approved', approved_limit = ?, review_note = ?, reviewed_by_label = ?, reviewed_at = ?
         WHERE id = ?`,
        finalMaxFunds,
        cleanNote,
        params.actorLabel,
        now,
        reqRow.id
      );

      await tx.run(
        `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
         VALUES (?, 'approve_limit_request', ?, ?, ?, ?, ?)`,
        `audit-${crypto.randomUUID()}`,
        reqRow.user_id,
        `${reqRow.user_name} (${reqRow.user_email}) · ${finalMaxFunds}`,
        params.actorLabel,
        cleanNote || reqRow.reason.slice(0, 180),
        now
      );
    } else {
      await tx.run(
        `UPDATE fund_limit_requests
         SET status = 'rejected', approved_limit = NULL, review_note = ?, reviewed_by_label = ?, reviewed_at = ?
         WHERE id = ?`,
        cleanNote,
        params.actorLabel,
        now,
        reqRow.id
      );

      await tx.run(
        `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
         VALUES (?, 'reject_limit_request', ?, ?, ?, ?, ?)`,
        `audit-${crypto.randomUUID()}`,
        reqRow.user_id,
        `${reqRow.user_name} (${reqRow.user_email}) · ${reqRow.requested_limit}`,
        params.actorLabel,
        cleanNote || reqRow.reason.slice(0, 180),
        now
      );
    }

    return { ok: true as const, targetUserId: reqRow.user_id };
  });

  if (!txResult.ok) {
    return txResult;
  }

  return {
    ok: true,
    targetUserId: txResult.targetUserId,
    requests: await listFundLimitRequestsForSuperAdmin(),
    auditLogs: await listAdminAuditLogs(50),
  };
}
