import { createClient } from '@supabase/supabase-js';

/**
 * Service-role client: bypasses Row Level Security.
 * Server-side only, and only AFTER the caller has been authorized in code.
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing Supabase service configuration');
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
