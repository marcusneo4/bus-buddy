/**
 * Driving domain tests: haversine, aggregation, camera prioritization.
 */

import { describe, it, expect } from "vitest";
import {
  haversineKm,
  aggregateExpressways,
  aggregateTravelTimes,
  aggregateExpresswaysFromTravelTimes,
  prioritizeCameras,
  expresswayCode,
  mergeExpressways,
} from "./driving.js";
import type {
  LtaTrafficSpeedBand,
  LtaEstTravelTime,
  LtaTrafficImage,
} from "../integrations/ltaClient.js";

describe("haversineKm", () => {
  it("returns 0 for same point", () => {
    expect(haversineKm(1.3, 103.8, 1.3, 103.8)).toBe(0);
  });

  it("returns positive distance for distinct points", () => {
    const d = haversineKm(1.29, 103.85, 1.35, 103.9);
    expect(d).toBeGreaterThan(5);
    expect(d).toBeLessThan(15);
  });
});

describe("aggregateExpressways", () => {
  it("returns empty array for empty input", () => {
    expect(aggregateExpressways([])).toEqual([]);
  });

  it("ignores non-expressway RoadCategory", () => {
    const bands: LtaTrafficSpeedBand[] = [
      {
        LinkID: "1",
        RoadName: "Local Rd",
        RoadCategory: "E",
        SpeedBand: 5,
        MinimumSpeed: "40",
        MaximumSpeed: "50",
        StartLon: "103",
        StartLat: "1",
        EndLon: "103",
        EndLat: "1",
      },
    ];
    expect(aggregateExpressways(bands)).toEqual([]);
  });

  it("aggregates by RoadName and returns status and avgBand", () => {
    const bands: LtaTrafficSpeedBand[] = [
      {
        LinkID: "1",
        RoadName: "PIE",
        RoadCategory: "A",
        SpeedBand: 1,
        MinimumSpeed: "0",
        MaximumSpeed: "10",
        StartLon: "103",
        StartLat: "1",
        EndLon: "103",
        EndLat: "1",
      },
      {
        LinkID: "2",
        RoadName: "PIE",
        RoadCategory: "A",
        SpeedBand: 2,
        MinimumSpeed: "10",
        MaximumSpeed: "20",
        StartLon: "103",
        StartLat: "1",
        EndLon: "103",
        EndLat: "1",
      },
    ];
    const result = aggregateExpressways(bands);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("PIE");
    expect(result[0].status).toBe("jammed");
    expect(result[0].avgBand).toBeGreaterThanOrEqual(1);
    expect(result[0].avgBand).toBeLessThanOrEqual(8);
  });
});

describe("aggregateTravelTimes", () => {
  it("returns empty array for empty input", () => {
    expect(aggregateTravelTimes([])).toEqual([]);
  });

  it("aggregates by Name|Direction and sums EstTime", () => {
    const times: LtaEstTravelTime[] = [
      {
        Name: "PIE",
        Direction: 1,
        FarEndPoint: "End",
        StartPoint: "A",
        EndPoint: "B",
        EstTime: 10,
      },
      {
        Name: "PIE",
        Direction: 1,
        FarEndPoint: "End",
        StartPoint: "B",
        EndPoint: "C",
        EstTime: 5,
      },
    ];
    const result = aggregateTravelTimes(times);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("PIE");
    expect(result[0].totalMinutes).toBe(15);
    expect(result[0].segments).toHaveLength(2);
  });
});

describe("aggregateExpresswaysFromTravelTimes", () => {
  it("returns empty array for empty input", () => {
    expect(aggregateExpresswaysFromTravelTimes([])).toEqual([]);
  });

  it("returns expressway summaries with status", () => {
    const times: LtaEstTravelTime[] = [
      { Name: "AYE", Direction: 1, FarEndPoint: "X", StartPoint: "A", EndPoint: "B", EstTime: 50 },
    ];
    const result = aggregateExpresswaysFromTravelTimes(times);
    expect(result.length).toBeGreaterThanOrEqual(1);
    const aye = result.find((r) => r.name === "AYE");
    expect(aye).toBeDefined();
    expect(aye!.status).toBe("jammed");
  });
});

describe("prioritizeCameras", () => {
  const centerLat = 1.2966;
  const centerLon = 103.7764;

  it("returns empty array for empty input", () => {
    expect(prioritizeCameras([], centerLat, centerLon)).toEqual([]);
  });

  it("includes distanceKm on each camera", () => {
    const images: LtaTrafficImage[] = [
      {
        CameraID: "9999",
        Latitude: centerLat + 0.01,
        Longitude: centerLon,
        ImageLink: "https://example.com/img.jpg",
      },
    ];
    const result = prioritizeCameras(images, centerLat, centerLon);
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty("distanceKm");
    expect(typeof result[0].distanceKm).toBe("number");
  });

  it("returns at most 25 cameras", () => {
    const images: LtaTrafficImage[] = Array.from({ length: 50 }, (_, i) => ({
      CameraID: String(1000 + i),
      Latitude: centerLat + (i * 0.001),
      Longitude: centerLon,
      ImageLink: "https://example.com/img.jpg",
    }));
    const result = prioritizeCameras(images, centerLat, centerLon);
    expect(result.length).toBeLessThanOrEqual(25);
  });
});

