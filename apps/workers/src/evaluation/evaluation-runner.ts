import {
  CORE_QUEUES,
  ingestAndEvaluateEvent,
  type CoreJobQueue,
  type DbClient,
  type PipelineEvaluationOutcome,
} from '@sonrisa/db';
import type { RuntimeEnv } from '@sonrisa/shared';
import {
  toIngestEventDraft,
  type NormalizedEventJobPayload,
} from '../ingest/adapters/types.ts';

export interface EvaluationWorkerDependencies {
  db: DbClient;
  queue: CoreJobQueue;
  runtimeEnv: RuntimeEnv;
  onEvaluated?: (outcome: PipelineEvaluationOutcome) => void;
}

/**
 * Registers the core `event.evaluate` consumer on `CoreJobQueue` (`pg-boss`).
 * Executes rolling-window deduplication, multi-source weighted confirmation,
 * and flat alert rule matching, writing `queued` `alert_dispatches` with ZERO
 * coupling to Email or Slack SDKs.
 */
export async function registerEvaluationWorker(
  deps: EvaluationWorkerDependencies,
): Promise<void> {
  const { apiBaseUrl } = deps.runtimeEnv.resolveUrls();

  await deps.queue.subscribe<NormalizedEventJobPayload>(
    CORE_QUEUES.EVENT_EVALUATE,
    async (jobPayload) => {
      const draft = toIngestEventDraft(jobPayload);
      const outcome = await ingestAndEvaluateEvent(deps.db, draft, { apiBaseUrl });
      deps.onEvaluated?.(outcome);
    },
  );
}
