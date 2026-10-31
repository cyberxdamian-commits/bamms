'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { assertAccess } from '@/lib/auth/access';
import { logActivity } from '@/lib/audit';
import {
  certStatusMeta,
  certTypeLabel,
  formatRequestNo,
  isCertificateType,
  isCertStatus,
  nextCertificationActions,
  normalizeCertStatus,
} from '@/lib/certifications';
import type { CertificationInput, CertificationRecord } from './types';

const PATH = '/dashboard/admin/certifications';

// Supabase errors are plain objects, so `instanceof Error` would hide the real reason.
function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const e = err as { message?: string; code?: string };
    if (e.message) return e.code ? `${e.message} (code ${e.code})` : e.message;
  }
  return fallback;
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

type Validated =
  | { ok: true; value: Partial<CertificationInput> }
  | { ok: false; error: string };

/** Checks only the fields that were provided (so it works for create and partial update). */
function validate(input: Partial<CertificationInput>, requireAll: boolean): Validated {
  const out: Partial<CertificationInput> = {};

  if (requireAll || input.resident_name !== undefined) {
    const v = clean(input.resident_name, 120);
    if (!v) return { ok: false, error: "The resident's name is required." };
    out.resident_name = v;
  }
  if (requireAll || input.certificate_type !== undefined) {
    if (!isCertificateType(input.certificate_type)) {
      return { ok: false, error: 'Please choose a certificate type.' };
    }
    out.certificate_type = input.certificate_type;
  }
  if (requireAll || input.purpose !== undefined) {
    const v = clean(input.purpose, 500);
    if (!v) return { ok: false, error: 'The purpose is required.' };
    out.purpose = v;
  }
  if (input.resident_address !== undefined) out.resident_address = clean(input.resident_address, 250);
  if (input.contact_number !== undefined) out.contact_number = clean(input.contact_number, 30);
  if (input.remarks !== undefined) out.remarks = clean(input.remarks, 1000);

  return { ok: true, value: out };
}

