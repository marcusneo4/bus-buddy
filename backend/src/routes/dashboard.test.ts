/**
 * Dashboard route tests: validation, happy path, and error handling.
 * Mocks LTA and weather integrations to avoid network calls.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { app } from "../server.js";
import type { LtaBusArrival } from "../integrations/ltaClient.js";

vi.mock("../integrations/ltaClient.js", () => ({
  fetchBusArrivals: vi.fn(),
  fetchTrafficIncidents: vi.fn(),
  fetchTrafficImages: vi.fn(),
  fetchTrafficSpeedBands: vi.fn(),
  fetchEstTravelTimes: vi.fn(),
  fetchBusRoutes: vi.fn(),
  fetchBusStops: vi.fn(),
  fetchTrainAlerts: vi.fn(),
  fetchStationCrowd: vi.fn(),
  fetchCrowdForecast: vi.fn(),
  fetchFreeTaxis: vi.fn(),
}));

vi.mock("../integrations/weatherClient.js", () => ({
  fetchWeather: vi.fn(),
}));

const mockFetchBusArrivals = vi.mocked(
  (await import("../integrations/ltaClient.js")).fetchBusArrivals
);
const mockFetchWeather = vi.mocked(
  (await import("../integrations/weatherClient.js")).fetchWeather
);

function makeSlot(minsFromNow: number) {
  const arrival = new Date(Date.now() + minsFromNow * 60_000).toISOString();
  return {
    OriginCode: "77009",
    DestinationCode: "77009",
    EstimatedArrival: arrival,
    Monitored: 1,
    Latitude: "0",
    Longitude: "0",
    VisitNumber: "1",
    Load: "SEA" as const,
    Feature: "",
    Type: "SD" as const,
  };
}

function makeBusArrival(serviceNo: string, mins: [number, number, number]): LtaBusArrival {
  return {
    ServiceNo: serviceNo,
    Operator: "SBST",
    NextBus: makeSlot(mins[0]),
    NextBus2: makeSlot(mins[1]),
    NextBus3: makeSlot(mins[2]),
  };
}

const mockBusServices: LtaBusArrival[] = [
  makeBusArrival("96", [10, 22, 35]),
  makeBusArrival("151", [5, 15, 25]),
];

const mockWeather = {
  temperatureC: 30,
  rainProbabilityPct: 20,
  ambiance: "sunny" as const,
  rainLater: { fromHourSgt: 18, pct: 70 },
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2024-06-15T10:00:00.000Z"));
  mockFetchBusArrivals.mockResolvedValue(mockBusServices);
  mockFetchWeather.mockResolvedValue(mockWeather);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("GET /api/dashboard", () => {
  it("returns 400 when stopCode is missing", async () => {
    const res = await request(app)
      .get("/api/dashboard")
      .query({ walkTimeMin: 5 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid query parameters");
    expect(res.body.details).toBeDefined();
    expect(mockFetchBusArrivals).not.toHaveBeenCalled();
  });

  it("returns 400 when stopCode is not 5 digits", async () => {
    const res = await request(app)
      .get("/api/dashboard")
      .query({ stopCode: "123", walkTimeMin: 5 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid query parameters");
    expect(mockFetchBusArrivals).not.toHaveBeenCalled();
  });

  it("returns 400 when walkTimeMin is out of range", async () => {
    const res = await request(app)
      .get("/api/dashboard")
      .query({ stopCode: "16131", walkTimeMin: 99 });

    expect(res.status).toBe(400);
    expect(res.body.details).toBeDefined();
  });

  it("returns 200 with services when query is valid", async () => {
    const res = await request(app)
      .get("/api/dashboard")
      .query({ stopCode: "16131", walkTimeMin: 5 });

    expect(res.status).toBe(200);
    expect(res.body.stopCode).toBe("16131");
    expect(res.body.fetchedAt).toBeDefined();
    expect(Array.isArray(res.body.services)).toBe(true);
    expect(res.body.services).toHaveLength(2);
    expect(res.body.services[0].serviceNo).toBe("96");
    expect(res.body.services[0].status).toBeDefined();
    expect(res.body.services[0].arrivals).toBeDefined();
    expect(mockFetchBusArrivals).toHaveBeenCalledWith("16131");
  });

  it("defaults walkTimeMin to 5 when omitted", async () => {
    const res = await request(app).get("/api/dashboard").query({ stopCode: "17019" });

    expect(res.status).toBe(200);
    expect(res.body.services).toHaveLength(2);
    expect(mockFetchBusArrivals).toHaveBeenCalledWith("17019");
  });

  it("returns 502 when bus fetch throws", async () => {
    mockFetchBusArrivals.mockRejectedValueOnce(new Error("LTA timeout"));

    const res = await request(app)
      .get("/api/dashboard")
      .query({ stopCode: "11111", walkTimeMin: 5 });

    expect(res.status).toBe(502);
    expect(res.body.error).toBe("Bus data temporarily unavailable");
  });
});

describe("GET /api/board", () => {
  it("returns 400 when stops is missing", async () => {
    const res = await request(app).get("/api/board");
    expect(res.status).toBe(400);
  });

  it("returns 400 when a stop code is malformed", async () => {
    const res = await request(app).get("/api/board?stops=12345:4,abc");
    expect(res.status).toBe(400);
  });

  it("returns 400 for more than 8 stops", async () => {
    const stops = Array.from({ length: 9 }, (_, i) => `1000${i}`).join(",");
    const res = await request(app).get(`/api/board?stops=${stops}`);
    expect(res.status).toBe(400);
  });

  it("returns every stop with its own walk time applied", async () => {
    // Built after fake timers start so arrival times are relative to the frozen clock.
    mockFetchBusArrivals.mockResolvedValue([makeBusArrival("151", [5, 15, 25])]);
    const res = await request(app).get("/api/board?stops=21001:4,21002:8");
    expect(res.status).toBe(200);
    expect(res.body.stops).toHaveLength(2);
    expect(res.body.stops[0].stopCode).toBe("21001");
    // 151 arrives in 5 min: with a 4 min walk you leave in 1 min (leave); with 8 min it's gone.
    const svc151 = (stop: { services: { serviceNo: string; status: string }[] }) =>
      stop.services.find((s) => s.serviceNo === "151");
    expect(svc151(res.body.stops[0])?.status).toBe("leave");
    expect(svc151(res.body.stops[1])?.status).toBe("gone");
  });

  it("keeps working stops when one stop fails", async () => {
    mockFetchBusArrivals.mockImplementation(async (code: string) => {
      if (code === "22002") throw new Error("LTA down");
      return mockBusServices;
    });
    const res = await request(app).get("/api/board?stops=22001:4,22002:8");
    expect(res.status).toBe(200);
    expect(res.body.stops[0].services).toHaveLength(2);
    expect(res.body.stops[1]).toEqual({ stopCode: "22002", error: "Bus data temporarily unavailable" });
  });

  it("returns 502 when every stop fails", async () => {
    mockFetchBusArrivals.mockRejectedValue(new Error("LTA down"));
    const res = await request(app).get("/api/board?stops=23001,23002");
    expect(res.status).toBe(502);
  });
});

describe("GET /api/weather", () => {
  it("returns 502 when weather fetch throws", async () => {
    mockFetchWeather.mockRejectedValueOnce(new Error("Open-Meteo down"));

    const res = await request(app).get("/api/weather");

    expect(res.status).toBe(502);
    expect(res.body.error).toBe("Failed to fetch weather data");
  });

  it("returns 200 with weather when fetch succeeds", async () => {
    const res = await request(app).get("/api/weather");

    expect(res.status).toBe(200);
    expect(res.body.temperatureC).toBe(30);
    expect(res.body.rainProbabilityPct).toBe(20);
    expect(res.body.ambiance).toBe("sunny");
    expect(res.body.rainLater).toEqual({ fromHourSgt: 18, pct: 70 });
    expect(mockFetchWeather).toHaveBeenCalled();
  });
});

const mockFetchBusRoutes = vi.mocked(
  (await import("../integrations/ltaClient.js")).fetchBusRoutes
);

describe("GET /api/lastbus", () => {

  it("returns 400 without stops", async () => {
    const res = await request(app).get("/api/lastbus");
    expect(res.status).toBe(400);
  });

  it("returns 400 for a bad stop list", async () => {
    const res = await request(app).get("/api/lastbus?stops=123,abc");
    expect(res.status).toBe(400);
  });

  it("returns 502 when BusRoutes fails", async () => {
    mockFetchBusRoutes.mockRejectedValueOnce(new Error("page 7 failed"));
    const res = await request(app).get("/api/lastbus?stops=16131");
    expect(res.status).toBe(502);
    expect(res.body.error).toBe("Last bus data temporarily unavailable");
  });

  it("returns filtered last-bus times with a daily cache header", async () => {
    mockFetchBusRoutes.mockResolvedValueOnce([
      { ServiceNo: "201", BusStopCode: "16131", Direction: 1, StopSequence: 1, Distance: 0, WD_LastBus: "2330", SAT_LastBus: "2330", SUN_LastBus: "-" },
      { ServiceNo: "10", BusStopCode: "88888", Direction: 1, StopSequence: 1, Distance: 0, WD_LastBus: "2300", SAT_LastBus: "2300", SUN_LastBus: "2300" },
    ]);
    const res = await request(app).get("/api/lastbus?stops=16131,16009");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe(
      "public, s-maxage=86400, stale-while-revalidate=86400"
    );
    expect(res.body).toEqual({
      stops: {
        "16131": { "201": { wd: "2330", sat: "2330", sun: null } },
        "16009": {},
      },
    });
  });
});

describe("GET /api/driving expressway coverage", () => {
  it("labels roads missing from partial speed bands as estimates", async () => {
    const lta = await import("../integrations/ltaClient.js");
    vi.mocked(lta.fetchTrafficIncidents).mockResolvedValueOnce([]);
    vi.mocked(lta.fetchTrafficImages).mockResolvedValueOnce([]);
    vi.mocked(lta.fetchTrafficSpeedBands).mockResolvedValueOnce(
      Array.from({ length: 6 }, (_, i) => ({
        LinkID: String(i), RoadName: "AYER RAJAH EXPRESSWAY", RoadCategory: "1", SpeedBand: 8,
        MinimumSpeed: "70", MaximumSpeed: "90", StartLon: "103", StartLat: "1", EndLon: "103", EndLat: "1",
      }))
    );
    vi.mocked(lta.fetchEstTravelTimes).mockResolvedValueOnce([
      { Name: "PIE", Direction: 1, FarEndPoint: "CHANGI", StartPoint: "A", EndPoint: "B", EstTime: 40 },
    ]);
    const res = await request(app).get("/api/driving");
    expect(res.status).toBe(200);
    const byCode = Object.fromEntries(res.body.expressways.map((e: { code: string }) => [e.code, e]));
    expect(byCode.AYE.source).toBe("bands");
    expect(byCode.PIE.source).toBe("estimate");
  });
});

describe("GET /api/transit", () => {
  it("rejects a malformed station code", async () => {
    expect((await request(app).get("/api/transit?stations=XX1")).status).toBe(400);
  });

  it("reports failed feeds as unknown, never as normal", async () => {
    const lta = vi.mocked(await import("../integrations/ltaClient.js"));
    lta.fetchTrainAlerts.mockRejectedValueOnce(new Error("down"));
    lta.fetchStationCrowd.mockRejectedValueOnce(new Error("down"));
    lta.fetchCrowdForecast.mockResolvedValueOnce([]);
    lta.fetchFreeTaxis.mockRejectedValueOnce(new Error("down"));
    const res = await request(app).get("/api/transit?stations=EW23");
    expect(res.status).toBe(200);
    expect(res.body.alerts).toBeNull();
    expect(res.body.taxisWithin1km).toBeNull();
    expect(res.body.stations).toEqual([{ code: "EW23", now: "unknown", forecast: [] }]);
  });
});
