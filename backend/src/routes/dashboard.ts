/**
 * Dashboard API routes: bus arrivals, weather, driving (traffic) data.
 * Validates input, delegates to integrations/domain, returns JSON.
 */

import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import {
  fetchBusArrivals,
  fetchTrafficIncidents,
  fetchTrafficImages,
  fetchTrafficSpeedBands,
  fetchEstTravelTimes,
  fetchBusRoutes,
  fetchBusStops,
  fetchTrainAlerts,
  fetchStationCrowd,
  fetchCrowdForecast,
  fetchFreeTaxis,
} from "../integrations/ltaClient.js";
import { fetchWeather } from "../integrations/weatherClient.js";
import { normalizeServices } from "../domain/normalizeBusArrival.js";
import {
  aggregateExpressways,
  aggregateExpresswaysFromTravelTimes,
  aggregateTravelTimes,
  mergeExpressways,
  prioritizeCameras,
} from "../domain/driving.js";
import { lastBusByStop } from "../domain/lastBus.js";
import { routePathsForStops } from "../domain/busRoutePaths.js";
import { lineOf, stationForecast, stationNow, taxisWithin } from "../domain/transit.js";
import { TtlCache } from "../lib/cache.js";
import { env } from "../config/env.js";

const ROUTE_TAG = "[DashboardRoutes]";
const router = Router();
const cache = new TtlCache(env.CACHE_TTL_MS);

const DRIVING_CACHE_TTL_MS = 60_000;
const WEATHER_CACHE_TTL_MS = 5 * 60_000;
const WEATHER_CACHE_KEY = "weather:singapore";
const LASTBUS_CACHE_KEY = "lastbus:routes";
const LASTBUS_CACHE_TTL_MS = 24 * 3600_000;

/** Wraps async route handlers so rejections are passed to central error middleware. */
function wrapAsync(
  fn: (req: Request, res: Response) => Promise<void>
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

const dashboardQuerySchema = z.object({
  stopCode: z.string().trim().regex(/^\d{5}$/, "stopCode must be a 5-digit code"),
  walkTimeMin: z.coerce.number().min(0).max(60).default(5),
});

router.get(
  "/dashboard",
  wrapAsync(async (req: Request, res: Response) => {
    const parsed = dashboardQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { stopCode, walkTimeMin } = parsed.data;
    const cacheKey = `dashboard:${stopCode}`;

    try {
      const rawServices = await cache.getOrLoad(cacheKey, () =>
        fetchBusArrivals(stopCode)
      );
      const services = normalizeServices(rawServices, walkTimeMin);

      res.json({
        stopCode,
        fetchedAt: new Date().toISOString(),
        services,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`${ROUTE_TAG} /api/dashboard failed:`, message);
      res.status(502).json({ error: "Bus data temporarily unavailable" });
    }
  })
);

/**
 * All stops for the door board in one call: ?stops=16131:4,16009:8
 * (stopCode:walkTimeMin pairs). One stop failing does not fail the others.
 */
const boardStopSchema = z
  .string()
  .trim()
  .min(1)
  .transform((raw) => raw.split(",").map((pair) => pair.trim()).filter(Boolean))
  .pipe(
    z
      .array(
        z
          .string()
          .regex(/^\d{5}(:\d{1,2})?$/, "each stop must look like 16131 or 16131:4")
          .transform((pair) => {
            const [stopCode, walk] = pair.split(":");
            return { stopCode, walkTimeMin: walk === undefined ? 5 : Math.min(60, Number(walk)) };
          })
      )
      .min(1)
      .max(8)
  );

router.get(
  "/board",
  wrapAsync(async (req: Request, res: Response) => {
    const parsed = boardStopSchema.safeParse(req.query.stops);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }

    const results = await Promise.allSettled(
      parsed.data.map(({ stopCode }) =>
        cache.getOrLoad(`dashboard:${stopCode}`, () => fetchBusArrivals(stopCode))
      )
    );

    const stops = parsed.data.map(({ stopCode, walkTimeMin }, i) => {
      const result = results[i];
      if (result.status === "fulfilled") {
        return { stopCode, services: normalizeServices(result.value, walkTimeMin) };
      }
      const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
      console.error(`${ROUTE_TAG} /api/board stop ${stopCode} failed:`, message);
      return { stopCode, error: "Bus data temporarily unavailable" };
    });

    const allFailed = stops.every((stop) => "error" in stop);
    res.status(allFailed ? 502 : 200).json({ fetchedAt: new Date().toISOString(), stops });
  })
);

const lastBusStopsSchema = z
  .string()
  .trim()
  .transform((value) => value.split(",").map((code) => code.trim()))
  .pipe(z.array(z.string().regex(/^\d{5}$/, "each stop must be a 5-digit code")).min(1).max(8));

router.get(
  "/lastbus",
  wrapAsync(async (req: Request, res: Response) => {
    const parsed = lastBusStopsSchema.safeParse(req.query.stops);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }
    try {
      const rows = await cache.getOrLoad(LASTBUS_CACHE_KEY, () => fetchBusRoutes(), LASTBUS_CACHE_TTL_MS);
      res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=86400");
      res.json({ stops: lastBusByStop(rows, parsed.data) });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`${ROUTE_TAG} /api/lastbus failed:`, message);
      res.status(502).json({ error: "Last bus data temporarily unavailable" });
    }
  })
);

