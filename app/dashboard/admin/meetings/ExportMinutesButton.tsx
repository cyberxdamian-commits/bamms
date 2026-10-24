'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { Packer } from 'docx';
import { getMeetingMinutes, getMeetingAttendees, getMeetingActionItems } from './action';
import {
  buildMinutesDocument,
  type MinutesAttendee,
  type MinutesMeeting,
} from './minutesDocument';

function makeFileName(meeting: MinutesMeeting): string {
  const slug =
    (meeting.title || 'meeting')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'meeting';
  return `Meeting-Minutes_${slug}_${(meeting.date || '').slice(0, 10)}.docx`;
}

export default function ExportMinutesButton({
  meeting,
  attendees: fallbackAttendees = [],
}: {
  meeting: MinutesMeeting;
  attendees?: MinutesAttendee[];
}) {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      // Fetch at click time so notes saved a moment ago are always included
      const [minutesResult, attendeesResult, itemsResult] = await Promise.all([
        getMeetingMinutes(meeting.id),
        getMeetingAttendees(meeting.id),
        getMeetingActionItems(meeting.id),
      ]);

      if (!minutesResult.success) {
        throw new Error(minutesResult.error || 'Could not load the meeting notes');
      }
      if (!attendeesResult.success) {
        throw new Error(attendeesResult.error || 'Could not load the attendee list');
      }
      if (!itemsResult.success) {
        throw new Error(itemsResult.error || 'Could not load the action items');
      }

      const attendees: MinutesAttendee[] = attendeesResult.data ?? fallbackAttendees;
      const doc = buildMinutesDocument(
        meeting,
        minutesResult.data,
        attendees,
        itemsResult.data ?? []
      );
      const blob = await Packer.toBlob(doc);

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = makeFileName(meeting);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exporting document:', error);
      alert(
        `Failed to export meeting minutes${error instanceof Error ? `: ${error.message}` : ''}`
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <button
      onClick={handleExport}
      disabled={isExporting}
      className="flex items-center gap-2 bg-amber-600 text-white hover:bg-amber-700 px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest transition-all disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <Download size={16} /> {isExporting ? 'Preparing...' : 'Export Minutes'}
    </button>
  );
}
