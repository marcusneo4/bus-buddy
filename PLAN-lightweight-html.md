# Bus Buddy Lite: plan for a single HTML kiosk page

**Goal:** Replace the heavy React + Vite + Express setup on the Raspberry Pi with **one light HTML page**. The page pulls bus arrival times for the stops near home **once every 60 seconds** and runs well on a Pi with a touch screen.

Status: **All phases built** → `frontend/public/lite/index.html` (served at `/lite/`). Pi setup: `PI-SETUP.md`.

## Decisions (confirmed)
- **Hosting:** Vercel (Option A). The Pi runs only Chromium.
- **Hardware:** official 7" screen (800×480) on a Pi 4 *or* a Zero 2 W. The code targets the **Zero 2 W** as the worst case.
- **Stops:** always the same 4 home stops (hardcoded in the page config). The screen sits at the house door.
- **Psyduck backgrounds:** removed (flat dark theme).
- **Road jam / Driving mode:** not in Lite.

## Phase 2 + 3 results
- **Redesign** around Singapore street signage instead of a generic dark dashboard:
  - service numbers on white "pole plates"
  - bus-lane yellow (`#ffc72c`) for Leave now, roadside green for Stay
  - wet-asphalt blue-grey base (`#1e2a36`) instead of near-black
  - **Barlow** (OFL, a highway-signage typeface), self-hosted in `/lite/fonts/` (4 weights, about 90 KB, cached once)
- Weather in the header every 10 min. It turns yellow with "Take an umbrella" when rain is likely
- Night mode 01:00–07:00 SGT: true-black screen, dim clock, **zero API calls**. Tap to wake for 3 min
- Auto-switches between Opp KR Ter and Varsity Pk every 10 s. The active tab's bar fills to show when it will switch (CSS animation, no JS timer). A tap or scroll holds the chosen stop for 60 s
- Long-press a row to pin a service (saved in `localStorage`). A toast confirms it
- Footer: condo shuttle status from the fixed timetable (6:00 am–7:30 pm, every 30 min, 20-min loop)
- `pi-proxy.py`: zero-dependency Python server for running without Vercel
- Repo tidy-up: root images moved to `archive/images/`, LTA sample data to `samples/lta/`, duplicate SVGs deleted, `.vercelignore` added
- Five services fit on the 800×480 screen without scrolling

## Phase 1 results
- Single file, **about 20 KB**, no framework, no build step, no external fonts or CDNs
- Measured in headless Chromium at 800×480: **about 2.8 MB JS heap, about 6 ms of script time per 10 s** (effectively idle)
- Polls all 4 stops every 60 s, retries once after 15 s on failure, and pauses when the screen is hidden
- 1 s tick only rewrites text that changed. Rows are rebuilt only when data or the tab changes
- **Change from the original logic:** the Stay/Go badge targets the **next bus you can still catch**. Example: if the first bus is in 1 min but you need 4 min to walk, it shows "Stay · leave in 9 min (next bus)" instead of "Missed". Arrivals you can't reach are dimmed, and services are sorted by the catchable bus
- Arrival times not tracked by GPS (`Monitored=0`) are shown in grey

---

## 1. What exists today (from reading the repo)

### Structure
```
Bus Buddy/
├── backend/        Express BFF (TypeScript). Proxies LTA DataMall + Open-Meteo, caches, normalizes
├── frontend/       React 19 + Vite 7 + Tailwind 4 + lucide-react (about 4,000 lines of TSX)
├── api/            Vercel serverless wrappers (dashboard, weather, driving, health) → backend/dist/server.js
├── lib/            vercel-handler.ts (loads the Express app once per function)
├── Json api/       Sample LTA payloads (traffic, car parks, PCD forecast); reference only
├── *.zip           Sample LTA payloads (BusArrival, BusStops, TrafficSpeedBands)
├── *.jpg / *.png   Psyduck / wallpaper images (about 3 MB at the root, not used by the app)
├── README.md, DEPLOY.md, AUDIT-REPORT.md, .interface-design/system.md
└── vercel.json     Builds backend + frontend, serves frontend/dist, /api/* as functions
```

### Features in the current app
| Mode | What it does | Data source |
|---|---|---|
| **Bus board** (main) | Arrivals for 4 stops, rotating every 7.5 s. Shows Stay ⏳ / Go Now 🏃 / Missed 💨 based on walk time, crowd level, bus type and pinned services. Sleeps 1 AM–7 AM with tap-to-wake | LTA `v3/BusArrival` |
| Weather header | Temperature, rain %, ambiance theme | Open-Meteo (no key) |
| **Road jam** | Incidents, cameras, expressway speed, travel times | 4 LTA traffic APIs (slow and paginated) |
| **Shuttle** | Fixed-schedule Varsity Park condo shuttle loop (30-min cycle, 6 AM–8 PM) | Computed locally, no API |

