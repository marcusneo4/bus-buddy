import { describe, it, expect } from "vitest";
import { lastBusByStop, serviceDay } from "./lastBus.js";
import type { LtaBusRoute } from "../integrations/ltaClient.js";

const row = (
  ServiceNo: string,
  BusStopCode: string,
  WD_LastBus: string,
  SAT_LastBus = WD_LastBus,
  SUN_LastBus = WD_LastBus
): LtaBusRoute => ({ ServiceNo, BusStopCode, Direction: 1, StopSequence: 1, Distance: 0, WD_LastBus, SAT_LastBus, SUN_LastBus });

describe("lastBusByStop", () => {
  it("keeps only the requested stops", () => {
    const out = lastBusByStop([row("201", "16131", "2330"), row("10", "99999", "2300")], ["16131"]);
    expect(Object.keys(out)).toEqual(["16131"]);
    expect(out["16131"]["201"]).toEqual({ wd: "2330", sat: "2330", sun: "2330" });
  });

  it("maps '-' and empty to null", () => {
    const out = lastBusByStop([row("95", "16009", "2310", "-", "")], ["16009"]);
    expect(out["16009"]["95"]).toEqual({ wd: "2310", sat: null, sun: null });
  });

  it("keeps the later after-midnight time for a duplicate service", () => {
    const out = lastBusByStop(
      [row("33", "17019", "0030"), row("33", "17019", "2330")],
      ["17019"]
    );
    expect(out["17019"]["33"].wd).toBe("0030");
    const reversed = lastBusByStop(
      [row("33", "17019", "2330"), row("33", "17019", "0030")],
      ["17019"]
    );
    expect(reversed["17019"]["33"].wd).toBe("0030");
  });

  it("returns an empty object for a requested stop with no rows", () => {
    expect(lastBusByStop([], ["16131"])).toEqual({ "16131": {} });
  });
});

describe("serviceDay", () => {
  const at = (iso: string) => Date.parse(`${iso}+08:00`);
  it("uses SGT and counts before 4 am as the previous day", () => {
    expect(serviceDay(at("2026-12-11T23:00:00"))).toBe("wd"); // Fri
    expect(serviceDay(at("2026-12-12T00:20:00"))).toBe("wd"); // Sat early
    expect(serviceDay(at("2026-12-12T04:01:00"))).toBe("sat");
    expect(serviceDay(at("2026-12-13T12:00:00"))).toBe("sun");
    expect(serviceDay(at("2026-12-14T02:00:00"))).toBe("sun"); // Mon early
    expect(serviceDay(at("2026-12-14T04:00:00"))).toBe("wd");
  });
});
