import { Check, Trash2, UserRoundX, X } from 'lucide-react'
import {
  deleteRegistration,
  getPendingRegistrationRequests,
  reviewRegistration,
} from '@/app/dashboard/admin/actions/registrations'

export const revalidate = 0

export default async function RegistrationApprovalsPage() {
  const registrations = await getPendingRegistrationRequests()

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-black tracking-tight text-gray-800">Account Approvals</h1>
        <p className="mt-1 text-sm text-gray-500">
          Review new registrations. Only approve people you recognize and whose email is verified.
        </p>
      </header>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-200 p-6">
          <h2 className="text-sm font-bold uppercase tracking-widest text-blue-700">
            Pending registrations ({registrations.length})
          </h2>
        </div>

        {registrations.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">There are no accounts waiting for approval.</p>
        ) : (
          <div className="divide-y divide-gray-200">
            {registrations.map((account) => (
              <article key={account.id} className="flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-900">
                    {account.first_name} {account.last_name}
                  </h3>
                  <p className="break-all text-sm text-gray-600">{account.email}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    ID: {account.unique_id_number || 'Not assigned'} · Registered{' '}
                    {new Date(account.created_at).toLocaleDateString()}
                  </p>
                  <p className={`mt-2 text-xs font-semibold ${account.email_verified ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {account.email_verified ? 'Email verified' : 'Waiting for email verification'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <form action={reviewRegistration.bind(null, account.id, 'approved')}>
                    <button
                      type="submit"
                      disabled={!account.email_verified}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                      title={!account.email_verified ? 'Email verification is required first' : 'Approve this account'}
                    >
                      <Check size={16} /> Approve
                    </button>
                  </form>
                  <form action={reviewRegistration.bind(null, account.id, 'rejected')}>
                    <button type="submit" className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100">
                      <X size={16} /> Reject
                    </button>
                  </form>
                  <form action={deleteRegistration.bind(null, account.id)}>
                    <button type="submit" className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">
                      <Trash2 size={16} /> Delete
                    </button>
                  </form>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
