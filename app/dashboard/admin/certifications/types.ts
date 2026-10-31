export interface CertificationInput {
  resident_name: string;
  resident_address: string;
  contact_number: string;
  certificate_type: string;
  purpose: string;
  remarks: string;
}

export interface CertificationRecord extends CertificationInput {
  id: string;
  request_no: number;
  status: string;
  /** "YYYY-MM-DD" */
  requested_on: string;
  created_at: string;
  processed_at: string | null;
  released_at: string | null;
  created_by_name: string;
  created_by_position: string;
  processed_by_name: string;
  /** The administrator's decision */
  review_note: string;
  reviewed_at: string | null;
  reviewed_by_name: string;
}
