'use client';

import { useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { CERTIFICATE_TYPES, canEditCertification, formatRequestNo, type ViewerKind } from '@/lib/certifications';
import { positionLabel } from '@/lib/positions';
import { APP_TIME_ZONE, formatTime, parseTimestamp } from '@/lib/utils/datetime';
import { createCertificationRequest, updateCertificationRequest } from './action';
import type { CertificationInput, CertificationRecord } from './types';

const FIELD =
  'w-full px-3 py-2.5 border border-gray-300 bg-white rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-500';
const LABEL = 'block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1';

function stamp(value: string | null): string {
  const d = parseTimestamp(value);
  if (!d) return '';
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
  return `${day} at ${formatTime(d)}`;
}

export default function CertificationForm({
  record,
  viewer,
  onClose,
  onSaved,
}: {
  /** Pass a record to edit it; leave undefined to create a new request. */
  record?: CertificationRecord;
  viewer: ViewerKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const readOnly = record ? !canEditCertification(viewer, record.status) : false;
  const [form, setForm] = useState<CertificationInput>({
    resident_name: record?.resident_name ?? '',
    resident_address: record?.resident_address ?? '',
    contact_number: record?.contact_number ?? '',
    certificate_type: record?.certificate_type ?? '',
    purpose: record?.purpose ?? '',
    remarks: record?.remarks ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof CertificationInput, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = record
        ? await updateCertificationRequest(record.id, form)
        : await createCertificationRequest(form);

      if (result.success) {
        onSaved();
      } else {
        setError(result.error || 'Could not save the request.');
      }
    } catch (err) {
      console.error(err);
      setError('Something went wrong while saving.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex justify-between items-start p-6 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              {record ? `Request ${formatRequestNo(record.request_no)}` : 'New Certification Request'}
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              {record
                ? readOnly
                  ? 'This request can no longer be edited.'
                  : 'Review or update this request.'
                : 'Record a resident’s request. The Punong Barangay reviews it before it can be released.'}
            </p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg transition-colors" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col overflow-hidden">
          <div className="p-6 space-y-4 overflow-y-auto flex-1">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-sm text-red-700 font-medium">{error}</p>
              </div>
            )}

            <div>
              <label className={LABEL}>Resident name *</label>
              <input
                value={form.resident_name}
                onChange={(e) => set('resident_name', e.target.value)}
                maxLength={120}
                placeholder="Full name of the resident"
                className={FIELD}
                disabled={readOnly}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL}>Address</label>
                <input
                  value={form.resident_address}
                  onChange={(e) => set('resident_address', e.target.value)}
                  maxLength={250}
                  placeholder="Purok / street"
                  className={FIELD}
                  disabled={readOnly}
                />
              </div>
              <div>
                <label className={LABEL}>Contact number</label>
                <input
                  value={form.contact_number}
                  onChange={(e) => set('contact_number', e.target.value)}
                  maxLength={30}
                  placeholder="09XX XXX XXXX"
                  className={FIELD}
                  disabled={readOnly}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL}>Certificate type *</label>
                <select
                  value={form.certificate_type}
                  onChange={(e) => set('certificate_type', e.target.value)}
                  className={FIELD}
                  disabled={readOnly}
                  required
                >
                  <option value="">Select a certificate…</option>
                  {CERTIFICATE_TYPES.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className={LABEL}>Purpose *</label>
              <textarea
                value={form.purpose}
                onChange={(e) => set('purpose', e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="What the certificate is for (e.g. employment, scholarship)"
                className={FIELD}
                disabled={readOnly}
                required
              />
            </div>

            <div>
              <label className={LABEL}>Remarks</label>
              <textarea
                value={form.remarks}
                onChange={(e) => set('remarks', e.target.value)}
                rows={2}
                maxLength={1000}
                placeholder="Optional notes (requirements received, reason for rejection, …)"
                className={FIELD}
                disabled={readOnly}
              />
            </div>

            {record && (
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-600 space-y-1">
                <p>
                  <span className="font-bold text-gray-700">Created by:</span> {record.created_by_name}
                  {record.created_by_position && ` (${positionLabel(record.created_by_position)})`} ·{' '}
                  {stamp(record.created_at)}
                </p>
                {record.processed_by_name && (
                  <p>
                    <span className="font-bold text-gray-700">Last handled by:</span>{' '}
                    {record.processed_by_name} · {stamp(record.processed_at)}
                  </p>
                )}
                {record.reviewed_by_name && (
                  <p>
                    <span className="font-bold text-gray-700">Decision by:</span> {record.reviewed_by_name} ·{' '}
                    {stamp(record.reviewed_at)}
                    {record.review_note && (
                      <>
                        {' '}
                        — <span className="italic">{record.review_note}</span>
                      </>
                    )}
                  </p>
                )}
                {record.released_at && (
                  <p>
                    <span className="font-bold text-gray-700">Released:</span> {stamp(record.released_at)}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex gap-3 p-6 border-t border-gray-200 bg-gray-50">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl font-bold text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            {!readOnly && (
            <button
              type="submit"
              disabled={saving}
              className="flex-1 px-4 py-2.5 bg-amber-600 text-white rounded-xl font-bold hover:bg-amber-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : record ? 'Save Changes' : 'Submit for Approval'}
            </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
