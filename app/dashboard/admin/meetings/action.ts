'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import type { ActionItemInput, ActionItemKind, Presence } from './types';
import { assertAccess } from '@/lib/auth/access';
import { logActivity } from '@/lib/audit';
import { createServiceClient } from '@/lib/supabase/service';

// Supabase errors are plain objects (not `Error` instances), so `error instanceof Error`
// was always false and hid the real reason. This pulls out the useful message.
function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const e = err as { message?: string; details?: string; hint?: string; code?: string };
    if (e.message) {
      return e.code ? `${e.message} (code ${e.code})` : e.message;
    }
  }
  return fallback;
}

interface CreateMeetingData {
  title: string;
  date: string;
  time: string;
  venue: string;
  agenda: string;
}

interface UpdateMeetingData {
  status?: string;
  attendees?: string[];
  completed_at?: string;
}

interface StaffProfile {
  id: string;
  first_name: string;
  last_name: string;
  unique_id_number: string;
  email: string;
  role: string;
}

interface AttendeeRecord {
  id: string;
  staff_id: string;
  profiles: StaffProfile;
}

export async function createMeeting(data: CreateMeetingData) {
  const supabase = await createClient();
  
  try {
    const actor = await assertAccess('meetings');
    const { data: meeting, error } = await supabase
      .from('meetings')
      .insert([
        {
          title: data.title,
          date: data.date,
          time: data.time,
          venue: data.venue,
          agenda: data.agenda,
          status: 'Scheduled',
          created_by: actor.id,
          created_at: new Date().toISOString(),
        }
      ])
      .select();

    if (error) throw error;

    await logActivity({
      actor,
      action: 'meeting.created',
      entityType: 'meeting',
      entityId: meeting?.[0]?.id ?? null,
      summary: `Scheduled the meeting "${data.title}" for ${data.date}${
        actor.role === 'admin' ? '' : ' (waiting for the Punong Barangay to approve)'
      }`,
      details: { date: data.date, time: data.time, venue: data.venue },
    });

    revalidatePath('/dashboard/admin/meetings');
    return { success: true, data: meeting };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'Failed to create meeting') };
  }
}

export async function getMeetings() {
  const supabase = await createClient();
  
  try {
    await assertAccess('meetings');
    const { data, error } = await supabase
      .from('meetings')
      .select('*')
      .order('date', { ascending: false });

    if (error) throw error;
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'Failed to fetch meetings') };
  }
}

export async function updateMeeting(id: string, data: UpdateMeetingData) {
  const supabase = await createClient();
  
  try {
    const actor = await assertAccess('meetings');
    // What the meeting looked like before, for the audit log
    const { data: before } = await supabase
      .from('meetings')
      .select('title, status')
      .eq('id', id)
      .maybeSingle();

    // If status is being set to 'Completed', add completed_at timestamp
    const updateData = { ...data };
    if (data.status === 'Completed') {
      updateData.completed_at = new Date().toISOString();
    }
    
    const { data: updated, error } = await supabase
      .from('meetings')
      .update(updateData)
      .eq('id', id)
      .select('id');

    if (error) throw error;

    // Supabase returns no error when Row Level Security blocks an update - it just
    // updates 0 rows. Treat that as a failure so the UI doesn't pretend it worked.
    if (!updated || updated.length === 0) {
      throw new Error(
        'No meeting was updated. Row Level Security is probably blocking updates on the meetings table.'
      );
    }

    const label = before?.title ? `"${before.title}"` : 'a meeting';
    const statusChanged = !!data.status && !!before?.status && data.status !== before.status;
    await logActivity({
      actor,
      action: statusChanged ? 'meeting.status_changed' : 'meeting.updated',
      entityType: 'meeting',
      entityId: id,
      summary: statusChanged
        ? `Changed the status of ${label} from ${before?.status} to ${data.status}`
        : `Updated the meeting ${label}`,
      details: statusChanged ? { from: before?.status, to: data.status } : {},
    });

    revalidatePath('/dashboard/admin/meetings');
    return { success: true };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'Failed to update meeting') };
  }
}

