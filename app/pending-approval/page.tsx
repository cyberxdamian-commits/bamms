import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CheckCircle2, Hourglass, ShieldCheck, XCircle } from 'lucide-react'
import { getCurrentProfile } from '@/lib/auth/access'
import { getLatestPositionRequest } from '@/lib/auth/positionRequests'
import { POSITIONS, isPositionKey } from '@/lib/positions'
import { signOut } from '@/app/login/action'
import { APP_TIME_ZONE, formatTime, parseTimestamp } from '@/lib/utils/datetime'

export const dynamic = 'force-dynamic'

function stamp(value: string | null): string {
  const d = parseTimestamp(value)
  if (!d) return ''
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(d)
  return `${day} at ${formatTime(d)}`
}

function Step({ state, title, hint }: { state: 'done' | 'current' | 'todo'; title: string; hint: string }) {
  return (
    <li className="flex gap-3">
      <span
        className={`mt-0.5 h-6 w-6 shrink-0 rounded-full flex items-center justify-center text-[11px] font-black ${
          state === 'done'
            ? 'bg-green-400 text-green-950'
            : state === 'current'
              ? 'bg-amber-300 text-amber-950 animate-pulse'
              : 'bg-white/15 text-white/60'
        }`}
      >
        {state === 'done' ? '✓' : state === 'current' ? '…' : ''}
      </span>
      <div>
        <p className={`text-sm font-bold ${state === 'todo' ? 'text-white/60' : 'text-white'}`}>{title}</p>
        <p className="text-xs text-blue-200/80">{hint}</p>
      </div>
    </li>
  )
}

export default async function PendingApprovalPage() {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (profile.role === 'admin') redirect('/dashboard/admin/position-requests')
  if (profile.position) redirect('/dashboard')

  const request = await getLatestPositionRequest(profile.id)
  // Nothing requested yet: back to the selection screen
  if (!request || request.status === 'revoked' || request.status === 'approved') {
    redirect(profile.position_prompt_pending ? '/onboarding/position' : '/dashboard')
  }

  const info = isPositionKey(request.position) ? POSITIONS[request.position] : null
  const label = info?.label ?? 'the requested position'
  const pending = request.status === 'pending'

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A4480] via-[#1a3a60] to-[#0f2344] flex items-center justify-center p-4 font-sans">
      <div className="bg-white/10 backdrop-blur-md p-8 rounded-3xl shadow-2xl w-full max-w-lg border border-white/20 text-white">
        <div className="flex justify-center mb-4">
          <div className={`p-4 rounded-2xl ${pending ? 'bg-amber-400/20' : 'bg-red-400/20'}`}>
            {pending ? <Hourglass size={36} className="text-amber-300" /> : <XCircle size={36} className="text-red-300" />}
          </div>
        </div>

        <h1 className="text-2xl font-black uppercase text-center mb-2">
          {pending ? 'Pending Approval' : 'Request Not Approved'}
        </h1>
        <p className="text-blue-100 text-sm text-center mb-6">
          {pending
            ? `Hi ${profile.first_name || 'there'}, your request for ${label} is waiting for an administrator to review it.`
            : `Hi ${profile.first_name || 'there'}, your request for ${label} was not approved.`}
        </p>

        {pending ? (
          <>
            <ol className="space-y-4 bg-white/5 border border-white/10 rounded-2xl p-5 mb-5">
              <Step state="done" title="Request submitted" hint={stamp(request.requested_at)} />
              <Step
                state="current"
                title="Under review"
                hint="An administrator, such as the Punong Barangay, will approve or decline it."
              />
              <Step
                state="todo"
                title="Access activated"
                hint={info ? `Unlocks: ${info.responsibilities.join(', ')}.` : 'Your position tools will appear in your menu.'}
              />
            </ol>
            <div className="flex items-start gap-3 text-xs text-blue-200/90 bg-blue-500/10 border border-blue-300/20 rounded-xl p-3 mb-5">
              <ShieldCheck size={16} className="shrink-0 mt-0.5" />
              <p>
                Until it is approved you cannot open official records, meeting minutes, or certification requests.
                You can keep using your regular staff dashboard.
              </p>
            </div>
          </>
        ) : (
          <div className="bg-red-500/10 border border-red-300/20 rounded-2xl p-5 mb-5 text-sm">
            <p className="font-bold text-red-200 mb-1">Reviewed {stamp(request.reviewed_at)}</p>
            <p className="text-blue-50">{request.review_note || 'No reason was given.'}</p>
          </div>
        )}

        <div className="space-y-3">
          <Link
            href="/dashboard"
            className="flex items-center justify-center gap-2 w-full bg-blue-600 hover:bg-blue-500 py-3.5 rounded-xl font-bold uppercase tracking-widest text-sm transition-all"
          >
            <CheckCircle2 size={16} /> Go to my dashboard
          </Link>
          {!pending && (
            <Link
              href="/onboarding/position"
              className="block w-full text-center border border-white/25 hover:bg-white/10 py-3.5 rounded-xl font-bold uppercase tracking-widest text-sm transition-all"
            >
              Request again
            </Link>
          )}
        </div>

        <form action={signOut} className="mt-5 text-center">
          <button
            type="submit"
            className="text-[11px] font-bold text-blue-300 hover:text-blue-100 uppercase tracking-[0.2em] transition-colors"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  )
}
