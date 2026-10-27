'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentProfile } from '@/lib/auth/access'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { logActivity } from '@/lib/audit'
import { POSITIONS, SELECTABLE_POSITIONS, isPositionKey } from '@/lib/positions'

type Result = { success: boolean; error?: string; redirectUrl?: string }

/**
 * Files a REQUEST for a position. It grants nothing: an administrator has to approve it.
 * The insert runs with the person's own session, so the database (Row Level Security)
 * decides whether it is allowed. Nobody can insert an already-approved request or one for
 * someone else, and the position itself can only be set by the approval trigger.
 */
export async function requestPosition(position: string): Promise<Result> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: 'Please sign in again.' }
    if (profile.role === 'admin') return { success: true, redirectUrl: '/dashboard/admin' }
    if (profile.position) return { success: false, error: 'You already hold a position.' }

    if (!isPositionKey(position) || !SELECTABLE_POSITIONS.includes(position)) {
      return { success: false, error: 'Please choose one of the available positions.' }
    }

    const supabase = await createClient()
    const { error } = await supabase
      .from('position_requests')
      .insert({ user_id: profile.id, position })

    if (error) {
      // A request is already waiting (one open request per person)
      if (error.code === '23505') {
        return { success: true, redirectUrl: '/pending-approval' }
      }
      throw error
    }

    // The question has been answered. (This column is admin/server-only, so the server sets it.)
    await createServiceClient()
      .from('profiles')
      .update({ position_prompt_pending: false })
      .eq('id', profile.id)

    await logActivity({
      actor: profile,
      action: 'position.requested',
      entityType: 'position',
      entityId: profile.id,
      summary: `Requested the position "${POSITIONS[position].label}" (waiting for approval)`,
      details: { position },
    })

    revalidatePath('/dashboard', 'layout')
    revalidatePath('/dashboard/admin/position-requests')
    return { success: true, redirectUrl: '/pending-approval' }
  } catch (error) {
    console.error('requestPosition error:', error)
    return { success: false, error: 'Could not submit your request. Please try again.' }
  }
}

/** The person chose not to request a position now. They can request one later. */
export async function skipPositionSelection(): Promise<Result> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: 'Please sign in again.' }
    if (!profile.position_prompt_pending) {
      return { success: true, redirectUrl: profile.role === 'admin' ? '/dashboard/admin' : '/dashboard' }
    }

    const { error } = await createServiceClient()
      .from('profiles')
      .update({ position_prompt_pending: false })
      .eq('id', profile.id)

    if (error) throw error

    await logActivity({
      actor: profile,
      action: 'position.skipped',
      entityType: 'position',
      entityId: profile.id,
      summary: 'Skipped position selection during onboarding',
    })

    revalidatePath('/dashboard', 'layout')
    return { success: true, redirectUrl: '/dashboard' }
  } catch (error) {
    console.error('skipPositionSelection error:', error)
    return { success: false, error: 'Something went wrong. Please try again.' }
  }
}
