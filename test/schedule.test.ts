import { describe, expect, it } from 'vitest';
import { isVisibleAt, offsetMinutesFor, wallClockToEpoch } from '../src/data/schedule';

describe('offsetMinutesFor', () => {
  it('parses UTC offsets', () => {
    expect(offsetMinutesFor('+0800', new Date())).toBe(480);
    expect(offsetMinutesFor('-0530', new Date())).toBe(-330);
    expect(offsetMinutesFor('Z', new Date())).toBe(0);
    expect(offsetMinutesFor('', new Date())).toBe(0);
  });

  it('resolves IANA names', () => {
    // Hong Kong has no DST: always +08:00.
    expect(offsetMinutesFor('Asia/Hong_Kong', new Date('2026-06-30T00:00:00Z'))).toBe(480);
  });

  it('returns null for garbage', () => {
    expect(offsetMinutesFor('Not/AZone', new Date())).toBeNull();
  });
});

describe('wallClockToEpoch', () => {
  it('interprets the wall clock in the given offset', () => {
    // 2026-01-01 08:00:00 +0800 === 2026-01-01 00:00:00 UTC
    expect(wallClockToEpoch('2026-01-01 08:00:00', '+0800')).toBe(Date.parse('2026-01-01T00:00:00Z'));
  });

  it('accepts ISO "T" separators', () => {
    expect(wallClockToEpoch('2026-01-01T00:00:00', 'Z')).toBe(Date.parse('2026-01-01T00:00:00Z'));
  });

  it('returns null for unparseable input', () => {
    expect(wallClockToEpoch('not-a-date', '+0800')).toBeNull();
  });
});

describe('isVisibleAt', () => {
  const now = Date.parse('2026-06-30T12:00:00Z');

  it('shows pages with no window', () => {
    expect(isVisibleAt({ start: null, end: null, timezone: null }, now)).toBe(true);
  });

  it('hides pages before their start', () => {
    expect(isVisibleAt({ start: '2099-01-01 00:00:00', end: null, timezone: '+0800' }, now)).toBe(false);
  });

  it('hides pages after their end', () => {
    expect(isVisibleAt({ start: null, end: '2000-01-01 00:00:00', timezone: '+0800' }, now)).toBe(false);
  });

  it('shows pages inside their window', () => {
    expect(isVisibleAt({ start: '2026-01-01 00:00:00', end: '2099-01-01 00:00:00', timezone: 'Z' }, now)).toBe(true);
  });

  it('treats a malformed bound as no bound (lenient)', () => {
    expect(isVisibleAt({ start: 'broken', end: null, timezone: '+0800' }, now)).toBe(true);
  });
});
