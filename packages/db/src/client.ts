import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { resolveServiceUrls } from '@sonrisa/shared';
import * as schema from './schema.ts';

export type DbClient = NodePgDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<DbClient['transaction']>[0]>[0];
export type DbExecutor = DbClient | DbTransaction;
export type DbPool = pg.Pool;

export interface DatabaseConnection {
  pool: pg.Pool;
  db: DbClient;
  close: () => Promise<void>;
}

let sharedConnection: DatabaseConnection | null = null;

export function createDatabaseConnection(connectionString?: string): DatabaseConnection {
  const url = connectionString ?? resolveServiceUrls(process.env).databaseUrl;
  const pool = new pg.Pool({
    connectionString: url,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  pool.on('error', (err) => {
    console.error('[@sonrisa/db] Idle PostgreSQL pool client error:', err);
  });

  const db = drizzle(pool, { schema });

  return {
    pool,
    db,
    close: async () => {
      await pool.end();
    },
  };
}

export function getSharedDatabaseConnection(): DatabaseConnection {
  if (!sharedConnection) {
    sharedConnection = createDatabaseConnection();
  }
  return sharedConnection;
}
