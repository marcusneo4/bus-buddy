# Door board round 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Roads, Checkpoints and Shuttle-loop pages plus rain-later, last-bus and night-dim to the door board, with the server fixes they need.

**Architecture:** The Express BFF (`backend/`, deployed as Vercel functions via `api/*.ts`) gains `rainLater` on `/api/weather`, a new `/api/lastbus`, and backward-compatible additions to `/api/driving`. The single-file kiosk page `frontend/public/lite/index.html` gains a page system (stop tabs + Roads / Checkpoints / Shuttle) in vanilla JS. `pi-proxy.py` mirrors the small endpoints.

**Tech Stack:** TypeScript + Express 5 + zod + vitest/supertest (backend); vanilla HTML/CSS/JS (lite); Python 3 stdlib (pi-proxy); Playwright for render checks (scratchpad, not committed).

**Spec:** `docs/superpowers/specs/2026-12-10-door-board-round4-design.md`

## Global Constraints

- Lite stays one HTML file, vanilla JS, no framework, no build step, no external requests except same-origin `/api/*` and LTA camera images.
- Every page fits 800×480 without scrolling. Phone (≤600 px) stays usable.
- No CSS `filter`, no blur, no full-screen overlays. At most 2 images loaded at once. Move the shuttle dot with `transform` every 5 s.
- All time logic in SGT (UTC+8, no DST) via the existing `sgt()` helper. Never use the device's local time zone.
- Checkpoint camera IDs: Woodlands **2701** (Causeway) and **2702** (Checkpoint); Tuas **4703** (Second Link) and **4713** (Checkpoint).
- Polling: Roads and Checkpoints every **2 min**, only while open. Auto-return to the bus board after **60 s** without a touch on non-bus pages.
- Rain later: threshold **≥ 60 %**, window = upcoming hours before **1 am SGT**, within the next 12 h.
- Last bus: warnings from **23:00 SGT**, "within **30 min**", match window **±10 min**, times before **04:00** belong to the previous service day.
- Night dim **23:00–01:00 SGT**; the existing sleep screen covers 01:00–07:00.
- `/api/driving` keeps `name`, `avgBand` and `status`; it only adds fields.
- Copy is sentence case, plain, with no em-dash label constructions.

## Review Focus

1. **Speed bands still fail on `/v4`.** Roads must show "estimated" (muted), never a confident "Clear". Test in Task 1 (`source: "estimate"`) and Task 6 render check.
2. **After midnight, Saturday 00:20 SGT is still Friday's service day** (use `wd`, and a `0030` last bus is upcoming). Test in Task 3 (`serviceDay`).
3. **A BusRoutes page failing mid-fetch** must give a 502, not a partial list that silently drops a last bus. Test in Task 3.
4. **Camera missing from the feed, or its signed link expired (image 403)** shows the "isn't available" message, not a broken image. Covered in the Task 7 render check.
5. **A device clock in UTC (the Pi default)**: night dim, last bus and the shuttle use SGT. Covered in the Task 9 render check with a faked UTC clock.

---

### Task 1: Driving data: speed bands path, road codes, jam rule, checkpoint cameras

**Files:**
- Modify: `backend/src/integrations/ltaClient.ts` (`fetchTrafficSpeedBands` path list)
- Modify: `backend/src/domain/driving.ts` (`aggregateExpressways`, `aggregateExpresswaysFromTravelTimes`, `MUST_SHOW_CAMERA_IDS`, `WEST_FOCUS_CAMERA_IDS` unchanged)
- Modify: `frontend/src/features/driving/DrivingPage.tsx` (checkpoint IDs and labels)
- Test: `backend/src/domain/driving.test.ts`

