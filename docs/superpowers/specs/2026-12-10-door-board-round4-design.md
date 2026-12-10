# Door board, round 4: Roads, Checkpoints, Shuttle loop, rain later, last bus, night dim

Date: 10 Dec 2026. Status: **draft, awaiting approval**.

## Intent

Bus Buddy Lite (`frontend/public/lite/index.html`, served at `/` → `/lite/`) is a screen at the house door. Anyone about to go out glances at it to decide **which bus to catch and when to leave**. It runs in Chromium kiosk mode on a Raspberry Pi (a Pi 4 or a Zero 2 W, unconfirmed) with the official 7" touch screen (800×480). It must stay light: one HTML file, vanilla JS, no framework, no build step.

This round adds three more pages (Roads, Checkpoints, Shuttle) and three bus-board improvements (rain later, last bus, night dimming). The bus board stays the home screen.

## Goals

1. **Roads page:** all major expressways on one screen, as numbers, text and road badges. For each road: is there a jam, travel time each way, and any incidents. **No photos or video.**
2. **Checkpoints page:** live camera photos for **Woodlands** and **Tuas** checkpoints only.
3. **Shuttle page:** the condo shuttle's timings and where it is now, drawn as a **circular loop**.
4. **Rain later:** warn when rain is likely later today, e.g. "Rain likely from 6 pm".
5. **Last bus:** from 11 pm, warn when a service's last bus of the night is close, e.g. "Last 33 tonight leaves in 20 min".
6. **Night dim:** 11 pm–1 am the board gets darker so it doesn't light up the corridor. (The existing 1 am–7 am sleep screen stays.)

## Non-goals

- No leave-now flash or animation (the owner said no).
- No cameras other than the two checkpoints. No video.
- No maps.
- No change to the bus board's core logic (catchable-bus targeting, pinning, ~ estimates, auto-rotate between 16131 and 17019).

## Anti-goals (would make this a failure even if it works)

- The door screen not settling back on buses. Someone walking past must see the bus board.
- Anything that makes the Pi stutter: blur, large images, many simultaneous images, frequent re-renders.
- A road showing "clear" when the data is actually missing.

## Constraints and facts found

- **Screen:** 800×480. Header (best way out) ~74 px, tab row ~46 px, footer ~44 px, which leaves about **316 px** for page content. Every page must fit without scrolling at 800×480. It must also stay usable on a phone (≤600 px wide).
- **Speed bands are broken in production.** Vercel logs (10 Dec, 13:46 UTC) show LTA returning **404** for `/v3/TrafficSpeedBands`, `/TrafficSpeedBandsv2` and `/TrafficSpeedBands`, so `expressways` falls back to the travel-time estimate and every road shows band 7 / "clear". 404 means the wrong path, not a missing subscription. The current LTA path is believed to be **`/v4/TrafficSpeedBands`**, but this is unverified: add it first in `fetchTrafficSpeedBands`'s list and confirm in the logs after deploying.
- **Vercel functions run in `iad1` (Washington DC).** Every LTA call crosses the Pacific. Set `"regions": ["sin1"]` in `vercel.json`.
- **Checkpoint camera IDs (verified by coordinates in live data):** Woodlands **2701** (0.2 km from the checkpoint) and **2702** (0.3 km). Tuas **4703** (0.1 km) and **4713** (0.2 km). The backend's `MUST_SHOW_CAMERA_IDS = {8701, 9701}` and the React app's labels use IDs that don't exist in LTA's feed. Fix both.
- **Camera links are signed S3 URLs that expire after 900 s.** Each link's filename carries the capture time in UTC, e.g. `…/2141_20261210134549_9DDF26.jpg` = 13:45:49 UTC.
- **Travel times** (`/api/driving` → `travelTimes`) currently cover 8 expressways: AYE, BKE, CTE, ECP, KJE, PIE, SLE, TPE. Each has two directions with a far end point, e.g. AYE→CITY 27 min, AYE→TUAS CHECKPOINT 27 min, BKE→WOODLANDS CENTRE 12 min. MCE and KPE only appear if speed bands work.
- **Incidents** arrive as text such as `"(10/12)20:49 Vehicle Breakdown on AYE (towards MCE) after Yuan Ching Rd."` with a type and lat/lon.
- **Last-bus data** is not in the arrival feed. LTA's **BusRoutes** dataset has `WD_LastBus`, `SAT_LastBus` and `SUN_LastBus` (HHmm, SGT) per service per stop. It is about 26k rows across Singapore, paged 500 at a time. Times after midnight appear as e.g. `0030`.
- **Weather:** Open-Meteo, no key. The backend currently requests `forecast_hours=1`.
- **Shuttle timetable** (existing assumption from the old Shuttle mode, kept as is): leaves Varsity Park Condo every 30 min from 6:00 am, last run 7:30 pm. The loop goes Varsity Park (0) → West Coast Market (4 min) → Clementi Mall (9) → West Coast Plaza (15) → back at Varsity Park (20), then waits until the next departure.

## Approaches considered

For the traffic pages:

