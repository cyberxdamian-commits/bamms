'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentProfile } from '@/lib/auth/access'
import { createServiceClient } from '@/lib/supabase/service'
import { logActivity } from '@/lib/audit'
import { POSITIONS, SELECTABLE_POSITIONS, isPositionKey } from '@/lib/positions'

type Result = { success: boolean; error?: string; redirectUrl?: string }

/** Saves the position a new user picked on the onboarding screen. */
export async function selectPosition(position: string): Promise<Result> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: 'Please sign in again.' }
    if (profile.role === 'admin') {
      return { success: true, redirectUrl: '/dashboard/admin' }
    }

    // Only people still waiting to answer may choose. This stops anyone from
    // re-assigning themselves later; after onboarding only an admin can change it.
    if (!profile.position_prompt_pending) {
      return { success: false, error: 'Your position has already been set.' }
    }

    if (!isPositionKey(position) || !SELECTABLE_POSITIONS.includes(position)) {
      return { success: false, error: 'Please choose one of the available positions.' }
    }

    const supabase = createServiceClient()
    const { error } = await supabase
      .from('profiles')
      .update({
        position,
        position_assigned_at: new Date().toISOString(),
        position_prompt_pending: false,
      })
      .eq('id', profile.id)

    if (error) throw error

    await logActivity({
      actor: { ...profile, position },
      action: 'position.assigned',
      entityType: 'position',
      entityId: profile.id,
      summary: `Selected the position "${POSITIONS[position].label}" during onboarding`,
      details: { position, source: 'onboarding' },
    })

    revalidatePath('/dashboard', 'layout')
    return { success: true, redirectUrl: '/dashboard' }
  } catch (error) {
    console.error('selectPosition error:', error)
    return { success: false, error: 'Could not save your position. Please try again.' }
  }
}

/** The person chose not to pick a position now. An admin can assign one later. */
export async function skipPositionSelection(): Promise<Result> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: 'Please sign in again.' }
    if (!profile.position_prompt_pending) {
      return { success: true, redirectUrl: profile.role === 'admin' ? '/dashboard/admin' : '/dashboard' }
    }

    const supabase = createServiceClient()
    const { error } = await supabase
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
