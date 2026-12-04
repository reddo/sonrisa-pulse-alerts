import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import closeWithGrace from 'close-with-grace';
import { createDatabaseConnection } from '@sonrisa/db';
import { createApp } from './app.ts';
import { resolveApiRuntimeConfig } from './config.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load app-level .env first, then root .env as fallback; never overwrite shell env vars
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const runtimeConfig = resolveApiRuntimeConfig(process.argv.slice(2), process.env);
const dbConn = createDatabaseConnection();
let shuttingDown = false;

const app = createApp({
  db: dbConn.db,
  pool: dbConn.pool,
  env: process.env,
  runtimeConfig,
  isShuttingDown: () => shuttingDown,
});

const server = app.listen(runtimeConfig.port, () => {
  console.log(
    `[@sonrisa/api] listening on ${runtimeConfig.apiBaseUrl} (CORS allowed: ${runtimeConfig.webOrigins.join(', ')})`,
  );
});

closeWithGrace({ delay: 10_000 }, async ({ signal, err }) => {
  shuttingDown = true;
  if (err) {
    console.error('[@sonrisa/api] Fatal error triggered graceful shutdown:', err);
  } else {
    console.log(`[@sonrisa/api] ${signal ?? 'shutdown'} received, draining connections...`);
  }

  await new Promise<void>((resolve, reject) => {
    server.close((closeErr) => (closeErr ? reject(closeErr) : resolve()));
  });

  await dbConn.close();
});
