#!/usr/bin/env python3
"""
Bus Buddy Lite: local server for the Raspberry Pi (backup to Vercel).

Serves the board at http://localhost:8080/lite/ and answers the same two API calls the
page makes, talking to LTA DataMall and Open-Meteo directly. Python 3 standard library
only: nothing to pip install.

    LTA_API_KEY=your_key python3 pi-proxy.py
    (or put LTA_API_KEY=... in backend/.env and just run python3 pi-proxy.py)

Then point Chromium at http://localhost:8080/lite/?kiosk=1
"""

import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC_DIR = ROOT / "frontend" / "public"          # contains lite/


def load_dotenv(path):
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_dotenv(ROOT / "backend" / ".env")

PORT = int(os.environ.get("LITE_PORT", "8080"))
LTA_KEY = os.environ.get("LTA_API_KEY", "")
LTA_BASE = os.environ.get("LTA_BASE_URL", "https://datamall2.mytransport.sg/ltaodataservice").rstrip("/")
METEO_BASE = os.environ.get("OPEN_METEO_BASE_URL", "https://api.open-meteo.com/v1").rstrip("/")
LAT = os.environ.get("SINGAPORE_LAT", "1.2966")
LON = os.environ.get("SINGAPORE_LON", "103.7764")
BUS_TTL = 25          # seconds; LTA refreshes about every 20 s
WEATHER_TTL = 300
LASTBUS_TTL = 24 * 3600  # BusRoutes changes rarely

_cache = {}
_lock = threading.Lock()


def cached(key, ttl, load):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and hit[0] > now:
            return hit[1]
    value = load()
    with _lock:
        _cache[key] = (now + ttl, value)
    return value


def get_json(url, headers=None, timeout=8):
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode("utf-8"))


# ── Bus arrivals: same output shape as backend/src/domain/normalizeBusArrival.ts ──
CROWD = {"SEA": "seats", "SDA": "standing", "LSD": "full"}
BUS_TYPE = {"SD": "single", "DD": "double", "BD": "bendy"}


def normalize_slot(slot):
    slot = slot if isinstance(slot, dict) else {}
    arrival = slot.get("EstimatedArrival") or None
    minutes = None
    if isinstance(arrival, str):
        try:
            ms = datetime.fromisoformat(arrival).timestamp()
            minutes = round((ms - time.time()) / 60)
        except ValueError:
            arrival = None
    try:
        lat, lon = float(slot.get("Latitude") or 0), float(slot.get("Longitude") or 0)
    except (TypeError, ValueError):
        lat = lon = 0.0
    fix = 1 < lat < 2 and 103 < lon < 105      # LTA sends 0,0 when it has no position
    return {
        "estimatedArrival": arrival,
        "minutesAway": minutes,
        "crowdLevel": CROWD.get(slot.get("Load"), "unknown"),
        "busType": BUS_TYPE.get(slot.get("Type"), "unknown"),
        "isMonitored": slot.get("Monitored") == 1,
        "lat": lat if fix else None,
        "lon": lon if fix else None,
        "destCode": slot.get("DestinationCode") or None,
        "visit": 2 if str(slot.get("VisitNumber")) == "2" else 1,
        "wheelchair": slot.get("Feature") == "WAB",
    }


def fetch_dashboard(stop_code):
    url = f"{LTA_BASE}/v3/BusArrival?BusStopCode={urllib.parse.quote(stop_code)}"
    data = get_json(url, {"AccountKey": LTA_KEY, "Accept": "application/json"})
    services = []
    for svc in data.get("Services", []) if isinstance(data, dict) else []:
        if not isinstance(svc, dict) or not svc.get("ServiceNo"):
            continue
        arrivals = [normalize_slot(svc.get(k)) for k in ("NextBus", "NextBus2", "NextBus3")]
        services.append({
            "serviceNo": str(svc["ServiceNo"]),
            "operator": svc.get("Operator", "Unknown"),
            "arrivals": [a for a in arrivals if a["estimatedArrival"]],
        })
    return services


def fetch_weather():
    params = urllib.parse.urlencode({
        "latitude": LAT, "longitude": LON,
        "current": "temperature_2m,weather_code,precipitation",
        "hourly": "precipitation_probability", "forecast_hours": "13", "timezone": "Asia/Singapore",
    })
    data = get_json(f"{METEO_BASE}/forecast?{params}")
    cur = data.get("current") or {}
    if not isinstance(cur.get("temperature_2m"), (int, float)):
        raise ValueError("weather: missing temperature")
    hourly = data.get("hourly") or {}
    rain = (hourly.get("precipitation_probability") or [0])[0] or 0
    rain = max(0, min(100, round(rain)))
    code = int(cur.get("weather_code") or 0)
    is_rain = 61 <= code <= 67 or 80 <= code <= 82 or 95 <= code <= 99
    ambiance = "rain" if is_rain or rain >= 50 else "cloudy" if code >= 2 or rain >= 20 else "sunny"
    return {"temperatureC": round(cur["temperature_2m"]), "rainProbabilityPct": rain, "ambiance": ambiance,
            "rainLater": rain_later(hourly.get("time") or [], hourly.get("precipitation_probability") or [],
                                    time.time())}


