import { BadgeCheck, Hourglass, UserCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { POSITIONS, isPositionKey, positionLabel } from '@/lib/positions';
import { APP_TIME_ZONE, formatTime, parseTimestamp } from '@/lib/utils/datetime';
import { ReviewActions, RevokeButton } from './ReviewActions';

export const revalidate = 0;

function stamp(value: string | null): string {
  const d = parseTimestamp(value);
  if (!d) return '—';
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
  return `${day}, ${formatTime(d)}`;
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  revoked: 'bg-gray-200 text-gray-700',
};

export default async function PositionRequestsPage() {
  // Read with the administrator's own session: the database only returns these rows to an admin
  const supabase = await createClient();
  const { data: requests, error } = await supabase
    .from('position_requests')
    .select('*')
    .order('requested_at', { ascending: false })
    .limit(200);

  const rows = requests || [];
  const ids = Array.from(new Set(rows.flatMap((r) => [r.user_id, r.reviewed_by]).filter(Boolean) as string[]));
  const people = new Map<string, { name: string; email: string; idNumber: string }>();
  if (ids.length > 0) {
    const { data: profiles } = await createServiceClient()
      .from('profiles')
      .select('id, first_name, last_name, email, unique_id_number')
      .in('id', ids);
    for (const p of profiles || []) {
      people.set(p.id, {
        name: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Unknown',
        email: p.email || '',
        idNumber: p.unique_id_number || '',
      });
    }
  }

  const pending = rows.filter((r) => r.status === 'pending');
  const history = rows.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <div className="bg-teal-100 text-teal-600 p-3 rounded-xl">
          <UserCheck size={26} />
        </div>
        <div>
          <h1 className="text-2xl font-black text-gray-800 tracking-tight">Position Requests</h1>
          <p className="text-sm text-gray-500 font-medium">
            Review who asked to hold a barangay position. Access is granted only when you approve.
          </p>
        </div>
      </header>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
          <p className="text-sm text-red-700 font-medium">Could not load requests: {error.message}</p>
          <p className="text-xs text-red-600 mt-1">
            If the table is missing, run <b>docs/sql/supabase_position_approval.sql</b> in the Supabase SQL Editor.
          </p>
        </div>
      )}

      {/* Waiting for a decision */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-amber-600 font-bold uppercase tracking-widest text-[11px]">
          <Hourglass size={16} /> Waiting for approval ({pending.length})
        </div>

        {pending.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center">
            <BadgeCheck size={40} className="mx-auto text-gray-300 mb-2" />
            <p className="text-gray-500 font-medium">No requests are waiting.</p>
          </div>
        ) : (
          pending.map((r) => {
            const who = people.get(r.user_id);
            const positionKey: string = r.position;
            const info = isPositionKey(positionKey) ? POSITIONS[positionKey] : null;
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5">
                <div className="flex flex-wrap justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-lg font-black text-gray-900">{who?.name || 'Unknown user'}</p>
                    <p className="text-xs text-gray-500">
                      {who?.email}
                      {who?.idNumber && ` · ID ${who.idNumber}`}
                    </p>
                    <p className="mt-3 inline-block bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider">
                      Requests: {positionLabel(r.position)}
                    </p>
                    {info && (
                      <>
                        <p className="text-xs text-gray-500 italic mt-2">{info.appointedBy}</p>
                        <p className="text-xs text-gray-600 mt-1">{info.summary}</p>
                      </>
                    )}
                    <p className="text-[11px] text-gray-400 mt-2">Submitted {stamp(r.requested_at)}</p>
                  </div>
                  <div className="w-full sm:w-auto sm:min-w-[260px]">
                    <ReviewActions
                      requestId={r.id}
                      who={who?.name || 'this person'}
                      positionName={positionLabel(r.position)}
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Decided */}
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-5 border-b border-gray-200 text-[11px] font-black uppercase tracking-widest text-gray-500">
          History ({history.length})
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-sm text-gray-500">Nothing has been decided yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Person', 'Position', 'Decision', 'Reviewed by', 'When', 'Note', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[10px] font-bold text-gray-600 uppercase tracking-widest">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 align-top hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-bold text-gray-900">
                      {people.get(r.user_id)?.name || 'Unknown'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">{positionLabel(r.position)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${STATUS_BADGE[r.status] || ''}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {(r.reviewed_by && people.get(r.reviewed_by)?.name) || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{stamp(r.reviewed_at)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 max-w-[240px]">{r.review_note || '—'}</td>
                    <td className="px-4 py-3">
                      {r.status === 'approved' && (
                        <RevokeButton requestId={r.id} who={people.get(r.user_id)?.name || 'this person'} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
