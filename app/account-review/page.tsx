import { redirect } from 'next/navigation'
import { signOut } from '@/app/login/action'
import { createClient } from '@/lib/supabase/server'
import { UserRoundX } from 'lucide-react'
export const revalidate = 0

export default async function AccountReviewPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('approval_status, role, first_name')
    .eq('id', user.id)
    .maybeSingle()

  if (!profile) redirect('/login')
  if (profile.approval_status === 'approved') {
    redirect(profile.role === 'admin' ? '/dashboard/admin' : '/dashboard')
  }

  const rejected = profile.approval_status === 'rejected'
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <section className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-lg">
        <div className={`mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full ${rejected ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-700'}`}>
          {rejected ? <UserRoundXIcon /> : <HourglassIcon />}
        </div>
        <h1 className="text-2xl font-bold text-gray-900">
          {rejected ? 'Registration not approved' : 'Waiting for account approval'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-gray-600">
          {rejected
            ? 'A Super Admin did not approve this account. Please contact the barangay administrator if you believe this is a mistake.'
            : `Thanks${profile.first_name ? `, ${profile.first_name}` : ''}. Your email is verified, and your account is waiting for Super Admin review. Please contact your barangay Super Admin if you have questions. You can sign in to the staff dashboard after approval.`}
        </p>
        <form action={signOut} className="mt-7">
          <button type="submit" className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
            Sign out
          </button>
        </form>
      </section>
    </main>
  )
}

function HourglassIcon() {
  return <span aria-hidden="true" className="text-2xl">⌛</span>
}

function UserRoundXIcon() {
  return <UserRoundX size={25} aria-hidden="true" />
}

