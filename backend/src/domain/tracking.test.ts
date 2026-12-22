import { describe, expect, it } from "vitest";
import type { LtaBusRoute, LtaBusStop } from "../integrations/ltaClient.js";
import { parseTrainAlerts } from "../integrations/ltaClient.js";
import { routePathsForStops } from "./busRoutePaths.js";
import { stationForecast, stationNow, taxisWithin } from "./transit.js";

const row = (svc: string, dir: number, seq: number, stop: string): LtaBusRoute => ({
  ServiceNo: svc, Direction: dir, StopSequence: seq, BusStopCode: stop, Distance: seq * 0.5,
  WD_LastBus: "", SAT_LastBus: "", SUN_LastBus: "",
});
const stop = (code: string): LtaBusStop => ({
  BusStopCode: code, Description: `Stop ${code}`, RoadName: "Rd", Latitude: 1.3, Longitude: 103.8,
});

describe("routePathsForStops", () => {
  const stops = ["A", "B", "C", "D", "Z"].map(stop);

  it("splits a route into before and after our stop, in sequence order", () => {
    const rows = [row("33", 1, 3, "C"), row("33", 1, 1, "A"), row("33", 1, 2, "B"), row("33", 1, 4, "D"), row("9", 1, 1, "Z")];
    const out = routePathsForStops(rows, stops, ["C"]);
    expect(out.routes.C["33"]).toEqual([
      { dir: 1, visit: 1, dest: "D", path: ["A", "B", "C"], km: [0.5, 1, 1.5], ahead: ["D"] },
    ]);
    expect(Object.keys(out.stops)).toEqual(["A", "B", "C", "D"]);
  });

  it("keeps both visits of a loop service apart", () => {
    const rows = [row("96", 1, 1, "A"), row("96", 1, 2, "B"), row("96", 1, 3, "A")];
    expect(routePathsForStops(rows, stops, ["A"]).routes.A["96"].map((r) => [r.visit, r.path.length])).toEqual([[1, 1], [2, 3]]);
  });

  it("returns an empty entry for a stop nothing serves", () => {
    expect(routePathsForStops([], stops, ["C"]).routes).toEqual({ C: {} });
  });
});

describe("transit", () => {
  it("reads normal and disrupted train alerts, and refuses to guess", () => {
    expect(parseTrainAlerts({ value: { Status: 1, AffectedSegments: [], Message: [] } }).disrupted).toBe(false);
    expect(
      parseTrainAlerts({ value: { Status: 2, AffectedSegments: [{ Line: "EWL", Stations: "EW23,EW22,EW21" }], Message: [{ Content: "Delay" }] } })
    ).toEqual({ disrupted: true, lines: ["EWL"], segments: [{ line: "EWL", stations: ["EW23", "EW22", "EW21"] }], message: "Delay" });
    expect(() => parseTrainAlerts({ value: [] })).toThrow();
  });

  it("starts the forecast at the slot in progress", () => {
    const at = (t: string) => `2026-12-22T${t}:00+08:00`;
    const days = [{ Date: at("00:00"), Stations: [{ Station: "EW23", Interval: [
      { Start: at("09:30"), CrowdLevel: "h" }, { Start: at("10:00"), CrowdLevel: "m" }, { Start: at("10:30"), CrowdLevel: "l" },
    ] }] }];
    expect(stationForecast("EW23", days, Date.parse(at("10:05"))).map((s) => s.level)).toEqual(["moderate", "low"]);
    expect(stationNow("EW23", [])).toBe("unknown");
  });

  it("counts only nearby taxis", () => {
    const taxis = [{ Latitude: 1.2966, Longitude: 103.7764 }, { Latitude: 1.35, Longitude: 103.9 }];
    expect(taxisWithin(taxis, 1.2966, 103.7764, 1)).toBe(1);
  });
});
