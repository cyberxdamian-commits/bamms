'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BadgeCheck, Check, Loader2 } from 'lucide-react'
import { POSITIONS, SELECTABLE_POSITIONS, type PositionKey } from '@/lib/positions'
import { requestPosition, skipPositionSelection } from './actions'

export default function PositionSelectForm({
  firstName,
  rejectedNote,
  wasRejected,
}: {
  firstName: string
  /** Shown when the person's previous request was rejected */
  rejectedNote?: string | null
  wasRejected?: boolean
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<PositionKey | null>(null)
  const [saving, setSaving] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const busy = saving || skipping

  async function handleConfirm() {
    if (!selected || busy) return
    setSaving(true)
    setError(null)
    try {
      const result = await requestPosition(selected)
      if (result.success && result.redirectUrl) {
        router.push(result.redirectUrl)
        router.refresh()
      } else {
        setError(result.error || 'Could not save your position.')
      }
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSkip() {
    if (busy) return
    setSkipping(true)
    setError(null)
    try {
      const result = await skipPositionSelection()
      if (result.success && result.redirectUrl) {
        router.push(result.redirectUrl)
        router.refresh()
      } else {
        setError(result.error || 'Something went wrong.')
      }
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setSkipping(false)
    }
  }

  return (
    <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl shadow-2xl w-full max-w-lg border border-white/20 text-white">
      <h1 className="text-2xl font-black uppercase text-center mb-2">Select Your Position</h1>
      <p className="text-blue-100 text-sm text-center mb-2">
        Welcome, {firstName}! Choose the barangay position you hold.
      </p>
      <p className="text-blue-200/80 text-xs text-center mb-6">
        This sends a <b>request</b>. You get access to that position&apos;s tools only after an
        administrator approves it.
      </p>

      {wasRejected && (
        <div className="mb-4 p-3 bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs rounded-lg">
          <p className="font-bold">Your previous request was not approved.</p>
          {rejectedNote && <p className="mt-1">Reason: {rejectedNote}</p>}
          <p className="mt-1">You can submit a new request below.</p>
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-300 text-xs font-bold rounded-lg">
          {error}
        </div>
      )}

      <div className="space-y-3" role="radiogroup" aria-label="Barangay position">
        {SELECTABLE_POSITIONS.map((key) => {
          const info = POSITIONS[key]
          const isSelected = selected === key
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setSelected(key)}
              disabled={busy}
              className={`w-full text-left p-5 rounded-2xl border-2 transition-all ${
                isSelected
                  ? 'border-blue-300 bg-blue-500/20 shadow-lg shadow-blue-900/30'
                  : 'border-white/15 bg-white/5 hover:bg-white/10'
              }`}
            >
              <div className="flex items-start gap-4">
                <div className="bg-blue-600 p-2.5 rounded-xl shrink-0">
                  <BadgeCheck size={22} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-black text-lg">{info.label}</h2>
                    {isSelected && (
                      <span className="bg-blue-400 text-blue-950 rounded-full p-1">
                        <Check size={14} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-blue-200 italic mt-1">{info.appointedBy}</p>
                  <p className="text-sm text-blue-50 mt-3">{info.summary}</p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {info.responsibilities.map((r) => (
                      <span
                        key={r}
                        className="text-[10px] font-bold uppercase tracking-wider bg-white/10 border border-white/15 px-2 py-1 rounded-md"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={handleConfirm}
        disabled={!selected || busy}
        className="mt-6 w-full bg-blue-600 hover:bg-blue-500 py-4 rounded-xl font-bold uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 size={18} className="animate-spin" /> : 'Request Position'}
      </button>

      <button
        type="button"
        onClick={handleSkip}
        disabled={busy}
        className="mt-4 w-full text-[11px] font-bold text-blue-300 hover:text-blue-100 uppercase tracking-[0.2em] transition-colors disabled:opacity-50"
      >
        {skipping ? 'Please wait…' : 'Skip for now'}
      </button>

      <p className="text-[11px] text-blue-300/70 text-center mt-4">
        Pending requests are reviewed by an administrator, such as the Punong Barangay.
      </p>
    </div>
  )
}
