# Design system: Bus Buddy board (`frontend/public/lite/index.html`)

## Idea
The board is the road outside. Each service has a lane and its buses drive left towards your
stop as the minutes pass. Your walk is painted on the road as a yellow box junction: a bus
inside the box can't be caught. Everything drawn carries data; nothing is decoration only.

- **Lane position** = minutes away, `(m / 30) ^ 0.72`, so the next few minutes get the most room.
- **Bus shape** = LTA's single, double or bendy. **People in the windows** = crowding (red = nearly full).
- **Dashed outline bus, `~`** = timetable only, no GPS. **Grey bus** = you can't make it.
- **Sky** = time of day and rain now. After 7 pm the pavement goes dark, windows and headlights light up.

## Colour
Pavement (where you stand) is light by day, dark by night. Tarmac (where buses are) is always dark.
| Token | Day | Use |
|---|---|---|
| pave / pave-2 | `#e8edeb` / `#d2dcd8` | instruction column, tabs, bottom bar |
| ink / ink-2 | `#16201c` / `#4c5b55` | text on pavement |
| tar / tar-2 | `#2c3036` / `#23272c` | lanes and the Trains, Roads, Checkpoints, Shuttle pages |
| lane | `#ffc91f` | your walk, and "go". Full slab under 3 min, plate only for 3–5 |
| bus | `#5cbc3d` | buses |
| leaf | `#08713a` | you have time |
| signal | `#ff7466` | jams, packed platforms, disruption |
| bell | `#d8322a` | the stop bell, nothing else |

## Type
Lilita One for numbers, instructions and headings. Rubik 500/700 for the rest, 13px minimum.
Sentence case.

## Trains page
Two lines drawn as on a transit map, holding only stations a bus from these stops reaches.
Crowding is one train that fills up car by car (6 cars East-West, 3 Circle); grey when quiet, so
colour only appears when it matters. The forecast is a sentence, not a chart. A disruption breaks
the track at the affected stations and explains itself under that line's name.

## Motion
Buses glide when their estimate changes and drive in when you tap a stop (not on auto-rotate).
Positions repaint only when they move a pixel, to spare the Pi. All motion respects
`prefers-reduced-motion`. No flashing: the full-screen "Time to go" appears only for a bell someone set.

---

# React app (`/app`)

The earlier street-signage look, still used by `/app` only.

## Direction
Singapore street signage. Wet-asphalt blue-grey base, service numbers on white enamel
plates like the tiles on a bus-stop pole, bus-lane yellow for "go", roadside green for
"you have time". The plate is the one loud thing; everything around it stays quiet.
No wallpapers, no emoji icons, no brand logos.

## Colour
| Token    | Hex       | Use                                  |
|----------|-----------|--------------------------------------|
| asphalt  | `#1b2631` | page                                 |
| kerb     | `#223140` | tab strips, footers, sheets          |
| kerb-hi  | `#2a3b4c` | hover, active mode button            |
| seam     | `#2f4254` | dividers, empty meter pips           |
| plate    | `#f4f6f1` | service-number plates, toasts        |
| chalk    | `#e9eef3` | primary text                         |
| haze     | `#97a7b8` | secondary text, pictograms           |
| dusk     | `#6c7d8e` | can't make it, idle icons            |
| lane     | `#ffc72c` | leave within 5 min, heavy traffic    |
| verge    | `#84dcaa` | you have time, clear roads           |
| signal   | `#ff8a7a` | errors, stale data, full bus, jams   |

In Tailwind these are `bg-asphalt`, `text-lane`, `border-l-verge` and so on (`src/index.css` `@theme`).

## Type
Barlow, self-hosted in `/lite/fonts`.
- Barlow Condensed 700/800 (`font-display`): plates, instructions, times, clock, headings.
- Barlow Semi Condensed 500/700 (`font-sans`): everything else. 15px minimum on the 7" screen.
- Tabular numerals everywhere. Sentence case; no all-caps labels.

## Status language
Rows carry a 6px left bar in the status colour, and the instruction text uses the same colour.
`Leave now` / `Leave in N min` (lane when ≤5, verge otherwise) / `Too close to catch` (dusk).
The target bus is computed client-side from walk time (`features/action-engine/plan.ts`,
mirrored in the Lite script) and rows sort by it, pinned first.

## Pictograms
- Deck: outlined body, filled windows and wheels, `currentColor` (`BusTypeIcon`, Lite sprite).
- Crowd: three pips. 1 verge = seats, 2 lane = standing, 3 signal = full (`.load[data-l]`).
- Expressways: green road-sign shield with the code (`.shield`).
- UI icons: lucide, 18–20px, stroke 2.

## Layout (800×480 first)
App top bar 46px (mark, mode switch, clock) → stop header → one row of stop tabs (kerb,
plate-white underline that fills while auto-rotating) → rows → footer 42px (shuttle line,
freshness, key, refresh). Rows ≈60px so 4–5 services show without scrolling.
Phones: times drop under the instruction; footer wraps.

## Motion
Only the stop-tab fill (auto-rotate countdown), the shuttle marker moving along the line,
a 180ms toast, and the refresh spinner. All respect `prefers-reduced-motion`.
