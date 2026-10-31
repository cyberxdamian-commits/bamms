import Link from 'next/link'
import { BadgeCheck, Calendar, FileCheck } from 'lucide-react'
import { POSITIONS, isPositionKey } from '@/lib/positions'

const TOOLS = {
  meetings: {
    href: '/dashboard/admin/meetings',
    label: 'Barangay Meetings',
    hint: 'Schedule meetings, attendees, minutes',
    Icon: Calendar,
    color: 'text-purple-600 bg-purple-50',
  },
  certifications: {
    href: '/dashboard/admin/certifications',
    label: 'Certification Requests',
    hint: 'Clearances, residency, indigency',
    Icon: FileCheck,
    color: 'text-amber-600 bg-amber-50',
  },
} as const

/** Shows the tools a staff member's barangay position unlocks. Renders nothing without one. */
export default function PositionTools({ position }: { position: string | null | undefined }) {
  if (!isPositionKey(position)) return null
  const info = POSITIONS[position]

  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
      <div className="flex items-center gap-3 mb-1 text-blue-600 font-semibold">
        <BadgeCheck size={20} />
        <h2>{info.label}</h2>
      </div>
      <p className="text-xs text-gray-500 mb-2">{info.summary}</p>
      <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mb-4">
        Meetings and certification requests you create are reviewed by the Punong Barangay before they become official.
      </p>
      <div className="space-y-2">
        {info.sections.map((section) => {
          const tool = TOOLS[section]
          return (
            <Link
              key={section}
              href={tool.href}
              className="flex items-center gap-3 p-3 rounded-lg border border-gray-100 hover:border-blue-200 hover:bg-blue-50/40 transition-colors"
            >
              <span className={`p-2 rounded-lg ${tool.color}`}>
                <tool.Icon size={18} />
              </span>
              <span>
                <span className="block text-sm font-bold text-gray-800">{tool.label}</span>
                <span className="block text-xs text-gray-500">{tool.hint}</span>
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
