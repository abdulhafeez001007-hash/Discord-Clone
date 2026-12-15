import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { closeDatabase, getDb, getSqlClient } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  console.log('[db:migrate] Connecting to Supabase PostgreSQL...');
  const db = getDb();
  const sqlClient = getSqlClient();

  const migrationsFolder = path.resolve(__dirname, './migrations');
  console.log(`[db:migrate] Running Drizzle migrations from ${migrationsFolder}`);
  await migrate(db, { migrationsFolder });
  console.log('[db:migrate] Drizzle schema migrations applied.');

  const rlsSqlPath = path.resolve(__dirname, './sql/0001_rls_and_triggers.sql');
  const rlsSql = await fs.readFile(rlsSqlPath, 'utf8');
  console.log('[db:migrate] Applying RLS policies, foreign keys, and auth triggers...');
  await sqlClient.unsafe(rlsSql);
  console.log('[db:migrate] RLS policies and triggers applied successfully.');
}

main()
  .catch((err) => {
    console.error('[db:migrate] Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
