'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, X } from 'lucide-react';
import { reviewPositionRequest, revokePositionRequest } from './actions';

const NOTE =
  'w-full px-3 py-2 border border-gray-300 bg-white rounded-lg text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500';

/** Approve / reject buttons for a pending request. */
export function ReviewActions({ requestId, who, positionName }: { requestId: string; who: string; positionName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const run = async (decision: 'approved' | 'rejected') => {
    setBusy(true);
    setError('');
    const result = await reviewPositionRequest(requestId, decision, note);
    if (!result.success) {
      setError(result.error || 'Something went wrong.');
      setBusy(false);
      return;
    }
    router.refresh();
  };

  const approve = () => {
    if (confirm(`Approve ${who} as ${positionName}?\n\nThey will immediately get access to the tools of this position.`)) {
      run('approved');
    }
  };

  return (
    <div className="space-y-3">
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      {rejecting ? (
        <div className="space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Reason (shown to the person) — optional"
            className={NOTE}
          />
          <div className="flex gap-2">
            <button
              onClick={() => run('rejected')}
              disabled={busy}
              className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />} Confirm reject
            </button>
            <button
              onClick={() => setRejecting(false)}
              disabled={busy}
              className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-bold uppercase tracking-wider text-gray-700 hover:bg-gray-50"
            >
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={approve}
            disabled={busy}
            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve
          </button>
          <button
            onClick={() => setRejecting(true)}
            disabled={busy}
            className="flex items-center gap-1.5 border border-red-300 text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider disabled:opacity-50"
          >
            <X size={14} /> Reject
          </button>
        </div>
      )}
    </div>
  );
}

/** Revoke button for an approved position. */
export function RevokeButton({ requestId, who }: { requestId: string; who: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const revoke = async () => {
    const reason = prompt(`Revoke the position of ${who}?\n\nOptional reason:`, '');
    if (reason === null) return; // cancelled
    setBusy(true);
    setError('');
    const result = await revokePositionRequest(requestId, reason);
    if (!result.success) {
      setError(result.error || 'Could not revoke.');
      setBusy(false);
      return;
    }
    router.refresh();
  };

  return (
    <div>
      <button
        onClick={revoke}
        disabled={busy}
        className="text-[11px] font-bold uppercase tracking-wider text-red-600 hover:text-red-800 disabled:opacity-50"
      >
        {busy ? 'Revoking…' : 'Revoke'}
      </button>
      {error && <p className="text-[11px] text-red-600 mt-1">{error}</p>}
    </div>
  );
}
