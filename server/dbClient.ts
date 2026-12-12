import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  convertSqliteParamsToPostgres,
  detectMissingDatabaseConfigReason,
  normalizePostgresConnectionUrl,
  resolvePostgresConnectionString,
} from './sqlTranslate.ts';

const { Pool } = pg;

export class DatabaseConfigError extends Error {
  statusCode = 500;
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
  }
}

export interface DbExecutor {
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
}

interface SqlitePrepared {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint };
}

interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqlitePrepared;
}

const POSTGRES_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    theme TEXT NOT NULL DEFAULT 'obsidian',
    max_funds INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    active_role TEXT DEFAULT NULL CHECK (active_role IN ('admin', 'member')),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS funds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    contribution_amount BIGINT NOT NULL,
    period TEXT NOT NULL CHECK (period IN ('monthly', 'weekly')),
    start_date TEXT NOT NULL,
    max_members INTEGER NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    admin_id TEXT NOT NULL REFERENCES users(id),
    current_cycle INTEGER NOT NULL DEFAULT 1,
    current_period INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    created_at TEXT NOT NULL,
    deleted_at TEXT DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS memberships (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    invite_code TEXT NOT NULL DEFAULT '',
    joined_at TEXT NOT NULL,
    UNIQUE(fund_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS member_invites (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    invite_code TEXT NOT NULL UNIQUE,
    target_name TEXT NOT NULL DEFAULT '',
    target_email TEXT NOT NULL DEFAULT '',
    target_phone TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
    created_by_user_id TEXT NOT NULL REFERENCES users(id),
    accepted_by_user_id TEXT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    accepted_at TEXT DEFAULT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS contributions (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cycle_number INTEGER NOT NULL,
    period_number INTEGER NOT NULL,
    amount BIGINT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'member_confirmed', 'admin_verified')),
    member_confirmed_at TEXT,
    admin_verified_at TEXT,
    UNIQUE(fund_id, user_id, cycle_number, period_number)
  )`,
  `CREATE TABLE IF NOT EXISTS draws (
    id TEXT PRIMARY KEY,
    fund_id TEXT NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    cycle_number INTEGER NOT NULL,
    period_number INTEGER NOT NULL,
    winner_user_id TEXT NOT NULL REFERENCES users(id),
    pot_amount BIGINT NOT NULL,
    eligible_user_ids_json TEXT NOT NULL,
    nonce_hex TEXT NOT NULL,
    proof_hash TEXT NOT NULL,
    drawn_by_user_id TEXT NOT NULL REFERENCES users(id),
    drawn_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS super_admin_sessions (
    token_hash TEXT PRIMARY KEY,
    actor_label TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    target_fund_id TEXT NOT NULL,
    target_fund_name TEXT NOT NULL,
    actor_label TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS realtime_events (
    seq BIGSERIAL PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    fund_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    draw_id TEXT DEFAULT NULL,
    target_user_ids_json TEXT NOT NULL,
    actor_user_id TEXT DEFAULT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS fund_limit_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_limit INTEGER NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    approved_limit INTEGER DEFAULT NULL,
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_by_label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    reviewed_at TEXT DEFAULT NULL
  )`,
  `ALTER TABLE funds ADD COLUMN IF NOT EXISTS deleted_at TEXT DEFAULT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS theme TEXT NOT NULL DEFAULT 'obsidian'`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS max_funds INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS active_role TEXT DEFAULT NULL`,
  `ALTER TABLE memberships ADD COLUMN IF NOT EXISTS invite_code TEXT NOT NULL DEFAULT ''`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_memberships_user_id ON memberships(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_member_invites_fund_id ON member_invites(fund_id)`,
  `CREATE INDEX IF NOT EXISTS idx_contributions_fund_cycle_period ON contributions(fund_id, cycle_number, period_number)`,
  `CREATE INDEX IF NOT EXISTS idx_draws_fund_id ON draws(fund_id)`,
  `CREATE INDEX IF NOT EXISTS idx_realtime_events_created_at ON realtime_events(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_fund_limit_requests_user_status ON fund_limit_requests(user_id, status, created_at)`,
];

let pgPool: pg.Pool | null = null;
let sqliteDb: SqliteDatabaseLike | null = null;
let initPromise: Promise<void> | null = null;
let activeBackend: 'postgres' | 'sqlite' | null = null;

function makePgExecutor(queryable: pg.Pool | pg.PoolClient): DbExecutor {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const res = await queryable.query(convertSqliteParamsToPostgres(sql), params);
      return res.rows[0] as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const res = await queryable.query(convertSqliteParamsToPostgres(sql), params);
      return res.rows as T[];
    },
    async run(sql: string, ...params: unknown[]) {
      const res = await queryable.query(convertSqliteParamsToPostgres(sql), params);
      return { changes: Number(res.rowCount ?? 0) };
    },
  };
}

function makeSqliteExecutor(db: SqliteDatabaseLike): DbExecutor {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      return db.prepare(sql).get(...params) as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      return db.prepare(sql).all(...params) as T[];
    },
    async run(sql: string, ...params: unknown[]) {
      const info = db.prepare(sql).run(...params);
      return { changes: Number(info.changes ?? 0) };
    },
  };
}

async function purgeLegacySampleData(tx: DbExecutor): Promise<void> {
  const sampleFundIds = ['fund-bahar', 'fund-tech'];
  const sampleUserIds = [
    'user-sara',
    'user-reza',
    'user-maryam',
    'user-amir',
    'user-niloofar',
    'user-ali',
  ];

  const hasLegacySample = await tx.get(
    `SELECT 1 FROM users WHERE is_demo = 1 OR id IN (${sampleUserIds.map(() => '?').join(',')}) LIMIT 1`,
    ...sampleUserIds
  );
  const hasLegacyFund = await tx.get(
    `SELECT 1 FROM funds WHERE id IN (${sampleFundIds.map(() => '?').join(',')}) LIMIT 1`,
    ...sampleFundIds
  );

  if (!hasLegacySample && !hasLegacyFund) return;

  await tx.run(
    `DELETE FROM funds WHERE id IN (${sampleFundIds.map(() => '?').join(',')})`,
    ...sampleFundIds
  );
  await tx.run(
    `DELETE FROM draws WHERE winner_user_id IN (${sampleUserIds.map(() => '?').join(',')}) OR drawn_by_user_id IN (${sampleUserIds.map(() => '?').join(',')})`,
    ...sampleUserIds,
    ...sampleUserIds
  );
  await tx.run(
    `DELETE FROM funds WHERE admin_id IN (${sampleUserIds.map(() => '?').join(',')})`,
    ...sampleUserIds
  );
  await tx.run(
    `DELETE FROM users WHERE is_demo = 1 OR id IN (${sampleUserIds.map(() => '?').join(',')})`,
    ...sampleUserIds
  );
}

async function initPostgres(rawConnectionString: string): Promise<void> {
  const { url, useSsl } = normalizePostgresConnectionUrl(rawConnectionString);
  const pool = new Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 10000,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });

  const client = await pool.connect();
  try {
    for (const stmt of POSTGRES_SCHEMA_STATEMENTS) {
      await client.query(stmt);
    }

    const exec = makePgExecutor(client);
    await client.query('BEGIN');
    try {
      await purgeLegacySampleData(exec);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  } catch (err) {
    await pool.end().catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  pgPool = pool;
  activeBackend = 'postgres';
}

async function initSqlite(): Promise<void> {
  const sqliteModule = ['node', 'sqlite'].join(':');
  const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as unknown as {
    DatabaseSync: new (path: string) => SqliteDatabaseLike;
  };

  const dataDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const dbPath = path.join(dataDir, 'hamafza.db');
  const db = new DatabaseSync(dbPath);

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
      theme TEXT NOT NULL DEFAULT 'obsidian',
      max_funds INTEGER NOT NULL DEFAULT 1,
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

    CREATE TABLE IF NOT EXISTS realtime_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      fund_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      draw_id TEXT DEFAULT NULL,
      target_user_ids_json TEXT NOT NULL,
      actor_user_id TEXT DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fund_limit_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      requested_limit INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      approved_limit INTEGER DEFAULT NULL,
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by_label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT DEFAULT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_realtime_events_created_at ON realtime_events(created_at);
    CREATE INDEX IF NOT EXISTS idx_fund_limit_requests_user_status ON fund_limit_requests(user_id, status, created_at);
  `);

  const fundColumns = db.prepare('PRAGMA table_info(funds)').all() as Array<{ name: string }>;
  if (!fundColumns.some((c) => c.name === 'deleted_at')) {
    db.exec('ALTER TABLE funds ADD COLUMN deleted_at TEXT DEFAULT NULL');
  }

  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userColumns.some((c) => c.name === 'theme')) {
    db.exec("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'obsidian'");
  }
  if (!userColumns.some((c) => c.name === 'bio')) {
    db.exec("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
  }
  if (!userColumns.some((c) => c.name === 'avatar_url')) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''");
  }
  if (!userColumns.some((c) => c.name === 'max_funds')) {
    db.exec('ALTER TABLE users ADD COLUMN max_funds INTEGER NOT NULL DEFAULT 1');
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

  const exec = makeSqliteExecutor(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    await purgeLegacySampleData(exec);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  sqliteDb = db;
  activeBackend = 'sqlite';
}

export async function ensureDbReady(): Promise<void> {
  if (activeBackend) return;
  if (!initPromise) {
    initPromise = (async () => {
      const pgUrl = resolvePostgresConnectionString(process.env);
      if (pgUrl) {
        await initPostgres(pgUrl);
        return;
      }

      const missingReason = detectMissingDatabaseConfigReason(process.env);
      if (missingReason === 'only_supabase_rest_env') {
        throw new DatabaseConfigError(
          'اتصال پایگاه‌داده PostgreSQL سوپابیس پیکربندی نشده است: متغیرهای SUPABASE_URL/ANON_KEY تنظیم شده‌اند، اما برای اجرای سرور به رشته اتصال PostgreSQL یعنی POSTGRES_URL یا DATABASE_URL در Vercel Environment Variables نیاز است.'
        );
      }
      if (missingReason === 'missing_postgres_url') {
        throw new DatabaseConfigError(
          'پایگاه‌داده روی Vercel پیکربندی نشده است. لطفاً رشته اتصال Supabase PostgreSQL را در متغیر محیطی POSTGRES_URL یا DATABASE_URL در Vercel ثبت کنید.'
        );
      }

      await initSqlite();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function isPostgresMode(): boolean {
  return activeBackend === 'postgres';
}

export function getPgPool(): pg.Pool | null {
  return pgPool;
}

export async function dbGet<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): Promise<T | undefined> {
  await ensureDbReady();
  if (pgPool) return makePgExecutor(pgPool).get<T>(sql, ...params);
  if (sqliteDb) return makeSqliteExecutor(sqliteDb).get<T>(sql, ...params);
  throw new DatabaseConfigError('Database is not initialized.');
}

export async function dbAll<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): Promise<T[]> {
  await ensureDbReady();
  if (pgPool) return makePgExecutor(pgPool).all<T>(sql, ...params);
  if (sqliteDb) return makeSqliteExecutor(sqliteDb).all<T>(sql, ...params);
  throw new DatabaseConfigError('Database is not initialized.');
}

export async function dbRun(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
  await ensureDbReady();
  if (pgPool) return makePgExecutor(pgPool).run(sql, ...params);
  if (sqliteDb) return makeSqliteExecutor(sqliteDb).run(sql, ...params);
  throw new DatabaseConfigError('Database is not initialized.');
}

export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  await ensureDbReady();

  if (pgPool) {
    const client = await pgPool.connect();
    const tx = makePgExecutor(client);
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  if (sqliteDb) {
    const tx = makeSqliteExecutor(sqliteDb);
    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(tx);
      sqliteDb.exec('COMMIT');
      return result;
    } catch (err) {
      sqliteDb.exec('ROLLBACK');
      throw err;
    }
  }

  throw new DatabaseConfigError('Database is not initialized.');
}
