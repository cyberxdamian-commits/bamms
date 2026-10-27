import { redirect } from 'next/navigation'
import { getCurrentProfile } from '@/lib/auth/access'
import { getLatestPositionRequest } from '@/lib/auth/positionRequests'
import PositionSelectForm from './PositionSelectForm'

export const dynamic = 'force-dynamic'

export default async function PositionOnboardingPage() {
  const profile = await getCurrentProfile()

  if (!profile) redirect('/login')
  if (profile.role === 'admin') redirect('/dashboard/admin')
  // Already holds an approved position
  if (profile.position) redirect('/dashboard')

  // A request is already waiting for an administrator
  const latest = await getLatestPositionRequest(profile.id)
  if (latest?.status === 'pending') redirect('/pending-approval')

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex items-center justify-center p-4 font-sans">
      <PositionSelectForm
        firstName={profile.first_name || 'there'}
        wasRejected={latest?.status === 'rejected'}
        rejectedNote={latest?.status === 'rejected' ? latest.review_note : null}
      />
    </div>
  )
}
