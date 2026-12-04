import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import closeWithGrace from 'close-with-grace';
import { PgBossCoreQueue, createDatabaseConnection } from '@sonrisa/db';
import { RuntimeEnv } from '@sonrisa/shared';
import { registerEvaluationWorker } from './evaluation-runner.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const runtimeEnv = RuntimeEnv.from(process.env);
const dbConn = createDatabaseConnection();
const queue = new PgBossCoreQueue();

closeWithGrace({ delay: 10_000 }, async ({ signal, err }) => {
  if (err) {
    console.error('[@sonrisa/workers:evaluation] Fatal worker error:', err);
  } else {
    console.log(
      `[@sonrisa/workers:evaluation] ${signal ?? 'shutdown'} received, draining pg-boss worker...`,
    );
  }
  await queue.stop();
  await dbConn.close();
});

async function start(): Promise<void> {
  await queue.start();
  await registerEvaluationWorker({
    db: dbConn.db,
    queue,
    runtimeEnv,
    onEvaluated: (outcome) => {
      if (outcome.newlyConfirmed || outcome.dispatchesCreated.length > 0) {
        console.log(
          `[@sonrisa/workers:evaluation] Confirmed "${outcome.dedupGroup.canonicalTitle}" (weight=${outcome.dedupGroup.combinedWeight}, queued ${outcome.dispatchesCreated.length} dispatch(es))`,
        );
      }
    },
  });

  console.log('[@sonrisa/workers:evaluation] subscribed to pg-boss queue "event.evaluate"');
}

void start();
