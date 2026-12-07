import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@hamdam/db';
import { packagePayloadSchema, ContentMismatchError } from '@hamdam/contracts';
import single from '../../../assets/samples/package-single.json';
import { ContentIntegrity, PackagesService } from '../src';
import { resetDb } from '../../../test/db';

const db = createPrismaClient(process.env.DATABASE_URL);

describe('ContentIntegrity (Part 1.5, integration)', () => {
  beforeEach(resetDb);
  afterAll(() => db.$disconnect());

  it('loads approved text and accepts identical output', async () => {
    const r = await new PackagesService(db).ingest(packagePayloadSchema.parse(single));
    const gate = new ContentIntegrity(db);
    const approved = await gate.load(r.versionId);
    expect(approved.contentHash).toBe(r.contentHash);
    expect(() =>
      gate.assert('render', approved, { 'content.fa.title': single.content.fa.title }),
    ).not.toThrow();
  });

  it('stops with CONTENT_MISMATCH on a one-character change', async () => {
    const r = await new PackagesService(db).ingest(packagePayloadSchema.parse(single));
    const gate = new ContentIntegrity(db);
    const approved = await gate.load(r.versionId);
    const tampered = single.content.fr.caption.replace('Kaboul', 'Kaboui');
    expect(() => gate.assert('caption', approved, { 'content.fr.caption': tampered })).toThrow(
      ContentMismatchError,
    );
  });

  it('detects a stored payload modified after approval', async () => {
    const r = await new PackagesService(db).ingest(packagePayloadSchema.parse(single));
    const altered = structuredClone(single);
    altered.content.fa.title += '.';
    await db.packageVersion.update({ where: { id: r.versionId }, data: { payload: altered } });
    await expect(new ContentIntegrity(db).load(r.versionId)).rejects.toMatchObject({
      code: 'CONTENT_MISMATCH',
    });
  });
});
