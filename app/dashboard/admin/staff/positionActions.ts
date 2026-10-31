'use server'

import { revalidatePath } from 'next/cache'
import { assertAccess } from '@/lib/auth/access'
import { createServiceClient } from '@/lib/supabase/service'
import { logActivity } from '@/lib/audit'
import { POSITIONS, isPositionKey, positionLabel } from '@/lib/positions'

type Result = { success: boolean; error?: string }

/**
 * Super Admin only: assign, change, or clear a staff member's barangay position.
 * Staff start unassigned and cannot choose their own: the database also refuses any change to
 * `position` that does not come from an administrator (or this server code).
 */
export async function setStaffPosition(staffId: string, position: string): Promise<Result> {
  try {
    const actor = await assertAccess('admin')
    const next = position === '' ? null : position

    if (next !== null && !isPositionKey(next)) {
      return { success: false, error: 'That position is not valid.' }
    }

    const supabase = createServiceClient()
    const { data: target, error: findError } = await supabase
      .from('profiles')
      .select('first_name, last_name, role, position')
      .eq('id', staffId)
      .maybeSingle()

    if (findError) throw findError
    if (!target) return { success: false, error: 'That staff member was not found.' }
    if (target.role === 'admin') {
      return { success: false, error: 'Administrators already have full access and need no position.' }
    }
    if ((target.position ?? null) === next) return { success: true }

    const { error } = await supabase
      .from('profiles')
      .update({
        position: next,
        position_assigned_at: next ? new Date().toISOString() : null,
      })
      .eq('id', staffId)

    if (error) throw error

    const name = [target.first_name, target.last_name].filter(Boolean).join(' ') || 'a staff member'
    const hadPosition = !!target.position
    await logActivity({
      actor,
      action: next ? (hadPosition ? 'position.changed' : 'position.assigned') : 'position.revoked',
      entityType: 'position',
      entityId: staffId,
      summary: next
        ? hadPosition
          ? `Changed ${name}'s position from "${positionLabel(target.position)}" to "${POSITIONS[next].label}"`
          : `Assigned the position "${POSITIONS[next].label}" to ${name}`
        : `Removed the position "${positionLabel(target.position)}" from ${name}`,
      details: { from: target.position, to: next },
    })

    revalidatePath('/dashboard/admin/staff')
    revalidatePath('/dashboard/admin/activity')
    revalidatePath('/dashboard', 'layout')
    return { success: true }
  } catch (error) {
    console.error('setStaffPosition error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Could not change the position.',
    }
  }
}
