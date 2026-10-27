import { createServiceClient } from '@/lib/supabase/service';
import { fullName, type CurrentProfile } from '@/lib/auth/access';

export type AuditEntityType =
  | 'position'
  | 'meeting'
  | 'meeting_minutes'
  | 'certification_request'
  | 'profile';

export interface AuditEntry {
  actor: CurrentProfile;
  /** e.g. "certification.created" */
  action: string;
  entityType: AuditEntityType;
  entityId?: string | null;
  /** One readable sentence shown in the Activity Log. */
  summary: string;
  details?: Record<string, unknown>;
}

/**
 * Writes a row to activity_log. Best effort: an audit problem must never break the
 * action the person was doing, so errors are only logged to the server console.
 */
export async function logActivity(entry: AuditEntry): Promise<void> {
  try {
    const supabase = createServiceClient();
    const { error } = await supabase.from('activity_log').insert({
      actor_id: entry.actor.id,
      actor_name: fullName(entry.actor),
      actor_role: entry.actor.role,
      actor_position: entry.actor.position,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      summary: entry.summary,
      details: entry.details ?? {},
    });
    if (error) console.warn('Activity log insert failed:', error.message);
  } catch (error) {
    console.warn('Activity log error:', error);
  }
}