**Interfaces:**
- Produces: `ExpresswaySummary` gains `code: string` (AYE…), `source: "bands" | "estimate"` and `bandShare: { le2: number; le4: number } | null`. `/api/driving` `expressways[]` carries them.
- Produces: `expresswayCode(roadName: string): string | null` (exported). Maps `AYER RAJAH EXPRESSWAY→AYE`, `PAN ISLAND EXPRESSWAY→PIE`, `BUKIT TIMAH EXPRESSWAY→BKE`, `KRANJI EXPRESSWAY→KJE`, `CENTRAL EXPRESSWAY→CTE`, `SELETAR EXPRESSWAY→SLE`, `TAMPINES EXPRESSWAY→TPE`, `EAST COAST PARKWAY→ECP`, `MARINA COASTAL EXPRESSWAY→MCE` and `KALLANG-PAYA LEBAR EXPRESSWAY→KPE`. It is case-insensitive and also accepts the bare code.

- [ ] **Step 1: Write failing tests** in `driving.test.ts`:
  - `expresswayCode("Ayer Rajah Expressway") === "AYE"`, `expresswayCode("PIE") === "PIE"`, `expresswayCode("KENT ROAD") === null`
  - `aggregateExpressways` with 10 AYE segments (RoadCategory `"A"`), 2 of them band 2 and the rest band 8 → `{ code: "AYE", source: "bands", status: "jammed", bandShare: { le2: 0.2, le4: 0.2 } }`
  - 10 segments all band 8 → `status: "clear"`
  - RoadCategory `"1"` is also accepted as expressway (v4 numeric categories)
  - `aggregateExpresswaysFromTravelTimes` results have `source: "estimate"`, `bandShare: null` and `code` set
  - `prioritizeCameras` puts 2701, 2702, 4703 and 4713 first, regardless of distance
- [ ] **Step 2: Run** `cd backend && npx vitest run src/domain/driving.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Jam rule, documented in a comment: jammed if `le2 ≥ 0.15` or average band ≤ 3; slow if `le4 ≥ 0.15` or average band ≤ 5; else clear. Bands come from `SpeedBand` (1–8).
  - Keep the existing speed-based `avgBand`. Group by `expresswayCode(RoadName) ?? RoadName`.
  - Set `MUST_SHOW_CAMERA_IDS = new Set(["2701","2702","4703","4713"])`.
  - In `ltaClient.ts`, prepend `"/v4/TrafficSpeedBands"` to the paths list.
  - In `DrivingPage.tsx`, set `JB_CHECKPOINT_CAMERAS` to the same 4 IDs, and label them "Woodlands Causeway", "Woodlands Checkpoint", "Tuas Second Link" and "Tuas Checkpoint". Remove the 8701 and 9701 entries.
- [ ] **Step 4: Run** `cd backend && npx vitest run src && npx tsc --noEmit -p .` and `cd frontend && npx tsc -b`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(driving): v4 speed bands, road codes, jam rule, real checkpoint camera IDs`

### Task 2: Weather `rainLater`

**Files:**
- Modify: `backend/src/integrations/weatherClient.ts`
- Test: `backend/src/integrations/rainLater.test.ts` (new; imports the real function)

**Interfaces:**
- Produces: `export function computeRainLater(times: string[], probs: (number|null)[], nowMs: number): { fromHourSgt: number; pct: number } | null`. `times` are Open-Meteo local strings `"YYYY-MM-DDTHH:00"` in Asia/Singapore.
- Produces: `WeatherData` gains `rainLater: { fromHourSgt: number; pct: number } | null`.

- [ ] **Step 1: Write failing tests:**
  - Now 14:10 SGT, probabilities 30 % at 15:00–17:00 and 70 % at 18:00 → `{ fromHourSgt: 18, pct: 70 }`
  - The current hour (14:00 at 80 %) is ignored
  - All < 60 % → `null`
  - Now 23:30 with 90 % at 01:00 → `null` (beyond the 1 am cutoff); 90 % at 00:00 → `{ fromHourSgt: 0, pct: 90 }`
  - Null probabilities are skipped
