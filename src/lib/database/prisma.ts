/**
 * Prisma client for PostgreSQL (Postgres only).
 * Uses POSTGRES_URL and pg Pool with @prisma/adapter-pg for connection.
 * Schema is shared with swad-app-emp (same DB).
 *
 * Import client and types from this module only; do not import from @prisma/client in app code.
 */
import { PrismaClient, Prisma } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

/** Re-export Prisma namespace (e.g. Prisma.JsonNull, Prisma.XWhereInput). Import from @/lib/database/prisma instead of @prisma/client. */
export { Prisma };
export type { PrismaClient } from '@prisma/client';

/** Type of the client passed to prisma.$transaction(callback) for interactive transactions. */
export type PrismaTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient;
  prismaPool: Pool | null;
};

/** How long `pg` waits when opening a new TCP connection to Postgres. Override via POSTGRES_POOL_CONNECTION_TIMEOUT_MS. */
function getPoolConnectionTimeoutMillis(): number {
  const raw = process.env.POSTGRES_POOL_CONNECTION_TIMEOUT_MS?.trim();
  if (!raw) return 5000;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return 5000;
  return Math.min(120_000, Math.max(1_000, n));
}

function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  // Read at request time so POSTGRES_URL is available (Next.js loads .env when handling requests).
  const connectionString = process.env.POSTGRES_URL;

  let pool: Pool | null = null;
  if (connectionString) {
    pool = globalForPrisma.prismaPool ?? null;
    if (!pool) {
      const url = new URL(connectionString);
      // Explicit config (no connectionString) so URL params like sslmode cannot override SSL. Accept self-signed certs.
      pool = new Pool({
        host: url.hostname,
        port: parseInt(url.port, 10) || 5432,
        database: url.pathname.slice(1).replace(/^\/+/, ''),
        user: url.username,
        password: url.password,
        max: 5,
        idleTimeoutMillis: 20000,
        connectionTimeoutMillis: getPoolConnectionTimeoutMillis(),
        ssl: { rejectUnauthorized: false },
      });
      globalForPrisma.prismaPool = pool;
    }
  }

  const adapter = pool ? new PrismaPg(pool) : undefined;
  const client = adapter ? new PrismaClient({ adapter }) : new PrismaClient();

  // Only cache when using the adapter (pg pool with ssl: rejectUnauthorized false).
  // Never cache the default client, or we'd keep using it and hit TLS "self-signed certificate".
  if (adapter) {
    globalForPrisma.prisma = client;
  }

  return client;
}

// Lazy init: create client on first use so POSTGRES_URL is set (avoids TLS "self-signed certificate" when default engine would be used).
export const prisma = new Proxy({} as PrismaClient, {
  get(_, prop) {
    return (getPrismaClient() as unknown as Record<string | symbol, unknown>)[prop];
  },
});
