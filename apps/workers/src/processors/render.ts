import { ContentMismatchError, textHash, VERSION_STATUS } from '@hamdam/contracts';
import { enqueueStep, PermanentError, transition } from '@hamdam/core';
import { jobKey } from '@hamdam/queue';
import { FormatName, formatsFor, planOutputs, RenderError } from '@hamdam/render';
import type { Processor, WorkerContext } from '../context';

export const assetKey = (
  packageId: string,
  version: number,
  kind: string,
  format: string,
  index: number,
) => `packages/${packageId}/v${version}/${kind}-${format}-${index}.png`;

/**
 * Render Worker (Parts 2.1–2.6): render every output of one (version, format), verify the text read
 * back from the DOM against approved text, upload to object storage and record the asset.
 * Already-recorded assets are skipped, so a retry only redoes what is missing.
 */
export const renderProcessor: Processor = async (ctx, data, attempt) => {
  try {
    await ctx.runner.run(data, () => renderFormat(ctx, data.versionId, data.format as FormatName), {
      finalAttempt: attempt.final,
    });
  } catch (e) {
    if (e instanceof PermanentError || e instanceof ContentMismatchError || attempt.final) {
      const changed = await transition(ctx.db, data.versionId, 'failed', {
        from: ['rendering'],
        data: {
          step: 'render',
          format: data.format,
          code: (e as { code?: string }).code ?? 'ERROR',
          message: (e as Error).message,
        },
      });
      if (changed) await enqueueStep(ctx.queues, ctx.runner, data.versionId, 'notify', 'failed');
    }
    throw e;
  }
  await fanIn(ctx, data.versionId);
};

async function renderFormat(ctx: WorkerContext, versionId: string, format: FormatName) {
  const approved = await ctx.integrity.load(versionId);
  const v = await ctx.db.packageVersion.findUniqueOrThrow({ where: { id: versionId } });
  if (v.status === VERSION_STATUS.superseded) return { skipped: 'superseded' };

  const outputs = planOutputs(approved.payload, format);
  const images = new Map<string, string>();
  const keys: string[] = [];
  for (const o of outputs) {
    const existing = await ctx.db.asset.findUnique({
      where: { versionId_kind_format_index: { versionId, kind: o.kind, format, index: o.index } },
    });
    if (existing) {
      keys.push(existing.storageKey);
      continue;
    }
    let image: string | undefined;
    if (o.request.imageUrl) {
      image = images.get(o.request.imageUrl) ?? (await ctx.loadImage(o.request.imageUrl));
      images.set(o.request.imageUrl, image);
    }
    let res;
    try {
      res = await ctx.renderer.render({ ...o.request, image });
    } catch (e) {
      if (e instanceof RenderError) throw new PermanentError(e.code, e.message, e.details);
      throw e;
    }
    ctx.integrity.assert('render', approved, res.producedText); // CONTENT_MISMATCH stops the job

    const key = assetKey(v.packageId, v.version, o.kind, format, o.index);
    const stored = await ctx.storage.put(key, res.png, 'image/png');
    await ctx.db.asset.upsert({
      where: { versionId_kind_format_index: { versionId, kind: o.kind, format, index: o.index } },
      create: {
        versionId,
        kind: o.kind,
        format,
        index: o.index,
        storageKey: key,
        mimeType: 'image/png',
        width: res.width,
        height: res.height,
        bytes: stored.bytes,
        sha256: res.sha256,
        textHash: textHash(res.producedText),
      },
      update: {},
    });
    keys.push(key);
  }
  return { assets: keys };
}

/** When every render job of the version has succeeded, move to `rendered` exactly once. */
async function fanIn(ctx: WorkerContext, versionId: string) {
  const v = await ctx.db.packageVersion.findUniqueOrThrow({
    where: { id: versionId },
    include: { package: true },
  });
  const expected = formatsFor(v.package.type as 'single' | 'short').map((f) =>
    jobKey(versionId, 'render', f),
  );
  const done = await ctx.db.job.count({
    where: { idempotencyKey: { in: expected }, status: 'succeeded' },
  });
  if (done !== expected.length) return;
  if (await transition(ctx.db, versionId, 'rendered', { from: ['rendering'] })) {
    ctx.log.info({ versionId }, 'version rendered');
    await onRendered(ctx, versionId);
  }
}

/** Part 3.1: preview to Telegram for review. */
export async function onRendered(ctx: WorkerContext, versionId: string): Promise<void> {
  await enqueueStep(ctx.queues, ctx.runner, versionId, 'notify', 'preview');
}