- [ ] **Step 2: Run** `npx vitest run src/integrations/rainLater.test.ts`. Expected: FAIL (no export).
- [ ] **Step 3: Implement** `computeRainLater`, and in `fetchWeather` request `hourly: "precipitation_probability"` with `forecast_hours: "13"`. Keep `rainProbabilityPct` taken from the current hour (index 0) as now.
- [ ] **Step 4: Run** `npx vitest run src`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(weather): add rainLater for the next hours before 1 am`

### Task 3: Last bus endpoint

**Files:**
- Create: `backend/src/domain/lastBus.ts`
- Create: `api/lastbus.ts` (copy of `api/board.ts`)
- Modify: `backend/src/integrations/ltaClient.ts` (add `fetchBusRoutes`)
- Modify: `backend/src/routes/dashboard.ts` (add `GET /lastbus`)
- Test: `backend/src/domain/lastBus.test.ts`, `backend/src/routes/dashboard.test.ts`

**Interfaces:**
- Produces: `export interface LtaBusRoute { ServiceNo: string; BusStopCode: string; WD_LastBus: string; SAT_LastBus: string; SUN_LastBus: string }`
- Produces: `export async function fetchBusRoutes(): Promise<LtaBusRoute[]>`. Pages `/BusRoutes` 500 at a time with up to 8 concurrent requests until a short page arrives. **Any page error rejects the whole call.**
- Produces: `export function lastBusByStop(rows: LtaBusRoute[], stops: string[]): Record<string, Record<string, { wd: string|null; sat: string|null; sun: string|null }>>`. Times are `"HHmm"`; empty or `"-"` becomes null. If a service appears twice at a stop (loop services), keep the later time using a service-day ordering where < 0400 counts as after midnight.
- Produces: `export function serviceDay(nowMs: number): "wd" | "sat" | "sun"`. SGT; before 04:00 counts as the previous calendar day.
- Produces: `GET /api/lastbus?stops=16131,16009` → `200 { stops: {...} }` with header `Cache-Control: public, s-maxage=86400, stale-while-revalidate=86400`; `400` for a bad or missing list (1–8 five-digit codes); `502 { error: "Last bus data temporarily unavailable" }` on fetch failure. The in-memory cache key is `lastbus:routes`, with a TTL of 24 h.

- [ ] **Step 1: Write failing tests:**
  - `lastBusByStop` filters to the requested stops, maps `"-"` to null, and keeps `"0030"` over `"2330"` for a duplicate service
  - `serviceDay`: Fri 23:00 SGT → `wd`; Sat 00:20 SGT → `wd`; Sat 04:01 → `sat`; Sun 12:00 → `sun`; Mon 02:00 → `sun`
  - Route: 400 without `stops`; 200 with the cache header and the filtered shape (mock `fetchBusRoutes`); 502 when `fetchBusRoutes` rejects
- [ ] **Step 2: Run** `npx vitest run src`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the three functions and the route. Add `fetchBusRoutes` to the `vi.mock` list in `dashboard.test.ts`.
- [ ] **Step 4: Run** `npx vitest run src && npx tsc --noEmit -p .`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add /api/lastbus from LTA BusRoutes, cached daily`

### Task 4: Vercel region and pi-proxy parity

**Files:**
- Modify: `vercel.json` (add `"regions": ["sin1"]`)
- Modify: `pi-proxy.py` (`/api/lastbus`, `rainLater` in weather, `/api/driving` → 404 stays)

**Interfaces:**
- Consumes: the response shapes from Tasks 2–3 (same JSON).

- [ ] **Step 1: Implement.**
  - In the proxy, weather requests `forecast_hours=13` and computes `rainLater` with the same rule as Task 2.
  - Add `/api/lastbus`: page `/BusRoutes` sequentially, cache 24 h in memory, and apply the same filtering and duplicate rule.
- [ ] **Step 2: Verify** against the scratchpad fake upstream (add `/lta/BusRoutes` and an hourly `time` array). `curl /api/lastbus?stops=16131` returns filtered times, and `curl /api/weather` includes `rainLater`.
- [ ] **Step 3: Commit** `feat: Singapore region; pi-proxy lastbus and rainLater`

### Task 5: Lite page system (tabs, auto-return, per-page polling)

**Files:**
- Modify: `frontend/public/lite/index.html`

