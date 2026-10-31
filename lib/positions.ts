/**
 * Barangay positions and what each one may access.
 *
 * `role` on a profile ('admin' | 'staff') is the access level:
 *   - admin = Super Admin (the Punong Barangay): everything, and the only one who assigns positions.
 *   - staff = starts UNASSIGNED; an admin later assigns a barangay position.
 * `position` is the barangay responsibility. It unlocks the sections that position manages.
 */

export type PositionKey =
  | 'barangay_secretary'
  | 'barangay_treasurer'
  | 'sk_chairperson'
  | 'barangay_kagawad'
  | 'barangay_tanod'
  | 'barangay_health_worker';

/** Sections of the admin area a non-admin position can be allowed into. */
export type Section = 'admin' | 'meetings' | 'certifications';

export interface PositionInfo {
  key: PositionKey;
  label: string;
  appointedBy: string | null;
  summary: string;
  responsibilities: string[];
  /** Admin-area sections this position may open (admins may open all of them). */
  sections: Exclude<Section, 'admin'>[];
}

// To add a position: add it here and to POSITION_ORDER, and add its key to the
// profiles_position_check constraint in the database (see docs/sql).
export const POSITIONS: Record<PositionKey, PositionInfo> = {
  barangay_secretary: {
    key: 'barangay_secretary',
    label: 'Barangay Secretary',
    appointedBy:
      'Appointed by the Punong Barangay with the concurrence of the Sangguniang Barangay',
    summary:
      'Manages official records, meeting minutes, certification requests, and inhabitant data.',
    responsibilities: ['Official records', 'Meeting minutes', 'Certification requests', 'Inhabitant data'],
    sections: ['meetings', 'certifications'],
  },
  barangay_treasurer: {
    key: 'barangay_treasurer',
    label: 'Barangay Treasurer',
    appointedBy:
      'Appointed by the Punong Barangay with the concurrence of the Sangguniang Barangay',
    summary: 'Keeps custody of barangay funds and financial records.',
    responsibilities: ['Barangay funds', 'Financial records'],
    sections: [],
  },
  sk_chairperson: {
    key: 'sk_chairperson',
    label: 'SK Chairperson',
    appointedBy: 'Elected by the youth of the barangay',
    summary: 'Leads the Sangguniang Kabataan and represents the youth of the barangay.',
    responsibilities: ['Youth programs', 'Sangguniang Kabataan'],
    sections: [],
  },
  barangay_kagawad: {
    key: 'barangay_kagawad',
    label: 'Barangay Kagawad',
    appointedBy: 'Elected by the residents of the barangay',
    summary: 'Sangguniang Barangay member who helps enact barangay ordinances and chairs a committee.',
    responsibilities: ['Barangay ordinances', 'Committee work'],
    sections: [],
  },
  barangay_tanod: {
    key: 'barangay_tanod',
    label: 'Barangay Tanod',
    appointedBy: 'Appointed by the Punong Barangay',
    summary: 'Helps keep peace and order and public safety in the barangay.',
    responsibilities: ['Peace and order', 'Public safety'],
    sections: [],
  },
  barangay_health_worker: {
    key: 'barangay_health_worker',
    label: 'Barangay Health Worker',
    appointedBy: null,
    summary: 'Provides basic community health services to residents.',
    responsibilities: ['Community health services'],
    sections: [],
  },
};

/** The order positions appear in the admin's dropdown. */
export const POSITION_ORDER: PositionKey[] = [
  'barangay_secretary',
  'barangay_treasurer',
  'sk_chairperson',
  'barangay_kagawad',
  'barangay_tanod',
  'barangay_health_worker',
];

export function isPositionKey(value: unknown): value is PositionKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(POSITIONS, value);
}

export function positionLabel(value?: string | null): string {
  return isPositionKey(value) ? POSITIONS[value].label : '';
}

/** Admins can open every section; others only what their position allows. */
export function canAccessSection(
  role: string | null | undefined,
  position: string | null | undefined,
  section: Section
): boolean {
  if (role === 'admin') return true;
  if (section === 'admin') return false;
  if (!isPositionKey(position)) return false;
  return POSITIONS[position].sections.includes(section);
}

const ADMIN_AREA = '/dashboard/admin';

function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(base + '/');
}

/**
 * Which section a /dashboard/admin/... path belongs to.
 * Returns null for paths outside the admin area. Everything not listed is admin-only.
 */
export function sectionForPath(pathname: string): Section | null {
  if (!isUnder(pathname, ADMIN_AREA)) return null;
  if (isUnder(pathname, `${ADMIN_AREA}/meetings`)) return 'meetings';
  if (isUnder(pathname, `${ADMIN_AREA}/certifications`)) return 'certifications';
  return 'admin';
}

/** Used by the middleware: may this person open this path? (Non-admin-area paths: always true.) */
export function canAccessPath(
  role: string | null | undefined,
  position: string | null | undefined,
  pathname: string
): boolean {
  const section = sectionForPath(pathname);
  if (section === null) return true;
  return canAccessSection(role, position, section);
}
