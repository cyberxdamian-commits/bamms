/**
 * Barangay positions and what each one may access.
 *
 * `role` on a profile ('admin' | 'staff') is the access level.
 * `position` is the barangay responsibility. A staff member with a position gets
 * access to the sections that position manages (and nothing else).
 */

export type PositionKey = 'barangay_secretary';

/** Sections of the admin area a non-admin position can be allowed into. */
export type Section = 'admin' | 'meetings' | 'certifications';

export interface PositionInfo {
  key: PositionKey;
  label: string;
  appointedBy: string;
  summary: string;
  responsibilities: string[];
  /** Admin-area sections this position may open (admins may open all of them). */
  sections: Exclude<Section, 'admin'>[];
}

export const POSITIONS: Record<PositionKey, PositionInfo> = {
  barangay_secretary: {
    key: 'barangay_secretary',
    label: 'Barangay Secretary',
    appointedBy:
      'Appointed by the Punong Barangay with the concurrence of the Sangguniang Barangay',
    summary:
      'Manages official records, meeting minutes, certification requests, and inhabitant data.',
    responsibilities: [
      'Official records',
      'Meeting minutes',
      'Certification requests',
      'Inhabitant data',
    ],
    sections: ['meetings', 'certifications'],
  },
};

/**
 * Positions a new user can pick during onboarding.
 * Testing phase: only the Barangay Secretary. To open up more positions later,
 * add them to POSITIONS (and the database check constraint) and list them here.
 */
export const SELECTABLE_POSITIONS: PositionKey[] = ['barangay_secretary'];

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
