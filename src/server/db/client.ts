import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/server/env";

/**
 * How long to wait for a database connection. The `pg` default is 0 (wait
 * forever), which would make /health hang when the database is down.
 */
export const DB_CONNECT_TIMEOUT_MS = 5000;

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: DB_CONNECT_TIMEOUT_MS,
  });
  return new PrismaClient({ adapter });
}

// Reuse one client across dev hot reloads so connections do not pile up.
const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

export const db: PrismaClient = globalForDb.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForDb.prisma = db;
}
