export function convertSqliteParamsToPostgres(sql: string): string {
  let out = '';
  let paramIndex = 1;
  let inSingleQuote = false;
  let inDoubleQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (ch === "'" && !inDoubleQuote) {
      out += ch;
      if (inSingleQuote && next === "'") {
        out += next;
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      out += ch;
      continue;
    }

    if (ch === '?' && !inSingleQuote && !inDoubleQuote) {
      out += `$${paramIndex}`;
      paramIndex += 1;
      continue;
    }

    out += ch;
  }

  return out;
}

function isUsableConnectionValue(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('MY_')) return false;
  return trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://');
}

export function resolvePostgresConnectionString(
  env: Record<string, string | undefined>
): string | null {
  const candidates = [
    env.POSTGRES_URL,
    env.DATABASE_URL,
    env.SUPABASE_DB_URL,
    env.POSTGRES_PRISMA_URL,
    env.POSTGRES_URL_NON_POOLING,
  ];

  for (const candidate of candidates) {
    if (isUsableConnectionValue(candidate)) {
      return candidate.trim();
    }
  }

  const host = env.POSTGRES_HOST?.trim();
  const user = env.POSTGRES_USER?.trim();
  const password = env.POSTGRES_PASSWORD?.trim();
  const database = env.POSTGRES_DATABASE?.trim() || 'postgres';
  if (host && user && password) {
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:5432/${encodeURIComponent(database)}?sslmode=require`;
  }

  return null;
}

export function shouldUsePostgresSsl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslMode === 'disable') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return Boolean(sslMode && sslMode !== 'disable' && sslMode !== 'allow');
    }
    return true;
  } catch {
    return true;
  }
}

export function normalizePostgresConnectionUrl(connectionString: string): {
  url: string;
  useSsl: boolean;
} {
  const useSsl = shouldUsePostgresSsl(connectionString);
  if (!useSsl) {
    return { url: connectionString, useSsl: false };
  }

  try {
    const parsed = new URL(connectionString);
    // Strip pg sslmode flags so custom { rejectUnauthorized: false } works with Supabase pooler certificates
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('uselibpqcompat');
    return { url: parsed.toString(), useSsl: true };
  } catch {
    return { url: connectionString, useSsl: true };
  }
}

export function detectMissingDatabaseConfigReason(
  env: Record<string, string | undefined>
): 'missing_postgres_url' | 'only_supabase_rest_env' | null {
  if (resolvePostgresConnectionString(env)) {
    return null;
  }

  const isVercel = env.VERCEL === '1' || Boolean(env.VERCEL_ENV);
  if (!isVercel) {
    return null;
  }

  const hasRestEnvOnly = Boolean(
    env.SUPABASE_URL?.trim() ||
      env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
      env.VITE_SUPABASE_URL?.trim() ||
      env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      env.SUPABASE_ANON_KEY?.trim()
  );

  return hasRestEnvOnly ? 'only_supabase_rest_env' : 'missing_postgres_url';
}
