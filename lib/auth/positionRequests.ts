import { createClient } from '@/lib/supabase/server';

export type PositionRequestStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

export interface PositionRequestRow {
  id: string;
  user_id: string;
  position: string;
  status: PositionRequestStatus;
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
}

/**
 * The person's most recent position request (read with THEIR session, so the database
 * only ever returns their own). Returns null if none, or if the table does not exist yet.
 */
export async function getLatestPositionRequest(userId: string): Promise<PositionRequestRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('position_requests')
    .select('id, user_id, position, status, requested_at, reviewed_at, review_note')
    .eq('user_id', userId)
    .order('requested_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return null;
  return (data as PositionRequestRow | null) ?? null;
}
