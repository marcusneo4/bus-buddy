/**
 * Route paths for live tracking: which stops a bus passes before it reaches ours,
 * and where it goes afterwards. Pure functions; no I/O.
 */

import type { LtaBusRoute, LtaBusStop } from "../integrations/ltaClient.js";

export interface RoutePath {
  dir: number;
  /** 1 for the first time this route passes the stop, 2 for the second (loop services). */
  visit: number;
  /** Last stop of the route. */
  dest: string;
  /** Stop codes from the start of the route up to and including the requested stop. */
  path: string[];
  /** km from the start of the route, one per entry in `path`. */
  km: number[];
  /** Stop codes after the requested stop. */
  ahead: string[];
}

export interface RoutePaths {
  /** code -> [name, lat, lon] for every stop mentioned in `routes`. */
  stops: Record<string, [string, number, number]>;
  routes: Record<string, Record<string, RoutePath[]>>;
}

export function routePathsForStops(rows: LtaBusRoute[], busStops: LtaBusStop[], codes: string[]): RoutePaths {
  const wanted = new Set(codes);
  const keyOf = (r: LtaBusRoute) => `${r.ServiceNo}|${r.Direction}`;
  const serving = new Set(rows.filter((r) => wanted.has(r.BusStopCode)).map(keyOf));

  const byRoute = new Map<string, LtaBusRoute[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!serving.has(key)) continue;
    const list = byRoute.get(key);
    if (list) list.push(row);
    else byRoute.set(key, [row]);
  }

  const routes: RoutePaths["routes"] = {};
  for (const code of codes) routes[code] = {};
  const used = new Set<string>();

  for (const list of byRoute.values()) {
    list.sort((a, b) => a.StopSequence - b.StopSequence);
    const visits: Record<string, number> = {};
    list.forEach((row, i) => {
      if (!wanted.has(row.BusStopCode)) return;
      const visit = (visits[row.BusStopCode] = (visits[row.BusStopCode] ?? 0) + 1);
      const upTo = list.slice(0, i + 1);
      (routes[row.BusStopCode][row.ServiceNo] ??= []).push({
        dir: row.Direction,
        visit,
        dest: list[list.length - 1].BusStopCode,
        path: upTo.map((r) => r.BusStopCode),
        km: upTo.map((r) => Number(r.Distance) || 0),
        ahead: list.slice(i + 1).map((r) => r.BusStopCode),
      });
      for (const r of list) used.add(r.BusStopCode);
    });
  }

  const stops: RoutePaths["stops"] = {};
  for (const s of busStops) {
    if (used.has(s.BusStopCode)) {
      stops[s.BusStopCode] = [s.Description, Number(s.Latitude), Number(s.Longitude)];
    }
  }
  return { stops, routes };
}