/** Route paths and stop names for live tracking. Changes rarely, so the CDN keeps it a day. */
router.get(
  "/routes",
  wrapAsync(async (req: Request, res: Response) => {
    const parsed = lastBusStopsSchema.safeParse(req.query.stops);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }
    try {
      const [rows, busStops] = await Promise.all([
        cache.getOrLoad(LASTBUS_CACHE_KEY, () => fetchBusRoutes(), LASTBUS_CACHE_TTL_MS),
        cache.getOrLoad("busstops", () => fetchBusStops(), LASTBUS_CACHE_TTL_MS),
      ]);
      res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=86400");
      res.json(routePathsForStops(rows, busStops, parsed.data));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`${ROUTE_TAG} /api/routes failed:`, message);
      res.status(502).json({ error: "Route data temporarily unavailable" });
    }
  })
);

const stationsSchema = z
  .string()
  .trim()
  .transform((value) => value.split(",").map((code) => code.trim().toUpperCase()))
  .pipe(
    z
      .array(z.string().regex(/^(EW|NS|CC|NE|DT|TE)\d{1,2}$/, "each station must look like EW23"))
      .min(1)
      .max(6)
  );

/**
 * Trains and taxis: ?stations=EW23,CC24. Each part fails on its own (null / "unknown"),
 * so a broken feed is never shown as "normal service".
 */
router.get(
  "/transit",
  wrapAsync(async (req: Request, res: Response) => {
    const parsed = stationsSchema.safeParse(req.query.stations);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }
    const lines = [...new Set(parsed.data.map(lineOf).filter((l): l is string => l !== null))];
    const orNull = <T>(what: string, promise: Promise<T>): Promise<T | null> =>
      promise.catch((error: unknown) => {
        console.warn(`${ROUTE_TAG} /api/transit ${what} failed:`, error instanceof Error ? error.message : error);
        return null;
      });

    const [alerts, taxis, crowd, forecast] = await Promise.all([
      orNull("alerts", cache.getOrLoad("transit:alerts", () => fetchTrainAlerts(), 60_000)),
      orNull("taxis", cache.getOrLoad("transit:taxis", () => fetchFreeTaxis(), 60_000)),
      Promise.all(
        lines.map((l) => orNull(`crowd ${l}`, cache.getOrLoad(`transit:pcd:${l}`, () => fetchStationCrowd(l), 5 * 60_000)))
      ),
      Promise.all(
        lines.map((l) => orNull(`forecast ${l}`, cache.getOrLoad(`transit:pcdf:${l}`, () => fetchCrowdForecast(l), 3600_000)))
      ),
    ]);

    const now = Date.now();
    res.json({
      fetchedAt: new Date(now).toISOString(),
      alerts,
      stations: parsed.data.map((code) => {
        const i = lines.indexOf(lineOf(code) ?? "");
        return {
          code,
          now: stationNow(code, crowd[i] ?? []),
          forecast: stationForecast(code, forecast[i] ?? [], now),
        };
      }),
      taxisWithin1km: taxis && taxis.length > 0 ? taxisWithin(taxis, env.SINGAPORE_LAT, env.SINGAPORE_LON, 1) : null,
    });
  })
);

