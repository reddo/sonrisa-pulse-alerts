import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveServiceUrls } from '@sonrisa/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

async function main() {
  const { databaseUrl } = resolveServiceUrls(process.env);
  const client = new pg.Client({ connectionString: databaseUrl });

  try {
    await client.connect();
    await client.query('SELECT 1');
    console.log(
      '[@sonrisa/db:seed] PostgreSQL connection verified! (Step 1 scaffold stub — workspace, admin bootstrap, and free sources seed arrive in Step 2.)',
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('[@sonrisa/db:seed] Failed to connect to PostgreSQL:', err);
  process.exit(1);
});
