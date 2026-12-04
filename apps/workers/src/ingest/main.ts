import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import closeWithGrace from 'close-with-grace';
import { PgBossCoreQueue, createDatabaseConnection } from '@sonrisa/db';
import { RuntimeEnv } from '@sonrisa/shared';
import { runIngestionPollCycle } from './ingest-runner.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const TICK_INTERVAL_MS = 15_000;
const runOnce = process.argv.includes('--once');

const runtimeEnv = RuntimeEnv.from(process.env);
const dbConn = createDatabaseConnection();
const queue = new PgBossCoreQueue();

let cycleInFlight = false;
let shuttingDown = false;
let intervalTimer: ReturnType<typeof setInterval> | null = null;

async function executeTick(): Promise<void> {
  if (cycleInFlight || shuttingDown) {
    return;
  }
  cycleInFlight = true;
  try {
    const summaries = await runIngestionPollCycle({
      db: dbConn.db,
      queue,
      runtimeEnv,
    });

    for (const s of summaries) {
      if (s.outcome === 'ok' && s.enqueuedCount > 0) {
        console.log(
          `[@sonrisa/workers:ingest] ${s.slug}: parsed ${s.parsedCount}, enqueued ${s.enqueuedCount} new/revised event(s)`,
        );
      } else if (s.outcome === 'error') {
        console.warn(
          `[@sonrisa/workers:ingest] ${s.slug} poll error: ${s.errorMessage ?? 'unknown'}`,
        );
      }
    }
  } catch (err) {
    console.error('[@sonrisa/workers:ingest] Unexpected poll cycle error:', err);
  } finally {
    cycleInFlight = false;
  }
}

closeWithGrace({ delay: 10_000 }, async ({ signal, err }) => {
  shuttingDown = true;
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
  }
  if (err) {
    console.error('[@sonrisa/workers:ingest] Fatal error during ingestion:', err);
  } else {
    console.log(`[@sonrisa/workers:ingest] ${signal ?? 'shutdown'} received, stopping...`);
  }
  await queue.stop();
  await dbConn.close();
});

async function start(): Promise<void> {
  await queue.start();
  console.log(
    `[@sonrisa/workers:ingest] started (${runOnce ? 'single pass --once' : `scheduler tick every ${TICK_INTERVAL_MS / 1000}s`})`,
  );

  await executeTick();

  if (runOnce) {
    await queue.stop();
    await dbConn.close();
    return;
  }

  intervalTimer = setInterval(() => {
    void executeTick();
  }, TICK_INTERVAL_MS);
}

void start();
