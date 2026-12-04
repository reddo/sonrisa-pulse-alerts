import dotenv from 'dotenv';
import path from 'node:path';
import { defineConfig } from 'drizzle-kit';
import { resolveServiceUrls } from '@sonrisa/shared';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const { databaseUrl } = resolveServiceUrls(process.env);

export default defineConfig({
  schema: './src/schema.ts',
  out: './migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl,
  },
});