**Interfaces:**
- Produces: `state.page: "bus" | "roads" | "checkpoints" | "shuttle"`. `CONFIG.pages = [{ id: "roads", label: "Roads" }, { id: "checkpoints", label: "Checkpoints" }, { id: "shuttle", label: "Shuttle" }]`.
- Produces: `showPage(id, byUser)`. It toggles `<section data-page>` containers (`#list` remains the bus page), starts and stops the page poller, and resets the idle timer.
- Produces: a page module contract, `PAGES[id] = { enter(): void, leave(): void, tick(now): void }`. Tasks 6–8 fill in roads, checkpoints and shuttle.
- Produces: `getDriving(): Promise<object>`. A shared 2-min memo of `/api/driving` used by Roads and Checkpoints, so switching between them doesn't refetch.

- [ ] **Step 1: Implement.**
  - The tab row holds the 4 stop tabs plus the 3 page tabs after a 1 px divider; page tabs use `flex: 0 0 auto` with padding.
  - Selecting a stop tab sets `page = "bus"`. Auto-rotate runs only when `page === "bus"`.
  - Any `pointerdown` resets `state.idleAt`. On a non-bus page, 60 s idle calls `showPage("bus")` and resumes rotation.
  - The best-way-out header stays on every page.
- [ ] **Step 2: Verify** with a Playwright scratch script at 800×480 and a faked clock:
  - Tapping Roads shows its section and hides `#list`
  - After 61 s with no input the bus page returns
  - `/api/driving` is requested only after opening Roads or Checkpoints
- [ ] **Step 3: Commit** `feat(lite): page tabs with auto-return to the bus board`

### Task 6: Lite Roads page

**Files:**
- Modify: `frontend/public/lite/index.html`

**Interfaces:**
- Consumes: `getDriving()`, `expressways[].{code,status,source}`, `travelTimes[].{name,direction,farEndPoint,totalMinutes}`, `incidents[].{Type,Message}`.

- [ ] **Step 1: Implement.**
  - One row per road in this order: AYE, PIE, BKE, KJE, CTE, SLE, TPE, ECP, MCE, KPE. Include a road only if it has travel times or a status.
  - Each row: an enamel plate badge with the code, a status word in its palette colour (append ", estimated" in muted text when `source === "estimate"`), both directions as "{Far end in title case} {n} min", and an incident chip counting incidents whose `Message` matches `/ on (CODE)\b/`, grouped by type ("1 breakdown", "2 roadworks", "1 accident").
  - The bottom line is the newest incident on AYE, PIE, BKE, KJE or MCE, as "{time} {Message without the (dd/mm)HH:MM prefix}", or "No incidents on western expressways."
  - Errors use the `ERR` copy pattern.
- [ ] **Step 2: Verify** with the captured live `/api/driving`: 8 rows fit at 800×480 with no scroll, AYE shows "1 breakdown" and "Clear, estimated", and the bottom line names the Yuan Ching Rd breakdown. With `source: "bands"` and `status: "jammed"`, the status reads "Jammed" in signal red.
- [ ] **Step 3: Commit** `feat(lite): Roads page`

### Task 7: Lite Checkpoints page

**Files:**
- Modify: `frontend/public/lite/index.html`

**Interfaces:**
- Consumes: `getDriving()` `.cameras[].{CameraID,ImageLink}` and `.travelTimes`.
- Produces: `photoTimeSgt(url: string): string | null`. Parses `_YYYYMMDDHHMMSS_` (UTC) from the filename to e.g. "9:45 pm".

- [ ] **Step 1: Implement.**
  - Two columns, Woodlands | Tuas. Each holds one `<img>` (`object-fit: contain`, `referrerpolicy="no-referrer"`, https only) and two toggle buttons: "Causeway" / "Checkpoint" for Woodlands, "Second Link" / "Checkpoint" for Tuas. Defaults are 2701 and 4703.
  - Under each: "Photo from {time}" and the travel time. Tuas uses AYE → "TUAS CHECKPOINT". Woodlands uses BKE → "WOODLANDS CENTRE", labelled "BKE to Woodlands Centre".
  - A missing camera, or `img.onerror`, shows "{Name} camera isn't available from LTA right now."
  - Only the 2 visible images are in the DOM.
- [ ] **Step 2: Verify** with captured data (route image requests to a local JPEG) that both photos and their times render. Remove 2701 from the data and check the message appears. Make the image request return 403 and check the message appears.
- [ ] **Step 3: Commit** `feat(lite): Checkpoints page with Woodlands and Tuas cameras`

