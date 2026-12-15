import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import * as schema from './schema/index.js';

let client: ReturnType<typeof postgres> | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

function shouldUseSsl(connectionString: string): 'require' | false {
  try {
    const parsed = new URL(connectionString);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return false;
    }
    return 'require';
  } catch {
    return 'require';
  }
}

export function getSqlClient() {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!client) {
    // prepare: false is required when connecting through Supabase Transaction Pooler (port 6543)
    client = postgres(env.DATABASE_URL, {
      prepare: false,
      ssl: shouldUseSsl(env.DATABASE_URL),
      max: 10,
      idle_timeout: 20,
      connect_timeout: 10,
    });
  }
  return client;
}

export function getDb() {
  if (!dbInstance) {
    dbInstance = drizzle(getSqlClient(), { schema });
  }
  return dbInstance;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  if (!env.DATABASE_URL) return false;
  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return true;
  } catch {
    return false;
  }
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.end({ timeout: 5 });
    client = null;
    dbInstance = null;
  }
}