export async function deleteMeeting(id: string) {
  const supabase = await createClient();
  
  try {
    const actor = await assertAccess('meetings');
    console.log('Server action: Deleting meeting with ID:', id);
    
    // Verify the meeting exists first
    const { data: meeting, error: fetchError } = await supabase
      .from('meetings')
      .select('id, title, approval_status')
      .eq('id', id)
      .single();

    console.log('Meeting fetch - error:', fetchError, 'meeting:', meeting);
    
    if (fetchError || !meeting) {
      throw new Error('Meeting not found');
    }

    // Checked BEFORE anything is deleted (the attendees go first below). The database enforces
    // the same rule: only the Super Admin can delete a meeting that has been approved.
    if (actor.role !== 'admin' && meeting.approval_status === 'approved') {
      throw new Error('Only the Punong Barangay (administrator) can delete an approved meeting.');
    }
    
    // Delete associated meeting attendees first (due to FK constraint)
    console.log('Deleting meeting attendees for meeting:', id);
    const { error: deleteAttendeesError, count: attendeeCount } = await supabase
      .from('meeting_attendees')
      .delete()
      .eq('meeting_id', id);

    if (deleteAttendeesError) {
      console.error('Error deleting attendees:', deleteAttendeesError);
      throw deleteAttendeesError;
    }
    
    console.log('Meeting attendees deleted:', attendeeCount);
    
    // Now delete the meeting itself
    console.log('Deleting meeting:', id);
    const { data: deletedRows, error: deleteMeetingError } = await supabase
      .from('meetings')
      .delete()
      .eq('id', id)
      .select('id');

    if (deleteMeetingError) {
      console.error('Delete meeting error:', deleteMeetingError);
      throw deleteMeetingError;
    }

    if (!deletedRows || deletedRows.length === 0) {
      throw new Error('The meeting was not deleted. Database rules do not allow this.');
    }
    
    console.log('Meeting deleted successfully');

    await logActivity({
      actor,
      action: 'meeting.deleted',
      entityType: 'meeting',
      entityId: id,
      summary: `Deleted the meeting "${meeting.title}"`,
    });
    revalidatePath('/dashboard/admin/meetings');
    
    return { success: true };
  } catch (error) {
    const errorMessage = toErrorMessage(error, 'Failed to delete meeting');
    console.error('Delete meeting error:', errorMessage, error);
    return { success: false, error: errorMessage };
  }
}

export async function addMeetingAttendee(meetingId: string, staffId: string) {
  const supabase = await createClient();
  
  try {
    await assertAccess('meetings');
    const { data, error } = await supabase
      .from('meeting_attendees')
      .insert([
        {
          meeting_id: meetingId,
          staff_id: staffId,
        }
      ])
      .select();

    if (error) throw error;
    revalidatePath('/dashboard/admin/meetings');
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'Failed to add attendee') };
  }
}

export async function getMeetingAttendees(meetingId: string) {
  // Reads other people's profiles/attendance, so it uses the service client. The access check
  // at the top of the try block runs first.
  const supabase = createServiceClient();
  
  try {
    await assertAccess('meetings');
    // Get manually added attendees only
    const { data: manualAttendees, error: attendeesError } = await supabase
      .from('meeting_attendees')
      .select(`
        id,
        staff_id,
        profiles:staff_id (
          id,
          first_name,
          last_name,
          unique_id_number,
          email,
          role
        )
      `)
      .eq('meeting_id', meetingId);

    if (attendeesError) {
      console.error('Get Manual Attendees Error:', attendeesError.message);
      // Try alternative query if the relationship doesn't exist
      if (attendeesError.message.includes('relationship') || attendeesError.message.includes('staff_id')) {
        console.log('Trying alternative query for manual attendees...');
        const { data: altAttendees, error: altError } = await supabase
          .from('meeting_attendees')
          .select('*')
          .eq('meeting_id', meetingId);
        
        if (!altError && altAttendees && altAttendees.length > 0) {
          // Fetch profiles separately
          const staffIds = altAttendees.map(a => a.staff_id);
          const { data: profiles } = await supabase
            .from('profiles')
            .select('*')
            .in('id', staffIds);
          
          const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
          const formattedAttendees = altAttendees.map(a => ({
            id: a.id,
            staff_id: a.staff_id,
            profiles: profileMap.get(a.staff_id)
          }));
          
          console.log('Alternative manual attendees:', formattedAttendees);
          return { success: true, data: formattedAttendees };
        }
      }
    }

    // Format the attendees response
    const formattedAttendees = manualAttendees?.map(attendee => ({
      id: attendee.id,
      staff_id: attendee.staff_id,
      profiles: Array.isArray(attendee.profiles) ? attendee.profiles[0] : attendee.profiles
    })) || [];

    console.log('Manual attendees:', formattedAttendees);
    return { success: true, data: formattedAttendees };
  } catch (error) {
    console.error('getMeetingAttendees error:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to fetch attendees') };
  }
}

