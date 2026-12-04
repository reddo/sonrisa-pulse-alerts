import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveServiceUrls } from '@sonrisa/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(connectionString?: string): Promise<string[]> {
  const url = connectionString ?? resolveServiceUrls(process.env).databaseUrl;
  const migrationsDir = path.resolve(__dirname, '../migrations');
  const client = new pg.Client({ connectionString: url });

  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS "_schema_migrations" (
        "filename" text PRIMARY KEY,
        "applied_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((f) => f.endsWith('.sql')).sort();
    const appliedNow: string[] = [];

    for (const file of sqlFiles) {
      const existing = await client.query(
        'SELECT 1 FROM "_schema_migrations" WHERE "filename" = $1',
        [file],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const sqlContent = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sqlContent);
        await client.query(
          'INSERT INTO "_schema_migrations" ("filename") VALUES ($1)',
          [file],
        );
        await client.query('COMMIT');
        appliedNow.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return appliedNow;
  } finally {
    await client.end().catch(() => undefined);
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  dotenv.config();
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

  runMigrations()
    .then((applied) => {
      if (applied.length === 0) {
        console.log('[@sonrisa/db:migrate] Schema is already up to date.');
      } else {
        console.log(`[@sonrisa/db:migrate] Applied migrations: ${applied.join(', ')}`);
      }
    })
    .catch((err) => {
      console.error('[@sonrisa/db:migrate] Migration failed:', err);
      process.exit(1);
    });
}
