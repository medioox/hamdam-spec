import { VERSION_STATUS } from '@hamdam/contracts';
import { enqueueStep, transition } from '@hamdam/core';
import { formatsFor } from '@hamdam/render';
import type { Processor } from '../context';

/**
 * Content Worker (Phase 1 in spec §2): re-verify the stored version against its approval hash,
 * move it to `rendering` and fan out one render job per output format.
 */
export const contentProcessor: Processor = async (ctx, data, attempt) => {
  await ctx.runner.run(
    data,
    async () => {
      const approved = await ctx.integrity.load(data.versionId);
      const v = await ctx.db.packageVersion.findUniqueOrThrow({ where: { id: data.versionId } });
      if (v.status === VERSION_STATUS.superseded) return { skipped: 'superseded' };
      await transition(ctx.db, data.versionId, 'rendering', { from: ['validated', 'failed'] });
      const formats = formatsFor(approved.payload.type);
      for (const f of formats)
        await enqueueStep(ctx.queues, ctx.runner, data.versionId, 'render', f);
      return { formats };
    },
    { finalAttempt: attempt.final },
  );
};
