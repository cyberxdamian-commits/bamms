'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { useAttendanceUpdates } from '@/lib/realtime/hooks'
import type { AttendanceReport } from './actions/attendance'

interface AttendanceTableProps {
  reports: AttendanceReport[]
}

function formatTime(dateString: string | null): string {
  if (!dateString) return '--:--:--'
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return '--:--:--'
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

export function AttendanceTable({ reports }: AttendanceTableProps) {
  const [search, setSearch] = useState('')
  const [recentIds, setRecentIds] = useState<Set<string>>(() => new Set())

  useAttendanceUpdates(
    undefined,
    (record) => {
      if (typeof record.id !== 'string') return
      const id = record.id
      setRecentIds((previous) => new Set(previous).add(id))
      window.setTimeout(() => {
        setRecentIds((previous) => {
          const next = new Set(previous)
          next.delete(id)
          return next
        })
      }, 6000)
    },
  )

  const filteredReports = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return reports
    return reports.filter((row) =>
      `${row.profiles.first_name} ${row.profiles.last_name} ${row.profiles.unique_id_number}`
        .toLocaleLowerCase()
        .includes(query),
    )
  }, [reports, search])

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-[#1A4480]/10 overflow-hidden" aria-label="Attendance records">
      <div className="p-4 border-b border-[#1A4480]/10">
        <label className="relative block w-full max-w-md">
          <span className="sr-only">Search staff by name or ID</span>
          <Search size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by staff name or ID"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-gray-900 outline-none transition focus:border-[#1A4480] focus:bg-white focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <p className="mt-2 text-xs text-gray-500" aria-live="polite">
          {search ? `${filteredReports.length} matching records` : `${reports.length} records`}
        </p>
      </div>

      {filteredReports.length === 0 ? (
        <div className="px-6 py-16 text-center text-sm text-gray-500 font-medium">
          {search ? 'No attendance records match that search.' : 'No attendance records found for this selection.'}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:hidden" aria-label="Attendance cards">
            {filteredReports.map((row) => {
              const highlighted = recentIds.has(row.id)
              return (
                <li
                  key={row.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    highlighted ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/dashboard/admin/staff/${row.profiles.unique_id_number}`}
                      className="min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4480]"
                    >
                      <span className="block truncate font-bold text-gray-900">
                        {row.profiles.first_name} {row.profiles.last_name}
                      </span>
                      <span className="mt-1 block font-mono text-xs text-gray-500">
                        ID {row.profiles.unique_id_number}
                      </span>
                    </Link>
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${
                      row.clock_out
                        ? 'border-gray-200 bg-gray-100 text-gray-600'
                        : 'border-green-200 bg-green-50 text-green-700'
                    }`}>
                      {row.clock_out ? 'Finished' : 'Working'}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-slate-100 pt-3 text-sm">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Date</div>
                      <div className="mt-1 font-medium text-gray-800">{row.date}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Location</div>
                      <div className="mt-1 font-medium text-gray-800">{row.work_from_home ? 'Work from home' : 'On-site'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Clock in</div>
                      <div className="mt-1 font-semibold text-[#1A4480]">{formatTime(row.check_in)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Clock out</div>
                      <div className="mt-1 font-semibold text-gray-800">{row.clock_out ? formatTime(row.clock_out) : '—'}</div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="text-gray-500">Duration</span>
                    <span className="font-mono font-bold text-gray-800">{row.duration}</span>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-left">
              <thead className="bg-gradient-to-r from-[#1A4480]/5 to-blue-50/5 border-b border-[#1A4480]/10">
                <tr>
                  <th className="px-6 py-5 text-xs font-bold text-[#1A4480] uppercase tracking-widest">Staff Member</th>
                  <th className="px-6 py-5 text-xs font-bold text-[#1A4480] uppercase tracking-widest">Date</th>
                  <th className="px-6 py-5 text-xs font-bold text-[#1A4480] uppercase tracking-widest">In/Out Times</th>
                  <th className="px-6 py-5 text-xs font-bold text-[#1A4480] uppercase tracking-widest">Duration</th>
                  <th className="px-6 py-5 text-xs font-bold text-[#1A4480] uppercase tracking-widest">Location</th>
                  <th className="px-6 py-5 text-xs font-bold text-[#1A4480] uppercase tracking-widest">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A4480]/5">
                {filteredReports.map((row) => (
                  <tr
                    key={row.id}
                    className={`group transition-colors ${
                      recentIds.has(row.id) ? 'bg-emerald-50 ring-1 ring-inset ring-emerald-200' : 'hover:bg-[#1A4480]/5'
                    }`}
                  >
                    <td className="px-6 py-4">
                      <Link href={`/dashboard/admin/staff/${row.profiles.unique_id_number}`} className="block group-hover:text-[#1A4480] transition-colors">
                        <div className="font-bold">{row.profiles.first_name} {row.profiles.last_name}</div>
                        <div className="text-xs text-gray-400 font-mono tracking-tighter">{row.profiles.unique_id_number}</div>
                      </Link>
                    </td>
                    <td className="px-6 py-4 text-gray-600 font-medium">{row.date}</td>
                    <td className="px-4 py-4">
                      <div className="text-[11px] font-bold text-[#1A4480] uppercase">IN: {formatTime(row.check_in)}</div>
                      {row.clock_out ? (
                        <div className="text-[11px] font-bold text-orange-600 uppercase">OUT: {formatTime(row.clock_out)}</div>
                      ) : (
                        <div className="text-[10px] font-black text-green-600 mt-1 tracking-tighter">● CLOCKED IN</div>
                      )}
                    </td>
                    <td className="px-6 py-4 font-mono font-bold text-gray-700">{row.duration}</td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                        row.work_from_home ? 'bg-purple-50 text-purple-600 border-purple-100' : 'bg-[#1A4480]/10 text-[#1A4480] border-[#1A4480]/20'
                      }`}>
                        {row.work_from_home ? 'WFH' : 'On-Site'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                        row.clock_out ? 'bg-gray-100 text-gray-500 border-gray-200' : 'bg-green-50 text-green-700 border-green-100'
                      }`}>
                        {row.clock_out ? 'Finished' : 'Working'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
