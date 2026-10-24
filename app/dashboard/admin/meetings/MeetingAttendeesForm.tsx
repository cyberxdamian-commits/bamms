'use client';

import { useMemo, useState } from 'react';
import { X, Users, Search, Loader2 } from 'lucide-react';
import { getAttendeeCandidates, getMeetingAttendees, setMeetingAttendees } from './action';
import type { PersonRecord, Presence } from './types';

interface Meeting {
  id: string;
  title: string;
  date: string;
}

function displayName(p: PersonRecord): string {
  const name = [p.last_name, p.first_name].filter(Boolean).join(', ');
  return name || p.email || 'Unnamed';
}

function formatDate(date: string): string {
  const d = new Date(`${(date || '').slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export default function MeetingAttendeesForm({
  meeting,
  onSuccess,
}: {
  meeting: Meeting;
  onSuccess: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [present, setPresent] = useState<Record<string, Presence>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  const open = async () => {
    setIsOpen(true);
    setLoading(true);
    setError('');
    setQuery('');

    try {
      const [candidates, current] = await Promise.all([
        getAttendeeCandidates(meeting.date),
        getMeetingAttendees(meeting.id),
      ]);

      if (!candidates.success) throw new Error(candidates.error || 'Failed to load staff');
      if (!current.success) throw new Error(current.error || 'Failed to load attendees');

      setPeople(candidates.data?.people ?? []);
      setPresent(candidates.data?.present ?? {});
      setSelected(new Set((current.data ?? []).map((a: { staff_id: string }) => a.staff_id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendees');
    } finally {
      setLoading(false);
    }
  };

  const close = () => {
    setIsOpen(false);
    setError('');
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const { activeList, otherList } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (p: PersonRecord) =>
      !q ||
      displayName(p).toLowerCase().includes(q) ||
      (p.unique_id_number || '').toLowerCase().includes(q) ||
      (p.email || '').toLowerCase().includes(q);

    const filtered = people.filter(matches);
    return {
      activeList: filtered.filter((p) => present[p.id]),
      otherList: filtered.filter((p) => !present[p.id]),
    };
  }, [people, present, query]);

  const presentCount = Object.keys(present).length;

  const selectAllPresent = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      Object.keys(present).forEach((id) => next.add(id));
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await setMeetingAttendees(meeting.id, Array.from(selected));
      if (result.success) {
        setIsOpen(false);
        onSuccess();
      } else {
        setError(result.error || 'Failed to save attendees');
      }
    } catch (err) {
      console.error('Error saving attendees:', err);
      setError('An error occurred while saving attendees');
    } finally {
      setSaving(false);
    }
  };

  const renderRow = (p: PersonRecord) => {
    const checked = selected.has(p.id);
    const status = present[p.id];
    return (
      <label
        key={p.id}
        className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
          checked ? 'bg-purple-50 border-purple-300' : 'bg-white border-gray-200 hover:bg-gray-50'
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggle(p.id)}
          className="h-4 w-4 accent-purple-600"
        />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm text-gray-900 truncate">{displayName(p)}</p>
          <p className="text-xs text-gray-500 truncate">
            {p.unique_id_number || 'No ID number'} · {p.role === 'admin' ? 'Admin' : 'Staff'}
          </p>
        </div>
        {status && (
          <span
            className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-md ${
              status === 'wfh' ? 'bg-purple-100 text-purple-700' : 'bg-green-100 text-green-700'
            }`}
          >
            {status === 'wfh' ? 'WFH' : 'Present'}
          </span>
        )}
      </label>
    );
  };

  return (
    <>
      <button
        onClick={open}
        className="flex items-center gap-2 bg-purple-600 text-white hover:bg-purple-700 px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
      >
        <Users size={16} /> Attendees
      </button>

      {isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex justify-between items-start p-6 border-b border-gray-200">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Meeting Attendees</h2>
                <p className="text-sm text-gray-500 mt-1">
                  {meeting.title} · {formatDate(meeting.date)}
                </p>
              </div>
              <button onClick={close} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search name or ID number..."
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-300 bg-white rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={selectAllPresent}
                  disabled={loading || presentCount === 0}
                  className="px-4 py-2.5 bg-green-100 text-green-700 hover:bg-green-200 rounded-xl text-xs font-bold uppercase tracking-widest disabled:opacity-50"
                >
                  Select all present
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  disabled={loading || selected.size === 0}
                  className="px-4 py-2.5 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-xl text-xs font-bold uppercase tracking-widest disabled:opacity-50"
                >
                  Clear
                </button>
              </div>

              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm text-red-700 font-medium">{error}</p>
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-gray-500">
                  <Loader2 size={18} className="animate-spin" /> Loading staff...
                </div>
              ) : (
                <>
                  <div>
                    <h3 className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2">
                      Active on this day ({activeList.length})
                    </h3>
                    {activeList.length > 0 ? (
                      <div className="space-y-2">{activeList.map(renderRow)}</div>
                    ) : (
                      <p className="text-sm text-gray-500 italic p-3 bg-gray-50 rounded-xl border border-gray-200">
                        {presentCount === 0
                          ? 'Nobody has a recorded check-in on this date. You can still pick attendees from the list below.'
                          : 'No one matches your search.'}
                      </p>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2">
                      Not clocked in that day ({otherList.length})
                    </h3>
                    {otherList.length > 0 ? (
                      <div className="space-y-2">{otherList.map(renderRow)}</div>
                    ) : (
                      <p className="text-sm text-gray-500 italic">No one else to show.</p>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 p-6 border-t border-gray-200 bg-gray-50">
              <p className="text-sm font-bold text-gray-700 flex-1">{selected.size} selected</p>
              <button
                type="button"
                onClick={close}
                disabled={saving}
                className="px-5 py-2.5 border border-gray-300 rounded-xl font-bold text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || loading}
                className="px-5 py-2.5 bg-purple-600 text-white rounded-xl font-bold hover:bg-purple-700 transition-colors disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Attendees'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
