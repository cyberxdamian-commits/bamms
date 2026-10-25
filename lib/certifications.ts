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
  { key: 'pending', label: 'Pending', badge: 'bg-amber-100 text-amber-800' },
  { key: 'processing', label: 'Processing', badge: 'bg-blue-100 text-blue-800' },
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
