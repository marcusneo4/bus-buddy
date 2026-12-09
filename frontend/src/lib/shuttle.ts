import { hhmm, sgtParts } from "./time";

/**
 * Condo shuttle timetable (same as the Lite board).
 * Leaves Varsity Park every 30 min from 6:00 am; last run 7:30 pm; the loop takes 20 min.
 */
export const SHUTTLE = { firstDep: 6 * 60, lastDep: 19 * 60 + 30, everyMin: 30, loopMin: 20 } as const;

export const SHUTTLE_STOPS = [
  { name: "Varsity Park", minute: 0 },
  { name: "West Coast Market", minute: 4 },
  { name: "Clementi Mall", minute: 9 },
  { name: "West Coast Plaza", minute: 15 },
  { name: "Varsity Park", minute: 20 },
] as const;

export interface ShuttleState {
  running: boolean;
  /** Minutes since midnight SGT (fractional). */
  nowMin: number;
  /** Next departure from Varsity Park, minutes since midnight (may be tomorrow's 6:00 => firstDep + 1440). */
  nextDepMin: number;
  secondsToNext: number;
  /** Minutes into the current loop, or null when the bus is parked at Varsity Park. */
  loopMin: number | null;
  upcoming: number[];
}

export function shuttleState(now: number): ShuttleState {
  const t = sgtParts(now);
  const nowMin = t.h * 60 + t.m + t.s / 60;
  const S = SHUTTLE;

  const deps: number[] = [];
  for (let day = 0; day < 2; day++) {
    for (let m = S.firstDep; m <= S.lastDep; m += S.everyMin) deps.push(day * 1440 + m);
  }
  const nextIdx = deps.findIndex((d) => d > nowMin);
  const nextDepMin = deps[nextIdx];
  const prev = nextIdx > 0 ? deps[nextIdx - 1] : null;
  const loopMin = prev !== null && prev < 1440 && nowMin - prev < S.loopMin ? nowMin - prev : null;

  return {
    running: nowMin >= S.firstDep && nowMin < S.lastDep + S.loopMin,
    nowMin,
    nextDepMin,
    secondsToNext: Math.max(0, Math.round((nextDepMin - nowMin) * 60)),
    loopMin,
    upcoming: deps.slice(nextIdx, nextIdx + 4),
  };
}

export function depLabel(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return hhmm(Math.floor(m / 60), m % 60);
}

/** One-line summary for the bus board footer. */
export function shuttleLine(now: number): { lead: string; strong: string; tail?: string } {
  const s = shuttleState(now);
  if (s.loopMin !== null && s.loopMin < 1) return { lead: "Condo shuttle is", strong: "leaving Varsity Park now" };
  if (s.nextDepMin >= 1440 || s.nowMin < SHUTTLE.firstDep) {
    if (s.loopMin !== null) return { lead: "Last condo shuttle is out, back by", strong: depLabel(s.nowMin - s.loopMin + SHUTTLE.loopMin) };
    return s.nowMin < SHUTTLE.firstDep
      ? { lead: "Condo shuttle starts at", strong: depLabel(SHUTTLE.firstDep) }
      : { lead: "Condo shuttle is done for today. First run", strong: depLabel(SHUTTLE.firstDep) };
  }
  const wait = Math.ceil(s.nextDepMin - s.nowMin);
  return { lead: "Condo shuttle leaves in", strong: `${wait} min`, tail: `, at ${depLabel(s.nextDepMin)}` };
}
