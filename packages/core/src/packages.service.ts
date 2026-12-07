import { contentHashOf, PackagePayload, SUPERSEDABLE, VERSION_STATUS } from '@hamdam/contracts';
import type { Prisma, PrismaClient } from '@hamdam/db';
import { audit } from './audit';
import { DomainError, isUniqueViolation } from './errors';

export interface IngestResult {
  packageId: string;
  versionId: string;
  version: number;
  status: string;
  contentHash: string;
  /** true when an identical version already existed (idempotent replay). */
  duplicate: boolean;
}

/**
 * Part 1.2 / 1.4: store a validated package as an immutable version.
 * - same external_id + same content → returns the existing version (no new row)
 * - same external_id + changed content → new version N+1, older open versions are superseded
 * Old versions are never deleted or rewritten (only their status may change).
 */
export class PackagesService {
  constructor(private readonly db: PrismaClient) {}

  async ingest(payload: PackagePayload): Promise<IngestResult> {
    const contentHash = contentHashOf(payload);
    try {
      return await this.db.$transaction((tx) => this.ingestTx(tx, payload, contentHash), {
        isolationLevel: 'Serializable',
      });
    } catch (e) {
      // A concurrent identical request won the race: return what it stored.
      if (isUniqueViolation(e) || (e as { code?: string }).code === 'P2034') {
        const existing = await this.findByHash(payload.external_id, contentHash);
        if (existing) return existing;
        if (isUniqueViolation(e)) {
          throw new DomainError(
            'SLUG_CONFLICT',
            `slug "${payload.slug}" is already used on this page`,
            409,
          );
        }
      }
      throw e;
    }
  }

  private async findByHash(externalId: string, contentHash: string): Promise<IngestResult | null> {
    const v = await this.db.packageVersion.findFirst({
      where: { contentHash, package: { externalId } },
    });
    return v
      ? {
          packageId: v.packageId,
          versionId: v.id,
          version: v.version,
          status: v.status,
          contentHash,
          duplicate: true,
        }
      : null;
  }

  private async ingestTx(
    tx: Prisma.TransactionClient,
    p: PackagePayload,
    contentHash: string,
  ): Promise<IngestResult> {
    const page = await tx.page.findUnique({ where: { code: p.page } });
    if (!page || !page.active)
      throw new DomainError('UNKNOWN_PAGE', `page "${p.page}" not found or inactive`, 422);

    let pkg = await tx.contentPackage.findUnique({ where: { externalId: p.external_id } });
    if (pkg) {
      if (pkg.pageId !== page.id) {
        throw new DomainError('PAGE_MISMATCH', 'external_id already belongs to another page', 409);
      }
      const same = await tx.packageVersion.findUnique({
        where: { packageId_contentHash: { packageId: pkg.id, contentHash } },
      });
      if (same) {
        return {
          packageId: pkg.id,
          versionId: same.id,
          version: same.version,
          status: same.status,
          contentHash,
          duplicate: true,
        };
      }
    } else {
      pkg = await tx.contentPackage.create({
        data: { pageId: page.id, externalId: p.external_id, slug: p.slug, type: p.type },
      });
    }

    const last = await tx.packageVersion.findFirst({
      where: { packageId: pkg.id },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const versionNo = (last?.version ?? 0) + 1;

    const source = p.source
      ? await tx.newsSource.upsert({
          where: { name: p.source.name },
          create: { name: p.source.name, url: p.source.url },
          update: {},
        })
      : null;

    const version = await tx.packageVersion.create({
      data: {
        packageId: pkg.id,
        version: versionNo,
        status: VERSION_STATUS.validated,
        contentHash,
        payload: p as unknown as Prisma.InputJsonValue,
        publishedAt: new Date(p.published_at),
        newsSourceId: source?.id,
        cards: { create: p.cards.map((c, i) => ({ position: i, textFa: c.fa, textFr: c.fr })) },
        approvals: {
          create: {
            kind: 'editorial',
            editorId: p.editor.id,
            contentHash,
            approvedAt: new Date(p.editor.approved_at),
          },
        },
      },
    });

    if (versionNo > 1) {
      await tx.packageVersion.updateMany({
        where: { packageId: pkg.id, id: { not: version.id }, status: { in: SUPERSEDABLE } },
        data: { status: VERSION_STATUS.superseded },
      });
    }
    await tx.contentPackage.update({
      where: { id: pkg.id },
      data: { currentVersionId: version.id, slug: p.slug, type: p.type },
    });
    await audit(
      tx,
      'newsroom',
      versionNo === 1 ? 'package.created' : 'package.version_created',
      'package_version',
      version.id,
      {
        externalId: p.external_id,
        version: versionNo,
        contentHash,
        editorId: p.editor.id,
      },
    );

    return {
      packageId: pkg.id,
      versionId: version.id,
      version: versionNo,
      status: version.status,
      contentHash,
      duplicate: false,
    };
  }

  async getPackage(id: string) {
    const pkg = await this.db.contentPackage.findUnique({
      where: { id },
      include: {
        page: { select: { code: true, name: true } },
        versions: {
          orderBy: { version: 'asc' },
          select: {
            id: true,
            version: true,
            status: true,
            contentHash: true,
            createdAt: true,
            approvals: true,
          },
        },
      },
    });
    if (!pkg) throw new DomainError('NOT_FOUND', 'package not found', 404);
    return pkg;
  }
}
