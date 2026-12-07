import type { PrismaClient } from '@prisma/client';

/** Idempotent seed of the pilot country/page. Used by tests, demo and `pnpm db:seed`. */
export async function seedPilot(db: PrismaClient) {
  const country = await db.country.upsert({
    where: { code: 'AF' },
    create: { code: 'AF', name: 'Afghanistan', timezone: 'Asia/Kabul' },
    update: {},
  });
  const page = await db.page.upsert({
    where: { code: 'hamdam-af' },
    create: { code: 'hamdam-af', name: 'Hamdam Afghanistan (pilot)', countryId: country.id },
    update: {},
  });
  return { country, page };
}
