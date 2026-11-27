import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  canViewFundInRole,
  deriveMemberDisplayStatus,
  isValidAppRole,
  normalizeInviteCode,
} from '../src/shared/roscaRules.ts';
import { resolveThemePreset } from '../src/shared/themes.ts';
import type {
  AdminAuditLog,
  AdminFundOverview,
  AppRole,
  ContributionStatus,
  DrawRecord,
  FundDetail,
  FundMemberDetail,
  FundPeriod,
  FundSummary,
  MemberInviteRecord,
  ThemePresetId,
  UserProfile,
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'hamafza.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    theme TEXT NOT NULL DEFAULT 'forest',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    active_role TEXT DEFAULT NULL CHECK (active_role IN ('admin', 'member')),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS funds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    contribution_amount INTEGER NOT NULL,
    period TEXT NOT NULL CHECK (period IN ('monthly', 'weekly')),
    start_date TEXT NOT NULL,
    max_members INTEGER NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    admin_id TEXT NOT NULL,
    current_cycle INTEGER NOT NULL DEFAULT 1,
    current_period INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    created_at TEXT NOT NULL,
    FOREIGN KEY (admin_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS memberships (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    invite_code TEXT NOT NULL DEFAULT '',
    joined_at TEXT NOT NULL,
    UNIQUE(fund_id, user_id),
    FOREIGN KEY (fund_id) REFERENCES funds(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS member_invites (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    target_name TEXT NOT NULL DEFAULT '',
    target_email TEXT NOT NULL DEFAULT '',
    target_phone TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
    created_by_user_id TEXT NOT NULL,
    accepted_by_user_id TEXT DEFAULT NULL,
    created_at TEXT NOT NULL,
    accepted_at TEXT DEFAULT NULL,
    FOREIGN KEY (fund_id) REFERENCES funds(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by_user_id) REFERENCES users(id),
    FOREIGN KEY (accepted_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS contributions (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    cycle_number INTEGER NOT NULL,
    period_number INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'member_confirmed', 'admin_verified')),
    member_confirmed_at TEXT,
    admin_verified_at TEXT,
    UNIQUE(fund_id, user_id, cycle_number, period_number),
    FOREIGN KEY (fund_id) REFERENCES funds(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS draws (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL,
    cycle_number INTEGER NOT NULL,
    period_number INTEGER NOT NULL,
    winner_user_id TEXT NOT NULL,
    pot_amount INTEGER NOT NULL,
    eligible_user_ids_json TEXT NOT NULL,
    nonce_hex TEXT NOT NULL,
    proof_hash TEXT NOT NULL,
    drawn_by_user_id TEXT NOT NULL,
    drawn_at TEXT NOT NULL,
    FOREIGN KEY (fund_id) REFERENCES funds(id) ON DELETE CASCADE,
    FOREIGN KEY (winner_user_id) REFERENCES users(id),
    FOREIGN KEY (drawn_by_user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS super_admin_sessions (
    token_hash TEXT PRIMARY KEY,
    actor_label TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    target_fund_id TEXT NOT NULL,
    target_fund_name TEXT NOT NULL,
    actor_label TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

// Schema migrations for existing SQLite databases
const fundColumns = db.prepare('PRAGMA table_info(funds)').all() as Array<{ name: string }>;
if (!fundColumns.some((c) => c.name === 'deleted_at')) {
  db.exec('ALTER TABLE funds ADD COLUMN deleted_at TEXT DEFAULT NULL');
}

const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColumns.some((c) => c.name === 'theme')) {
  db.exec("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'forest'");
}
if (!userColumns.some((c) => c.name === 'bio')) {
  db.exec("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
}
if (!userColumns.some((c) => c.name === 'avatar_url')) {
  db.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''");
}

const sessionColumns = db.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>;
if (!sessionColumns.some((c) => c.name === 'active_role')) {
  db.exec(
    "ALTER TABLE sessions ADD COLUMN active_role TEXT DEFAULT NULL CHECK (active_role IN ('admin', 'member'))"
  );
}

const membershipColumns = db
  .prepare('PRAGMA table_info(memberships)')
  .all() as Array<{ name: string }>;
if (!membershipColumns.some((c) => c.name === 'invite_code')) {
  db.exec("ALTER TABLE memberships ADD COLUMN invite_code TEXT NOT NULL DEFAULT ''");
}

// Purge any legacy seeded sample records so no sample data remains in the app
function purgeLegacySampleData(): void {
  const sampleFundIds = ['fund-bahar', 'fund-tech'];
  const sampleUserIds = [
    'user-sara',
    'user-reza',
    'user-maryam',
    'user-amir',
    'user-niloofar',
    'user-ali',
  ];

  const hasLegacySample = db
    .prepare(
      `SELECT 1 FROM users WHERE is_demo = 1 OR id IN (${sampleUserIds.map(() => '?').join(',')}) LIMIT 1`
    )
    .get(...sampleUserIds);
  const hasLegacyFund = db
    .prepare(`SELECT 1 FROM funds WHERE id IN (${sampleFundIds.map(() => '?').join(',')}) LIMIT 1`)
    .get(...sampleFundIds);

  if (!hasLegacySample && !hasLegacyFund) return;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`DELETE FROM funds WHERE id IN (${sampleFundIds.map(() => '?').join(',')})`).run(
      ...sampleFundIds
    );
    db.prepare(
      `DELETE FROM draws WHERE winner_user_id IN (${sampleUserIds.map(() => '?').join(',')}) OR drawn_by_user_id IN (${sampleUserIds.map(() => '?').join(',')})`
    ).run(...sampleUserIds, ...sampleUserIds);
    db.prepare(
      `DELETE FROM funds WHERE admin_id IN (${sampleUserIds.map(() => '?').join(',')})`
    ).run(...sampleUserIds);
    db.prepare(
      `DELETE FROM users WHERE is_demo = 1 OR id IN (${sampleUserIds.map(() => '?').join(',')})`
    ).run(...sampleUserIds);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

purgeLegacySampleData();

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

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

export function hashSessionToken(rawToken: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(rawToken).digest('hex');
}

export function createUserSession(userId: string): { rawToken: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, active_role, expires_at, created_at) VALUES (?, ?, NULL, ?, ?)'
  ).run(tokenHash, userId, expiresAt, now.toISOString());

  return { rawToken, expiresAt };
}

export function getUserBySessionToken(rawToken: string): UserProfile | null {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.bio, u.avatar_url, u.theme, s.active_role, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: string;
        name: string;
        email: string;
        phone: string;
        bio: string;
        avatar_url: string;
        theme: string;
        active_role: string | null;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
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

export function setSessionActiveRole(rawToken: string, role: AppRole): UserProfile | null {
  if (!rawToken || !isValidAppRole(role)) return null;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('UPDATE sessions SET active_role = ? WHERE token_hash = ?').run(role, tokenHash);
  return getUserBySessionToken(rawToken);
}

function getUserProfileById(
  userId: string,
  activeRole: AppRole | null = null
): UserProfile | null {
  const row = db
    .prepare('SELECT id, name, email, phone, bio, avatar_url, theme FROM users WHERE id = ?')
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        phone: string;
        bio: string;
        avatar_url: string;
        theme: string;
      }
    | undefined;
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

export function updateUserTheme(
  userId: string,
  theme: ThemePresetId,
  activeRole: AppRole | null
): UserProfile | null {
  const safeTheme = resolveThemePreset(theme);
  db.prepare('UPDATE users SET theme = ? WHERE id = ?').run(safeTheme, userId);
  return getUserProfileById(userId, activeRole);
}

export function updateUserProfile(
  userId: string,
  payload: { name: string; phone: string; bio: string; avatarUrl: string },
  activeRole: AppRole | null
): UserProfile | null {
  db.prepare('UPDATE users SET name = ?, phone = ?, bio = ?, avatar_url = ? WHERE id = ?').run(
    payload.name,
    payload.phone,
    payload.bio,
    payload.avatarUrl,
    userId
  );
  return getUserProfileById(userId, activeRole);
}

export function deleteSession(rawToken: string): void {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function generateUniqueInviteCode(prefix = 'HAF'): string {
  for (let i = 0; i < 20; i += 1) {
    const randomPart = crypto.randomBytes(4).toString('hex').toUpperCase();
    const candidate = `${prefix}-${randomPart}`;
    const inInvites = db
      .prepare('SELECT 1 FROM member_invites WHERE invite_code = ?')
      .get(candidate);
    const inFunds = db.prepare('SELECT 1 FROM funds WHERE invite_code = ?').get(candidate);
    if (!inInvites && !inFunds) return candidate;
  }
  return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

export function listUserFunds(userId: string, activeRole: AppRole | null): FundSummary[] {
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

  const rows = (
    activeRole === 'admin' ? db.prepare(query).all(userId, userId) : db.prepare(query).all(userId)
  ) as Array<{
    id: string;
    name: string;
    description: string;
    contribution_amount: number;
    period: FundPeriod;
    start_date: string;
    max_members: number;
    admin_id: string;
    admin_name: string;
    current_cycle: number;
    current_period: number;
    status: 'active' | 'completed';
    created_at: string;
    my_role: 'admin' | 'member';
    member_count: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    contributionAmount: r.contribution_amount,
    period: r.period,
    startDate: r.start_date,
    maxMembers: r.max_members,
    adminId: r.admin_id,
    adminName: r.admin_name,
    currentCycle: r.current_cycle,
    currentPeriod: r.current_period,
    status: r.status,
    createdAt: r.created_at,
    myRole: r.my_role,
    memberCount: r.member_count,
  }));
}

export function getFundDetailForUser(
  fundId: string,
  userId: string,
  activeRole: AppRole | null
): FundDetail | null {
  if (!activeRole) return null;

  const summary = db
    .prepare(
      `SELECT f.id, f.name, f.description, f.contribution_amount, f.period, f.start_date,
              f.max_members, f.admin_id, admin_u.name as admin_name,
              f.current_cycle, f.current_period, f.status, f.created_at,
              my_m.role as my_role,
              (SELECT COUNT(*) FROM memberships mc WHERE mc.fund_id = f.id) as member_count
       FROM memberships my_m
       JOIN funds f ON f.id = my_m.fund_id
       JOIN users admin_u ON admin_u.id = f.admin_id
       WHERE f.id = ? AND my_m.user_id = ? AND f.deleted_at IS NULL`
    )
    .get(fundId, userId) as
    | {
        id: string;
        name: string;
        description: string;
        contribution_amount: number;
        period: FundPeriod;
        start_date: string;
        max_members: number;
        admin_id: string;
        admin_name: string;
        current_cycle: number;
        current_period: number;
        status: 'active' | 'completed';
        created_at: string;
        my_role: 'admin' | 'member';
        member_count: number;
      }
    | undefined;

  if (!summary) return null;

  const allowed = canViewFundInRole({
    fundAdminId: summary.admin_id,
    viewerUserId: userId,
    activeRole,
    membershipRole: summary.my_role,
  });
  if (!allowed) return null;

  const drawRows = db
    .prepare(
      `SELECT d.id, d.fund_id, d.cycle_number, d.period_number, d.winner_user_id,
              w.name as winner_name, w.avatar_url as winner_avatar_url, d.pot_amount, d.eligible_user_ids_json,
              d.nonce_hex, d.proof_hash, d.drawn_by_user_id, by_u.name as drawn_by_name, d.drawn_at
       FROM draws d
       JOIN users w ON w.id = d.winner_user_id
       JOIN users by_u ON by_u.id = d.drawn_by_user_id
       WHERE d.fund_id = ?
       ORDER BY d.cycle_number DESC, d.period_number DESC`
    )
    .all(fundId) as Array<{
    id: string;
    fund_id: string;
    cycle_number: number;
    period_number: number;
    winner_user_id: string;
    winner_name: string;
    winner_avatar_url: string;
    pot_amount: number;
    eligible_user_ids_json: string;
    nonce_hex: string;
    proof_hash: string;
    drawn_by_user_id: string;
    drawn_by_name: string;
    drawn_at: string;
  }>;

  const draws: DrawRecord[] = drawRows.map((d) => ({
    id: d.id,
    fundId: d.fund_id,
    cycleNumber: d.cycle_number,
    periodNumber: d.period_number,
    winnerUserId: d.winner_user_id,
    winnerName: d.winner_name,
    winnerAvatarUrl: d.winner_avatar_url ?? '',
    potAmount: d.pot_amount,
    eligibleUserIds: JSON.parse(d.eligible_user_ids_json) as string[],
    nonceHex: d.nonce_hex,
    proofHash: d.proof_hash,
    drawnByUserId: d.drawn_by_user_id,
    drawnByName: d.drawn_by_name,
    drawnAt: d.drawn_at,
  }));

  const currentCycleWinners = new Map<string, number>();
  for (const draw of draws) {
    if (draw.cycleNumber === summary.current_cycle) {
      currentCycleWinners.set(draw.winnerUserId, draw.periodNumber);
    }
  }

  const memberRows = db
    .prepare(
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
       ORDER BY CASE WHEN m.role = 'admin' THEN 0 ELSE 1 END, m.joined_at ASC`
    )
    .all(summary.current_cycle, summary.current_period, fundId) as Array<{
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
  }>;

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
    const inviteRows = db
      .prepare(
        `SELECT i.id, i.fund_id, i.invite_code, i.target_name, i.target_email, i.target_phone,
                i.status, i.accepted_by_user_id, u.name as accepted_by_name, i.created_at, i.accepted_at
         FROM member_invites i
         LEFT JOIN users u ON u.id = i.accepted_by_user_id
         WHERE i.fund_id = ?
         ORDER BY CASE WHEN i.status = 'pending' THEN 0 WHEN i.status = 'accepted' THEN 1 ELSE 2 END, i.created_at DESC`
      )
      .all(fundId) as Array<{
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
    }>;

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
    contributionAmount: summary.contribution_amount,
    period: summary.period,
    startDate: summary.start_date,
    maxMembers: summary.max_members,
    adminId: summary.admin_id,
    adminName: summary.admin_name,
    currentCycle: summary.current_cycle,
    currentPeriod: summary.current_period,
    status: summary.status,
    createdAt: summary.created_at,
    myRole: summary.my_role,
    memberCount: summary.member_count,
    members,
    draws,
    invites,
  };
}

export function createMemberInviteForFund(params: {
  fundId: string;
  adminUserId: string;
  targetName: string;
  targetEmail: string;
  targetPhone: string;
}):
  | { ok: true; invite: MemberInviteRecord }
  | { ok: false; code: 'NOT_FOUND' | 'FORBIDDEN' | 'CAPACITY_FULL' | 'ALREADY_MEMBER' } {
  const { fundId, adminUserId, targetName, targetEmail, targetPhone } = params;
  const cleanEmail = targetEmail.trim().toLowerCase();
  const cleanName = targetName.trim();
  const cleanPhone = targetPhone.trim();

  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare('SELECT id, admin_id, max_members FROM funds WHERE id = ? AND deleted_at IS NULL')
      .get(fundId) as { id: string; admin_id: string; max_members: number } | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND' };
    }
    if (fund.admin_id !== adminUserId) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'FORBIDDEN' };
    }

    if (cleanEmail) {
      const existingMember = db
        .prepare(
          `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
           WHERE m.fund_id = ? AND LOWER(u.email) = ?`
        )
        .get(fundId, cleanEmail);
      if (existingMember) {
        db.exec('ROLLBACK');
        return { ok: false, code: 'ALREADY_MEMBER' };
      }
    }

    const currentMembers = (
      db.prepare('SELECT COUNT(*) as c FROM memberships WHERE fund_id = ?').get(fundId) as {
        c: number;
      }
    ).c;
    const pendingInvites = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM member_invites WHERE fund_id = ? AND status = 'pending'"
        )
        .get(fundId) as { c: number }
    ).c;

    if (currentMembers + pendingInvites >= fund.max_members) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'CAPACITY_FULL' };
    }

    const inviteId = `inv-${crypto.randomUUID()}`;
    const inviteCode = generateUniqueInviteCode('HAF');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(inviteId, fundId, inviteCode, cleanName, cleanEmail, cleanPhone, adminUserId, now);

    db.exec('COMMIT');

    return {
      ok: true,
      invite: {
        id: inviteId,
        fundId,
        inviteCode,
        targetName: cleanName,
        targetEmail: cleanEmail,
        targetPhone: cleanPhone,
        status: 'pending',
        acceptedByUserId: null,
        acceptedByName: null,
        createdAt: now,
        acceptedAt: null,
      },
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function revokeMemberInviteForFund(params: {
  fundId: string;
  inviteId: string;
  adminUserId: string;
}): { ok: boolean } {
  const fund = db
    .prepare('SELECT admin_id FROM funds WHERE id = ? AND deleted_at IS NULL')
    .get(params.fundId) as { admin_id: string } | undefined;
  if (!fund || fund.admin_id !== params.adminUserId) return { ok: false };

  const res = db
    .prepare(
      "UPDATE member_invites SET status = 'revoked' WHERE id = ? AND fund_id = ? AND status = 'pending'"
    )
    .run(params.inviteId, params.fundId);
  return { ok: res.changes > 0 };
}

export function redeemMemberInvite(params: {
  rawCode: string;
  userId: string;
  userEmail: string;
}):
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
    } {
  const cleanCode = normalizeInviteCode(params.rawCode);
  if (!cleanCode) return { ok: false, code: 'INVALID_CODE' };

  db.exec('BEGIN IMMEDIATE');
  try {
    const invite = db
      .prepare(
        `SELECT i.id, i.fund_id, i.invite_code, i.target_email, i.status,
                f.admin_id, f.max_members, f.contribution_amount, f.current_cycle, f.current_period, f.deleted_at
         FROM member_invites i
         JOIN funds f ON f.id = i.fund_id
         WHERE UPPER(i.invite_code) = ?`
      )
      .get(cleanCode) as
      | {
          id: string;
          fund_id: string;
          invite_code: string;
          target_email: string;
          status: string;
          admin_id: string;
          max_members: number;
          contribution_amount: number;
          current_cycle: number;
          current_period: number;
          deleted_at: string | null;
        }
      | undefined;

    if (!invite || invite.deleted_at !== null || invite.status !== 'pending') {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND' };
    }

    if (invite.admin_id === params.userId) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'ADMIN_CANNOT_JOIN' };
    }

    if (
      invite.target_email &&
      invite.target_email.trim().toLowerCase() !== params.userEmail.trim().toLowerCase()
    ) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'EMAIL_MISMATCH' };
    }

    const already = db
      .prepare('SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?')
      .get(invite.fund_id, params.userId) as { id: string } | undefined;
    if (already) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'ALREADY_MEMBER' };
    }

    const currentCount = (
      db.prepare('SELECT COUNT(*) as c FROM memberships WHERE fund_id = ?').get(invite.fund_id) as {
        c: number;
      }
    ).c;

    if (currentCount >= invite.max_members) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'CAPACITY_FULL' };
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE member_invites SET status = 'accepted', accepted_by_user_id = ?, accepted_at = ? WHERE id = ?"
    ).run(params.userId, now, invite.id);

    db.prepare(
      'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      `mem-${crypto.randomUUID()}`,
      invite.fund_id,
      params.userId,
      'member',
      invite.invite_code,
      now
    );

    db.prepare(
      `INSERT OR IGNORE INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`
    ).run(
      `c-${crypto.randomUUID()}`,
      invite.fund_id,
      params.userId,
      invite.current_cycle,
      invite.current_period,
      invite.contribution_amount
    );

    db.exec('COMMIT');
    return { ok: true, fundId: invite.fund_id };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function adminAddMemberToFund(params: {
  fundId: string;
  adminUserId: string;
  name: string;
  email: string;
  phone: string;
}):
  | { ok: true; mode: 'added_directly'; inviteCode: string }
  | { ok: true; mode: 'invite_created'; invite: MemberInviteRecord }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_INPUT' | 'ALREADY_MEMBER' | 'CAPACITY_FULL';
    } {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();
  const cleanPhone = params.phone.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare(
        'SELECT id, admin_id, max_members, contribution_amount, current_cycle, current_period FROM funds WHERE id = ? AND deleted_at IS NULL'
      )
      .get(params.fundId) as
      | {
          id: string;
          admin_id: string;
          max_members: number;
          contribution_amount: number;
          current_cycle: number;
          current_period: number;
        }
      | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND' };
    }
    if (fund.admin_id !== params.adminUserId) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'FORBIDDEN' };
    }

    const existingUser = db
      .prepare('SELECT id, name, email, phone FROM users WHERE LOWER(email) = ?')
      .get(cleanEmail) as
      | { id: string; name: string; email: string; phone: string }
      | undefined;

    const currentMembers = (
      db.prepare('SELECT COUNT(*) as c FROM memberships WHERE fund_id = ?').get(params.fundId) as {
        c: number;
      }
    ).c;

    if (existingUser) {
      const alreadyInFund = db
        .prepare('SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?')
        .get(params.fundId, existingUser.id);
      if (alreadyInFund) {
        db.exec('ROLLBACK');
        return { ok: false, code: 'ALREADY_MEMBER' };
      }
      if (currentMembers >= fund.max_members) {
        db.exec('ROLLBACK');
        return { ok: false, code: 'CAPACITY_FULL' };
      }

      const inviteCode = generateUniqueInviteCode('HAF');
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, accepted_by_user_id, created_at, accepted_at)
         VALUES (?, ?, ?, ?, ?, ?, 'accepted', ?, ?, ?, ?)`
      ).run(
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

      db.prepare(
        'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(`mem-${crypto.randomUUID()}`, params.fundId, existingUser.id, 'member', inviteCode, now);

      db.prepare(
        `INSERT OR IGNORE INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')`
      ).run(
        `c-${crypto.randomUUID()}`,
        params.fundId,
        existingUser.id,
        fund.current_cycle,
        fund.current_period,
        fund.contribution_amount
      );

      db.exec('COMMIT');
      return { ok: true, mode: 'added_directly', inviteCode };
    }

    // User hasn't registered yet: issue a unique invite code bound to their email
    const pendingInvites = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM member_invites WHERE fund_id = ? AND status = 'pending'"
        )
        .get(params.fundId) as { c: number }
    ).c;

    if (currentMembers + pendingInvites >= fund.max_members) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'CAPACITY_FULL' };
    }

    const inviteId = `inv-${crypto.randomUUID()}`;
    const inviteCode = generateUniqueInviteCode('HAF');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(
      inviteId,
      params.fundId,
      inviteCode,
      cleanName,
      cleanEmail,
      cleanPhone,
      params.adminUserId,
      now
    );

    db.exec('COMMIT');
    return {
      ok: true,
      mode: 'invite_created',
      invite: {
        id: inviteId,
        fundId: params.fundId,
        inviteCode,
        targetName: cleanName,
        targetEmail: cleanEmail,
        targetPhone: cleanPhone,
        status: 'pending',
        acceptedByUserId: null,
        acceptedByName: null,
        createdAt: now,
        acceptedAt: null,
      },
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function adminRemoveMemberFromFund(params: {
  fundId: string;
  adminUserId: string;
  memberUserId: string;
}):
  | { ok: true }
  | { ok: false; code: 'NOT_FOUND' | 'FORBIDDEN' | 'CANNOT_REMOVE_ADMIN' | 'MEMBER_NOT_FOUND' } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare(
        'SELECT id, admin_id, current_cycle, current_period FROM funds WHERE id = ? AND deleted_at IS NULL'
      )
      .get(params.fundId) as
      | { id: string; admin_id: string; current_cycle: number; current_period: number }
      | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND' };
    }
    if (fund.admin_id !== params.adminUserId) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'FORBIDDEN' };
    }
    if (params.memberUserId === fund.admin_id) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'CANNOT_REMOVE_ADMIN' };
    }

    const mem = db
      .prepare('SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?')
      .get(params.fundId, params.memberUserId) as { id: string } | undefined;

    if (!mem) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'MEMBER_NOT_FOUND' };
    }

    db.prepare('DELETE FROM memberships WHERE id = ?').run(mem.id);
    db.prepare(
      'DELETE FROM contributions WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?'
    ).run(params.fundId, params.memberUserId, fund.current_cycle, fund.current_period);

    db.exec('COMMIT');
    return { ok: true };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function adminReplaceMemberInFund(params: {
  fundId: string;
  adminUserId: string;
  oldMemberUserId: string;
  newName: string;
  newEmail: string;
  newPhone: string;
  transferCurrentPayment?: boolean;
}):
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
    } {
  const cleanEmail = params.newEmail.trim().toLowerCase();
  const cleanName = params.newName.trim();
  const cleanPhone = params.newPhone.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, code: 'INVALID_INPUT' };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare(
        'SELECT id, admin_id, contribution_amount, current_cycle, current_period FROM funds WHERE id = ? AND deleted_at IS NULL'
      )
      .get(params.fundId) as
      | {
          id: string;
          admin_id: string;
          contribution_amount: number;
          current_cycle: number;
          current_period: number;
        }
      | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND' };
    }
    if (fund.admin_id !== params.adminUserId) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'FORBIDDEN' };
    }
    if (params.oldMemberUserId === fund.admin_id) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'CANNOT_REPLACE_ADMIN' };
    }

    const oldMem = db
      .prepare('SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?')
      .get(params.fundId, params.oldMemberUserId) as { id: string } | undefined;
    if (!oldMem) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'MEMBER_NOT_FOUND' };
    }

    const existingTargetUser = db
      .prepare('SELECT id, name, email, phone FROM users WHERE LOWER(email) = ?')
      .get(cleanEmail) as
      | { id: string; name: string; email: string; phone: string }
      | undefined;

    if (existingTargetUser) {
      if (existingTargetUser.id === params.oldMemberUserId) {
        db.exec('ROLLBACK');
        return { ok: false, code: 'ALREADY_MEMBER' };
      }
      const alreadyInFund = db
        .prepare('SELECT id FROM memberships WHERE fund_id = ? AND user_id = ?')
        .get(params.fundId, existingTargetUser.id);
      if (alreadyInFund) {
        db.exec('ROLLBACK');
        return { ok: false, code: 'ALREADY_MEMBER' };
      }
    }

    const oldContrib = db
      .prepare(
        'SELECT status, member_confirmed_at, admin_verified_at FROM contributions WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?'
      )
      .get(params.fundId, params.oldMemberUserId, fund.current_cycle, fund.current_period) as
      | {
          status: ContributionStatus;
          member_confirmed_at: string | null;
          admin_verified_at: string | null;
        }
      | undefined;

    // Remove departing member
    db.prepare('DELETE FROM memberships WHERE id = ?').run(oldMem.id);
    db.prepare(
      'DELETE FROM contributions WHERE fund_id = ? AND user_id = ? AND cycle_number = ? AND period_number = ?'
    ).run(params.fundId, params.oldMemberUserId, fund.current_cycle, fund.current_period);

    const now = new Date().toISOString();
    const inviteCode = generateUniqueInviteCode('HAF');

    if (existingTargetUser) {
      db.prepare(
        `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, accepted_by_user_id, created_at, accepted_at)
         VALUES (?, ?, ?, ?, ?, ?, 'accepted', ?, ?, ?, ?)`
      ).run(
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

      db.prepare(
        'INSERT INTO memberships (id, fund_id, user_id, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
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
      db.prepare(
        `INSERT OR IGNORE INTO contributions (id, fund_id, user_id, cycle_number, period_number, amount, status, member_confirmed_at, admin_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `c-${crypto.randomUUID()}`,
        params.fundId,
        existingTargetUser.id,
        fund.current_cycle,
        fund.current_period,
        fund.contribution_amount,
        carryVerified ? 'admin_verified' : 'pending',
        carryVerified ? oldContrib?.member_confirmed_at ?? now : null,
        carryVerified ? oldContrib?.admin_verified_at ?? now : null
      );

      db.exec('COMMIT');
      return { ok: true, mode: 'replaced_directly', inviteCode };
    }

    // Target email does not have an account yet -> create unique pending invite for replacement
    const inviteId = `inv-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO member_invites (id, fund_id, invite_code, target_name, target_email, target_phone, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(
      inviteId,
      params.fundId,
      inviteCode,
      cleanName,
      cleanEmail,
      cleanPhone,
      params.adminUserId,
      now
    );

    db.exec('COMMIT');
    return {
      ok: true,
      mode: 'replaced_with_invite',
      invite: {
        id: inviteId,
        fundId: params.fundId,
        inviteCode,
        targetName: cleanName,
        targetEmail: cleanEmail,
        targetPhone: cleanPhone,
        status: 'pending',
        acceptedByUserId: null,
        acceptedByName: null,
        createdAt: now,
        acceptedAt: null,
      },
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const SETTING_PASSCODE_HASH = 'super_admin_passcode_hash';
const SETTING_PASSCODE_SALT = 'super_admin_passcode_salt';

function getSetting(key: string): string | null {
  const row = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function getSuperAdminConfigState(): { configuredViaEnv: boolean; claimed: boolean } {
  const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  const hash = getSetting(SETTING_PASSCODE_HASH);
  const salt = getSetting(SETTING_PASSCODE_SALT);
  return {
    configuredViaEnv: envPasscode.length > 0,
    claimed: Boolean(hash && salt),
  };
}

export function claimSuperAdminPasscode(
  passcode: string,
  actorLabel: string
): { ok: true } | { ok: false; reason: 'ALREADY_CONFIGURED' | 'TOO_SHORT' } {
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

  db.exec('BEGIN IMMEDIATE');
  try {
    const existingHash = getSetting(SETTING_PASSCODE_HASH);
    if (existingHash) {
      db.exec('ROLLBACK');
      return { ok: false, reason: 'ALREADY_CONFIGURED' };
    }

    db.prepare(
      'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)'
    ).run(SETTING_PASSCODE_HASH, hash, now);
    db.prepare(
      'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)'
    ).run(SETTING_PASSCODE_SALT, salt, now);

    db.prepare(
      `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
       VALUES (?, 'claim_passcode', 'platform', 'Platform Super Admin', ?, 'Initial first-run passcode claim', ?)`
    ).run(`audit-${crypto.randomUUID()}`, actorLabel, now);

    db.exec('COMMIT');
    return { ok: true };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function verifySuperAdminPasscode(passcode: string): boolean {
  const cleanPasscode = passcode.trim();
  if (!cleanPasscode) return false;

  const envPasscode = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) {
    const a = crypto.createHash('sha256').update(cleanPasscode).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const storedHash = getSetting(SETTING_PASSCODE_HASH);
  const storedSalt = getSetting(SETTING_PASSCODE_SALT);
  if (!storedHash || !storedSalt) return false;
  return verifyPassword(cleanPasscode, storedHash, storedSalt);
}

export function createSuperAdminSession(actorLabel: string): { rawToken: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();

  db.prepare(
    'INSERT INTO super_admin_sessions (token_hash, actor_label, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, actorLabel, expiresAt, now.toISOString());

  return { rawToken, expiresAt };
}

export function getSuperAdminSession(rawToken: string): { actorLabel: string } | null {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      'SELECT actor_label, expires_at FROM super_admin_sessions WHERE token_hash = ?'
    )
    .get(tokenHash) as { actor_label: string; expires_at: string } | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM super_admin_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return { actorLabel: row.actor_label };
}

export function deleteSuperAdminSession(rawToken: string): void {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM super_admin_sessions WHERE token_hash = ?').run(tokenHash);
}

export function listAllFundsForSuperAdmin(): AdminFundOverview[] {
  const rows = db
    .prepare(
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
    )
    .all() as Array<{
    id: string;
    name: string;
    description: string;
    contribution_amount: number;
    period: FundPeriod;
    start_date: string;
    max_members: number;
    invite_code: string;
    admin_id: string;
    admin_name: string;
    admin_email: string;
    current_cycle: number;
    current_period: number;
    status: 'active' | 'completed';
    created_at: string;
    deleted_at: string | null;
    member_count: number;
    draw_count: number;
    verified_count: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    contributionAmount: r.contribution_amount,
    period: r.period,
    startDate: r.start_date,
    maxMembers: r.max_members,
    inviteCode: r.invite_code,
    adminId: r.admin_id,
    adminName: r.admin_name,
    adminEmail: r.admin_email,
    currentCycle: r.current_cycle,
    currentPeriod: r.current_period,
    status: r.status,
    createdAt: r.created_at,
    deletedAt: r.deleted_at,
    memberCount: r.member_count,
    drawCount: r.draw_count,
    verifiedCount: r.verified_count,
  }));
}

export function listAdminAuditLogs(limit = 50): AdminAuditLog[] {
  const rows = db
    .prepare(
      `SELECT id, action, target_fund_id, target_fund_name, actor_label, reason, created_at
       FROM admin_audit_logs
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    action: AdminAuditLog['action'];
    target_fund_id: string;
    target_fund_name: string;
    actor_label: string;
    reason: string;
    created_at: string;
  }>;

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

export function softDeleteFundById(
  fundId: string,
  actorLabel: string,
  reason: string
): boolean {
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare('SELECT id, name, deleted_at FROM funds WHERE id = ?')
      .get(fundId) as { id: string; name: string; deleted_at: string | null } | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return false;
    }

    if (!fund.deleted_at) {
      db.prepare('UPDATE funds SET deleted_at = ? WHERE id = ?').run(now, fundId);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
         VALUES (?, 'soft_delete', ?, ?, ?, ?, ?)`
      ).run(`audit-${crypto.randomUUID()}`, fund.id, fund.name, actorLabel, reason.trim(), now);
    }

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function restoreFundById(
  fundId: string,
  actorLabel: string,
  reason: string
): boolean {
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare('SELECT id, name, deleted_at FROM funds WHERE id = ?')
      .get(fundId) as { id: string; name: string; deleted_at: string | null } | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return false;
    }

    if (fund.deleted_at) {
      db.prepare('UPDATE funds SET deleted_at = NULL WHERE id = ?').run(fundId);
      db.prepare(
        `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
         VALUES (?, 'restore', ?, ?, ?, ?, ?)`
      ).run(`audit-${crypto.randomUUID()}`, fund.id, fund.name, actorLabel, reason.trim(), now);
    }

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function hardDeleteFundById(
  fundId: string,
  actorLabel: string,
  reason: string
): boolean {
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const fund = db
      .prepare('SELECT id, name FROM funds WHERE id = ?')
      .get(fundId) as { id: string; name: string } | undefined;

    if (!fund) {
      db.exec('ROLLBACK');
      return false;
    }

    db.prepare('DELETE FROM funds WHERE id = ?').run(fundId);
    db.prepare(
      `INSERT INTO admin_audit_logs (id, action, target_fund_id, target_fund_name, actor_label, reason, created_at)
       VALUES (?, 'hard_delete', ?, ?, ?, ?, ?)`
    ).run(`audit-${crypto.randomUUID()}`, fund.id, fund.name, actorLabel, reason.trim(), now);

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