def rain_later(times, probs, now_s):
    """Same rule as backend computeRainLater: first hour after the current one, before 1 am SGT, >= 60%."""
    sgt = timezone(timedelta(hours=8))
    now = datetime.fromtimestamp(now_s, sgt)
    hour_start = now.replace(minute=0, second=0, microsecond=0)
    day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    cutoff = day + timedelta(hours=1 if now.hour < 1 else 25)
    for t, pct in zip(times, probs):
        try:
            slot = datetime.fromisoformat(t).replace(tzinfo=sgt)
        except (TypeError, ValueError):
            continue
        if slot <= hour_start or slot >= cutoff or not isinstance(pct, (int, float)):
            continue
        if pct >= 60:
            return {"fromHourSgt": slot.hour, "pct": round(pct)}
    return None


# ── Last bus: same output shape as backend/src/domain/lastBus.ts ──
def _clean_time(v):
    v = v.strip() if isinstance(v, str) else ""
    return v if len(v) == 4 and v.isdigit() else None


def _later(a, b):
    if a is None or b is None:
        return a if b is None else b
    order = lambda t: int(t) + 2400 if int(t) < 400 else int(t)
    return b if order(b) > order(a) else a


def fetch_bus_routes():
    """All BusRoutes pages, one at a time (gentle on a Pi Zero). Kept compact: stop -> [(svc, wd, sat, sun)]."""
    by_stop, skip = {}, 0
    while skip <= 60000:
        data = get_json(f"{LTA_BASE}/BusRoutes?$skip={skip}", {"AccountKey": LTA_KEY, "Accept": "application/json"},
                        timeout=20)
        page = data.get("value", []) if isinstance(data, dict) else []
        for r in page:
            if isinstance(r, dict) and r.get("ServiceNo") and r.get("BusStopCode"):
                by_stop.setdefault(str(r["BusStopCode"]), []).append((
                    str(r["ServiceNo"]), _clean_time(r.get("WD_LastBus")),
                    _clean_time(r.get("SAT_LastBus")), _clean_time(r.get("SUN_LastBus"))))
        if len(page) < 500:
            return by_stop
        skip += 500
    raise ValueError("BusRoutes did not end within the page limit")


# ── Route paths for tracking: same output shape as backend/src/domain/busRoutePaths.ts ──
def fetch_pages(path):
    skip = 0
    while skip <= 60000:
        data = get_json(f"{LTA_BASE}/{path}?$skip={skip}", {"AccountKey": LTA_KEY, "Accept": "application/json"},
                        timeout=20)
        page = data.get("value", []) if isinstance(data, dict) else []
        yield from (r for r in page if isinstance(r, dict))
        if len(page) < 500:
            return
        skip += 500
    raise ValueError(f"{path} did not end within the page limit")


def fetch_route_paths(codes):
    by_route = {}
    for r in fetch_pages("BusRoutes"):
        by_route.setdefault((str(r.get("ServiceNo")), r.get("Direction")), []).append(
            (r.get("StopSequence") or 0, str(r.get("BusStopCode")), r.get("Distance") or 0))
    routes, used = {c: {} for c in codes}, set()
    for (svc, direction), rows in by_route.items():
        if not any(code in routes for _, code, _ in rows):
            continue
        rows.sort()
        names, visits = [code for _, code, _ in rows], {}
        for i, code in enumerate(names):
            if code not in routes:
                continue
            visits[code] = visits.get(code, 0) + 1
            routes[code].setdefault(svc, []).append({
                "dir": direction, "visit": visits[code], "dest": names[-1], "path": names[:i + 1],
                "km": [km for _, _, km in rows[:i + 1]], "ahead": names[i + 1:]})
        used.update(names)
    stops = {str(s["BusStopCode"]): [s.get("Description", ""), s.get("Latitude"), s.get("Longitude")]
             for s in fetch_pages("BusStops") if str(s.get("BusStopCode")) in used}
    return {"stops": stops, "routes": routes}