function seg(
  i: number,
  band: number,
  over: Partial<LtaTrafficSpeedBand> = {}
): LtaTrafficSpeedBand {
  const kmh = [0, 5, 15, 25, 35, 45, 55, 65, 80][band];
  return {
    LinkID: String(i),
    RoadName: "AYER RAJAH EXPRESSWAY",
    RoadCategory: "A",
    SpeedBand: band,
    MinimumSpeed: String(kmh - 5),
    MaximumSpeed: String(kmh + 5),
    StartLon: "103",
    StartLat: "1",
    EndLon: "103",
    EndLat: "1",
    ...over,
  };
}

describe("expresswayCode", () => {
  it("maps full names case-insensitively", () => {
    expect(expresswayCode("Ayer Rajah Expressway")).toBe("AYE");
    expect(expresswayCode("KALLANG-PAYA LEBAR EXPRESSWAY")).toBe("KPE");
    expect(expresswayCode("marina coastal expressway")).toBe("MCE");
  });
  it("accepts bare codes", () => {
    expect(expresswayCode("PIE")).toBe("PIE");
    expect(expresswayCode("tpe")).toBe("TPE");
  });
  it("returns null for other roads", () => {
    expect(expresswayCode("KENT ROAD")).toBeNull();
  });
});

describe("aggregateExpressways jam rule", () => {
  it("marks jammed when 15%+ of segments are band 2 or lower", () => {
    const bands = Array.from({ length: 10 }, (_, i) => seg(i, i < 2 ? 2 : 8));
    const [aye] = aggregateExpressways(bands);
    expect(aye).toMatchObject({
      code: "AYE",
      source: "bands",
      status: "jammed",
      bandShare: { le2: 0.2, le4: 0.2 },
    });
  });

  it("marks slow when 15%+ of segments are band 4 or lower", () => {
    const bands = Array.from({ length: 10 }, (_, i) => seg(i, i < 2 ? 4 : 8));
    const [aye] = aggregateExpressways(bands);
    expect(aye.status).toBe("slow");
    expect(aye.bandShare).toEqual({ le2: 0, le4: 0.2 });
  });

  it("marks clear when every segment is band 8", () => {
    const bands = Array.from({ length: 10 }, (_, i) => seg(i, 8));
    expect(aggregateExpressways(bands)[0].status).toBe("clear");
  });

  it("accepts numeric RoadCategory 1 as expressway", () => {
    const bands = [seg(1, 8, { RoadCategory: "1", RoadName: "PAN ISLAND EXPRESSWAY" })];
    const result = aggregateExpressways(bands);
    expect(result).toHaveLength(1);
    expect(result[0].code).toBe("PIE");
  });
});

describe("aggregateExpresswaysFromTravelTimes source", () => {
  it("marks results as estimates with no band share", () => {
    const times: LtaEstTravelTime[] = [
      { Name: "AYE", Direction: 1, FarEndPoint: "X", StartPoint: "A", EndPoint: "B", EstTime: 20 },
    ];
    const [aye] = aggregateExpresswaysFromTravelTimes(times);
    expect(aye).toMatchObject({ code: "AYE", source: "estimate", bandShare: null });
  });
});

describe("prioritizeCameras checkpoints", () => {
  it("puts the Woodlands and Tuas checkpoint cameras first regardless of distance", () => {
    const near = Array.from({ length: 30 }, (_, i) => ({
      CameraID: String(5000 + i),
      Latitude: 1.2966,
      Longitude: 103.7764,
      ImageLink: "x",
    }));
    const far = ["2701", "2702", "4703", "4713"].map((id) => ({
      CameraID: id,
      Latitude: 1.45,
      Longitude: 103.6,
      ImageLink: "x",
    }));
    const result = prioritizeCameras([...near, ...far], 1.2966, 103.7764);
    expect(result.slice(0, 4).map((c) => c.CameraID).sort()).toEqual([
      "2701", "2702", "4703", "4713",
    ]);
  });
});

describe("mergeExpressways (partial speed-band coverage)", () => {
  const times: LtaEstTravelTime[] = [
    { Name: "AYE", Direction: 1, FarEndPoint: "X", StartPoint: "A", EndPoint: "B", EstTime: 20 },
    { Name: "PIE", Direction: 1, FarEndPoint: "X", StartPoint: "A", EndPoint: "B", EstTime: 40 },
  ];

  it("uses the estimate for a road with too few band segments", () => {
    const bands = [seg(1, 8), seg(2, 8)]; // 2 AYE segments only
    const merged = mergeExpressways(aggregateExpressways(bands), aggregateExpresswaysFromTravelTimes(times));
    const aye = merged.find((e) => e.code === "AYE")!;
    expect(aye.source).toBe("estimate");
    expect(merged.find((e) => e.code === "PIE")!.source).toBe("estimate");
  });

  it("keeps band results for well-covered roads and estimates for the rest", () => {
    const bands = Array.from({ length: 10 }, (_, i) => seg(i, i < 2 ? 2 : 8));
    const merged = mergeExpressways(aggregateExpressways(bands), aggregateExpresswaysFromTravelTimes(times));
    expect(merged.find((e) => e.code === "AYE")).toMatchObject({ source: "bands", status: "jammed" });
    expect(merged.find((e) => e.code === "PIE")).toMatchObject({ source: "estimate" });
  });

  it("returns estimates when there are no bands at all", () => {
    const merged = mergeExpressways([], aggregateExpresswaysFromTravelTimes(times));
    expect(merged.map((e) => e.source)).toEqual(["estimate", "estimate"]);
  });
});