export async function removeMeetingAttendee(attendeeId: string) {
  const supabase = await createClient();
  
  try {
    await assertAccess('meetings');
    // Check if this is an auto-added attendee (from check-in)
    // Auto-added attendees have IDs like "checkin_UUID" which don't exist in the database
    if (attendeeId.startsWith('checkin_')) {
      return { success: false, error: 'Cannot remove auto-added attendees from check-ins' };
    }

    const { error } = await supabase
      .from('meeting_attendees')
      .delete()
      .eq('id', attendeeId);

    if (error) throw error;
    revalidatePath('/dashboard/admin/meetings');
    return { success: true };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'Failed to remove attendee') };
  }
}

/** `"Title"` of a meeting for audit sentences (falls back to "a meeting"). */
async function meetingLabel(
  supabase: Awaited<ReturnType<typeof createClient>>,
  meetingId: string
): Promise<string> {
  const { data } = await supabase.from('meetings').select('title').eq('id', meetingId).maybeSingle();
  return data?.title ? `"${data.title}"` : 'a meeting';
}

const MAX_NAME_LENGTH = 120;
const MAX_ACTION_ITEMS = 50;
const MAX_ITEM_TEXT = 1000;

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export async function saveMeetingMinutes(
  meetingId: string,
  notes: string,
  preparedBy: string = '',
  notedBy: string = ''
) {
  const supabase = await createClient();

  try {
    const actor = await assertAccess('meetings');
    const fields = {
      notes,
      // Names printed on the approval lines of the exported minutes
      prepared_by: cleanText(preparedBy, MAX_NAME_LENGTH) || null, // Barangay Secretary
      noted_by: cleanText(notedBy, MAX_NAME_LENGTH) || null, // Punong Barangay
      updated_by: actor.id,
    };

    // Check if minutes already exist for this meeting (maybeSingle => no error when 0 rows)
    const { data: existingMinutes, error: lookupError } = await supabase
      .from('meeting_minutes')
      .select('id')
      .eq('meeting_id', meetingId)
      .limit(1)
      .maybeSingle();

    if (lookupError) throw lookupError;

    if (existingMinutes) {
      const { error } = await supabase
        .from('meeting_minutes')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('meeting_id', meetingId);

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('meeting_minutes')
        .insert([
          {
            meeting_id: meetingId,
            ...fields,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ]);

      if (error) throw error;
    }

    await logActivity({
      actor,
      action: 'minutes.saved',
      entityType: 'meeting_minutes',
      entityId: meetingId,
      summary: `Saved the minutes for ${await meetingLabel(supabase, meetingId)}`,
    });

    revalidatePath('/dashboard/admin/meetings');
    return { success: true };
  } catch (error) {
    console.error('Error saving meeting minutes:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to save meeting minutes') };
  }
}

export async function getMeetingMinutes(meetingId: string) {
  const supabase = await createClient();

  try {
    await assertAccess('meetings');
    const { data, error } = await supabase
      .from('meeting_minutes')
      .select('*')
      .eq('meeting_id', meetingId)
      .single();

    if (error && error.code !== 'PGRST116') throw error; // Ignore "no rows" error

    return { success: true, data: data || null };
  } catch (error) {
    console.error('Error fetching meeting minutes:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to fetch meeting minutes') };
  }
}

/**
 * Names used on the previous minutes, so the admin does not retype the Barangay
 * Secretary / Punong Barangay every time.
 */
export async function getLastSignatories() {
  const supabase = await createClient();

  try {
    await assertAccess('meetings');
    const { data, error } = await supabase
      .from('meeting_minutes')
      .select('prepared_by, noted_by, updated_at')
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) throw error;

    const rows = data || [];
    const preparedBy = rows.find((r) => r.prepared_by)?.prepared_by || '';
    const notedBy = rows.find((r) => r.noted_by)?.noted_by || '';
    return { success: true, data: { preparedBy, notedBy } };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'Failed to load previous names') };
  }
}

