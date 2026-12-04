import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabaseConnection } from '@sonrisa/db';
import { createApp } from './app.js';
import { resolveApiRuntimeConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load app-level .env first, then root .env as fallback; never overwrite shell env vars
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const runtimeConfig = resolveApiRuntimeConfig(process.argv.slice(2), process.env);
const dbConn = createDatabaseConnection();

const app = createApp({
  db: dbConn.db,
  pool: dbConn.pool,
  env: process.env,
  runtimeConfig,
});

const server = app.listen(runtimeConfig.port, () => {
  console.log(
    `[@sonrisa/api] listening on ${runtimeConfig.apiBaseUrl} (CORS allowed: ${runtimeConfig.webOrigins.join(', ')})`,
  );
});

async function shutdown() {
  server.close();
  await dbConn.close().catch(() => undefined);
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
