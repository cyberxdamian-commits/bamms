'use server'

import { revalidatePath } from 'next/cache'
import { assertAccess } from '@/lib/auth/access'
import { createServiceClient } from '@/lib/supabase/service'
import { logActivity } from '@/lib/audit'
import { positionLabel } from '@/lib/positions'

type Result = { success: boolean; error?: string }

/**
 * Admin only: take a staff member's position away.
 * Positions are GRANTED only by approving a request (Position Requests page), so there is
 * deliberately no "assign" here. Revoking goes through the same request record so the history
 * stays complete; the database trigger clears the profile.
 */
export async function revokeStaffPosition(staffId: string): Promise<Result> {
  try {
    const actor = await assertAccess('admin')
    const supabase = createServiceClient()

    const { data: target, error: findError } = await supabase
      .from('profiles')
      .select('first_name, last_name, position')
      .eq('id', staffId)
      .maybeSingle()

    if (findError) throw findError
    if (!target) return { success: false, error: 'That staff member was not found.' }
    if (!target.position) return { success: true }

    const { data: approved } = await supabase
      .from('position_requests')
      .select('id')
      .eq('user_id', staffId)
      .eq('status', 'approved')
      .limit(1)
      .maybeSingle()

    if (approved) {
      const { error } = await supabase
        .from('position_requests')
        .update({
          status: 'revoked',
          reviewed_by: actor.id,
          review_note: 'Revoked by an administrator',
        })
        .eq('id', approved.id)
      if (error) throw error
    } else {
      // A position that was set before approvals existed: clear it directly
      const { error } = await supabase
        .from('profiles')
        .update({ position: null, position_assigned_at: null })
        .eq('id', staffId)
      if (error) throw error
    }

    const name = [target.first_name, target.last_name].filter(Boolean).join(' ') || 'a staff member'
    await logActivity({
      actor,
      action: 'position.revoked',
      entityType: 'position',
      entityId: staffId,
      summary: `Revoked ${name}'s position "${positionLabel(target.position)}"`,
      details: { position: target.position, source: 'manage-staff' },
    })

    revalidatePath('/dashboard/admin/staff')
    revalidatePath('/dashboard/admin/position-requests')
    revalidatePath('/dashboard/admin/activity')
    return { success: true }
  } catch (error) {
    console.error('revokeStaffPosition error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Could not revoke the position.',
    }
  }
}
