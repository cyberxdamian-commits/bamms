'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileCheck, Plus, Search, Trash2, Pencil, Loader2 } from 'lucide-react';
import {
  CERT_STATUSES,
  certStatusMeta,
  certTypeLabel,
  formatRequestNo,
  nextCertificationActions,
  type CertificationAction,
} from '@/lib/certifications';
import { positionLabel } from '@/lib/positions';
import {
  changeCertificationStatus,
  deleteCertificationRequest,
  getCertificationRequests,
} from './action';
import CertificationForm from './CertificationForm';
import type { CertificationRecord } from './types';

function formatDay(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export default function CertificationRequestsPage() {
  const [requests, setRequests] = useState<CertificationRecord[]>([]);
  const [viewerRole, setViewerRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CertificationRecord | undefined>();
  const [busyId, setBusyId] = useState<string | null>(null);

  type LoadResult = Awaited<ReturnType<typeof getCertificationRequests>>;

  const applyResult = useCallback((result: LoadResult) => {
    if (result.success) {
      setRequests(result.data.requests);
      setViewerRole(result.data.viewerRole);
      setError('');
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  /** Reloads the list after the person changes something. */
  const load = useCallback(async () => {
    applyResult(await getCertificationRequests());
  }, [applyResult]);

  // First load. State is only set after the request finishes, never during the render.
  useEffect(() => {
    let cancelled = false;
    getCertificationRequests().then((result) => {
      if (!cancelled) applyResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [applyResult]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: requests.length };
    for (const s of CERT_STATUSES) c[s.key] = 0;
    for (const r of requests) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [requests]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.resident_name.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q) ||
        formatRequestNo(r.request_no).toLowerCase().includes(q) ||
        certTypeLabel(r.certificate_type).toLowerCase().includes(q)
      );
    });
  }, [requests, filter, query]);

  const runAction = async (record: CertificationRecord, action: CertificationAction) => {
    let note: string | undefined;
    if (action.askNote) {
      const answer = prompt(
        `Reject ${formatRequestNo(record.request_no)} for ${record.resident_name}?\n\nReason (shown to the Barangay Secretary):`,
        ''
      );
      if (answer === null) return; // cancelled
      note = answer;
    } else if (action.to === 'approved') {
      if (!confirm(`Approve ${formatRequestNo(record.request_no)} for ${record.resident_name}?`)) return;
    }
    setBusyId(record.id);
    setError('');
    const result = await changeCertificationStatus(record.id, action.to, note);
    if (!result.success) setError(result.error || 'Could not change the status.');
    await load();
    setBusyId(null);
  };

  const remove = async (record: CertificationRecord) => {
    if (!confirm(`Delete ${formatRequestNo(record.request_no)} for ${record.resident_name}? This cannot be undone.`)) {
      return;
    }
    setBusyId(record.id);
    const result = await deleteCertificationRequest(record.id);
    if (!result.success) setError(result.error || 'Could not delete the request.');
    await load();
    setBusyId(null);
  };

  const isAdmin = viewerRole === 'admin';
  const viewer = isAdmin ? 'admin' : 'secretary';

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap justify-between items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-200">
        <div className="flex items-center gap-4">
          <div className="bg-amber-100 text-amber-600 p-3 rounded-xl">
            <FileCheck size={26} />
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-800 tracking-tight">Certification Requests</h1>
            <p className="text-sm text-gray-500 font-medium">
              {isAdmin
                ? 'Review the Barangay Secretary’s requests: approve or reject, then the Secretary releases them'
                : 'File residents’ requests. The Punong Barangay approves them before you can release the certificate'}
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
          className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-5 py-3 rounded-xl font-bold text-xs uppercase tracking-widest transition-colors"
        >
          <Plus size={16} /> New Request
        </button>
      </header>

      {/* Status filters with counts */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {[{ key: 'all', label: 'All', badge: 'bg-gray-100 text-gray-700' }, ...CERT_STATUSES].map((s) => (
          <button
            key={s.key}
            onClick={() => setFilter(s.key)}
            className={`text-left p-4 rounded-xl border transition-all ${
              filter === s.key
                ? 'bg-white border-amber-400 shadow-md ring-2 ring-amber-200'
                : 'bg-white border-gray-200 hover:border-gray-300'
            }`}
          >
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">{s.label}</p>
            <p className="text-2xl font-black text-gray-900 mt-1">{counts[s.key] ?? 0}</p>
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
          <p className="text-sm text-red-700 font-medium">{error}</p>
          {/does not exist|schema cache/i.test(error) && (
            <p className="text-xs text-red-600 mt-1">
              The database has not been updated yet. Run <b>docs/sql/supabase_positions_certifications.sql</b> in
              the Supabase SQL Editor.
            </p>
          )}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <div className="relative max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, request no., certificate, purpose…"
              className="w-full pl-9 pr-3 py-2.5 border border-gray-300 bg-white rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-gray-500">
            <Loader2 size={18} className="animate-spin" /> Loading requests…
          </div>
        ) : visible.length === 0 ? (
          <div className="p-12 text-center">
            <FileCheck size={44} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">
              {requests.length === 0 ? 'No certification requests yet.' : 'No requests match your filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Request', 'Resident', 'Certificate', 'Requested', 'Status', 'Created by', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[10px] font-bold text-gray-600 uppercase tracking-widest">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-sm font-bold text-amber-700">
                      {formatRequestNo(r.request_no)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-gray-900 text-sm">{r.resident_name}</p>
                      <p className="text-xs text-gray-500 truncate max-w-[220px]" title={r.purpose}>
                        {r.purpose}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700">{certTypeLabel(r.certificate_type)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{formatDay(r.requested_on)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block text-[11px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg ${certStatusMeta(r.status).badge}`}
                      >
                        {certStatusMeta(r.status).label}
                      </span>
                      {r.status === 'rejected' && r.review_note && (
                        <p className="text-[11px] text-red-600 mt-1 max-w-[180px]" title={r.review_note}>
                          {r.review_note}
                        </p>
                      )}
                      {r.status === 'pending' && !isAdmin && (
                        <p className="text-[10px] text-amber-700 mt-1">Waiting for the Punong Barangay</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm text-gray-800">{r.created_by_name}</p>
                      {r.created_by_position && (
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                          {positionLabel(r.created_by_position)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {nextCertificationActions(viewer, r.status).map((a) => (
                          <button
                            key={a.to + a.label}
                            onClick={() => runAction(r, a)}
                            disabled={busyId === r.id}
                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider disabled:opacity-50 ${
                              a.tone === 'green'
                                ? 'bg-green-600 text-white hover:bg-green-700'
                                : a.tone === 'red'
                                  ? 'border border-red-300 text-red-600 hover:bg-red-50'
                                  : a.tone === 'blue'
                                    ? 'bg-blue-600 text-white hover:bg-blue-700'
                                    : 'border border-gray-300 text-gray-700 hover:bg-gray-50'
                            }`}
                          >
                            {a.label}
                          </button>
                        ))}
                        <button
                          onClick={() => {
                            setEditing(r);
                            setFormOpen(true);
                          }}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          aria-label="View or edit"
                          title="View / edit"
                        >
                          <Pencil size={16} />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => remove(r)}
                            disabled={busyId === r.id}
                            className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                            aria-label="Delete"
                            title="Delete (admin only)"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <CertificationForm
          key={editing?.id ?? 'new'}
          record={editing}
          viewer={viewer}
          onClose={() => setFormOpen(false)}
          onSaved={async () => {
            setFormOpen(false);
            await load();
          }}
        />
      )}
    </div>
  );
}
