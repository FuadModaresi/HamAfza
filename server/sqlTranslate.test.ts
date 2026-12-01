import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  convertSqliteParamsToPostgres,
  detectMissingDatabaseConfigReason,
  normalizePostgresConnectionUrl,
  resolvePostgresConnectionString,
  shouldUsePostgresSsl,
} from './sqlTranslate.ts';

describe('sqlTranslate', () => {
  it('converts positional placeholders to $1..$N and skips string literals', () => {
    const sql =
      "SELECT * FROM users WHERE email = ? AND bio != 'what?' AND name = '' OR id = ?";
    assert.equal(
      convertSqliteParamsToPostgres(sql),
      "SELECT * FROM users WHERE email = $1 AND bio != 'what?' AND name = '' OR id = $2"
    );
  });

  it('handles escaped single quotes inside SQL literals', () => {
    const sql = "SELECT 'it''s okay?' AS note, id FROM funds WHERE id = ? AND admin_id = ?";
    assert.equal(
      convertSqliteParamsToPostgres(sql),
      "SELECT 'it''s okay?' AS note, id FROM funds WHERE id = $1 AND admin_id = $2"
    );
  });

  it('resolves Postgres URL priority cleanly', () => {
    assert.equal(
      resolvePostgresConnectionString({
        DATABASE_URL: 'postgresql://user:pass@db.supabase.co:5432/postgres',
      }),
      'postgresql://user:pass@db.supabase.co:5432/postgres'
    );

    assert.equal(
      resolvePostgresConnectionString({
        POSTGRES_URL: 'postgres://pooler.supabase.com:6543/postgres',
        DATABASE_URL: 'postgresql://fallback',
      }),
      'postgres://pooler.supabase.com:6543/postgres'
    );

    assert.equal(
      resolvePostgresConnectionString({
        POSTGRES_URL: '',
        DATABASE_URL: 'MY_PLACEHOLDER',
      }),
      null
    );

    assert.equal(
      resolvePostgresConnectionString({
        POSTGRES_HOST: 'db.example.supabase.co',
        POSTGRES_USER: 'postgres',
        POSTGRES_PASSWORD: 'secret',
        POSTGRES_DATABASE: 'postgres',
      }),
      'postgresql://postgres:secret@db.example.supabase.co:5432/postgres?sslmode=require'
    );
  });

  it('enables SSL for remote Supabase hosts and strips conflicting sslmode query params', () => {
    const raw =
      'postgres://postgres.ref:pw@aws-1-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x';
    assert.equal(shouldUsePostgresSsl(raw), true);
    const normalized = normalizePostgresConnectionUrl(raw);
    assert.equal(normalized.useSsl, true);
    assert.equal(normalized.url.includes('sslmode='), false);
    assert.equal(normalized.url.includes('supa=base-pooler.x'), true);

    assert.equal(
      shouldUsePostgresSsl('postgresql://postgres:pw@localhost:5432/hamafza'),
      false
    );
  });

  it('detects missing Postgres config on Vercel when only Supabase REST keys are present', () => {
    assert.equal(
      detectMissingDatabaseConfigReason({
        VERCEL: '1',
        SUPABASE_URL: 'https://xyz.supabase.co',
        SUPABASE_ANON_KEY: 'abc',
      }),
      'only_supabase_rest_env'
    );
    assert.equal(detectMissingDatabaseConfigReason({ VERCEL: '1' }), 'missing_postgres_url');
    assert.equal(detectMissingDatabaseConfigReason({}), null);
  });
});
