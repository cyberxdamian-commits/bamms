'use client';

import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { reviewMeeting } from './action';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

const BADGE: Record<ApprovalStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending approval', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Approved', cls: 'bg-green-100 text-green-800' },
  rejected: { label: 'Rejected', cls: 'bg-red-100 text-red-800' },
};

/** Meetings from before the approval step have no value: they count as approved. */
function normalize(status?: string | null): ApprovalStatus {
  return status === 'pending' || status === 'rejected' ? status : 'approved';
}

export function ApprovalBadge({ status }: { status?: string | null }) {
  const b = BADGE[normalize(status)];
  return (
    <span className={`inline-block px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${b.cls}`}>
      {b.label}
    </span>
  );
}

/** Approve / Reject for the Super Admin. Rejecting asks for a reason the Secretary will see. */
export function ReviewButtons({
  meetingId,
  title,
  onDone,
  onError,
}: {
  meetingId: string;
  title: string;
  onDone: () => void;
  onError?: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const run = async (decision: 'approved' | 'rejected') => {
    let note = '';
    if (decision === 'rejected') {
      const answer = prompt(`Reject the meeting "${title}"?\n\nReason (shown to the Barangay Secretary):`, '');
      if (answer === null) return;
      note = answer;
    } else if (!confirm(`Approve the meeting "${title}"?`)) {
      return;
    }

    setBusy(true);
    const result = await reviewMeeting(meetingId, decision, note);
    setBusy(false);
    if (!result.success) {
      onError?.(result.error || 'Could not review the meeting.');
      return;
    }
    onDone();
  };

  return (
    <div className="flex gap-2">
      <button
        onClick={() => run('approved')}
        disabled={busy}
        className="flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider disabled:opacity-50"
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Approve
      </button>
      <button
        onClick={() => run('rejected')}
        disabled={busy}
        className="flex items-center gap-1 border border-red-300 text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider disabled:opacity-50"
      >
        <X size={12} /> Reject
      </button>
    </div>
  );
}

/** Status strip for the meeting details dialog. */
export function ApprovalBanner({
  meeting,
  isAdmin,
  onDone,
}: {
  meeting: { id: string; title: string; approval_status?: string | null; review_note?: string | null };
  isAdmin: boolean;
  onDone: () => void;
}) {
  const status = normalize(meeting.approval_status);
  const [error, setError] = useState('');
  const tone =
    status === 'approved'
      ? 'bg-green-50 border-green-200'
      : status === 'rejected'
        ? 'bg-red-50 border-red-200'
        : 'bg-amber-50 border-amber-200';

  return (
    <div className={`p-4 rounded-xl border ${tone} flex flex-wrap items-center justify-between gap-3`}>
      <div>
        <ApprovalBadge status={status} />
        <p className="text-xs text-gray-600 mt-2">
          {status === 'pending' &&
            (isAdmin
              ? 'Created by the Barangay Secretary. Approve it to make it official.'
              : 'Waiting for the Punong Barangay to approve this meeting.')}
          {status === 'approved' && 'Approved by the Punong Barangay.'}
          {status === 'rejected' &&
            (isAdmin
              ? 'You rejected this meeting. The Secretary can edit it and send it back for review.'
              : 'Not approved. Edit the meeting to fix it and it goes back for review.')}
        </p>
        {status === 'rejected' && meeting.review_note && (
          <p className="text-xs text-red-700 mt-1">
            <b>Reason:</b> {meeting.review_note}
          </p>
        )}
        {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
      </div>
      {isAdmin && status !== 'approved' && (
        <ReviewButtons meetingId={meeting.id} title={meeting.title} onDone={onDone} onError={setError} />
      )}
    </div>
  );
}