/**
 * Everyone who can be marked as an attendee, plus who was actually clocked in
 * (on-site or work-from-home) on the meeting date.
 */
export async function getAttendeeCandidates(meetingDate: string) {
  // Reads other people's profiles/attendance, so it uses the service client. The access check
  // at the top of the try block runs first.
  const supabase = createServiceClient();

  try {
    await assertAccess('meetings');
    const { data: people, error: peopleError } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, unique_id_number, email, role')
      .order('last_name', { ascending: true });

    if (peopleError) throw peopleError;

    const present: Record<string, Presence> = {};
    const date = (meetingDate || '').slice(0, 10);

    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const { data: records, error: attendanceError } = await supabase
        .from('attendance')
        .select('profile_id, work_from_home')
        .eq('date', date)
        .not('check_in', 'is', null);

      if (attendanceError) throw attendanceError;

      for (const r of records || []) {
        present[r.profile_id] = r.work_from_home ? 'wfh' : 'onsite';
      }
    }

    return { success: true, data: { people: people || [], present } };
  } catch (error) {
    console.error('getAttendeeCandidates error:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to load staff') };
  }
}

/** Makes the attendee list of a meeting exactly match `staffIds` (adds new, removes unticked). */
export async function setMeetingAttendees(meetingId: string, staffIds: string[]) {
  const supabase = await createClient();

  try {
    const actor = await assertAccess('meetings');
    const wanted = Array.from(
      new Set((Array.isArray(staffIds) ? staffIds : []).filter((id) => typeof id === 'string' && id))
    );

    const { data: existing, error: existingError } = await supabase
      .from('meeting_attendees')
      .select('id, staff_id')
      .eq('meeting_id', meetingId);

    if (existingError) throw existingError;

    const current = existing || [];
    const currentIds = new Set(current.map((a) => a.staff_id));
    const wantedSet = new Set(wanted);

    const toAdd = wanted.filter((id) => !currentIds.has(id));
    const toRemove = current.filter((a) => !wantedSet.has(a.staff_id)).map((a) => a.id);

    if (toAdd.length > 0) {
      const { error } = await supabase
        .from('meeting_attendees')
        .insert(toAdd.map((staffId) => ({ meeting_id: meetingId, staff_id: staffId })));
      if (error) throw error;
    }

    if (toRemove.length > 0) {
      const { error } = await supabase.from('meeting_attendees').delete().in('id', toRemove);
      if (error) throw error;
    }

    await logActivity({
      actor,
      action: 'attendees.updated',
      entityType: 'meeting',
      entityId: meetingId,
      summary: `Set ${wanted.length} attendee${wanted.length === 1 ? '' : 's'} for ${await meetingLabel(supabase, meetingId)}`,
      details: { added: toAdd.length, removed: toRemove.length },
    });

    revalidatePath('/dashboard/admin/meetings');
    return { success: true, count: wanted.length };
  } catch (error) {
    console.error('setMeetingAttendees error:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to save attendees') };
  }
}

export async function getMeetingActionItems(meetingId: string) {
  const supabase = await createClient();

  try {
    await assertAccess('meetings');
    const { data, error } = await supabase
      .from('meeting_action_items')
      .select('*')
      .eq('meeting_id', meetingId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) throw error;

    const items = (data || []).map((row) => ({
      id: row.id,
      meeting_id: row.meeting_id,
      kind: (row.kind === 'resolution' ? 'resolution' : 'action') as ActionItemKind,
      description: row.description || '',
      responsible: row.responsible || '',
      deadline: row.deadline ? String(row.deadline).slice(0, 10) : '',
      sort_order: row.sort_order ?? 0,
    }));

    return { success: true, data: items };
  } catch (error) {
    console.error('getMeetingActionItems error:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to load action items') };
  }
}

