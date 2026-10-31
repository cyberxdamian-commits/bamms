// Certificate types and statuses (plain data: safe to import from client and server code).

export const CERTIFICATE_TYPES = [
  { key: 'barangay_clearance', label: 'Barangay Clearance' },
  { key: 'certificate_of_residency', label: 'Certificate of Residency' },
  { key: 'certificate_of_indigency', label: 'Certificate of Indigency' },
  { key: 'good_moral_character', label: 'Certificate of Good Moral Character' },
  { key: 'business_clearance', label: 'Barangay Business Clearance' },
  { key: 'other', label: 'Other' },
] as const;

export type CertificateTypeKey = (typeof CERTIFICATE_TYPES)[number]['key'];

export const CERT_STATUSES = [
  { key: 'pending', label: 'Pending approval', badge: 'bg-amber-100 text-amber-800' },
  { key: 'approved', label: 'Approved', badge: 'bg-indigo-100 text-indigo-800' },
  { key: 'released', label: 'Released', badge: 'bg-green-100 text-green-800' },
  { key: 'rejected', label: 'Rejected', badge: 'bg-red-100 text-red-800' },
] as const;

export type CertStatusKey = (typeof CERT_STATUSES)[number]['key'];

export function isCertificateType(value: unknown): value is CertificateTypeKey {
  return CERTIFICATE_TYPES.some((t) => t.key === value);
}

export function isCertStatus(value: unknown): value is CertStatusKey {
  return CERT_STATUSES.some((s) => s.key === value);
}

export function certTypeLabel(key: string): string {
  return CERTIFICATE_TYPES.find((t) => t.key === key)?.label ?? key;
}

export function certStatusMeta(key: string) {
  return CERT_STATUSES.find((s) => s.key === key) ?? CERT_STATUSES[0];
}

/** 7 -> "CR-0007" */
export function formatRequestNo(n: number): string {
  return `CR-${String(n).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------
// Approval workflow
//   Secretary files a request  ->  pending approval
//   Super Admin (Punong Barangay) approves or rejects
//   Secretary releases an approved request, or fixes and resubmits a rejected one
// The database enforces the same rules (a trigger); this list drives the buttons.
// ---------------------------------------------------------------------------

export type ViewerKind = 'admin' | 'secretary';

export interface CertificationAction {
  to: CertStatusKey;
  label: string;
  tone: 'green' | 'red' | 'blue' | 'gray';
  /** Ask for a reason first (shown to the Secretary) */
  askNote?: boolean;
}

/** An older "processing" request counts as pending approval. */
export function normalizeCertStatus(status: string): string {
  return status === 'processing' ? 'pending' : status;
}

export function nextCertificationActions(viewer: ViewerKind, status: string): CertificationAction[] {
  const s = normalizeCertStatus(status);

  if (viewer === 'admin') {
    if (s === 'pending') {
      return [
        { to: 'approved', label: 'Approve', tone: 'green' },
        { to: 'rejected', label: 'Reject', tone: 'red', askNote: true },
      ];
    }
    if (s === 'approved') {
      return [
        { to: 'released', label: 'Release', tone: 'blue' },
        { to: 'rejected', label: 'Reject', tone: 'red', askNote: true },
      ];
    }
    if (s === 'rejected') return [{ to: 'pending', label: 'Reopen', tone: 'gray' }];
    return [];
  }

  // Barangay Secretary
  if (s === 'approved') return [{ to: 'released', label: 'Release', tone: 'blue' }];
  if (s === 'rejected') return [{ to: 'pending', label: 'Resubmit', tone: 'gray' }];
  return [];
}

/** Can this person still edit the resident's details? */
export function canEditCertification(viewer: ViewerKind, status: string): boolean {
  if (viewer === 'admin') return true;
  const s = normalizeCertStatus(status);
  return s === 'pending' || s === 'rejected';
}
