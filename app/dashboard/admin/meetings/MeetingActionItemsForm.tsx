'use client';

import { useRef, useState } from 'react';
import { X, ListChecks, Plus, Trash2, Loader2 } from 'lucide-react';
import { getMeetingActionItems, getMeetingAttendees, saveMeetingActionItems } from './action';
import type { ActionItemKind } from './types';

interface Meeting {
  id: string;
  title: string;
}

interface Row {
  key: number;
  kind: ActionItemKind;
  description: string;
  responsible: string;
  deadline: string;
}

export default function MeetingActionItemsForm({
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
  const [rows, setRows] = useState<Row[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const nextKey = useRef(1);

  const newRow = (kind: ActionItemKind = 'action'): Row => ({
    key: nextKey.current++,
    kind,
    description: '',
    responsible: '',
    deadline: '',
  });

  const open = async () => {
    setIsOpen(true);
    setLoading(true);
    setError('');

    try {
      const [items, attendees] = await Promise.all([
        getMeetingActionItems(meeting.id),
        getMeetingAttendees(meeting.id),
      ]);

      if (!items.success) throw new Error(items.error || 'Failed to load action items');

      const loaded = (items.data ?? []).map((item) => ({
        key: nextKey.current++,
        kind: item.kind,
        description: item.description,
        responsible: item.responsible,
        deadline: item.deadline,
      }));
      setRows(loaded.length > 0 ? loaded : [newRow()]);

      // Suggest the people who attended as "person responsible"
      if (attendees.success && attendees.data) {
        const suggestions = (
          attendees.data as { profiles?: { first_name?: string; last_name?: string } | null }[]
        )
          .map((a) => [a.profiles?.first_name, a.profiles?.last_name].filter(Boolean).join(' '))
          .filter(Boolean);
        setNames(Array.from(new Set(suggestions)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load action items');
      setRows([newRow()]);
    } finally {
      setLoading(false);
    }
  };

  const close = () => {
    setIsOpen(false);
    setError('');
  };

  const update = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const remove = (key: number) =>
    setRows((prev) => {
      const next = prev.filter((r) => r.key !== key);
      return next.length > 0 ? next : [newRow()];
    });

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await saveMeetingActionItems(
        meeting.id,
        rows.map(({ kind, description, responsible, deadline }) => ({
          kind,
          description,
          responsible,
          deadline,
        }))
      );
      if (result.success) {
        setIsOpen(false);
        onSuccess();
      } else {
        setError(result.error || 'Failed to save action items');
      }
    } catch (err) {
      console.error('Error saving action items:', err);
      setError('An error occurred while saving action items');
    } finally {
      setSaving(false);
    }
  };

  const filledCount = rows.filter((r) => r.description.trim()).length;
  const listId = `responsible-${meeting.id}`;

  return (
    <>
      <button
        onClick={open}
        className="flex items-center gap-2 bg-teal-600 text-white hover:bg-teal-700 px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
      >
        <ListChecks size={16} /> Action Items
      </button>

      {isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex justify-between items-start p-6 border-b border-gray-200">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Action Items &amp; Resolutions</h2>
                <p className="text-sm text-gray-500 mt-1">{meeting.title}</p>
              </div>
              <button onClick={close} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm text-red-700 font-medium">{error}</p>
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-gray-500">
                  <Loader2 size={18} className="animate-spin" /> Loading...
                </div>
              ) : (
                <>
                  <datalist id={listId}>
                    {names.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>

                  {rows.map((row, index) => (
                    <div key={row.key} className="border border-gray-200 rounded-xl p-4 bg-gray-50 space-y-3">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-black text-gray-400 w-6">{index + 1}.</span>
                        <select
                          value={row.kind}
                          onChange={(e) => update(row.key, { kind: e.target.value as ActionItemKind })}
                          className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-gray-900 placeholder:text-gray-400"
                        >
                          <option value="action">Action item</option>
                          <option value="resolution">Resolution</option>
                        </select>
                        <div className="flex-1" />
                        <button
                          type="button"
                          onClick={() => remove(row.key)}
                          aria-label="Remove this item"
                          className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      <textarea
                        value={row.description}
                        onChange={(e) => update(row.key, { description: e.target.value })}
                        rows={2}
                        maxLength={1000}
                        placeholder={
                          row.kind === 'resolution'
                            ? 'What was resolved or approved?'
                            : 'What needs to be done?'
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-gray-900 placeholder:text-gray-400"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">
                            Person responsible
                          </label>
                          <input
                            list={listId}
                            value={row.responsible}
                            onChange={(e) => update(row.key, { responsible: e.target.value })}
                            maxLength={120}
                            placeholder="Name"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-gray-900 placeholder:text-gray-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">
                            Deadline
                          </label>
                          <input
                            type="date"
                            value={row.deadline}
                            onChange={(e) => update(row.key, { deadline: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-gray-900 placeholder:text-gray-400"
                          />
                        </div>
                      </div>
                    </div>
                  ))}

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => [...prev, newRow('action')])}
                      disabled={rows.length >= 50}
                      className="flex items-center gap-2 px-4 py-2.5 border-2 border-dashed border-teal-300 text-teal-700 hover:bg-teal-50 rounded-xl text-xs font-bold uppercase tracking-widest disabled:opacity-50"
                    >
                      <Plus size={14} /> Add action item
                    </button>
                    <button
                      type="button"
                      onClick={() => setRows((prev) => [...prev, newRow('resolution')])}
                      disabled={rows.length >= 50}
                      className="flex items-center gap-2 px-4 py-2.5 border-2 border-dashed border-emerald-300 text-emerald-700 hover:bg-emerald-50 rounded-xl text-xs font-bold uppercase tracking-widest disabled:opacity-50"
                    >
                      <Plus size={14} /> Add resolution
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 p-6 border-t border-gray-200 bg-gray-50">
              <p className="text-sm font-bold text-gray-700 flex-1">
                {filledCount} {filledCount === 1 ? 'item' : 'items'}
                <span className="font-normal text-gray-500"> · empty rows are ignored</span>
              </p>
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
                className="px-5 py-2.5 bg-teal-600 text-white rounded-xl font-bold hover:bg-teal-700 transition-colors disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Items'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
