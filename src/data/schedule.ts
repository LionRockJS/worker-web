// ============================================================
// Time-windowed visibility. A published page is shown only when
// "now" falls within its [start, end] window, where start/end are
// wall-clock times interpreted in the page's `timezone` (a UTC
// offset like "+0800" or an IANA name like "Asia/Hong_Kong").
//
// Malformed bounds are treated as "no bound" (lenient) so bad data
// never blanks the whole site; the CMS owns the data quality.
// ============================================================

import type { LivePageRow } from '../types';

type Bounded = Pick<LivePageRow, 'start' | 'end' | 'timezone'>;

/** True when `nowMs` is inside the page's publish window. */
export function isVisibleAt(row: Bounded, nowMs: number, defaultTimezone?: string): boolean {
  const tz = row.timezone || defaultTimezone || 'Z';

  if (row.start) {
    const startMs = wallClockToEpoch(row.start, tz);
    if (startMs !== null && nowMs < startMs) return false;
  }
  if (row.end) {
    const endMs = wallClockToEpoch(row.end, tz);
    if (endMs !== null && nowMs > endMs) return false;
  }
  return true;
}

/** Filters rows to those currently visible. */
export function visibleNow<T extends Bounded>(rows: T[], nowMs: number, defaultTimezone?: string): T[] {
  return rows.filter((row) => isVisibleAt(row, nowMs, defaultTimezone));
}

const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/;
const OFFSET_RE = /^([+-])(\d{2}):?(\d{2})$/;

/**
 * Converts a "YYYY-MM-DD HH:MM:SS" wall-clock string in `timezone` to epoch ms.
 * Returns null when the string can't be parsed.
 */
export function wallClockToEpoch(datetime: string, timezone: string): number | null {
  const match = DATETIME_RE.exec(datetime.trim());
  if (!match) return null;

  const [, y, mo, d, h, mi, s] = match;
  const utcGuess = Date.UTC(+y, +mo - 1, +d, +h, +mi, s ? +s : 0);

  const offsetMin = offsetMinutesFor(timezone, new Date(utcGuess));
  if (offsetMin === null) return utcGuess; // unknown tz → treat as UTC

  return utcGuess - offsetMin * 60_000;
}

/** Minutes east of UTC for `timezone` at `at`, or null if it can't be resolved. */
export function offsetMinutesFor(timezone: string, at: Date): number | null {
  const tz = timezone.trim();
  if (tz === '' || tz === 'Z' || tz.toUpperCase() === 'UTC') return 0;

  const offset = OFFSET_RE.exec(tz);
  if (offset) {
    const [, sign, hh, mm] = offset;
    const magnitude = Number(hh) * 60 + Number(mm);
    return sign === '-' ? -magnitude : magnitude;
  }

  // IANA name — derive the offset from the date's localized parts.
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts: Record<string, string> = {};
    for (const part of dtf.formatToParts(at)) parts[part.type] = part.value;
    const asUTC = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
      Number(parts.second),
    );
    return Math.round((asUTC - at.getTime()) / 60_000);
  } catch {
    return null;
  }
}
