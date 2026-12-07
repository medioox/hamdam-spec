import type { Prisma, PrismaClient } from '@hamdam/db';

type Tx = PrismaClient | Prisma.TransactionClient;

export function audit(
  db: Tx,
  actor: string,
  action: string,
  entityType: string,
  entityId: string,
  data?: Prisma.InputJsonValue,
): Promise<unknown> {
  return db.auditLog.create({ data: { actor, action, entityType, entityId, data } });
}
