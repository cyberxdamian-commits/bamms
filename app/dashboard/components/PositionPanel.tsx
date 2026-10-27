import Link from 'next/link'
import { Hourglass, UserPlus, XCircle } from 'lucide-react'
import { getLatestPositionRequest } from '@/lib/auth/positionRequests'
import { isPositionKey, positionLabel } from '@/lib/positions'
import PositionTools from './PositionTools'

/**
 * The position area of the staff dashboard:
 *  - approved position  -> the tools it unlocks
 *  - request waiting    -> "pending approval" notice
 *  - request rejected   -> the reason, and a way to ask again
 *  - nothing            -> a quiet link to request a position
 */
export default async function PositionPanel({
  profileId,
  position,
}: {
  profileId: string | undefined
  position: string | null | undefined
}) {
  if (isPositionKey(position)) return <PositionTools position={position} />
  if (!profileId) return null

  const latest = await getLatestPositionRequest(profileId)

  if (latest?.status === 'pending') {
    return (
      <div className="bg-amber-50 p-5 rounded-xl border border-amber-200">
        <div className="flex items-center gap-2 text-amber-700 font-bold mb-1">
          <Hourglass size={18} /> Position pending approval
        </div>
        <p className="text-xs text-amber-800/80 mb-3">
          Your request for {positionLabel(latest.position)} is waiting for an administrator.
        </p>
        <Link href="/pending-approval" className="text-xs font-bold text-amber-800 underline">
          View status
        </Link>
      </div>
    )
  }

  if (latest?.status === 'rejected') {
    return (
      <div className="bg-red-50 p-5 rounded-xl border border-red-200">
        <div className="flex items-center gap-2 text-red-700 font-bold mb-1">
          <XCircle size={18} /> Position request not approved
        </div>
        <p className="text-xs text-red-800/80 mb-3">{latest.review_note || 'No reason was given.'}</p>
        <Link href="/onboarding/position" className="text-xs font-bold text-red-800 underline">
          Request again
        </Link>
      </div>
    )
  }

  return (
    <Link
      href="/onboarding/position"
      className="flex items-center gap-3 bg-white p-4 rounded-xl border border-dashed border-gray-300 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
    >
      <UserPlus size={18} className="text-blue-500" />
      <span className="text-sm text-gray-600">
        <b className="text-gray-800">Barangay official?</b> Request your position
      </span>
    </Link>
  )
}