def last_bus_by_stop(by_stop, stops):
    out = {}
    for stop in stops:
        services = out[stop] = {}
        for svc, wd, sat, sun in by_stop.get(stop, []):
            prev = services.get(svc)
            services[svc] = ({"wd": _later(prev["wd"], wd), "sat": _later(prev["sat"], sat),
                              "sun": _later(prev["sun"], sun)} if prev else {"wd": wd, "sat": sat, "sun": sun})
    return out


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC_DIR), **kwargs)

    def log_message(self, fmt, *args):       # keep the Pi's journal quiet: errors only
        if args and str(args[1] if len(args) > 1 else "").startswith(("4", "5")):
            super().log_message(fmt, *args)

    def send_json(self, status, body):
        raw = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path in ("/", "/lite"):
            self.send_response(302)
            self.send_header("Location", "/lite/" + (f"?{url.query}" if url.query else ""))
            self.end_headers()
            return
        if url.path in ("/health", "/api/health"):
            return self.send_json(200, {"status": "ok"})
        if url.path == "/api/dashboard":
            q = urllib.parse.parse_qs(url.query)
            stop = (q.get("stopCode") or [""])[0].strip()
            if not (len(stop) == 5 and stop.isdigit()):
                return self.send_json(400, {"error": "stopCode must be a 5-digit code"})
            if not LTA_KEY:
                return self.send_json(502, {"error": "LTA_API_KEY is not set on the Pi"})
            try:
                services = cached(f"bus:{stop}", BUS_TTL, lambda: fetch_dashboard(stop))
            except (urllib.error.URLError, ValueError, TimeoutError) as err:
                self.log_error("LTA fetch failed for %s: %s", stop, err)
                return self.send_json(502, {"error": "Bus data temporarily unavailable"})
            return self.send_json(200, {
                "stopCode": stop,
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "services": services,
            })
        if url.path == "/api/board":
            # All stops in one call: ?stops=16131:4,16009:8 (same shape as the Vercel backend)
            raw = (urllib.parse.parse_qs(url.query).get("stops") or [""])[0]
            pairs = [x.strip() for x in raw.split(",") if x.strip()]
            codes = [x.split(":")[0] for x in pairs]
            if not codes or len(codes) > 8 or not all(len(c) == 5 and c.isdigit() for c in codes):
                return self.send_json(400, {"error": "stops must look like 16131:4,16009:8"})
            if not LTA_KEY:
                return self.send_json(502, {"error": "LTA_API_KEY is not set on the Pi"})
            stops = []
            for code in codes:
                try:
                    services = cached(f"bus:{code}", BUS_TTL, lambda c=code: fetch_dashboard(c))
                    stops.append({"stopCode": code, "services": services})
                except (urllib.error.URLError, ValueError, TimeoutError) as err:
                    self.log_error("LTA fetch failed for %s: %s", code, err)
                    stops.append({"stopCode": code, "error": "Bus data temporarily unavailable"})
            all_failed = all("error" in st for st in stops)
            return self.send_json(502 if all_failed else 200, {
                "fetchedAt": datetime.now(timezone.utc).isoformat(), "stops": stops})
        if url.path == "/api/weather":
            try:
                return self.send_json(200, cached("weather", WEATHER_TTL, fetch_weather))
            except (urllib.error.URLError, ValueError, TimeoutError) as err:
                self.log_error("Weather fetch failed: %s", err)
                return self.send_json(502, {"error": "Failed to fetch weather data"})
        if url.path == "/api/lastbus":
            raw = (urllib.parse.parse_qs(url.query).get("stops") or [""])[0]
            codes = [x.strip() for x in raw.split(",")]
            if not raw or len(codes) > 8 or not all(len(c) == 5 and c.isdigit() for c in codes):
                return self.send_json(400, {"error": "stops must look like 16131,16009"})
            if not LTA_KEY:
                return self.send_json(502, {"error": "LTA_API_KEY is not set on the Pi"})
            try:
                by_stop = cached("lastbus:routes", LASTBUS_TTL, fetch_bus_routes)
            except (urllib.error.URLError, ValueError, TimeoutError) as err:
                self.log_error("BusRoutes fetch failed: %s", err)
                return self.send_json(502, {"error": "Last bus data temporarily unavailable"})
            return self.send_json(200, {"stops": last_bus_by_stop(by_stop, codes)})
        if url.path == "/api/routes":
            raw = (urllib.parse.parse_qs(url.query).get("stops") or [""])[0]
            codes = [x.strip() for x in raw.split(",")]
            if not raw or len(codes) > 8 or not all(len(c) == 5 and c.isdigit() for c in codes):
                return self.send_json(400, {"error": "stops must look like 16131,16009"})
            if not LTA_KEY:
                return self.send_json(502, {"error": "LTA_API_KEY is not set on the Pi"})
            try:
                body = cached("paths:" + ",".join(codes), LASTBUS_TTL, lambda: fetch_route_paths(codes))
            except (urllib.error.URLError, ValueError, TimeoutError) as err:
                self.log_error("Route paths fetch failed: %s", err)
                return self.send_json(502, {"error": "Route data temporarily unavailable"})
            return self.send_json(200, body)
        if url.path.startswith("/api/"):
            return self.send_json(404, {"error": "Not found"})
        return super().do_GET()


if __name__ == "__main__":
    if not LTA_KEY:
        print("Warning: LTA_API_KEY is not set. Bus times will show an error until it is.")
    print(f"Bus Buddy Lite on http://localhost:{PORT}/lite/")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
