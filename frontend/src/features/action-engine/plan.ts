import type { ArrivalSlot } from "../../lib/apiClient";

/** Leave within this many minutes => "go" (same rule as the Lite board and backend). */
export const GO_WINDOW_MIN = 5;

export type PlanStatus = "go" | "stay" | "gone";

export interface ServicePlan {
  /** Index of the first bus you can still catch, or -1 if none. */
  targetIndex: number;
  status: PlanStatus | null;
  /** Whole minutes until you need to leave the house for the target bus. */
  leaveInMin: number | null;
  /** Whole minutes until the target bus reaches the stop. */
  busInMin: number | null;
  /** Minutes until the bus you have to skip (the one before the target), if any. */
  skippedMin: number | null;
  /** Sort key: minutes until the target bus (Infinity when nothing catchable). */
  sortKey: number;
}

function minutesUntil(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? (ms - now) / 60_000 : null;
}

function statusFor(iso: string | null, walkMin: number, now: number): PlanStatus | null {
  const m = minutesUntil(iso, now);
  if (m === null) return null;
  const untilLeave = m - walkMin;
  if (untilLeave < 0) return "gone";
  if (untilLeave <= GO_WINDOW_MIN) return "go";
  return "stay";
}

/**
 * Picks the next bus you can actually make given your walk time, and says when to leave.
 * Mirrors the Lite board so both screens always agree.
 */
export function planService(arrivals: ArrivalSlot[], walkMin: number, now: number): ServicePlan {
  const targetIndex = arrivals.findIndex((a) => {
    const s = statusFor(a.estimatedArrival, walkMin, now);
    return s !== null && s !== "gone";
  });
  const target = targetIndex >= 0 ? arrivals[targetIndex] : arrivals[arrivals.length - 1];
  const status = target ? statusFor(target.estimatedArrival, walkMin, now) : null;
  const busIn = target ? minutesUntil(target.estimatedArrival, now) : null;

  const prev = targetIndex > 0 ? arrivals[targetIndex - 1] : null;
  const prevIn = prev ? minutesUntil(prev.estimatedArrival, now) : null;

  return {
    targetIndex,
    status,
    leaveInMin: busIn === null ? null : Math.max(0, Math.floor(busIn - walkMin)),
    busInMin: busIn === null ? null : Math.floor(busIn),
    skippedMin: prevIn === null ? null : Math.floor(prevIn),
    sortKey: targetIndex >= 0 && busIn !== null ? busIn : Infinity,
  };
}

export function minutesAwayLabel(iso: string | null, now: number): { value: string; unit: boolean } {
  const m = minutesUntil(iso, now);
  if (m === null) return { value: "–", unit: false };
  const whole = Math.floor(m);
  return whole <= 0 ? { value: "Arr", unit: false } : { value: String(whole), unit: true };
}

/** Plain-language instruction shown next to the plate. */
export function instruction(plan: ServicePlan): { say: string; sub: string } {
  if (!plan.status || plan.busInMin === null) {
    return { say: "Not running", sub: "No buses from this stop right now" };
  }
  if (plan.status === "gone") {
    return { say: "Too close to catch", sub: "No later bus shown yet" };
  }
  const bus = plan.busInMin <= 0 ? "arriving bus" : `${plan.busInMin} min bus`;
  const skip =
    plan.skippedMin === null
      ? ""
      : `, skip the ${plan.skippedMin <= 0 ? "arriving" : `${plan.skippedMin} min`} one`;
  const say = plan.leaveInMin !== null && plan.leaveInMin <= 0 ? "Leave now" : `Leave in ${plan.leaveInMin} min`;
  return { say, sub: `for the ${bus}${skip}` };
}