### Your stops and walk times (from `preferencesStore.ts`)
| Code | Name | Walk time |
|---|---|---|
| 16131 | Opp Kent Ridge Ter | 4 min |
| 16009 | Kent Ridge Ter | 8 min |
| 17019 | Varsity Pk | 8 min |
| 17011 | Opp Varsity Pk | 8 min |

Weather location: lat 1.2966, lon 103.7764 (West Coast / NUS).

### Logic worth keeping (tested in `normalizeBusArrival.ts` and `useActionStatus.ts`)
- `leaveAt = EstimatedArrival − walkTimeMin`
- **Stay** if leaveAt is more than 5 min away, **Go Now** if it is 0–5 min away, **Missed** if it has passed
- Load codes: `SEA` = seats, `SDA` = standing, `LSD` = full. Type codes: `SD` = single, `DD` = double, `BD` = bendy

---

## 2. Why the Pi struggles today

1. **Two Node processes.** The README kiosk flow runs the Express backend *and* `vite`/`vite preview` on the Pi. Node alone takes a lot of RAM on a Pi 3 or Zero 2.
2. **React plus a large bundle**, with lazy-loaded Driving and Shuttle pages of over 1,800 lines.
3. **Costly rendering** for a Pi GPU in Chromium:
   - 27 `backdrop-blur` / `animate-*` usages (blur is very slow on the Pi)
   - full-screen PNG backgrounds (100–320 KB each) behind gradient overlays
   - a **100 ms `setInterval`** that drives the rotation progress bar, so React re-renders 10 times a second
4. **Driving mode** pages through up to 1,500 speed-band rows. That is too much work for a kiosk.

---

## 3. The one hard constraint: CORS and the API key

**A browser cannot call LTA DataMall directly.**
- LTA does not send CORS headers, so `fetch()` from a web page is blocked.
- The `AccountKey` would be visible to anyone who opens the page source.

So "just an HTML file" still needs **a small proxy** somewhere. There are two lean options:

| Option | How it works | Pi load | Recommended? |
|---|---|---|---|
| **A. Hosted proxy (Vercel)** | Keep the existing Vercel `/api/dashboard` + `/api/weather` functions. The HTML is served from Vercel too, and the Pi only runs Chromium in kiosk mode pointing at the URL | **Lowest:** a browser only | ✅ **Yes** |
| B. Local proxy on the Pi | A tiny Python script (`http.server` + `urllib`, about 60 lines, no pip installs) serves `index.html` and forwards `/api/bus?stop=…` with the key from a local `.env` | Low: about 15 MB RAM for Python | Fallback for offline or no Vercel |

Both options use the **same `index.html`**. Only the API base URL changes (`/api/...` either way).

---

## 4. Target design

```
┌──────────────── Raspberry Pi ───────────────┐
│ Chromium --kiosk  →  index.html (≈15 KB)    │
│   • vanilla JS, no framework, no build step │
│   • fetch every 60 s                        │
│   • local 1 s clock recomputes "x min"      │
└──────────────────────┬──────────────────────┘
                       │ GET /api/dashboard?stopCode=…&walkTimeMin=…
                       │ GET /api/weather   (every 10 min)
               ┌───────▼────────┐
               │ Vercel function│  (existing backend, key kept server-side)
               └───────┬────────┘
                       ▼
            LTA DataMall v3/BusArrival  ·  Open-Meteo
```

### Polling strategy
- **Bus arrivals:** every **60 s**, all 4 stops in parallel (`Promise.allSettled`). That is 4 calls a minute, far below LTA limits (LTA updates its data about every 20 s).
- **Between polls:** a **1 s** tick recomputes "minutes away" and Stay/Go/Missed from the stored ISO `EstimatedArrival`, so countdowns stay live without network calls. This uses DOM text updates only, not a re-render.
- **Weather:** every **10 min** (the backend already caches it for 5 min).
- **Sleep window 1 AM–7 AM:** stop polling, show a dim clock, tap to wake for 3 min. This saves API calls and screen burn-in.
- **Stale data:** if the last successful fetch is more than 3 min old, show a "⚠ data stale" badge and keep the last data on screen.
- **Retry:** on failure, retry once after 15 s, then fall back to the normal 60 s cycle.
- `document.visibilityState`: pause polling when the screen is hidden.

