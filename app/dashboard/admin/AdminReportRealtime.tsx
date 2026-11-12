'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAttendanceUpdates } from '@/lib/realtime/hooks'

interface AdminReportRealtimeProps {
  children: React.ReactNode
}

interface AttendanceToast {
  id: number
  message: string
}

/**
 * Refresh the server rendered attendance data when a kiosk write arrives.
 * router.refresh() keeps the current document and its client state mounted.
 */
export function AdminReportRealtime({ children }: AdminReportRealtimeProps) {
  const router = useRouter()
  const [toast, setToast] = useState<AttendanceToast | null>(null)

  useAttendanceUpdates(
    (record) => {
      setToast({
        id: Date.now(),
        message: record.clock_out
          ? 'A staff member clocked out. Attendance report updated.'
          : 'A staff member attendance record was updated.',
      })
      router.refresh()
    },
    () => {
      setToast({
        id: Date.now(),
        message: 'A staff member clocked in. Attendance report updated.',
      })
      router.refresh()
    }
  )

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  return (
    <>
      {children}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="fixed right-4 top-4 z-50 max-w-sm rounded-xl bg-[#1A4480] px-5 py-4 text-sm font-semibold text-white shadow-xl"
        >
          {toast.message}
        </div>
      )}
    </>
  )
}
