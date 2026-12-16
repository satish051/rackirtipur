import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import pg from 'pg';

// Admin login sessions are stored in Postgres so they survive restarts and
// Render spin-downs (the default MemoryStore loses them and leaks memory).
//
// The table lives in its own schema, "session_store", NOT in "public".
// Prisma only manages the "public" schema, so `prisma db push` (even with
// --accept-data-loss) never sees or drops it, and init-db.js does not touch
// Postgres at all.
const SCHEMA = 'session_store';
const TABLE = 'session';

// Prisma-only URL parameters that the pg driver does not understand.
const PRISMA_ONLY_PARAMS = ['pgbouncer', 'connection_limit', 'pool_timeout', 'schema', 'statement_cache_size'];

function pgConnectionString() {
  const raw = process.env.DATABASE_URL;
  const url = new URL(raw);
  for (const name of PRISMA_ONLY_PARAMS) url.searchParams.delete(name);
  return url.toString();
}

export async function createSessionStore() {
  const pool = new pg.Pool({ connectionString: pgConnectionString(), max: 3 });

  // Same definition as connect-pg-simple's table.sql, but idempotent and schema-qualified.
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS "${SCHEMA}";
    CREATE TABLE IF NOT EXISTS "${SCHEMA}"."${TABLE}" (
      "sid" varchar NOT NULL COLLATE "default" PRIMARY KEY,
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "${SCHEMA}"."${TABLE}" ("expire");
  `);

  const PgSession = connectPgSimple(session);
  const store = new PgSession({
    pool,
    schemaName: SCHEMA,
    tableName: TABLE,
    createTableIfMissing: false,
    pruneSessionInterval: 15 * 60, // seconds: delete expired sessions every 15 minutes
  });

  return {
    store,
    async close() {
      store.close();
      await pool.end().catch(() => {});
    },
  };
}
