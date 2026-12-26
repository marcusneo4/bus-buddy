import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchBusRoutes } from "./ltaClient.js";

function page(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    ServiceNo: String(i), BusStopCode: "16131", WD_LastBus: "2330", SAT_LastBus: "2330", SUN_LastBus: "2330",
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchBusRoutes", () => {
  it("pages until a short page and returns every row", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const skip = Number(new URL(url).searchParams.get("$skip") ?? 0);
      const n = skip < 1000 ? 500 : skip === 1000 ? 120 : 0;
      return new Response(JSON.stringify({ value: page(n) }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const rows = await fetchBusRoutes();
    expect(rows).toHaveLength(1120);
  });

  it("tries a page again after a passing server error", async () => {
    let failed = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const skip = Number(new URL(url).searchParams.get("$skip") ?? 0);
      if (skip === 0 && !failed) { failed = true; return new Response("boom", { status: 500 }); }
      return new Response(JSON.stringify({ value: page(skip === 0 ? 120 : 0) }), { status: 200 });
    }));
    await expect(fetchBusRoutes()).resolves.toHaveLength(120);
  });

  it("rejects when any page fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const skip = Number(new URL(url).searchParams.get("$skip") ?? 0);
      if (skip === 1500) return new Response("boom", { status: 500 });
      return new Response(JSON.stringify({ value: page(500) }), { status: 200 });
    }));
    await expect(fetchBusRoutes()).rejects.toThrow();
  });
});