- **A. One page: roads list with checkpoint photos in a side column.** Everything at a glance, but the photos are small and the roads list is squeezed.
- **B. One page: checkpoint photos on top, road tiles below.** The JB view is clear, but there's no room for travel times each way.
- **C. Text-only roads page, checkpoint photos on tap.** Lightest, but the JB view is hidden.
- **Chosen by the owner: separate pages.** **Roads** is a full-width list of numbers and text. **Checkpoints** is a page of photos only. Each page gets the full content height and stays simple.

## Design

### Navigation

- **One tab row** (my call: keeps the bus page's height unchanged). It holds the 4 stop tabs, then 3 page tabs: **Roads**, **Checkpoints**, **Shuttle**. The page tabs are narrower and visually set apart (e.g. a divider before them). On phones the row may scroll sideways.
- **The best-way-out header stays on every page**, so the bus answer is always visible.
- **Auto-return:** on Roads, Checkpoints or Shuttle, 60 s without a touch returns to the bus board and resumes rotating between 16131 and 17019. Auto-rotate never moves onto those pages by itself.
- Each page's data is fetched **only while that page is open** (plus once when it opens). The bus poll keeps running in the background as now.

### Roads page

- Data: `/api/driving`, polled every **2 min** while the page is open.
- **One row per expressway**, ordered with the roads nearest home first (my call): AYE, PIE, BKE, KJE, CTE, SLE, TPE, ECP, then MCE and KPE if present. 8–10 rows in about 316 px, so roughly 30–36 px per row.
- Row contents:
  - **Road badge:** an enamel plate in the board's signage style with the code (AYE). It is not an official LTA logo.
  - **Status word and colour:** *Clear* / *Slow* / *Jammed* using the board palette (verge green, lane yellow, signal red).
  - **Both directions:** "City 27 min", "Tuas Checkpoint 27 min", using LTA far end point names in title case.
  - **Incident chip** if any incident's message names this road, e.g. "1 breakdown" or "2 roadworks".
- **Status rule:** use speed bands when available: jammed if ≥ 15 % of that road's segments are band ≤ 2 or its average band ≤ 3; slow if ≥ 15 % are band ≤ 4 or its average band ≤ 5; otherwise clear. Exact thresholds are left to the builder to tune, but they must be documented in code. When speed bands are missing, keep the travel-time estimate but **label the status as an estimate** (e.g. "Clear, estimated" in muted text), so the board never claims "clear" without data.
- **Below the rows:** a single line with the most recent incident on a western road (AYE, PIE, BKE, KJE, MCE), e.g. "8:49 pm Breakdown on AYE towards MCE, after Yuan Ching Rd". If there's none: "No incidents on western expressways."
- Error and empty states follow the board's existing pattern (`ERR` messages: what happened, and that it retries by itself).

### Checkpoints page

- Data: `/api/driving` `cameras`, filtered to IDs 2701, 2702, 4703 and 4713. Polled every **2 min** while open, which is well inside the 15-min link expiry.
- **Two columns, Woodlands | Tuas.** Each shows **one photo at a time** at roughly 380×215, with `object-fit: contain`, so at most 2 images load at once. Two small toggle buttons under each photo switch between its two cameras (Woodlands: Causeway 2701 / Checkpoint 2702; Tuas: Second Link 4703 / Checkpoint 4713). Default to 2701 and 4703.
- Under each photo:
  - **Capture time** parsed from the filename, e.g. "Photo from 9:45 pm"
  - **Related travel time** from `travelTimes`: Tuas uses AYE → Tuas Checkpoint. Woodlands uses BKE → Woodlands Centre (closest available, labelled as such).
- **Camera missing from the feed:** "Woodlands camera isn't available from LTA right now." **Image fails to load:** the same message plus a retry on the next poll.
- `referrerpolicy="no-referrer"`, and only `https:` URLs (as the React app already does).

### Shuttle page

- **Pure local timetable maths, no API.**
- **Left side:** an SVG **circle**. Varsity Park sits at 12 o'clock. The stops sit around the circle at angles proportional to their minute offset over the 20-min loop: West Coast Market (4), Clementi Mall (9), West Coast Plaza (15), back to Varsity Park (20). A **bus dot** moves along the circle by minutes since the last departure. During the 20–30 min wait it sits at Varsity Park, marked "boarding".
- **Right side:**
  - **Big status:** "Leaves Varsity Park in 12 min", "On the way to Clementi Mall", or "At West Coast Plaza"
  - **The next 3 departure times**
  - **The last run time** (7:30 pm)
- **Outside service hours:** dot parked at Varsity Park, "First run 6:00 am".
- Update the dot every **5 s** with a `transform` on one element, not a re-render.
- The footer shuttle line on the bus board stays.

### Rain later (bus board header)

- Backend: `/api/weather` requests the next **12 hours** of hourly `precipitation_probability` and adds `rainLater: { fromHourSgt: number, pct: number } | null`. This is the first upcoming hour in the window (after the current hour, before 1 am SGT) with probability ≥ **60 %**. Existing fields stay unchanged.
- Lite: if it isn't wet now and `rainLater` is set, the weather line reads **"Rain likely from 6 pm"** in lane yellow with the rain icon. If it's wet now, the existing "Take an umbrella" wins.

### Last bus (bus board, from 11 pm)

- **Backend:** a new **`/api/lastbus?stops=16131,16009,17019,17011`** endpoint, with an `api/lastbus.ts` wrapper.
  - It fetches all BusRoutes pages in parallel (bounded concurrency, e.g. 8), keeps rows for the requested stops, and returns `{ stops: { [stopCode]: { [serviceNo]: { wd, sat, sun } } } }` as "HHmm" strings or null.
  - It sends `Cache-Control: public, s-maxage=86400, stale-while-revalidate=86400`, so Vercel's CDN fetches LTA about once a day.
  - Validation and tests follow the `/api/board` pattern.
  - `pi-proxy.py` gets the same endpoint (in-memory 24 h cache).
- **Lite:** fetch once at load and then once a day.
  - Pick the day type in SGT: Mon–Fri = `wd`, Sat = `sat`, Sun = `sun`. Public holidays are treated as normal days (known gap).
  - Treat a time earlier than 04:00 as after midnight, i.e. belonging to the same service day.
  - From **11 pm**, any row whose service's last bus is within **30 min** gets its sub-line replaced: **"Last bus tonight, 11:42 pm"**, in lane yellow.
  - If the best-way-out bus is the last one, the header sub-line says so: "…, this is the last 33 tonight".
  - After a service's last bus has passed, its row shows "No more buses tonight" (greyed).
- A service that's missing from the data gets no warning (no guessing).

### Night dim (11 pm–1 am SGT)

- The page adds a `night` class. It **swaps CSS colour variables** to a dimmer palette: text about 55 % brightness, plates darker grey, accent colours muted. No CSS `filter` and no full-screen overlay, because both cost compositing work on the Pi. The 1 am–7 am sleep screen is unchanged.
- **PI-SETUP.md:** an optional cron recipe to lower the official display's backlight via `/sys/class/backlight/*/brightness` at 23:00 and restore it at 07:00. Note that the path differs by display version, so check it with `ls /sys/class/backlight`.

### Server changes (summary)

- `vercel.json`: `"regions": ["sin1"]`.
- `fetchTrafficSpeedBands`: try `/v4/TrafficSpeedBands` first.
- `MUST_SHOW_CAMERA_IDS` = {2701, 2702, 4703, 4713}. Fix the React app's checkpoint IDs and labels to match.
- `/api/weather`: add `rainLater`.
- New `/api/lastbus` (Express route, Vercel wrapper, tests, pi-proxy).

## Decisions from review

- **The door Pi loads the board from Vercel** (the owner chose Vercel). `pi-proxy.py` stays a backup:
  - it gets `/api/lastbus` and `rainLater`, both small
  - it does **not** get `/api/driving`
  - on the proxy, Roads and Checkpoints show "Roads and checkpoints need the online server" when `/api/driving` returns 404. *(My call.)*
- **`/api/driving` stays backward-compatible for the React app at `/app`.** Keep `name`, `avgBand` and `status` as they are, and **add** fields:
  - `source: "bands" | "estimate"`
  - `bandShare: { le2: number, le4: number }` (share of that road's segments at band ≤ 2 and ≤ 4)
  - The jam rule lives in the backend (`driving.ts`, with tests). Lite reads `status` + `source`.
  - The React app only gets the camera-ID and label fix. *(My call.)*
- **Matching the timetabled last bus to the live feed:** the live feed always wins, so a late last bus is never hidden. *(My call.)*
  - From 11 pm, a live arrival for a service counts as "the last one tonight" when it is the service's final arrival in the feed and lies within **10 min** of that stop's timetabled last bus (either side). Its row and the header say "last bus tonight, ~11:42 pm".
  - Rows of services whose timetabled last bus is within 30 min but with no matching live bus show "Last bus around 11:42 pm (timetable)".
  - "No more buses tonight" appears **only** when the timetabled last bus is more than 10 min past **and** the feed has no arrival for that service.
- **Pi model is unconfirmed:** test performance for the Zero 2 W worst case. At most 2 images at once, the shuttle dot moved by `transform` every 5 s, no filters. *(My call.)*

## Left to the builder

- Exact pixel sizes, row heights and the tab-row treatment, provided everything fits at 800×480 without scrolling and stays in the existing street-signage system (Barlow, plates, the palette in `:root`).
- Speed-band thresholds (document them in code).
- How to bound BusRoutes concurrency and retries, provided a failure returns a clean 502 and doesn't break the board.
- Test approach for the lite page (the existing Playwright-style checks in the scratchpad are not in the repo; adding a committed test is welcome but optional).

## Verification

- Backend: vitest for `/api/lastbus` (validation, filtering, day types, caching header) and `rainLater` (window, threshold, past-midnight cutoff).
- Lite: render at 800×480 and 390 px wide with captured live data. Check every page fits, auto-return after 60 s, data fetched only while a page is open, last-bus and night-dim states with a faked clock.
- After deploy: Vercel logs show speed bands loading from `/v4/TrafficSpeedBands` (or a clear failure), and functions running in `sin1`.
