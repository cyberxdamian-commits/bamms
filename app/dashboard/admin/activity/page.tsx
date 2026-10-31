import Link from 'next/link';
import { History, BadgeCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { positionLabel } from '@/lib/positions';
import { APP_TIME_ZONE, formatTime, parseTimestamp } from '@/lib/utils/datetime';

export const revalidate = 0;

const ACTIONS: Record<string, { label: string; badge: string }> = {
  'position.assigned': { label: 'Position assigned', badge: 'bg-emerald-100 text-emerald-800' },
  'position.changed': { label: 'Position changed', badge: 'bg-emerald-100 text-emerald-800' },
  'position.cleared': { label: 'Position removed', badge: 'bg-gray-200 text-gray-700' },
  'position.skipped': { label: 'Position skipped', badge: 'bg-gray-200 text-gray-700' },
  'position.requested': { label: 'Position requested', badge: 'bg-amber-100 text-amber-800' },
  'position.approved': { label: 'Position approved', badge: 'bg-green-100 text-green-800' },
  'position.rejected': { label: 'Position rejected', badge: 'bg-red-100 text-red-800' },
  'position.revoked': { label: 'Position revoked', badge: 'bg-red-100 text-red-800' },
  'role.changed': { label: 'Role changed', badge: 'bg-rose-100 text-rose-800' },
  'staff.created': { label: 'Account created', badge: 'bg-sky-100 text-sky-800' },
  'staff.deleted': { label: 'Account deleted', badge: 'bg-red-100 text-red-800' },
  'meeting.created': { label: 'Meeting scheduled', badge: 'bg-purple-100 text-purple-800' },
  'meeting.updated': { label: 'Meeting updated', badge: 'bg-purple-100 text-purple-800' },
  'meeting.approved': { label: 'Meeting approved', badge: 'bg-green-100 text-green-800' },
  'meeting.rejected': { label: 'Meeting rejected', badge: 'bg-red-100 text-red-800' },
  'meeting.status_changed': { label: 'Meeting status', badge: 'bg-purple-100 text-purple-800' },
  'meeting.deleted': { label: 'Meeting deleted', badge: 'bg-red-100 text-red-800' },
  'minutes.saved': { label: 'Minutes saved', badge: 'bg-blue-100 text-blue-800' },
  'attendees.updated': { label: 'Attendees set', badge: 'bg-blue-100 text-blue-800' },
  'action_items.saved': { label: 'Action items', badge: 'bg-teal-100 text-teal-800' },
  'certification.created': { label: 'Request created', badge: 'bg-amber-100 text-amber-800' },
  'certification.updated': { label: 'Request edited', badge: 'bg-amber-100 text-amber-800' },
  'certification.status_changed': { label: 'Request status', badge: 'bg-amber-100 text-amber-800' },
  'certification.deleted': { label: 'Request deleted', badge: 'bg-red-100 text-red-800' },
};

const WHO = [
  { key: 'all', label: 'Everyone' },
  { key: 'secretary', label: 'Barangay Secretary' },
  { key: 'admin', label: 'Admins' },
];

const TYPES = [
  { key: 'all', label: 'All activity' },
  { key: 'meeting', label: 'Meetings' },
  { key: 'certification', label: 'Certification requests' },
  { key: 'position', label: 'Positions' },
  { key: 'account', label: 'Accounts & roles' },
];

function when(value: string): { day: string; time: string } {
  const d = parseTimestamp(value);
  if (!d) return { day: '—', time: '' };
  return {
    day: new Intl.DateTimeFormat('en-US', {
      timeZone: APP_TIME_ZONE,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(d),
    time: formatTime(d, { seconds: true }),
  };
}

function pill(active: boolean) {
  return `px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
    active ? 'bg-blue-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
  }`;
}

export default async function ActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<{ who?: string; type?: string }>;
}) {
  const { who = 'all', type = 'all' } = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from('activity_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);

  if (who === 'secretary') query = query.eq('actor_position', 'barangay_secretary');
  if (who === 'admin') query = query.eq('actor_role', 'admin');
  if (type === 'meeting') query = query.in('entity_type', ['meeting', 'meeting_minutes']);
  if (type === 'certification') query = query.eq('entity_type', 'certification_request');
  if (type === 'position') query = query.eq('entity_type', 'position');
  if (type === 'account') query = query.eq('entity_type', 'profile');

  const [{ data: logs, error }, { data: holders }] = await Promise.all([
    query,
    supabase
      .from('profiles')
      .select('id, first_name, last_name, email, position, position_assigned_at')
      .not('position', 'is', null)
      .order('position_assigned_at', { ascending: false }),
  ]);

  const href = (w: string, t: string) => `/dashboard/admin/activity?who=${w}&type=${t}`;

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <div className="bg-rose-100 text-rose-600 p-3 rounded-xl">
          <History size={26} />
        </div>
        <div>
          <h1 className="text-2xl font-black text-gray-800 tracking-tight">Activity Log</h1>
          <p className="text-sm text-gray-500 font-medium">
            Audit trail of position assignments, meeting records, and certification requests
          </p>
        </div>
      </header>

      {/* Current position assignments */}
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-5 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-emerald-600 font-bold uppercase tracking-widest text-[11px]">
            <BadgeCheck size={16} /> Position assignments ({holders?.length ?? 0})
          </div>
          <Link
            href="/dashboard/admin/staff"
            className="text-xs font-bold text-blue-600 hover:text-blue-800 uppercase tracking-wider"
          >
            Manage in Staff →
          </Link>
        </div>
        {holders && holders.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {holders.map((h) => {
              const t = when(h.position_assigned_at || '');
              return (
                <div key={h.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-gray-900 text-sm">
                      {[h.first_name, h.last_name].filter(Boolean).join(' ') || h.email}
                    </p>
                    <p className="text-xs text-gray-500">{h.email}</p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider">
                      {positionLabel(h.position)}
                    </span>
                    <p className="text-[11px] text-gray-400 mt-1">
                      {h.position_assigned_at ? `since ${t.day}` : 'assigned by an administrator'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="p-6 text-sm text-gray-500">Nobody has a position yet.</p>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">By</span>
          {WHO.map((w) => (
            <Link key={w.key} href={href(w.key, type)} className={pill(who === w.key)}>
              {w.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Type</span>
          {TYPES.map((t) => (
            <Link key={t.key} href={href(who, t.key)} className={pill(type === t.key)}>
              {t.label}
            </Link>
          ))}
        </div>
      </div>

      {error ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
          <p className="text-sm text-red-700 font-medium">Could not load the activity log: {error.message}</p>
          <p className="text-xs text-red-600 mt-1">
            If the table is missing, run <b>docs/sql/supabase_positions_certifications.sql</b> in the Supabase SQL
            Editor.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          {logs && logs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    {['When', 'Who', 'Action', 'Details'].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-[10px] font-bold text-gray-600 uppercase tracking-widest">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const meta = ACTIONS[log.action] ?? { label: log.action, badge: 'bg-gray-100 text-gray-700' };
                    const t = when(log.created_at);
                    return (
                      <tr key={log.id} className="border-b border-gray-100 align-top hover:bg-gray-50">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-sm text-gray-800">{t.day}</p>
                          <p className="text-xs text-gray-400">{t.time}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-bold text-gray-900">{log.actor_name || 'Unknown'}</p>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                            {positionLabel(log.actor_position) || (log.actor_role === 'admin' ? 'Administrator' : 'Staff')}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-block px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">{log.summary}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center">
              <History size={44} className="mx-auto text-gray-300 mb-3" />
              <p className="text-gray-500 font-medium">No activity matches these filters yet.</p>
            </div>
          )}
          <p className="px-4 py-3 text-[11px] text-gray-400 border-t border-gray-100">
            Showing the latest 300 entries. Times are in {APP_TIME_ZONE}. Entries cannot be edited or deleted.
          </p>
        </div>
      )}
    </div>
  );
}
