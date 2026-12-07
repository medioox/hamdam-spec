import { createPrismaClient, seedPilot } from '@hamdam/db';

export const prisma = createPrismaClient(process.env.DATABASE_URL);

/** Wipe all tables (test DB only) and re-seed the pilot page. */
export async function resetDb() {
  if (!process.env.DATABASE_URL?.includes('_test'))
    throw new Error('refusing to reset a non-test database');
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(',')} CASCADE`,
    );
  }
  await seedPilot(prisma);
}
