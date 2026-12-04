import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { resolveApiRuntimeConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load app-level .env first, then root .env as fallback; never overwrite shell env vars
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const runtimeConfig = resolveApiRuntimeConfig(process.argv.slice(2), process.env);
const app = createApp({ webOrigins: runtimeConfig.webOrigins });

app.listen(runtimeConfig.port, () => {
  console.log(
    `[@sonrisa/api] listening on http://localhost:${runtimeConfig.port} (CORS allowed: ${runtimeConfig.webOrigins.join(', ')})`,
  );
});
