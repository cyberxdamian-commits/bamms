import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  HeightRule,
  LevelFormat,
  PageNumber,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { APP_TIME_ZONE, formatTime, parseTimestamp } from '@/lib/utils/datetime';

/* ------------------------------------------------------------------ */
/* Types (kept loose on purpose: they mirror what the database returns) */
/* ------------------------------------------------------------------ */

export interface MinutesMeeting {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  agenda: string;
  status: string;
  completed_at?: string | null;
}

export interface MinutesAttendee {
  id?: string;
  staff_id?: string;
  profiles?: {
    first_name?: string | null;
    last_name?: string | null;
    unique_id_number?: string | null;
    email?: string | null;
    role?: string | null;
  } | null;
}

export interface MinutesActionItem {
  kind?: string | null; // 'action' | 'resolution'
  description: string;
  responsible?: string | null;
  deadline?: string | null; // YYYY-MM-DD
}

export interface MinutesNotes {
  notes?: string | null;
  prepared_by?: string | null; // Barangay Secretary
  noted_by?: string | null; // Punong Barangay
  created_at?: string | null;
  updated_at?: string | null;
}

/* ------------------------------------------------------------------ */
/* Design tokens                                                        */
/* ------------------------------------------------------------------ */

const FONT = 'Calibri';
const PRIMARY = '1A4480'; // BAMMS blue
const INK = '111827';
const MUTED = '6B7280';
const LINE = 'D9DEE7';
const CARD = 'F3F6FB';
const ZEBRA = 'F8FAFC';

// A4 page, 2 cm margins. Change width/height to 12240 x 15840 for US Letter.
const PAGE = { width: 11906, height: 16838, margin: 1134 };
const CONTENT_W = PAGE.width - PAGE.margin * 2; // 9638 twips

const STATUS_STYLES: Record<string, { fill: string; color: string }> = {
  completed: { fill: 'DCFCE7', color: '166534' },
  scheduled: { fill: 'DBEAFE', color: '1E40AF' },
  cancelled: { fill: 'FEE2E2', color: '991B1B' },
};

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
};
const TABLE_NO_BORDERS = {
  ...NO_BORDERS,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};

/* ------------------------------------------------------------------ */
/* Formatting helpers                                                   */
/* ------------------------------------------------------------------ */

