/** Train crowding and free taxis. Pure functions; no I/O. */

import type { LtaCrowdForecastDay, LtaStationCrowd, LtaTaxi } from "../integrations/ltaClient.js";
import { haversineKm } from "./driving.js";

export type StationCrowd = "low" | "moderate" | "high" | "unknown";

const LINE_BY_PREFIX: Record<string, string> = {
  EW: "EWL", NS: "NSL", CC: "CCL", NE: "NEL", DT: "DTL", TE: "TEL",
};

export function lineOf(station: string): string | null {
  return LINE_BY_PREFIX[station.slice(0, 2)] ?? null;
}

export function crowdLevel(raw: unknown): StationCrowd {
  return raw === "l" ? "low" : raw === "m" ? "moderate" : raw === "h" ? "high" : "unknown";
}

export interface CrowdSlot {
  at: string;
  level: StationCrowd;
}

export function stationNow(station: string, rows: LtaStationCrowd[]): StationCrowd {
  return crowdLevel(rows.find((r) => r?.Station === station)?.CrowdLevel);
}

/** Half-hour forecast slots from the one in progress, `count` of them at most. */
export function stationForecast(station: string, days: LtaCrowdForecastDay[], nowMs: number, count = 8): CrowdSlot[] {
  return days
    .flatMap((d) => d?.Stations ?? [])
    .filter((s) => s?.Station === station)
    .flatMap((s) => s.Interval ?? [])
    .filter((i) => Date.parse(i.Start) + 30 * 60_000 > nowMs)
    .sort((a, b) => Date.parse(a.Start) - Date.parse(b.Start))
    .slice(0, count)
    .map((i) => ({ at: i.Start, level: crowdLevel(i.CrowdLevel) }));
}

export function taxisWithin(taxis: LtaTaxi[], lat: number, lon: number, km: number): number {
  return taxis.filter((t) => haversineKm(lat, lon, Number(t.Latitude), Number(t.Longitude)) <= km).length;
}