router.get(
  "/weather",
  wrapAsync(async (_req: Request, res: Response) => {
    try {
      const weather = await cache.getOrLoad(
        WEATHER_CACHE_KEY,
        () => fetchWeather(),
        WEATHER_CACHE_TTL_MS
      );
      res.json(weather);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`${ROUTE_TAG} /api/weather failed:`, message);
      res.status(502).json({ error: "Failed to fetch weather data" });
    }
  })
);

router.get(
  "/driving",
  wrapAsync(async (_req: Request, res: Response) => {
    try {
      const [incidentsResult, imagesResult, speedBandsResult, travelTimesResult] =
        await Promise.allSettled([
          cache.getOrLoad("driving:incidents", () => fetchTrafficIncidents(), DRIVING_CACHE_TTL_MS),
          cache.getOrLoad("driving:images", () => fetchTrafficImages(), DRIVING_CACHE_TTL_MS),
          cache.getOrLoad("driving:speedbands", () => fetchTrafficSpeedBands(), DRIVING_CACHE_TTL_MS),
          cache.getOrLoad("driving:traveltimes", () => fetchEstTravelTimes(), DRIVING_CACHE_TTL_MS),
        ]);

      if (incidentsResult.status === "rejected") {
        console.warn(
          `${ROUTE_TAG} incidents fetch failed:`,
          incidentsResult.reason?.message ?? incidentsResult.reason
        );
      }
      if (imagesResult.status === "rejected") {
        console.warn(
          `${ROUTE_TAG} images fetch failed:`,
          imagesResult.reason?.message ?? imagesResult.reason
        );
      }
      if (speedBandsResult.status === "rejected") {
        console.warn(
          `${ROUTE_TAG} speed bands fetch failed:`,
          speedBandsResult.reason?.message ?? speedBandsResult.reason
        );
      }
      if (travelTimesResult.status === "rejected") {
        console.warn(
          `${ROUTE_TAG} travel times fetch failed:`,
          travelTimesResult.reason?.message ?? travelTimesResult.reason
        );
      }

      const incidents = incidentsResult.status === "fulfilled" ? incidentsResult.value : [];
      const allImages = imagesResult.status === "fulfilled" ? imagesResult.value : [];
      const speedBands = speedBandsResult.status === "fulfilled" ? speedBandsResult.value : [];
      const travelTimes = travelTimesResult.status === "fulfilled" ? travelTimesResult.value : [];

      if (speedBands.length === 0 && speedBandsResult.status === "fulfilled") {
        console.warn(
          `${ROUTE_TAG} speed bands API returned empty; check DataMall subscription for Traffic Speed Bands.`
        );
      }

      const cameras = prioritizeCameras(
        allImages,
        env.SINGAPORE_LAT,
        env.SINGAPORE_LON
      );

      const fromBands = aggregateExpressways(speedBands);
      if (fromBands.length > 0) {
        // Per-road coverage, so a deploy check can tell a partial feed from a full one.
        console.info(
          `${ROUTE_TAG} speed-band segments per road: ` +
            fromBands.map((e) => `${e.code}=${e.segments ?? 0}`).join(" ")
        );
      }
      const expressways = mergeExpressways(fromBands, aggregateExpresswaysFromTravelTimes(travelTimes));

      const aggregatedTravelTimes = aggregateTravelTimes(travelTimes);

      res.json({
        fetchedAt: new Date().toISOString(),
        incidents,
        cameras,
        expressways,
        travelTimes: aggregatedTravelTimes,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`${ROUTE_TAG} /api/driving failed:`, message);
      res.status(502).json({ error: "Driving data temporarily unavailable" });
    }
  })
);

export default router;
