import { describe, it, expect } from "vitest";
import { planService, instruction } from "./plan";
import type { ArrivalSlot } from "../../lib/apiClient";

const NOW = Date.parse("2026-12-10T00:15:00Z");
const slot = (min: number): ArrivalSlot => ({
  estimatedArrival: new Date(NOW + min * 60_000).toISOString(),
  minutesAway: min,
  crowdLevel: "seats",
  busType: "single",
  isMonitored: true,
});

describe("planService", () => {
  it("targets the first bus you can still walk to", () => {
    const plan = planService([slot(2), slot(9), slot(20)], 4, NOW);
    expect(plan.targetIndex).toBe(1);
    expect(plan.status).toBe("go");
    expect(plan.leaveInMin).toBe(5);
    expect(plan.skippedMin).toBe(2);
    expect(instruction(plan)).toEqual({ say: "Leave in 5 min", sub: "for the 9 min bus, skip the 2 min one" });
  });

  it("says stay when there is more than the go window", () => {
    const plan = planService([slot(15)], 4, NOW);
    expect(plan.status).toBe("stay");
    expect(instruction(plan).say).toBe("Leave in 11 min");
  });

  it("says leave now at zero", () => {
    const plan = planService([slot(4.2)], 4, NOW);
    expect(instruction(plan).say).toBe("Leave now");
  });

  it("reports gone when every bus is too close", () => {
    const plan = planService([slot(1), slot(3)], 4, NOW);
    expect(plan.targetIndex).toBe(-1);
    expect(plan.status).toBe("gone");
    expect(plan.sortKey).toBe(Infinity);
  });

  it("handles no arrivals", () => {
    const plan = planService([], 4, NOW);
    expect(plan.status).toBeNull();
    expect(instruction(plan).say).toBe("Not running");
  });
});