function formatMeetingDate(date: string): string {
  const d = new Date(`${(date || '').slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date || '—';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC', // a plain calendar date: never shift it
  }).format(d);
}

/** "2026-11-05" -> "Nov 5, 2026" (a plain calendar date: never shifted by time zone) */
function formatShortDate(date: string): string {
  const d = new Date(`${(date || '').slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date || '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

/** "13:00:00" -> "1:00 PM" */
function formatClock(time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time || '');
  if (!m) return time || '—';
  let h = Number(m[1]);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m[2]} ${ampm}`;
}

/** Scheduled start as an instant. Meetings are entered in Philippine time (UTC+8, no DST). */
function meetingStart(date: string, time: string): Date | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time || '');
  if (!m) return null;
  const d = new Date(`${(date || '').slice(0, 10)}T${m[1].padStart(2, '0')}:${m[2]}:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} ${h === 1 ? 'hr' : 'hrs'}`);
  if (m || !h) parts.push(`${m} ${m === 1 ? 'min' : 'mins'}`);
  return parts.join(' ');
}

function formatDateTime(value: Date): string {
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(value);
  return `${day} at ${formatTime(value)}`;
}

function toTitleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : '';
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                                */
/* ------------------------------------------------------------------ */

interface RunOpts {
  size?: number;
  bold?: boolean;
  italics?: boolean;
  color?: string;
  spacing?: number;
}

function run(text: string, o: RunOpts = {}): TextRun {
  return new TextRun({
    text,
    font: FONT,
    size: o.size ?? 21,
    bold: o.bold,
    italics: o.italics,
    color: o.color ?? INK,
    characterSpacing: o.spacing,
  });
}

function sectionHeading(number: string, title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    keepNext: true,
    spacing: { before: 380, after: 160 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 4 } },
    children: [
      run(number, { size: 24, bold: true, color: PRIMARY }),
      run(`   ${title.toUpperCase()}`, { size: 24, bold: true, color: INK, spacing: 30 }),
    ],
  });
}

/** Turns free text into paragraphs; recognises "-", "*", "•" bullets and "1." numbering. */
function richText(text: string): Paragraph[] {
  const out: Paragraph[] = [];
  const lines = (text || '').replace(/\r/g, '').split('\n');
  let previousWasList = false;

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;

    const bullet = /^\s*[-*•–]\s+(.*)$/.exec(line);
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);

    if (bullet) {
      previousWasList = true;
      out.push(
        new Paragraph({
          numbering: { reference: 'bullets', level: 0 },
          spacing: { after: 80, line: 288 },
          children: [run(bullet[1], { size: 21 })],
        })
      );
    } else if (numbered) {
      previousWasList = true;
      out.push(
        new Paragraph({
          indent: { left: 360, hanging: 360 },
          spacing: { after: 80, line: 288 },
          children: [
            run(`${numbered[1]}.`, { size: 21, bold: true, color: PRIMARY }),
            new TextRun({ children: [new Tab()], font: FONT }),
            run(numbered[2], { size: 21 }),
          ],
        })
      );
    } else {
      out.push(
        new Paragraph({
          spacing: { before: previousWasList ? 140 : 0, after: 120, line: 288 },
          children: [run(line.trim(), { size: 21 })],
        })
      );
      previousWasList = false;
    }
  }
  return out;
}

/**
 * Blank writing lines for hand-written notes on a printed copy.
 * Built as table rows because adjacent paragraph borders get merged into one line by Word.
 */
function ruledLines(count: number): Table {
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [CONTENT_W],
    layout: TableLayoutType.FIXED,
    borders: TABLE_NO_BORDERS,
    rows: Array.from(
      { length: count },
      () =>
        new TableRow({
          cantSplit: true,
          height: { value: 460, rule: HeightRule.EXACT },
          children: [
            new TableCell({
              width: { size: CONTENT_W, type: WidthType.DXA },
              borders: {
                top: NO_BORDER,
                left: NO_BORDER,
                right: NO_BORDER,
                bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE },
              },
              children: [new Paragraph({ children: [] })],
            }),
          ],
        })
    ),
  });
}

function infoCell(label: string, value: TextRun[], width: number): TableCell {
  const gap = { style: BorderStyle.SINGLE, size: 18, color: 'FFFFFF' }; // white gutters = "cards"
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, fill: CARD, color: 'auto' },
    margins: { top: 130, bottom: 130, left: 180, right: 120 },
    borders: { top: gap, bottom: gap, left: gap, right: gap },
    children: [
      new Paragraph({
        spacing: { after: 40 },
        children: [run(label.toUpperCase(), { size: 15, bold: true, color: MUTED, spacing: 20 })],
      }),
      new Paragraph({ children: value }),
    ],
  });
}

function headerCell(text: string, width: number, align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT): TableCell {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, fill: PRIMARY, color: 'auto' },
    margins: { top: 100, bottom: 100, left: 120, right: 120 },
    verticalAlign: VerticalAlign.CENTER,
    borders: NO_BORDERS,
    children: [
      new Paragraph({
        alignment: align,
        children: [run(text.toUpperCase(), { size: 16, bold: true, color: 'FFFFFF', spacing: 20 })],
      }),
    ],
  });
}

function bodyCell(
  children: Paragraph[],
  width: number,
  rowIndex: number,
  columnSpan?: number,
  dividers = false
): TableCell {
  const side = dividers ? { style: BorderStyle.SINGLE, size: 4, color: LINE } : NO_BORDER;
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    columnSpan,
    shading: { type: ShadingType.CLEAR, fill: rowIndex % 2 === 1 ? ZEBRA : 'FFFFFF', color: 'auto' },
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    verticalAlign: VerticalAlign.CENTER,
    borders: {
      top: NO_BORDER,
      left: side,
      right: side,
      bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE },
    },
    children,
  });
}

/** Text for a table cell; line breaks in the source text become separate paragraphs. */
function richCellParagraphs(text: string): Paragraph[] {
  const lines = (text || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (lines.length === 0) return [cellText('')];
  return lines.map((l) => cellText(l.trim()));
}

function cellText(
  text: string,
  opts: RunOpts & { align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}
): Paragraph {
  return new Paragraph({
    alignment: opts.align ?? AlignmentType.LEFT,
    children: [run(text, { size: 20, ...opts })],
  });
}

/* ------------------------------------------------------------------ */
/* Main builder                                                         */
/* ------------------------------------------------------------------ */

export function buildMinutesDocument(
  meeting: MinutesMeeting,
  minutes: MinutesNotes | null,
  attendees: MinutesAttendee[],
  actionItems: MinutesActionItem[] = []
): Document {
  const formattedDate = formatMeetingDate(meeting.date);
  const startLabel = formatClock(meeting.time);

  const completedAt = parseTimestamp(meeting.completed_at ?? null);
  const startInstant = meetingStart(meeting.date, meeting.time);
  const endLabel = completedAt ? formatTime(completedAt) : null;

  let durationLabel = '—';
  if (completedAt && startInstant && completedAt > startInstant) {
    durationLabel = formatDuration(Math.round((completedAt.getTime() - startInstant.getTime()) / 60000));
  }

  const statusKey = (meeting.status || '').toLowerCase();
  const statusStyle = STATUS_STYLES[statusKey] ?? { fill: 'E5E7EB', color: '374151' };
  const statusLabel = toTitleCase(meeting.status || 'Unknown');

  const sortedAttendees = [...attendees].sort((a, b) => {
    const an = `${a.profiles?.last_name ?? ''} ${a.profiles?.first_name ?? ''}`.trim().toLowerCase();
    const bn = `${b.profiles?.last_name ?? ''} ${b.profiles?.first_name ?? ''}`.trim().toLowerCase();
    return an.localeCompare(bn);
  });

  const exportedOn = formatDateTime(new Date());
  const rawTitle = meeting.title || 'Untitled meeting';
  const footerTitle = rawTitle.length > 60 ? `${rawTitle.slice(0, 57)}…` : rawTitle;
  const notesText = (minutes?.notes ?? '').trim();
  const agendaText = (meeting.agenda ?? '').trim();

  /* ---------- Title block ---------- */
  const titleBlock: Paragraph[] = [
    new Paragraph({
      spacing: { after: 280 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: PRIMARY, space: 6 } },
      children: [
        run('BAMMS', { size: 16, bold: true, color: PRIMARY, spacing: 40 }),
        run('   ·   BARANGAY MANAGEMENT & MONITORING SYSTEM', { size: 15, color: MUTED, spacing: 30 }),
      ],
    }),
    new Paragraph({
      spacing: { after: 60 },
      children: [run('MEETING MINUTES', { size: 20, bold: true, color: PRIMARY, spacing: 80 })],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [run(meeting.title || 'Untitled meeting', { size: 52, bold: true })],
    }),
    new Paragraph({
      spacing: { after: 260 },
      children: [
        new TextRun({
          text: ` ${statusLabel.toUpperCase()} `,
          font: FONT,
          size: 16,
          bold: true,
          color: statusStyle.color,
          characterSpacing: 20,
          shading: { type: ShadingType.CLEAR, fill: statusStyle.fill, color: 'auto' },
        }),
        run(`     ${formattedDate}   ·   ${meeting.venue || 'Venue not specified'}`, { size: 21, color: MUTED }),
      ],
    }),
  ];

  /* ---------- Info cards ---------- */
  const cardW = [3213, 3213, 3212];
  const timeValue: TextRun[] = endLabel
    ? [run(`${startLabel}  –  ${endLabel}`, { size: 20, bold: true })]
    : [run(startLabel, { size: 20, bold: true }), run('  (scheduled)', { size: 17, color: MUTED })];

  const infoTable = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: cardW,
    layout: TableLayoutType.FIXED,
    borders: TABLE_NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          infoCell('Date', [run(formattedDate, { size: 20, bold: true })], cardW[0]),
          infoCell('Time', timeValue, cardW[1]),
          infoCell('Venue', [run(meeting.venue || '—', { size: 20, bold: true })], cardW[2]),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          infoCell('Status', [run(statusLabel, { size: 20, bold: true, color: statusStyle.color })], cardW[0]),
          infoCell('Duration', [run(durationLabel, { size: 20, bold: true })], cardW[1]),
          infoCell(
            'Attendees',
            [run(`${sortedAttendees.length} recorded`, { size: 20, bold: true })],
            cardW[2]
          ),
        ],
      }),
    ],
  });

  /* ---------- 01 Agenda ---------- */
  const agendaBlock: Paragraph[] = agendaText
    ? richText(agendaText)
    : [new Paragraph({ children: [run('No agenda was provided for this meeting.', { italics: true, color: MUTED })] })];

  /* ---------- 02 Attendance ---------- */
  const attCols = [640, 3500, 1900, 1300, 2298];
  const attendanceRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        headerCell('No.', attCols[0], AlignmentType.CENTER),
        headerCell('Name', attCols[1]),
        headerCell('ID Number', attCols[2]),
        headerCell('Role', attCols[3]),
        headerCell('Signature', attCols[4]),
      ],
    }),
  ];

  if (sortedAttendees.length === 0) {
    attendanceRows.push(
      new TableRow({
        cantSplit: true,
        height: { value: 560, rule: HeightRule.ATLEAST },
        children: [
          bodyCell(
            [cellText('No attendees were recorded for this meeting.', { italics: true, color: MUTED })],
            CONTENT_W,
            0,
            5
          ),
        ],
      })
    );
  } else {
    sortedAttendees.forEach((a, i) => {
      const p = a.profiles;
      const name = p
        ? [p.last_name, p.first_name].filter(Boolean).join(', ') || p.email || 'Unnamed staff'
        : 'Unknown staff';
      attendanceRows.push(
        new TableRow({
          cantSplit: true,
          height: { value: 480, rule: HeightRule.ATLEAST },
          children: [
            bodyCell([cellText(String(i + 1), { align: AlignmentType.CENTER, color: MUTED })], attCols[0], i),
            bodyCell([cellText(name, { bold: true })], attCols[1], i),
            bodyCell([cellText(p?.unique_id_number || '—', { color: p?.unique_id_number ? INK : MUTED })], attCols[2], i),
            bodyCell([cellText(toTitleCase(p?.role || '') || '—')], attCols[3], i),
            bodyCell([cellText('')], attCols[4], i),
          ],
        })
      );
    });
  }

  const attendanceTable = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: attCols,
    layout: TableLayoutType.FIXED,
    borders: TABLE_NO_BORDERS,
    rows: attendanceRows,
  });

  /* ---------- 03 Notes ---------- */
  const notesBlock: (Paragraph | Table)[] = notesText
    ? richText(notesText)
    : [
        new Paragraph({
          spacing: { after: 60 },
          children: [run('No meeting notes have been recorded yet.', { italics: true, color: MUTED })],
        }),
        ruledLines(5),
      ];

  const notesUpdated = parseTimestamp(minutes?.updated_at ?? null);
  const notesMeta: Paragraph[] =
    notesText && notesUpdated
      ? [
          new Paragraph({
            spacing: { before: 120 },
            children: [run(`Notes last updated ${formatDateTime(notesUpdated)}`, { size: 17, italics: true, color: MUTED })],
          }),
        ]
      : [];

  /* ---------- 04 Action items ---------- */
  const actCols = [640, 1500, 3698, 1900, 1900]; // sums to 9638
  const typeLabel = (kind?: string | null) =>
    kind === 'resolution'
      ? { text: 'RESOLUTION', color: '047857' }
      : { text: 'ACTION', color: PRIMARY };

  const hasItems = actionItems.length > 0;
  const actionBodyRows: TableRow[] = hasItems
    ? actionItems.map((item, i) => {
        const t = typeLabel(item.kind);
        return new TableRow({
          cantSplit: true,
          height: { value: 520, rule: HeightRule.ATLEAST },
          children: [
            bodyCell([cellText(String(i + 1), { align: AlignmentType.CENTER, color: MUTED })], actCols[0], i, undefined, true),
            bodyCell([cellText(t.text, { size: 16, bold: true, color: t.color, spacing: 20 })], actCols[1], i, undefined, true),
            bodyCell(richCellParagraphs(item.description), actCols[2], i, undefined, true),
            bodyCell([cellText(item.responsible || '—', { color: item.responsible ? INK : MUTED })], actCols[3], i, undefined, true),
            bodyCell(
              [cellText(item.deadline ? formatShortDate(item.deadline) : '—', { color: item.deadline ? INK : MUTED })],
              actCols[4],
              i,
              undefined,
              true
            ),
          ],
        });
      })
    : // nothing recorded: leave blank rows so a printed copy can be filled in by hand
      [1, 2, 3].map(
        (n, i) =>
          new TableRow({
            cantSplit: true,
            height: { value: 520, rule: HeightRule.ATLEAST },
            children: [
              bodyCell([cellText(String(n), { align: AlignmentType.CENTER, color: MUTED })], actCols[0], i, undefined, true),
              bodyCell([cellText('')], actCols[1], i, undefined, true),
              bodyCell([cellText('')], actCols[2], i, undefined, true),
              bodyCell([cellText('')], actCols[3], i, undefined, true),
              bodyCell([cellText('')], actCols[4], i, undefined, true),
            ],
          })
      );

  const actionTable = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: actCols,
    layout: TableLayoutType.FIXED,
    borders: TABLE_NO_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          headerCell('No.', actCols[0], AlignmentType.CENTER),
          headerCell('Type', actCols[1]),
          headerCell('Action item / Resolution', actCols[2]),
          headerCell('Responsible', actCols[3]),
          headerCell('Deadline', actCols[4]),
        ],
      }),
      ...actionBodyRows,
    ],
  });

  /* ---------- 05 Approval ---------- */
  const sigCols = [4400, 838, 4400];
  const signatureCell = (label: string, role: string, name: string, width: number): TableCell =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: NO_BORDERS,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      children: [
        new Paragraph({
          keepNext: true,
          spacing: { after: 680 },
          children: [run(label, { size: 18, color: MUTED })],
        }),
        // The line sits above the printed name, like a signature block on a paper form
        new Paragraph({
          keepNext: true,
          alignment: AlignmentType.CENTER,
          border: { top: { style: BorderStyle.SINGLE, size: 6, color: INK, space: 6 } },
          children: [name ? run(name.toUpperCase(), { size: 21, bold: true }) : run(' ', { size: 21 })],
        }),
        new Paragraph({
          keepNext: !name,
          alignment: AlignmentType.CENTER,
          children: [run(role.toUpperCase(), { size: 16, color: MUTED, spacing: 20 })],
        }),
        ...(name
          ? []
          : [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [run('Signature over printed name', { size: 15, color: MUTED })],
              }),
            ]),
      ],
    });

  const signatureTable = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: sigCols,
    layout: TableLayoutType.FIXED,
    borders: TABLE_NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          signatureCell('Prepared by:', 'Barangay Secretary', (minutes?.prepared_by ?? '').trim(), sigCols[0]),
          new TableCell({
            width: { size: sigCols[1], type: WidthType.DXA },
            borders: NO_BORDERS,
            children: [new Paragraph({ children: [] })],
          }),
          signatureCell('Noted by:', 'Punong Barangay', (minutes?.noted_by ?? '').trim(), sigCols[2]),
        ],
      }),
    ],
  });

  /* ---------- Footer ---------- */
  const footer = new Footer({
    children: [
      new Paragraph({
        style: 'FooterText',
        tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_W }],
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 6 } },
        children: [
          run('BAMMS', { size: 15, bold: true, color: PRIMARY, spacing: 30 }),
          run(`   ·   Minutes of the meeting: ${footerTitle}`, { size: 15, color: MUTED }),
          new TextRun({ children: [new Tab()], font: FONT, size: 15 }),
          new TextRun({
            children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES],
            font: FONT,
            size: 15,
            color: MUTED,
          }),
        ],
      }),
      new Paragraph({
        style: 'FooterText',
        children: [run(`Date exported: ${exportedOn}`, { size: 15, color: MUTED })],
      }),
    ],
  });

  /* ---------- Assemble ---------- */
  return new Document({
    creator: 'BAMMS',
    title: `Meeting Minutes - ${meeting.title}`,
    description: 'Barangay meeting minutes exported from BAMMS',
    styles: {
      default: { document: { run: { font: FONT, size: 21, color: INK } } },
      paragraphStyles: [
        {
          id: 'FooterText',
          name: 'Footer Text',
          basedOn: 'Normal',
          run: { font: FONT, size: 15, color: MUTED },
        },
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { font: FONT, size: 24, bold: true, color: INK },
          paragraph: { spacing: { before: 380, after: 160 }, outlineLevel: 0 },
        },
      ],
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 540, hanging: 270 } }, run: { color: PRIMARY } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: {
              top: PAGE.margin,
              right: PAGE.margin,
              bottom: 1300,
              left: PAGE.margin,
              header: 567,
              footer: 567,
            },
          },
        },
        footers: { default: footer },
        children: [
          ...titleBlock,
          infoTable,
          sectionHeading('01', 'Agenda'),
          ...agendaBlock,
          sectionHeading('02', 'Attendance'),
          attendanceTable,
          new Paragraph({
            spacing: { before: 100 },
            children: [
              run(`Total attendees recorded: ${sortedAttendees.length}`, { size: 17, color: MUTED }),
            ],
          }),
          sectionHeading('03', 'Meeting notes & discussion'),
          ...notesBlock,
          ...notesMeta,
          sectionHeading('04', 'Action items & resolutions'),
          actionTable,
          sectionHeading('05', 'Approval'),
          signatureTable,
        ],
      },
    ],
  });
}
