import { describe, it, expect } from "vitest";
import { computeRainLater } from "./weatherClient.js";

/** ms for a Singapore local time on 10 Dec 2026. */
const sgt = (h: number, m = 0, day = 10) =>
  Date.parse(`2026-12-${String(day).padStart(2, "0")}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+08:00`);

/** Open-Meteo style hourly strings from a start hour. */
function hours(startH: number, count: number, day = 10): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(sgt(startH, 0, day) + i * 3600_000 + 8 * 3600_000);
    return d.toISOString().slice(0, 13) + ":00";
  });
}

describe("computeRainLater", () => {
  it("returns the first upcoming hour at 60% or more", () => {
    const times = hours(14, 5); // 14..18
    expect(computeRainLater(times, [10, 30, 30, 30, 70], sgt(14, 10))).toEqual({
      fromHourSgt: 18,
      pct: 70,
    });
  });

  it("ignores the current hour", () => {
    const times = hours(14, 4);
    expect(computeRainLater(times, [80, 30, 30, 30], sgt(14, 10))).toBeNull();
  });

  it("returns null when every hour is below 60%", () => {
    expect(computeRainLater(hours(14, 4), [50, 59, 40, 0], sgt(14, 10))).toBeNull();
  });

  it("stops at the 1 am cutoff", () => {
    const times = hours(23, 3); // 23, 00, 01
    expect(computeRainLater(times, [0, 0, 90], sgt(23, 30))).toBeNull();
    expect(computeRainLater(times, [0, 90, 0], sgt(23, 30))).toEqual({
      fromHourSgt: 0,
      pct: 90,
    });
  });

  it("skips null probabilities", () => {
    const times = hours(14, 3);
    expect(computeRainLater(times, [0, null, 65], sgt(14, 10))).toEqual({
      fromHourSgt: 16,
      pct: 65,
    });
  });

  it("works when the device clock is UTC (input is absolute ms)", () => {
    // 14:10 SGT is 06:10 UTC; result is the same regardless of process TZ.
    expect(computeRainLater(hours(14, 3), [0, 0, 75], Date.UTC(2026, 11, 10, 6, 10))).toEqual({
      fromHourSgt: 16,
      pct: 75,
    });
  });
});
