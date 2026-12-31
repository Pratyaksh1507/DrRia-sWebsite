import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

let pool: pg.Pool | null = null;

function resolveSslConfig(connectionString: string): pg.PoolConfig['ssl'] {
  const isLocalHost =
    connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
  if (isLocalHost) {
    return false;
  }

  const allowSelfSigned = process.env.DATABASE_SSL_ALLOW_SELF_SIGNED === 'true';
  const rawCa = process.env.DATABASE_SSL_CA?.trim();

  if (rawCa) {
    const ca = rawCa.includes('BEGIN CERTIFICATE')
      ? rawCa.replace(/\\n/g, '\n')
      : Buffer.from(rawCa, 'base64').toString('utf8');
    return { rejectUnauthorized: true, ca };
  }

  return { rejectUnauthorized: !allowSelfSigned };
}

export function getDbPool(): pg.Pool {
  if (!pool) {
    let connectionString = process.env.DATABASE_URL;
    if (!connectionString && process.env.NODE_ENV !== 'production' && typeof window === 'undefined') {
      try {
        const envPath = path.resolve(process.cwd(), '.env.local');
        if (fs.existsSync(envPath)) {
          const match = fs.readFileSync(envPath, 'utf8').match(/^DATABASE_URL=(.+)$/m);
          if (match) connectionString = match[1].trim();
        }
      } catch {}
    }
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not defined.');
    }

    pool = new Pool({
      connectionString,
      ssl: resolveSslConfig(connectionString),
      max: 2,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
  }
  return pool;
}

export async function queryDb<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  const p = getDbPool();
  return p.query<T>(text, params);
}