### Task 8: Lite Shuttle loop page

**Files:**
- Modify: `frontend/public/lite/index.html`

**Interfaces:**
- Consumes: `CONFIG.shuttle` (`firstDep 360`, `lastDep 1170`, `everyMin 30`, `loopMin 20`) and `sgt()`.
- Produces: `shuttleState(now): { phase: "before"|"boarding"|"moving"|"done", minuteInLoop: number|null, nextDeps: string[], label: string }`.

- [ ] **Step 1: Implement.**
  - An SVG circle on the left. Varsity Park sits at the top. Place West Coast Market, Clementi Mall and West Coast Plaza at `angle = minute / 20 × 360°` (4, 9 and 15 min), labelled outside the ring.
  - One `<g id="shuttleBus">` is rotated by `minuteInLoop / 20 × 360` every 5 s. While boarding or out of hours it sits at 0.
  - The right side shows the big label ("Leaves Varsity Park in 12 min", "On the way to Clementi Mall", "At West Coast Plaza"), the next 3 departures and "Last run 7:30 pm". Before 6 am or after the last loop: "First run 6:00 am".
- [ ] **Step 2: Verify** screenshots at SGT 06:12 (moving, between Varsity Park and West Coast Market), 06:25 (boarding), 05:30 (before) and 20:30 (done). Check it fits at 800×480 and on a phone.
- [ ] **Step 3: Commit** `feat(lite): Shuttle page with circular loop`

### Task 9: Lite rain later, last bus, night dim + Pi docs

**Files:**
- Modify: `frontend/public/lite/index.html`
- Modify: `PI-SETUP.md` (backlight cron)
- Modify: `PLAN-lightweight-html.md` (round 4 summary)

**Interfaces:**
- Consumes: `/api/weather` `.rainLater` and `/api/lastbus?stops=…` (shape from Task 3).
- Produces: `lastBusFor(stopCode, serviceNo, now): number | null`, the ms timestamp of tonight's last bus (resolving < 0400 to after midnight of the service day), and `isNightDim(now): boolean` (23:00–00:59 SGT).

- [ ] **Step 1: Implement.**
  - **Weather line:** if not wet and `rainLater` is set, show "Rain likely from {6 pm}" in lane yellow with the rain icon.
  - **Last bus data:** fetch once at start and every 24 h, and ignore failures.
  - **Last bus from 23:00:**
    - A row's targeted arrival is "the last" when it is that service's final arrival in the feed and within ±10 min of `lastBusFor`. The sub-line becomes "Last bus tonight, ~{time}".
    - Else, if `lastBusFor` is within 30 min: "Last bus around {time} (timetable)".
    - "No more buses tonight" only when `lastBusFor` is more than 10 min past and the service has no arrivals.
    - The header appends ", this is the last {no} tonight" when its bus is the matched last.
  - **Night dim:** `body.night` swaps `:root` colour variables to a dimmer set (text about 55 %, plates `#9aa3a6`, accents darkened), with no filter or overlay. Toggle it in `tick()`.
  - **PI-SETUP:** add a cron recipe: `ls /sys/class/backlight` to find the device, then `0 23 * * * echo 40 > /sys/class/backlight/<dev>/brightness` and `0 7 * * * echo 255 > …`, run as root. Note the range differs by display.
- [ ] **Step 2: Verify** with a faked UTC clock (the Pi default) at SGT 23:20 and data where service 33's final arrival is 23:42 and the timetabled last bus is 23:40: the row says "Last bus tonight" and `body.night` is set. At SGT 00:30 Saturday with a last bus of `0030`, Friday's `wd` is used. With `rainLater: {fromHourSgt: 18, pct: 70}` at 14:00, the weather line says "Rain likely from 6 pm".
- [ ] **Step 3: Run the full suite and build:** `npm run build` at the repo root, then `cd backend && npx vitest run src` and `cd frontend && npx vitest run`. Expected: all PASS.
- [ ] **Step 4: Commit** `feat(lite): rain later, last bus warnings, night dim; Pi backlight docs`
