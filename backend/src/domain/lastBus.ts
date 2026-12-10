/**
 * Last-bus lookup from LTA BusRoutes. Pure functions; no I/O.
 */

import type { LtaBusRoute } from "../integrations/ltaClient.js";

export type ServiceDay = "wd" | "sat" | "sun";
export interface LastBusTimes {
  wd: string | null;
  sat: string | null;
  sun: string | null;
}

const SGT_OFFSET_MS = 8 * 3600_000;
const SERVICE_DAY_START_HOUR = 4;

function cleanTime(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim() : "";
  return /^\d{4}$/.test(s) ? s : null;
}

/** Service-day order: times before 04:00 belong to the end of the day. */
function serviceOrder(hhmm: string): number {
  const n = Number(hhmm);
  return n < SERVICE_DAY_START_HOUR * 100 ? n + 2400 : n;
}

function later(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return serviceOrder(b) > serviceOrder(a) ? b : a;
}

/**
 * Last bus per service for each requested stop. Times are "HHmm" (SGT).
 * A service listed twice at one stop (loop services) keeps the later time.
 */
export function lastBusByStop(
  rows: LtaBusRoute[],
  stops: string[]
): Record<string, Record<string, LastBusTimes>> {
  const out: Record<string, Record<string, LastBusTimes>> = {};
  for (const stop of stops) out[stop] = {};

  for (const row of rows) {
    const byService = out[row?.BusStopCode];
    if (!byService || !row.ServiceNo) continue;
    const next: LastBusTimes = {
      wd: cleanTime(row.WD_LastBus),
      sat: cleanTime(row.SAT_LastBus),
      sun: cleanTime(row.SUN_LastBus),
    };
    const prev = byService[row.ServiceNo];
    byService[row.ServiceNo] = prev
      ? { wd: later(prev.wd, next.wd), sat: later(prev.sat, next.sat), sun: later(prev.sun, next.sun) }
      : next;
  }
  return out;
}

/** Which LTA schedule applies now (SGT). Before 04:00 counts as the previous day. */
export function serviceDay(nowMs: number): ServiceDay {
  const shifted = new Date(nowMs + SGT_OFFSET_MS - SERVICE_DAY_START_HOUR * 3600_000);
  const dow = shifted.getUTCDay();
  if (dow === 6) return "sat";
  if (dow === 0) return "sun";
  return "wd";
}
