/** Singapore wall-clock helpers. SGT is UTC+8 with no daylight saving. */
const SGT_OFFSET_MS = 8 * 3_600_000;

export function sgtParts(now: number) {
  const d = new Date(now + SGT_OFFSET_MS);
  return { h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

/** "8:15 am", or "8:15" without the suffix. */
export function formatClock(now: number, withSuffix = true): string {
  const { h, m } = sgtParts(now);
  return hhmm(h, m, withSuffix);
}

export function hhmm(h: number, m: number, withSuffix = true): string {
  const h12 = h % 12 || 12;
  const base = `${h12}:${m < 10 ? "0" : ""}${m}`;
  return withSuffix ? `${base} ${h < 12 ? "am" : "pm"}` : base;
}

export function isSleepHour(now: number): boolean {
  const { h } = sgtParts(now);
  return h >= 1 && h < 7;
}
