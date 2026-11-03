'use server'

import { createClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { assertAccess } from '@/lib/auth/access'
import { logActivity } from '@/lib/audit'
import { sendRegistrationApprovalEmail } from '@/lib/email/emailService'

type Decision = 'approved' | 'rejected'

function createAdminClient() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing Supabase service configuration')
  }
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )
}

export async function getPendingRegistrationRequests() {
  await assertAccess('admin')
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, email, unique_id_number, email_verified')
    .eq('role', 'staff')
    .eq('approval_status', 'pending')
    .order('first_name', { ascending: true })

  if (error) {
    console.error('Pending registration query failed:', error.message)
    throw new Error('Could not load pending registrations.')
  }
  return data ?? []
}

export async function reviewRegistration(userId: string, decision: Decision) {
  const actor = await assertAccess('admin')
  if (!userId || (decision !== 'approved' && decision !== 'rejected')) {
    throw new Error('Invalid registration decision.')
  }

  const supabase = createAdminClient()
  const { data: target, error: lookupError } = await supabase
    .from('profiles')
    .select('id, role, approval_status, email_verified, first_name, last_name, email')
    .eq('id', userId)
    .maybeSingle()

  if (lookupError || !target || target.role !== 'staff' || target.approval_status !== 'pending') {
    throw new Error('This registration is no longer pending.')
  }
  if (decision === 'approved' && !target.email_verified) {
    throw new Error('The person must verify their email before approval.')
  }

  const { data: updated, error } = await supabase
    .from('profiles')
    .update({
      approval_status: decision,
      approval_reviewed_by: actor.id,
      approval_reviewed_at: new Date().toISOString(),
    })
    .eq('id', userId)
    .eq('approval_status', 'pending')
    .select('id')
    .maybeSingle()

  if (error || !updated) {
    console.error('Registration decision failed:', error?.message)
    throw new Error('Could not update this registration.')
  }

  const accountName = [target.first_name, target.last_name].filter(Boolean).join(' ') || 'a registrant'

  if (decision === 'approved') {
    try {
      const emailResult = await sendRegistrationApprovalEmail(target.email, target.first_name || '')
      if (!emailResult.delivered) {
        console.error('Account approval email was not delivered:', emailResult.message)
      }
    } catch (emailError) {
      // The approval decision is already saved; a mail outage must not undo it.
      console.error('Account approval email failed:', emailError)
    }
  }

  await logActivity({
    actor,
    action: decision === 'approved' ? 'registration.approved' : 'registration.rejected',
    entityType: 'profile',
    entityId: userId,
    summary: `${decision === 'approved' ? 'Approved' : 'Rejected'} the registration for ${accountName}`,
  })

  revalidatePath('/dashboard/admin/registrations')
  revalidatePath('/dashboard/admin')
  revalidatePath('/dashboard')
}

export async function deleteRegistration(userId: string) {
  const actor = await assertAccess('admin')
  if (!userId) throw new Error('Invalid account.')

  const supabase = createAdminClient()
  const { data: target, error: lookupError } = await supabase
    .from('profiles')
    .select('id, role, approval_status, first_name, last_name')
    .eq('id', userId)
    .maybeSingle()

  if (lookupError || !target || target.role !== 'staff' || target.approval_status === 'approved') {
    throw new Error('Only pending or rejected registrations can be deleted here.')
  }

  // Remove the profile first because this repository's auth foreign keys may require it.
  const { error: profileError } = await supabase.from('profiles').delete().eq('id', userId)
  if (profileError) {
    console.error('Registration profile deletion failed:', profileError.message)
    throw new Error('Could not delete this registration.')
  }

  const { error: authError } = await supabase.auth.admin.deleteUser(userId)
  if (authError) {
    console.error('Registration auth deletion failed:', authError.message)
    throw new Error('The profile was removed, but the authentication account could not be deleted.')
  }

  const accountName = [target.first_name, target.last_name].filter(Boolean).join(' ') || 'a registrant'
  await logActivity({
    actor,
    action: 'registration.deleted',
    entityType: 'profile',
    entityId: userId,
    summary: `Deleted the unapproved account for ${accountName}`,
  })

  revalidatePath('/dashboard/admin/registrations')
  revalidatePath('/dashboard/admin')
}