### Layout (touch screen, landscape, about 800×480 for the official 7" Pi display)
```
┌─────────────────────────────────────────────────────────┐
│ 🚌 Bus Buddy        Tue 9 Dec · 8:42 AM      ☁ 29° 40%  │
├──────────────┬──────────────┬──────────────┬────────────┤
│ Opp KR Ter ● │ KR Ter       │ Varsity Pk   │ Opp VP     │  ← tap tabs (big touch targets)
├──────────────┴──────────────┴──────────────┴────────────┤
│  95   🏃 GO NOW   2 min · 9 · 17      🟢 seats  DD      │
│  151  ⏳ stay     11 min · 24          🟡 standing      │
│  183  💨 missed   1 min · 14 · 30      🟢 seats         │
│  …                                                      │
├─────────────────────────────────────────────────────────┤
│ Updated 8:42:05 · next refresh in 38 s     [↻ refresh]  │
└─────────────────────────────────────────────────────────┘
```
- Optional **auto-rotate** between the 2 main stops (16131, 17019) every 10 s, as today, but driven by a CSS animation for the progress bar instead of a JS 100 ms timer.
- **Pinned services** sort first. They are saved in `localStorage` (same idea as the current prefs).
- **Shuttle card** (optional, phase 3): a one-line "Next condo shuttle in 7 min". It is pure local math ported from `ShuttleRadarPage.tsx` and needs no API.

### Performance rules for the Pi
- No `backdrop-filter`, no blur, no box-shadow stacks, no full-screen images (a flat dark background, with one optional small WebP if you want Psyduck back)
- Animate only `opacity` / `transform`, and add `prefers-reduced-motion` support
- One `<style>` + one `<script>` inside the HTML. No external fonts (use the system font) and no CDN libraries
- Update existing DOM nodes (by key = serviceNo) instead of rebuilding with `innerHTML` every second
- Target: **under 20 KB total, under 50 MB browser tab memory, under 5% CPU at idle**

---

## 5. File plan

```
lite/
├── index.html          ← the whole app (HTML + inline CSS + inline JS)
├── config.js           ← optional: stops, walk times, API base (easy to edit on the Pi)
└── pi-proxy.py         ← Option B only: zero-dependency local proxy
```
- **Vercel:** add `lite/` to the build output (or serve it at `/lite`) and keep `api/dashboard.ts` + `api/weather.ts`. The React app can stay at `/` until you decide to retire it.
- **Reuse, don't rewrite:** the existing `/api/dashboard` already returns `minutesAway`, `leaveAt`, `status`, crowd and bus type. The HTML page only needs to render it and keep it ticking.

---

## 6. Build steps (phases)

### Phase 1: MVP bus board (the core ask) ✅ done
1. Create `lite/index.html` with config (4 stops plus walk times), a header clock and stop tabs
2. `fetchAll()` calls `/api/dashboard` for each stop with `Promise.allSettled`, every 60 s
3. Render the service rows: number, status badge, next 3 arrivals, crowd dot, bus type
4. A 1 s tick recomputes minutes and status from the ISO timestamps (port `computeStatus`)
5. Footer: "updated at", a countdown to the next refresh, a manual refresh button, a stale badge
6. Error states: "can't reach server", "no buses (stop not in service)", "LTA key invalid"

### Phase 2: Kiosk polish ✅ done
7. Weather in the header (10 min poll)
8. Sleep mode 1 AM–7 AM plus tap-to-wake
9. Auto-rotate between the main stops, and tap pauses rotation for 60 s
10. Pinned services (long-press a row) saved in `localStorage`
11. ~~Pi setup doc~~ ✅ written early → `PI-SETUP.md`

### Phase 3: Optional extras ✅ done
12. Condo shuttle "next departure" line (local schedule math)
13. Option B `pi-proxy.py` for running with no internet host
14. Clean up the repo: move the root images and sample zips into `assets/` / `samples/`, or delete them

### Still open
- Q6: should `/` stay the React app, or redirect to `/lite/`? Currently the React app stays at `/`.

### Out of scope for Lite
- Road jam / Driving mode (heavy paginated traffic APIs). This stays in the React app, or is dropped.

---

## 7. Raspberry Pi setup (preview of the phase 2 doc)

```bash
# Raspberry Pi OS (Bookworm, Wayland/labwc). Autostart Chromium in kiosk mode
chromium-browser --kiosk --noerrdialogs --disable-infobars \
  --disable-features=Translate --check-for-update-interval=31536000 \
  --overscroll-history-navigation=0 \
  https://<your-app>.vercel.app/lite/
```
- Disable screen blanking: `raspi-config` → Display → Screen Blanking → Off
- Hide the cursor with `unclutter`, or a CSS `cursor: none` on touch-only setups
- Optional cron job `0 4 * * *` to restart Chromium each night (clears memory build-up)
- On a Pi 3 or Zero 2 W, add `--disable-gpu-compositing` if scrolling stutters

---

## 8. Testing / acceptance