/** Replaces all action items / resolutions of a meeting with the submitted list. */
export async function saveMeetingActionItems(meetingId: string, items: ActionItemInput[]) {
  const supabase = await createClient();

  try {
    const actor = await assertAccess('meetings');
    const cleaned = (Array.isArray(items) ? items : [])
      .map((item) => ({
        kind: (item?.kind === 'resolution' ? 'resolution' : 'action') as ActionItemKind,
        description: cleanText(item?.description, MAX_ITEM_TEXT),
        responsible: cleanText(item?.responsible, MAX_NAME_LENGTH),
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(item?.deadline || '') ? item.deadline : '',
      }))
      .filter((item) => item.description); // blank rows are ignored

    if (cleaned.length > MAX_ACTION_ITEMS) {
      return { success: false, error: `You can add up to ${MAX_ACTION_ITEMS} items per meeting.` };
    }

    // Remember the old rows, add the new ones first, and only then remove the old ones,
    // so a failure never leaves the meeting with no items at all.
    const { data: oldRows, error: oldError } = await supabase
      .from('meeting_action_items')
      .select('id')
      .eq('meeting_id', meetingId);

    if (oldError) throw oldError;

    if (cleaned.length > 0) {
      const { error: insertError } = await supabase.from('meeting_action_items').insert(
        cleaned.map((item, index) => ({
          meeting_id: meetingId,
          kind: item.kind,
          description: item.description,
          responsible: item.responsible || null,
          deadline: item.deadline || null,
          sort_order: index,
        }))
      );
      if (insertError) throw insertError;
    }

    const oldIds = (oldRows || []).map((r) => r.id);
    if (oldIds.length > 0) {
      const { error: deleteError } = await supabase
        .from('meeting_action_items')
        .delete()
        .in('id', oldIds);
      if (deleteError) throw deleteError;
    }

    await logActivity({
      actor,
      action: 'action_items.saved',
      entityType: 'meeting',
      entityId: meetingId,
      summary: `Saved ${cleaned.length} action item${cleaned.length === 1 ? '' : 's'} / resolution${cleaned.length === 1 ? '' : 's'} for ${await meetingLabel(supabase, meetingId)}`,
      details: { count: cleaned.length },
    });

    revalidatePath('/dashboard/admin/meetings');
    return { success: true, count: cleaned.length };
  } catch (error) {
    console.error('saveMeetingActionItems error:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to save action items') };
  }
}

/** Who is looking at the meetings page (the page shows review controls only to the Super Admin). */
export async function getMeetingViewer() {
  try {
    const actor = await assertAccess('meetings');
    return { success: true as const, data: { role: actor.role } };
  } catch (error) {
    return { success: false as const, error: toErrorMessage(error, 'Not signed in') };
  }
}

/**
 * Super Admin (Punong Barangay): approve or reject a meeting the Barangay Secretary created.
 * The update runs with the administrator's own session; a database trigger stamps who decided
 * and refuses the change from anyone else.
 */
export async function reviewMeeting(
  meetingId: string,
  decision: 'approved' | 'rejected',
  reviewNote: string
) {
  const supabase = await createClient();

  try {
    const actor = await assertAccess('admin');
    if (decision !== 'approved' && decision !== 'rejected') {
      return { success: false, error: 'Please choose approve or reject.' };
    }

    const { data: before, error: findError } = await supabase
      .from('meetings')
      .select('title, approval_status')
      .eq('id', meetingId)
      .maybeSingle();

    if (findError) throw findError;
    if (!before) return { success: false, error: 'That meeting was not found.' };

    const note = cleanText(reviewNote, 500);
    const { data: updated, error } = await supabase
      .from('meetings')
      .update({ approval_status: decision, review_note: note || null })
      .eq('id', meetingId)
      .select('id');

    if (error) throw error;
    if (!updated || updated.length === 0) {
      throw new Error('The meeting could not be updated. Database rules may be blocking it.');
    }

    await logActivity({
      actor,
      action: decision === 'approved' ? 'meeting.approved' : 'meeting.rejected',
      entityType: 'meeting',
      entityId: meetingId,
      summary: `${decision === 'approved' ? 'Approved' : 'Rejected'} the meeting "${before.title}"${
        note ? ` — ${note}` : ''
      }`,
      details: { from: before.approval_status, to: decision, note: note || null },
    });

    revalidatePath('/dashboard/admin/meetings');
    return { success: true };
  } catch (error) {
    console.error('reviewMeeting error:', error);
    return { success: false, error: toErrorMessage(error, 'Failed to review the meeting') };
  }
}
