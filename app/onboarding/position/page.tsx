import { redirect } from 'next/navigation'
import { getCurrentProfile } from '@/lib/auth/access'
import PositionSelectForm from './PositionSelectForm'

export const dynamic = 'force-dynamic'

export default async function PositionOnboardingPage() {
  const profile = await getCurrentProfile()

  if (!profile) redirect('/login')
  if (profile.role === 'admin') redirect('/dashboard/admin')
  // Already answered (picked a position or skipped): nothing to do here
  if (!profile.position_prompt_pending) redirect('/dashboard')

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex items-center justify-center p-4 font-sans">
      <PositionSelectForm firstName={profile.first_name || 'there'} />
    </div>
  )
}
