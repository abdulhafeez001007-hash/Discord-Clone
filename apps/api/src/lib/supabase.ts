import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

function assertSupabaseConfig() {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'Missing Supabase configuration. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.',
    );
  }
}

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  assertSupabaseConfig();
  if (!adminClient) {
    adminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}

/**
 * Creates a stateless per-request/per-operation Supabase anon client so auth signUp/signIn
 * never leaks session state across concurrent HTTP requests on the persistent Node server.
 */
export function createSupabaseAnonClient(): SupabaseClient {
  assertSupabaseConfig();
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
