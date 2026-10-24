// Shared types for the meetings screens (plain types only, so it is safe to import anywhere).

export type ActionItemKind = 'action' | 'resolution';

/** What the form sends to the server. */
export interface ActionItemInput {
  kind: ActionItemKind;
  description: string;
  responsible: string;
  /** "YYYY-MM-DD" or empty */
  deadline: string;
}

/** What comes back from the database. */
export interface ActionItemRecord extends ActionItemInput {
  id: string;
  meeting_id: string;
  sort_order: number;
}

export interface PersonRecord {
  id: string;
  first_name: string | null;
  last_name: string | null;
  unique_id_number: string | null;
  email: string | null;
  role: string | null;
}

export type Presence = 'onsite' | 'wfh';
