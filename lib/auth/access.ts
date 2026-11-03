import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { canAccessSection, type Section } from '@/lib/positions';

export interface CurrentProfile {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  role: string | null;
  position: string | null;
  approval_status: string;
}

export function fullName(p: Pick<CurrentProfile, 'first_name' | 'last_name'>): string {
  return [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Unknown user';
}

/**
 * The signed-in user's profile, or null.
 * If the position columns do not exist yet (database script not run), it falls back to
 * the basic columns instead of locking everyone out.
 */
export async function getCurrentProfile(): Promise<CurrentProfile | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const full = await supabase
    .from('profiles')
    .select('id, email, first_name, last_name, role, position, approval_status')
    .eq('id', user.id)
    .maybeSingle();

  if (!full.error && full.data) {
    return full.data;
  }

  if (full.error?.code === '42703') {
    const basic = await supabase
      .from('profiles')
      .select('id, email, first_name, last_name, role, position')
      .eq('id', user.id)
      .maybeSingle();
    if (basic.data) {
      return { ...basic.data, position: basic.data.position ?? null, approval_status: 'approved' };
    }
  }
  return null;
}

/** Server-side guard shared by dashboard actions and routes. */
export async function assertApprovedUser(): Promise<CurrentProfile> {
  const profile = await getCurrentProfile();
  if (!profile) throw new Error('Please sign in again.');
  if (profile.approval_status !== 'approved') {
    throw new Error('Your account is waiting for Super Admin approval.');
  }
  return profile;
}

/** For server actions: throws (caught by the action's try/catch) when not allowed. */
export async function assertAccess(section: Section): Promise<CurrentProfile> {
  const profile = await assertApprovedUser();
  if (!canAccessSection(profile.role, profile.position, section)) {
    throw new Error('You do not have permission to do this.');
  }
  return profile;
}

/** For layouts and pages: redirects when not allowed. */
export async function requireSection(section: Section): Promise<CurrentProfile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect('/login');
  if (profile.approval_status !== 'approved') redirect('/account-review');
  if (!canAccessSection(profile.role, profile.position, section)) {
    redirect(profile.role === 'admin' ? '/dashboard/admin' : '/dashboard');
  }
  return profile;
}
