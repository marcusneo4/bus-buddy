import { env } from "../config/env.js";

export interface WeatherData {
  temperatureC: number;
  rainProbabilityPct: number;
  ambiance: "rain" | "cloudy" | "sunny";
  /** First upcoming hour (before 1 am SGT) with rain chance ≥60%, else null. */
  rainLater: { fromHourSgt: number; pct: number } | null;
}

const SGT_OFFSET_MS = 8 * 3600_000;
const HOUR_MS = 3600_000;
const RAIN_LATER_MIN_PCT = 60;

/**
 * First upcoming hour with rain chance ≥60%, skipping the current hour and
 * stopping before 1 am SGT (the board sleeps after that).
 * @param times - Open-Meteo hourly local strings "YYYY-MM-DDTHH:00" (Asia/Singapore)
 * @param probs - precipitation_probability per hour (nulls skipped)
 * @param nowMs - absolute now (device time zone does not matter)
 */
export function computeRainLater(
  times: string[],
  probs: (number | null)[],
  nowMs: number
): { fromHourSgt: number; pct: number } | null {
  const nowSgt = nowMs + SGT_OFFSET_MS; // shifted so UTC getters read SGT
  const currentHourStart = Math.floor(nowSgt / HOUR_MS) * HOUR_MS;
  const sgtHour = new Date(nowSgt).getUTCHours();
  const dayStart = Math.floor(nowSgt / (24 * HOUR_MS)) * 24 * HOUR_MS;
  const cutoff = dayStart + (sgtHour < 1 ? 1 : 25) * HOUR_MS;

  for (let i = 0; i < times.length; i++) {
    const slot = Date.parse(`${times[i]}:00Z`); // local string read as shifted-SGT
    if (!Number.isFinite(slot)) continue;
    if (slot <= currentHourStart || slot >= cutoff) continue;
    const pct = probs[i];
    if (typeof pct !== "number" || !Number.isFinite(pct)) continue;
    if (pct >= RAIN_LATER_MIN_PCT) {
      return { fromHourSgt: new Date(slot).getUTCHours(), pct: Math.round(pct) };
    }
  }
  return null;
}

interface OpenMeteoResponse {
  current: {
    temperature_2m: number;
    precipitation_probability?: number;
    precipitation?: number;
    weather_code: number;
  };
  hourly?: {
    time?: string[];
    precipitation_probability?: (number | null)[];
  };
}

function wmoCodeToAmbiance(
  code: number,
  rainPct: number
): WeatherData["ambiance"] {
  // WMO code families — https://open-meteo.com/en/docs#weathervariables
  const isRain =
    (code >= 61 && code <= 67) || // rain / freezing rain
    (code >= 80 && code <= 82) || // rain showers
    (code >= 95 && code <= 99);   // thunderstorms
  const isSnow = code >= 71 && code <= 77; // snowfall / snow grains

  if (isRain || rainPct >= 50) return "rain";
  // Snow is treated as cloudy — it never occurs in Singapore but keeps the
  // classifier correct for any deployment context.
  if (isSnow || code >= 2 || rainPct >= 20) return "cloudy";
  return "sunny";
}

function safeNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export async function fetchWeather(): Promise<WeatherData> {
  const params = new URLSearchParams({
    latitude: String(env.SINGAPORE_LAT),
    longitude: String(env.SINGAPORE_LON),
    current: "temperature_2m,weather_code,precipitation",
    hourly: "precipitation_probability",
    forecast_hours: "13",
    timezone: "Asia/Singapore",
  });

  const url = `${env.OPEN_METEO_BASE_URL}/forecast?${params}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });

  if (!res.ok) {
    throw new Error(`Weather API error: ${res.status} ${res.statusText}`);
  }

  const data = (await res.json()) as OpenMeteoResponse;
  const current = data?.current;
  if (!current || typeof current.temperature_2m !== "number") {
    throw new Error("Weather API returned invalid or missing current data");
  }
  const temperatureC = Math.round(safeNumber(current.temperature_2m));
  const rawRainProbability =
    data.hourly?.precipitation_probability?.[0] ?? current.precipitation_probability ?? 0;
  const rainProbabilityPct = clamp(Math.round(safeNumber(rawRainProbability)), 0, 100);
  const weatherCode = Math.trunc(safeNumber(current.weather_code));
  const ambiance = wmoCodeToAmbiance(
    weatherCode,
    rainProbabilityPct
  );

  const rainLater = computeRainLater(
    data.hourly?.time ?? [],
    data.hourly?.precipitation_probability ?? [],
    Date.now()
  );

  return { temperatureC, rainProbabilityPct, ambiance, rainLater };
}