export async function getCertificationRequests() {
  try {
    const actor = await assertAccess('certifications');
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('certification_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) throw error;
    const rows = data || [];

    // Names of whoever created / handled each request
    const ids = Array.from(
      new Set(rows.flatMap((r) => [r.created_by, r.processed_by, r.reviewed_by]).filter(Boolean) as string[])
    );
    const people = new Map<string, { name: string; position: string }>();
    if (ids.length > 0) {
      const { data: profiles } = await createServiceClient()
        .from('profiles')
        .select('id, first_name, last_name, position')
        .in('id', ids);
      for (const p of profiles || []) {
        people.set(p.id, {
          name: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Unknown',
          position: p.position || '',
        });
      }
    }

    const requests: CertificationRecord[] = rows.map((r) => ({
      id: r.id,
      request_no: Number(r.request_no),
      resident_name: r.resident_name,
      resident_address: r.resident_address || '',
      contact_number: r.contact_number || '',
      certificate_type: r.certificate_type,
      purpose: r.purpose,
      remarks: r.remarks || '',
      status: normalizeCertStatus(r.status),
      review_note: r.review_note || '',
      reviewed_at: r.reviewed_at || null,
      reviewed_by_name: (r.reviewed_by && people.get(r.reviewed_by)?.name) || '',
      requested_on: String(r.requested_on || '').slice(0, 10),
      created_at: r.created_at,
      processed_at: r.processed_at,
      released_at: r.released_at,
      created_by_name: (r.created_by && people.get(r.created_by)?.name) || '—',
      created_by_position: (r.created_by && people.get(r.created_by)?.position) || '',
      processed_by_name: (r.processed_by && people.get(r.processed_by)?.name) || '',
    }));

    return { success: true as const, data: { requests, viewerRole: actor.role } };
  } catch (error) {
    console.error('getCertificationRequests error:', error);
    return { success: false as const, error: toErrorMessage(error, 'Failed to load certification requests') };
  }
}

export async function createCertificationRequest(input: CertificationInput) {
  try {
    const actor = await assertAccess('certifications');
    const checked = validate(input, true);
    if (!checked.ok) return { success: false as const, error: checked.error };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('certification_requests')
      .insert({ ...checked.value, created_by: actor.id })
      .select('id, request_no')
      .single();

    if (error) throw error;

    await logActivity({
      actor,
      action: 'certification.created',
      entityType: 'certification_request',
      entityId: data.id,
      summary: `Created ${formatRequestNo(Number(data.request_no))}: ${certTypeLabel(
        checked.value.certificate_type as string
      )} for ${checked.value.resident_name}`,
      details: { certificate_type: checked.value.certificate_type },
    });

    revalidatePath(PATH);
    return { success: true as const };
  } catch (error) {
    console.error('createCertificationRequest error:', error);
    return { success: false as const, error: toErrorMessage(error, 'Failed to create the request') };
  }
}

/** Edits the resident's details only. Status changes go through changeCertificationStatus. */
export async function updateCertificationRequest(id: string, patch: Partial<CertificationInput>) {
  try {
    const actor = await assertAccess('certifications');
    const checked = validate(patch, false);
    if (!checked.ok) return { success: false as const, error: checked.error };

    const supabase = await createClient();
    const { data: before, error: beforeError } = await supabase
      .from('certification_requests')
      .select('request_no, resident_name, status')
      .eq('id', id)
      .maybeSingle();

    if (beforeError) throw beforeError;
    if (!before) return { success: false as const, error: 'That request no longer exists.' };

    const { data: updated, error } = await supabase
      .from('certification_requests')
      .update({ ...checked.value, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!updated || updated.length === 0) {
      throw new Error('Nothing was updated. Database rules may be blocking this change.');
    }

    await logActivity({
      actor,
      action: 'certification.updated',
      entityType: 'certification_request',
      entityId: id,
      summary: `Edited the details of ${formatRequestNo(Number(before.request_no))} (${before.resident_name})`,
    });

    revalidatePath(PATH);
    return { success: true as const };
  } catch (error) {
    console.error('updateCertificationRequest error:', error);
    return { success: false as const, error: toErrorMessage(error, 'Failed to update the request') };
  }
}

/**
 * Moves a request along the approval workflow:
 *   Super Admin: approve / reject (with a reason) / release / reopen
 *   Barangay Secretary: release an approved request, or resubmit a rejected one
 * The same rules are enforced again by a database trigger.
 */
export async function changeCertificationStatus(id: string, status: string, note?: string) {
  try {
    const actor = await assertAccess('certifications');
    if (!isCertStatus(status)) return { success: false as const, error: 'That status is not valid.' };

    const supabase = await createClient();
    const { data: before, error: beforeError } = await supabase
      .from('certification_requests')
      .select('request_no, resident_name, status')
      .eq('id', id)
      .maybeSingle();

    if (beforeError) throw beforeError;
    if (!before) return { success: false as const, error: 'That request no longer exists.' };

    const viewer = actor.role === 'admin' ? 'admin' : 'secretary';
    const allowed = nextCertificationActions(viewer, before.status).some((a) => a.to === status);
    if (!allowed) {
      return {
        success: false as const,
        error:
          viewer === 'secretary'
            ? 'Only the Punong Barangay (administrator) can approve or reject requests.'
            : 'That status change is not allowed from the current status.',
      };
    }

    const update: Record<string, unknown> = { status };
    // The reason is the administrator's decision note; the database ignores it from anyone else
    if (actor.role === 'admin' && (status === 'approved' || status === 'rejected')) {
      update.review_note = clean(note, 500) || null;
    }

    const { data: updated, error } = await supabase
      .from('certification_requests')
      .update(update)
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!updated || updated.length === 0) {
      throw new Error('Nothing was updated. Database rules may be blocking this change.');
    }

    const ref = formatRequestNo(Number(before.request_no));
    await logActivity({
      actor,
      action: 'certification.status_changed',
      entityType: 'certification_request',
      entityId: id,
      summary: `Changed ${ref} (${before.resident_name}) from ${certStatusMeta(
        normalizeCertStatus(before.status)
      ).label} to ${certStatusMeta(status).label}${
        update.review_note ? ` — ${update.review_note}` : ''
      }`,
      details: { from: before.status, to: status, note: update.review_note ?? null },
    });

    revalidatePath(PATH);
    return { success: true as const };
  } catch (error) {
    console.error('changeCertificationStatus error:', error);
    return { success: false as const, error: toErrorMessage(error, 'Failed to change the status') };
  }
}

/** Only administrators can delete a request (the Barangay Secretary can reject instead). */
export async function deleteCertificationRequest(id: string) {
  try {
    const actor = await assertAccess('admin');
    const supabase = await createClient();

    const { data: before } = await supabase
      .from('certification_requests')
      .select('request_no, resident_name')
      .eq('id', id)
      .maybeSingle();

    const { data: deleted, error } = await supabase
      .from('certification_requests')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!deleted || deleted.length === 0) throw new Error('Nothing was deleted.');

    await logActivity({
      actor,
      action: 'certification.deleted',
      entityType: 'certification_request',
      entityId: id,
      summary: before
        ? `Deleted ${formatRequestNo(Number(before.request_no))} (${before.resident_name})`
        : 'Deleted a certification request',
    });

    revalidatePath(PATH);
    return { success: true as const };
  } catch (error) {
    console.error('deleteCertificationRequest error:', error);
    return { success: false as const, error: toErrorMessage(error, 'Failed to delete the request') };
  }
}
