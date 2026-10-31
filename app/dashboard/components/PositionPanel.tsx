import { BadgeCheck, UserCog } from 'lucide-react'
import { POSITIONS, isPositionKey } from '@/lib/positions'
import PositionTools from './PositionTools'

/**
 * The position area of the staff dashboard.
 *  - position with tools (e.g. Barangay Secretary) -> the tools it unlocks
 *  - position without tools yet                    -> the position and what it covers
 *  - no position                                   -> "unassigned, waiting for the admin"
 * Positions are assigned only by an administrator (Manage Staff); people cannot pick their own.
 */
export default function PositionPanel({ position }: { position: string | null | undefined }) {
  if (isPositionKey(position)) {
    const info = POSITIONS[position]
    if (info.sections.length > 0) return <PositionTools position={position} />

    return (
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
        <div className="flex items-center gap-3 mb-1 text-blue-600 font-semibold">
          <BadgeCheck size={20} />
          <h2>{info.label}</h2>
        </div>
        <p className="text-xs text-gray-500">{info.summary}</p>
        <p className="text-xs text-gray-400 mt-3">No extra tools are enabled for this position yet.</p>
      </div>
    )
  }

  return (
    <div className="bg-amber-50 p-5 rounded-xl border border-amber-200">
      <div className="flex items-center gap-2 text-amber-700 font-bold mb-1">
        <UserCog size={18} /> Role unassigned
      </div>
      <p className="text-xs text-amber-800/80">
        Waiting for the Punong Barangay (administrator) to assign your barangay position. You can keep
        using your attendance and leave tools meanwhile.
      </p>
    </div>
  )
}