- [ ] Shows live arrivals for all 4 stops within 3 s of opening
- [ ] Network tab shows bus calls **exactly every 60 s** and no calls during sleep
- [ ] Countdown and status change between polls without network calls
- [ ] Pull the network cable: the stale badge appears, old data stays, and the page recovers by itself
- [ ] Runs for 24 h on the Pi with no memory growth (check `chrome://memory-internals` or `top`)
- [ ] Touch targets are at least 44 px. Text is readable from 2 m (service number at least 32 px)
- [ ] The Stay/Go/Missed logic matches the existing unit tests (port the cases from `useActionStatus.test.ts`)

---

## 9. Open questions for you

1. ~~Which Pi model and screen?~~ → 7" screen; Pi 4 or Zero 2 W (run `cat /proc/device-tree/model` to check). (Pi 3B+, 4, 5 or Zero 2 W; official 7" 800×480 or another size.) This decides the layout size and GPU flags.
2. **Hosted (Option A, Vercel) or local proxy (Option B)?** The plan assumes **A**, because your Vercel setup already exists.
3. **Keep the Psyduck backgrounds?** A small WebP is fine. Full-screen PNG plus blur is not.
4. **Keep Road jam at all,** or drop it from the kiosk?
5. **Same 4 stops and walk times,** or any changes?
6. **Should the React app stay** at `/`, or should Lite replace it fully?

---

## Round 3: door-screen focus (checked against live LTA data, 10 Dec 2026)

Purpose confirmed: a screen at the house door for anyone about to leave and take a bus. So the board stays bus-only (no Road jam or cameras on the Pi).

Findings from the live site (`bus-buddy-mu.vercel.app`, 9:46 pm):
- 5 of 6 services at Kent Ridge Ter were **timetable estimates** (LTA `Monitored=0`), shown the same as GPS-tracked buses
- A bad weather reply rendered as "0°, 0% chance of rain"
- 4 separate requests a minute; one stop took 4.4 s (Vercel cold start)
- Kent Ridge Ter has 6 services; only 5 fit on screen
- Road jam uses the travel-time fallback (all expressways score 7); LTA speed bands likely not enabled on the key

Changes:
- **Best way out** across all 4 stops in the header: plate + "Leave in 3 min" + stop, bus time and the next alternative. Tap it to jump to that stop
- **"~" before timetable estimates**, plus "~ means no GPS" in the footer when any are shown
- **`/api/board?stops=16131:4,…`**: one request for all stops (`api/board.ts`, route + 6 tests); also in `pi-proxy.py`. The page falls back to per-stop requests if the server is older
- **Dense rows** when a stop has 6+ services, so all of them fit at 800×480
- **Weather validation**: no temperature in the reply means no weather shown; the 10-minute retry keeps running
- Tabs show each stop's walk time

---

## Round 4: pages, rain later, last bus, night dim (10 Dec 2026)

Spec: `docs/superpowers/specs/2026-12-10-door-board-round4-design.md`. Plan: `docs/superpowers/plans/2026-12-10-door-board-round4.md`.

- **Page tabs** after the 4 stop tabs: **Roads**, **Checkpoints**, **Shuttle**. The best-way-out header stays on every page. 60 s without a touch returns to the bus board, which resumes rotating. Each page fetches only while it is open; Roads and Checkpoints share one `/api/driving` response for 2 min
- **Roads:** AYE, PIE, BKE, KJE, CTE, SLE, TPE, ECP (MCE, KPE if present). Status word, travel time each way, incident counts, and the latest breakdown or accident on a western expressway. Without live speed bands the status says "estimated"
- **Checkpoints:** one photo each for Woodlands (2701 causeway / 2702 checkpoint) and Tuas (4703 second link / 4713 checkpoint), photo time from the file name, and the related travel time. The old camera IDs 8701/9701 don't exist in LTA's feed and were fixed in the backend and the React app
- **Shuttle:** the condo loop as a circle with the bus position, next 3 departures and last run
- **Rain later:** `/api/weather` adds `rainLater` (first hour ≥ 60 % before 1 am); the header says "Rain likely from 6 pm"
- **Last bus:** new `/api/lastbus` (LTA BusRoutes, cached a day by Vercel's CDN). From 11 pm rows say "Last bus tonight", "Last bus around 11:45 pm (timetable)" or "No more buses tonight"; live arrivals always win
- **Night dim** 11 pm–1 am by swapping colours (no filter); optional backlight cron in `PI-SETUP.md`
- **Backend:** tries `/v4/TrafficSpeedBands` first; new jam rule from band shares; expressway codes; Vercel functions pinned to Singapore (`sin1`)
- **Pi proxy:** `/api/lastbus` and `rainLater`; Roads and Checkpoints say they need the online server
