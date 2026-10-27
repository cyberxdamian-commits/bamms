'use server'

import { revalidatePath } from 'next/cache'
import { assertAccess } from '@/lib/auth/access'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { logActivity } from '@/lib/audit'
import { positionLabel } from '@/lib/positions'

type Result = { success: boolean; error?: string }

function cleanNote(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 500) : ''
}

async function personName(userId: string): Promise<string> {
  const { data } = await createServiceClient()
    .from('profiles')
    .select('first_name, last_name')
    .eq('id', userId)
    .maybeSingle()
  return [data?.first_name, data?.last_name].filter(Boolean).join(' ') || 'a user'
}

function refresh() {
  revalidatePath('/dashboard/admin/position-requests')
  revalidatePath('/dashboard/admin/activity')
  revalidatePath('/dashboard/admin/staff')
  revalidatePath('/dashboard', 'layout')
}

/**
 * Approve or reject a pending request.
 * The update runs with the administrator's OWN session. The database only accepts it from an
 * admin (Row Level Security), stamps who reviewed it, and, on approval, grants the position
 * through a trigger. This function never writes the position itself.
 */
export async function reviewPositionRequest(
  requestId: string,
  decision: 'approved' | 'rejected',
  reviewNote: string
): Promise<Result> {
  try {
    const actor = await assertAccess('admin')
    if (decision !== 'approved' && decision !== 'rejected') {
      return { success: false, error: 'Please choose approve or reject.' }
    }

    const supabase = await createClient()
    const { data: request, error: findError } = await supabase
      .from('position_requests')
      .select('id, user_id, position, status')
      .eq('id', requestId)
      .maybeSingle()

    if (findError) throw findError
    if (!request) return { success: false, error: 'That request was not found.' }
    if (request.status !== 'pending') {
      return { success: false, error: 'This request has already been reviewed.' }
    }

    const { data: updated, error } = await supabase
      .from('position_requests')
      .update({ status: decision, review_note: cleanNote(reviewNote) || null })
      .eq('id', requestId)
      .eq('status', 'pending')
      .select('id')

    if (error) throw error
    if (!updated || updated.length === 0) {
      throw new Error('The request could not be updated. Database rules may be blocking it.')
    }

    const name = await personName(request.user_id)
    const label = positionLabel(request.position)
    await logActivity({
      actor,
      action: decision === 'approved' ? 'position.approved' : 'position.rejected',
      entityType: 'position',
      entityId: request.user_id,
      summary:
        decision === 'approved'
          ? `Approved ${name}'s request for "${label}"`
          : `Rejected ${name}'s request for "${label}"`,
      details: { position: request.position, note: cleanNote(reviewNote) || null },
    })

    refresh()
    return { success: true }
  } catch (error) {
    console.error('reviewPositionRequest error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Could not review the request.',
    }
  }
}

/** Takes an approved position away again (the database trigger clears it). */
export async function revokePositionRequest(requestId: string, reason: string): Promise<Result> {
  try {
    const actor = await assertAccess('admin')
    const supabase = await createClient()

    const { data: request, error: findError } = await supabase
      .from('position_requests')
      .select('id, user_id, position, status')
      .eq('id', requestId)
      .maybeSingle()

    if (findError) throw findError
    if (!request) return { success: false, error: 'That request was not found.' }
    if (request.status !== 'approved') {
      return { success: false, error: 'Only an approved position can be revoked.' }
    }

    const { data: updated, error } = await supabase
      .from('position_requests')
      .update({ status: 'revoked', review_note: cleanNote(reason) || 'Revoked by an administrator' })
      .eq('id', requestId)
      .eq('status', 'approved')
      .select('id')

    if (error) throw error
    if (!updated || updated.length === 0) throw new Error('The position could not be revoked.')

    await logActivity({
      actor,
      action: 'position.revoked',
      entityType: 'position',
      entityId: request.user_id,
      summary: `Revoked ${await personName(request.user_id)}'s position "${positionLabel(request.position)}"`,
      details: { reason: cleanNote(reason) || null },
    })

    refresh()
    return { success: true }
  } catch (error) {
    console.error('revokePositionRequest error:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Could not revoke the position.',
    }
  }
}
