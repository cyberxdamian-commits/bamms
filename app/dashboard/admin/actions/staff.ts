'use server'

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { assertAccess } from '@/lib/auth/access';
import { logActivity } from '@/lib/audit';

// Fetch All Staff Profiles
export async function getStaffProfiles() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('last_name', { ascending: true });

  if (error) {
    console.error('Database Error:', error.message);
    throw new Error('Failed to fetch staff profiles');
  }

  return data;
}

// Delete Staff Member
export async function deleteStaff(userId: string) {
  // Only administrators may delete staff, and nobody can delete their own account here
  const actor = await assertAccess('admin');
  if (userId === actor.id) {
    throw new Error("You can't delete your own account.");
  }

  const supabase = await createClient();
  const { data: target } = await supabase
    .from('profiles')
    .select('first_name, last_name')
    .eq('id', userId)
    .maybeSingle();

  try {
    // Delete the profile from the profiles table first (due to FK constraints)
    const { error: profileError, count: deletedCount } = await supabase
      .from('profiles')
      .delete()
      .eq('id', userId);

    if (profileError) {
      console.error('Profile Delete Error:', profileError.message);
      throw new Error(`Failed to delete staff profile: ${profileError.message}`);
    }

    if (deletedCount === 0) {
      console.warn('No profiles deleted - staff member may not exist or RLS policy blocking deletion');
      throw new Error('Staff member not found or deletion blocked by policy');
    }

    console.log(`Successfully deleted profile for user ${userId}`);

    // Delete the user from auth after profile is deleted
    const { error: authError } = await supabase.auth.admin.deleteUser(userId);
    
    if (authError) {
      console.error('Auth Delete Error:', authError.message);
      // Profile is deleted but auth user deletion failed - still return success but log warning
      console.warn('Profile deleted but auth user deletion failed - user record may still exist in auth');
    } else {
      console.log(`Successfully deleted auth user ${userId}`);
    }

    await logActivity({
      actor,
      action: 'staff.deleted',
      entityType: 'profile',
      entityId: userId,
      summary: `Deleted the account of ${
        [target?.first_name, target?.last_name].filter(Boolean).join(' ') || 'a staff member'
      }`,
    });

    // Revalidate the staff page to refresh the data
    revalidatePath('/dashboard/admin/staff');
    
    return { success: true };
  } catch (error) {
    console.error('Delete Staff Error:', error);
    throw error;
  }
}

// Update Staff Member
export async function updateStaff(
  userId: string,
  updates: {
    first_name?: string;
    last_name?: string;
    email?: string;
    role?: string;
  }
) {
  // Only administrators may edit staff (this used to rely on database rules alone)
  const actor = await assertAccess('admin');
  const supabase = await createClient();

  // Only these fields can be changed, and a role must be one of the two known values
  const allowed: { first_name?: string; last_name?: string; email?: string; role?: 'admin' | 'staff' } = {};
  if (typeof updates.first_name === 'string') allowed.first_name = updates.first_name.trim();
  if (typeof updates.last_name === 'string') allowed.last_name = updates.last_name.trim();
  if (typeof updates.email === 'string') allowed.email = updates.email.trim();
  if (updates.role !== undefined) {
    if (updates.role !== 'admin' && updates.role !== 'staff') {
      throw new Error('Role must be either admin or staff.');
    }
    allowed.role = updates.role;
  }

  // Stops an administrator from locking everyone out by demoting themselves
  if (userId === actor.id && allowed.role && allowed.role !== actor.role) {
    throw new Error("You can't change your own role. Ask another administrator.");
  }

  const { data: before } = await supabase
    .from('profiles')
    .select('first_name, last_name, role')
    .eq('id', userId)
    .maybeSingle();

  // Update the profile in the profiles table
  const { error: profileError } = await supabase
    .from('profiles')
    .update(allowed)
    .eq('id', userId);

  if (profileError) {
    console.error('Profile Update Error:', profileError.message);
    throw new Error('Failed to update staff profile');
  }

  if (allowed.role && before && before.role !== allowed.role) {
    const name = [before.first_name, before.last_name].filter(Boolean).join(' ') || 'a staff member';
    await logActivity({
      actor,
      action: 'role.changed',
      entityType: 'profile',
      entityId: userId,
      summary: `Changed the role of ${name} from ${before.role} to ${allowed.role}`,
      details: { from: before.role, to: allowed.role },
    });
  }

  // If email was changed, try to update auth email as well
  if (allowed.email) {
    try {
      await supabase.auth.admin.updateUserById(userId, {
        email: allowed.email,
      });
    } catch (authError) {
      // Log the error but don't fail - the profile email was updated successfully
      console.warn('Auth email update warning (profile email updated):', authError);
      // Only throw if we absolutely cannot update the profile email
    }
  }

  return { success: true };
}
