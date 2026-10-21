/**
 * One place for dates and times, so the app always uses the OFFICE time zone
 * no matter where the code runs. Vercel's servers run in UTC, which is why
 * times used to show 8 hours behind (and early-morning check-ins were stamped
 * with the previous day's date).
 *
 * Default: Asia/Manila. To change it, set NEXT_PUBLIC_APP_TIME_ZONE in Vercel.
 */
export const APP_TIME_ZONE = process.env.NEXT_PUBLIC_APP_TIME_ZONE || 'Asia/Manila'

const HAS_TIME = /[T ]\d{2}:\d{2}/
const HAS_ZONE = /([zZ]|[+-]\d{2}(:?\d{2})?)$/

/**
 * Turns a database timestamp into a Date.
 * A timestamp that carries no zone (e.g. a "timestamp without time zone" column)
 * is treated as UTC, which is how this app writes them.
 */
export function parseTimestamp(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value

  let s = value.trim()
  if (HAS_TIME.test(s) && !HAS_ZONE.test(s)) {
    s = `${s.replace(' ', 'T')}Z`
  }
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

/** "04:56 PM" in office time. Returns "--:--" when there is no value. */
export function formatTime(
  value: string | Date | null | undefined,
  opts: { padHour?: boolean; seconds?: boolean } = {}
): string {
  const d = parseTimestamp(value)
  if (!d) return '--:--'
  return new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    hour: opts.padHour ? '2-digit' : 'numeric',
    minute: '2-digit',
    ...(opts.seconds ? { second: '2-digit' } : {}),
    hour12: true,
  }).format(d)
}

/** Today's date in office time as "YYYY-MM-DD" (used for the attendance `date` column). */
export function todayInAppTz(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** Current year / month (0-based, like Date) / day in office time. */
export function nowPartsInAppTz(date: Date = new Date()) {
  const [year, month, day] = todayInAppTz(date).split('-').map(Number)
  return { year, month: month - 1, day }
}

/** "Wednesday, October 21, 2026" in office time. */
export function formatLongDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

/** "October 2026" in office time. */
export function formatMonthYear(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    month: 'long',
    year: 'numeric',
  }).format(date)
}
