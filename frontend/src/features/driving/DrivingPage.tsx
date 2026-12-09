import { useState } from "react";
import { Ban, Camera, CarFront, Construction, Gauge, RotateCw, TriangleAlert } from "lucide-react";
import { useDrivingData } from "./useDrivingData";
import { formatClock } from "../../lib/time";
import type {
  TrafficIncident,
  TrafficCamera,
  ExpresswayStatus,
  TravelTimeRoute,
} from "../../lib/apiClient";

// ── Camera ID → readable location label ──────────────────────────────────────

const CAMERA_LABELS: Record<string, string> = {
  // CTE – Central Expressway
  "1001": "CTE – Braddell Flyover",
  "1002": "CTE – Braddell Rd",
  "1003": "CTE – Ang Mo Kio Ave 1",
  "1004": "CTE – Ang Mo Kio Ave 5",
  "1005": "CTE – Yio Chu Kang",
  "1006": "CTE – Lentor Ave",
  // AYE – Ayer Rajah Expressway (inc. West Coast area)
  "1501": "AYE – Tuas",
  "1502": "AYE – Jurong / Jln Bahar",
  "1503": "AYE – Clementi / West Coast",
  "1504": "AYE – Kent Ridge / NUS",
  "1505": "AYE – Keppel / HarbourFront",
  "1506": "AYE – Alexandra",
  "1507": "AYE – West Coast Dr",
  "1508": "AYE – West Coast Park",
  // BKE – Bukit Timah Expressway
  "1601": "BKE – KJE Jct",
  "1602": "BKE – Chantek",
  "1603": "BKE – Dairy Farm",
  "1604": "BKE – Mandai",
  "1605": "BKE – Woodlands Ave 2",
  "1606": "BKE – Woodlands Checkpoint",
  // ECP – East Coast Parkway
  "1701": "ECP – Changi Airport",
  "1702": "ECP – Tampines",
  "1703": "ECP – Bedok",
  "1704": "ECP – Tanjong Katong",
  "1705": "ECP – Benjamin Sheares",
  "1706": "ECP – Marine Parade",
  "1707": "ECP – Mountbatten",
  "1709": "ECP – KPE Jct",
  "1711": "ECP – Laguna / Bay East",
  "1712": "ECP – Marina South",
  // PIE – Pan Island Expressway
  "2701": "PIE – Changi",
  "2702": "PIE – Tampines",
  "2703": "PIE – Bedok N",
  "2704": "PIE – Eunos",
  "2705": "PIE – Paya Lebar",
  "2706": "PIE – Toa Payoh",
  "2707": "PIE – MacPherson",
  "2708": "PIE – Thomson",
  "2709": "PIE – Bukit Timah",
  "2710": "PIE – Buona Vista",
  "2711": "PIE – Clementi",
  "2712": "PIE – Tuas",
  // TPE – Tampines Expressway
  "3702": "TPE – Changi",
  "3705": "TPE – Tampines",
  "3793": "TPE – KPE Jct",
  "3795": "TPE – SLE Jct",
  // KJE – Kranji Expressway
  "4701": "KJE – Kranji Expy",
  "4702": "KJE – BKE Jct",
  "4703": "KJE – Bukit Batok",
  "4704": "KJE – Bukit Gombak",
  "4705": "KJE – Chinese Garden",
  "4706": "KJE – Pandan",
  "4707": "KJE – AYE Jct",
  // SLE – Seletar Expressway
  "5794": "SLE – Lentor",
  "5795": "SLE – Woodlands",
  "5797": "SLE – Mandai",
  "5798": "SLE – KJE Jct",
  "5799": "SLE – Upper Thomson",
  // MCE – Marina Coastal Expressway
  "6701": "MCE – Marina Bay",
  "6703": "MCE – Marina Bay South",
  "6704": "MCE – ECP Jct",
  "6705": "MCE – Keppel / HarbourFront",
  "6706": "MCE – Telok Blangah",
  "6710": "MCE – Keppel Rd / Container Port",
  "6711": "MCE – Labrador",
  "6712": "MCE – Tanjong Pagar",
  "6716": "MCE – Sentosa Gateway",
  // KPE – Kallang–Paya Lebar Expressway
  "7791": "KPE – Tampines Expy",
  "7793": "KPE – Geylang",
  "7794": "KPE – Nicoll Hwy",
  "7795": "KPE – Kallang",
  "7796": "KPE – Queensborough",
  "7797": "KPE – Upper Boon Keng",
  "7798": "KPE – Tampines Ave 10",
  // Checkpoints
  "8701": "Woodlands Checkpoint",
  "8702": "SLE – Yishun / Sembawang",
  "9701": "Tuas Checkpoint",
  "9702": "Tuas – Second Link (W)",
  "9703": "Tuas – Benoi Rd",
  "9704": "Tuas – Tuas Ave 2",
  "9705": "Tuas – Jln Ahmad Ibrahim",
  "9706": "Tuas – Jurong Industrial",
};

const JB_CHECKPOINT_CAMERAS = new Set(["8701", "9701"]);
const WEST_COAST_FOCUS_CAMERAS = new Set([
  "1501",
  "1502",
  "1503",
  "1504",
  "1505",
  "1506",
  "1507",
  "1508",
  "6705",
  "6706",
  "6710",
  "6711",
  "6712",
  "6716",
]);

function cameraLabel(id: string): string {
  return CAMERA_LABELS[id] ?? `Camera #${id}`;
}

function isSafeCameraImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

type Region = "west" | "north" | "south" | "east";
// Display and grouping order for regions in heatmap/routes
const REGION_ORDER: Region[] = ["west", "south", "east", "north"];
const REGION_LABEL: Record<Region, string> = {
  west: "West",
  north: "North",
  south: "South",
  east: "East",
};

function expresswayCode(name: string): string | null {
  const n = name.toUpperCase();
  if (n.includes("AYER RAJAH") || n.includes("AYE")) return "AYE";
  if (n.includes("BUKIT TIMAH") || n.includes("BKE")) return "BKE";
  if (n.includes("CENTRAL EXPRESSWAY") || n.includes("CTE")) return "CTE";
  if (n.includes("EAST COAST") || n.includes("ECP")) return "ECP";
  if (n.includes("KALLANG PAYA LEBAR") || n.includes("KALLANG-PAYA LEBAR") || n.includes("KPE"))
    return "KPE";
  if (n.includes("KRANJI EXPRESSWAY") || n.includes("KJE")) return "KJE";
  if (n.includes("PAN ISLAND") || n.includes("PIE")) return "PIE";
  if (n.includes("SELETAR EXPRESSWAY") || n.includes("SLE")) return "SLE";
  if (n.includes("TAMPINES EXPRESSWAY") || n.includes("TPE")) return "TPE";
  if (n.includes("MARINA COAST") || n.includes("MARINA COASTAL") || n.includes("MCE"))
    return "MCE";
  return null;
}

function regionFromCoords(lat: number, lon: number): Region {
  if (lon <= 103.78) return "west";
  if (lon >= 103.9) return "east";
  if (lat >= 1.37) return "north";
  return "south";
}

function roadRegion(name: string): Region {
  const n = name.toUpperCase();
  const code = expresswayCode(name);

  // Primary: classify expressways by code
  if (code === "AYE" || code === "KJE" || code === "PIE" || code === "MCE") return "west";
  if (code === "BKE" || code === "SLE" || code === "CTE") return "north";
  if (code === "ECP" || code === "KPE" || code === "TPE") return "east";

  // Treat anything around NUS / West Coast / HarbourFront cluster as "west"
  if (
    n.includes("AYE") ||
    n.includes("KJE") ||
    n.includes("PIE") ||
    n.includes("BUONA VISTA") ||
    n.includes("WEST COAST") ||
    n.includes("CLEMENTI") ||
    n.includes("QUEENSWAY") ||
    n.includes("HARBOURFRONT") ||
    n.includes("HARBOUR FRONT") ||
    n.includes("PASIR PANJANG") ||
    n.includes("NUS") ||
    n.includes("ALEXANDRA") ||
    n.includes("LABRADOR")
  ) {
    return "west";
  }
  if (n.includes("BKE") || n.includes("SLE")) return "north";
  if (n.includes("ECP") || n.includes("TPE") || n.includes("KPE")) return "east";
  return "south";
}

function regionSort(a: Region, b: Region) {
  return REGION_ORDER.indexOf(a) - REGION_ORDER.indexOf(b);
}

// Typical free-flow travel time reference per expressway (minutes end-to-end)
const TYPICAL_CLEAR_MINS: Record<string, number> = {
  AYE: 28,
  BKE: 12,
  CTE: 18,
  ECP: 22,
  KJE: 10,
  PIE: 48,
  SLE: 14,
  TPE: 22,
  "KALLANG-PAYA LEBAR": 22,
  "MARINA COASTAL": 8,
};

function routeStatus(
  r: TravelTimeRoute,
  speedStatus?: "jammed" | "slow" | "clear"
): "jammed" | "slow" | "clear" {
  if (speedStatus === "jammed") return "jammed";
  if (speedStatus === "slow") return "slow";
  const typical =
    TYPICAL_CLEAR_MINS[r.name] ?? TYPICAL_CLEAR_MINS[r.name.toUpperCase()] ?? null;
  if (typical != null) {
    const ratio = r.totalMinutes / typical;
    const delayMins = r.totalMinutes - typical;
    // HEAVY only if meaningfully slower AND at least +5 min delay
    if (ratio > 1.7 && delayMins >= 10) return "jammed";
    if (ratio > 1.25 && delayMins >= 5) return "slow";
  }
  return "clear";
}

// ── Display helpers ───────────────────────────────────────────────────────────

type Tone = "jammed" | "slow" | "clear";

const TONE = {
  jammed: { word: "Jammed", text: "text-signal", bar: "border-l-signal", fill: "bg-signal" },
  slow: { word: "Heavy", text: "text-lane", bar: "border-l-lane", fill: "bg-lane" },
  clear: { word: "Clear", text: "text-verge", bar: "border-l-verge", fill: "bg-verge" },
} as const;

const EXPRESSWAY_NAMES: Record<string, string> = {
  AYE: "Ayer Rajah Expressway",
  BKE: "Bukit Timah Expressway",
  CTE: "Central Expressway",
  ECP: "East Coast Parkway",
  KJE: "Kranji Expressway",
  KPE: "Kallang–Paya Lebar Expressway",
  MCE: "Marina Coastal Expressway",
  PIE: "Pan Island Expressway",
  SLE: "Seletar Expressway",
  TPE: "Tampines Expressway",
};

const TRAVEL_CODE: Record<string, string> = { "KALLANG-PAYA LEBAR": "KPE", "MARINA COASTAL": "MCE" };

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(Mce|Aye|Pie|Cte|Sle|Bke|Kje|Kpe|Tpe|Ecp)\b/g, (c) => c.toUpperCase());
}

function incidentKind(type: string): { Icon: typeof TriangleAlert; label: string } {
  const t = type.toLowerCase();
  if (t.includes("accident")) return { Icon: TriangleAlert, label: "Accident" };
  if (t.includes("breakdown")) return { Icon: CarFront, label: "Breakdown" };
  if (t.includes("roadwork") || t.includes("road work")) return { Icon: Construction, label: "Roadworks" };
  if (t.includes("obstruction")) return { Icon: Ban, label: "Obstruction" };
  if (t.includes("heavy")) return { Icon: Gauge, label: "Heavy traffic" };
  return { Icon: TriangleAlert, label: titleCase(type) };
}

/** LTA prefixes messages with "(10/12)8:12 ". Split it out so the text reads cleanly. */
function splitMessage(msg: string): { time: string | null; text: string } {
  const m = msg.match(/^\((\d{1,2}\/\d{1,2})\)(\d{1,2}:\d{2})\s*(.*)$/s);
  return m ? { time: m[2], text: m[3] } : { time: null, text: msg };
}

function checkedAt(d: Date | null): string {
  return d ? formatClock(d.getTime()) : "";
}

function Note({ tone = "seam", title, body }: { tone?: "seam" | "verge" | "signal"; title: string; body: React.ReactNode }) {
  const bar = tone === "verge" ? "border-verge" : tone === "signal" ? "border-signal" : "border-seam";
  return (
    <div className={`mt-[18px] max-w-[36em] border-l-[6px] ${bar} py-8 pl-6 pr-7`}>
      <p className="mb-2 font-display text-[28px] font-bold leading-[1.1]">{title}</p>
      <div className="text-[17px] text-haze">{body}</div>
    </div>
  );
}

function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading traffic">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-seam px-[18px] py-3" style={{ opacity: 1 - i * 0.15 }}>
          <div className="skeleton h-8 w-14" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-48" />
            <div className="skeleton h-3 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Expressways: speed bands and travel times, one row per road ──────────────

interface RoadRow {
  code: string;
  name: string;
  status: Tone;
  band: number | null;
  routes: TravelTimeRoute[];
  region: Region;
}

function buildRoads(expressways: ExpresswayStatus[], travelTimes: TravelTimeRoute[]): RoadRow[] {
  const rows = new Map<string, RoadRow>();
  for (const e of expressways) {
    const code = expresswayCode(e.name) ?? e.name;
    rows.set(code, {
      code,
      name: EXPRESSWAY_NAMES[code] ?? titleCase(e.name),
      status: e.status,
      band: e.avgBand,
      routes: [],
      region: roadRegion(e.name),
    });
  }
  for (const r of travelTimes) {
    const code = TRAVEL_CODE[r.name.toUpperCase()] ?? expresswayCode(r.name) ?? r.name;
    let row = rows.get(code);
    if (!row) {
      row = { code, name: EXPRESSWAY_NAMES[code] ?? titleCase(r.name), status: "clear", band: null, routes: [], region: roadRegion(code) };
      rows.set(code, row);
    }
    row.routes.push(r);
  }
  // Travel times can raise a road's status when there is no speed-band reading.
  for (const row of rows.values()) {
    if (row.band !== null) continue;
    for (const r of row.routes) {
      const st = routeStatus(r);
      if (st === "jammed" || (st === "slow" && row.status === "clear")) row.status = st;
    }
  }
  const severity = { jammed: 0, slow: 1, clear: 2 };
  return [...rows.values()].sort(
    (a, b) => regionSort(a.region, b.region) || severity[a.status] - severity[b.status] || a.code.localeCompare(b.code)
  );
}

function ExpresswaysView({ expressways, travelTimes }: { expressways: ExpresswayStatus[]; travelTimes: TravelTimeRoute[] }) {
  const roads = buildRoads(expressways, travelTimes);
  if (roads.length === 0) {
    return (
      <Note
        title="No expressway data"
        body={
          <>
            Turn on <b className="text-chalk">Traffic Speed Bands</b> and <b className="text-chalk">Est Travel Times</b> for
            your key at datamall.lta.gov.sg, then refresh.
          </>
        }
      />
    );
  }
  const count = { jammed: 0, slow: 0, clear: 0 };
  roads.forEach((r) => count[r.status]++);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-seam px-3 py-2 sm:px-[18px]">
        <p className="text-[15px] text-haze">
          {(["jammed", "slow", "clear"] as const)
            .filter((t) => count[t] > 0)
            .map((t, i) => (
              <span key={t}>
                {i > 0 && ", "}
                <b className={`font-bold ${TONE[t].text}`}>
                  {count[t]} {TONE[t].word.toLowerCase()}
                </b>
              </span>
            ))}
          <span> across {roads.length} expressways</span>
        </p>
        <div className="flex h-1.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-seam" aria-hidden>
          {(["jammed", "slow", "clear"] as const).map((t) => (
            <span key={t} className={TONE[t].fill} style={{ width: `${(count[t] / roads.length) * 100}%` }} />
          ))}
        </div>
      </div>

      {roads.map((r) => {
        const tone = TONE[r.status];
        const routes = [...r.routes].sort((a, b) => a.direction - b.direction);
        return (
          <div
            key={r.code}
            className={`grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-l-[6px] border-b-seam py-2 pl-3 pr-3 sm:gap-x-4 sm:pl-[14px] sm:pr-[18px] ${tone.bar}`}
          >
            <span className="shield h-[34px] w-[52px] text-[20px]">{r.code}</span>
            <div className="min-w-0">
              <p className="truncate text-[17px] font-bold leading-tight">{r.name}</p>
              <p className="text-[15px] leading-snug text-haze sm:truncate">
                {routes.length === 0
                  ? r.band !== null
                    ? `Average speed band ${r.band.toFixed(1)} of 8`
                    : ""
                  : routes.map((rt, i) => (
                      <span key={i} className="whitespace-nowrap">
                        {i > 0 && <span className="px-1.5 text-seam">|</span>}
                        to {titleCase(rt.farEndPoint)} <b className="font-bold text-chalk">{rt.totalMinutes} min</b>
                      </span>
                    ))}
              </p>
            </div>
            <p className={`font-display text-[24px] font-bold leading-none ${tone.text}`}>{tone.word}</p>
          </div>
        );
      })}
    </div>
  );
}

// ── Cameras ───────────────────────────────────────────────────────────────────

function sortCameras(cameras: TrafficCamera[]): TrafficCamera[] {
  return [...cameras].sort((a, b) => {
    const aJb = JB_CHECKPOINT_CAMERAS.has(a.CameraID) ? 0 : 1;
    const bJb = JB_CHECKPOINT_CAMERAS.has(b.CameraID) ? 0 : 1;
    if (aJb !== bJb) return aJb - bJb;
    const aWest = WEST_COAST_FOCUS_CAMERAS.has(a.CameraID) ? 0 : 1;
    const bWest = WEST_COAST_FOCUS_CAMERAS.has(b.CameraID) ? 0 : 1;
    if (aWest !== bWest) return aWest - bWest;
    return (
      regionSort(regionFromCoords(a.Latitude, a.Longitude), regionFromCoords(b.Latitude, b.Longitude)) ||
      a.distanceKm - b.distanceKm
    );
  });
}

function CamerasView({ cameras }: { cameras: TrafficCamera[] }) {
  const sorted = sortCameras(cameras);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const cam = sorted.find((c) => c.CameraID === selectedId) ?? sorted[0];

  if (!cam) {
    return <Note title="No camera pictures" body="The Traffic Images feed returned nothing. It may not be enabled for your LTA key." />;
  }

  const safe = isSafeCameraImageUrl(cam.ImageLink);
  const broken = !safe || failed === cam.CameraID;

  return (
    <div className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] sm:gap-4 sm:px-[18px]">
      <figure className="min-w-0">
        <div className="relative aspect-video overflow-hidden rounded-md bg-kerb ring-1 ring-seam">
          {broken ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
              <Camera size={28} className="text-dusk" aria-hidden />
              <p className="font-bold">{safe ? "Picture expired" : "Picture blocked"}</p>
              <p className="text-[14px] text-haze">
                {safe ? "LTA camera links expire after a few minutes. Refresh for a new one." : "This camera sent an insecure link."}
              </p>
            </div>
          ) : (
            <img
              key={cam.ImageLink}
              src={cam.ImageLink}
              alt={`Traffic camera: ${cameraLabel(cam.CameraID)}`}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
              onError={() => setFailed(cam.CameraID)}
            />
          )}
        </div>
        <figcaption className="mt-1.5 flex items-baseline justify-between gap-3">
          <span className="truncate text-[17px] font-bold">{cameraLabel(cam.CameraID)}</span>
          <span className="shrink-0 text-[14px] text-haze">
            {cam.distanceKm} km away
          </span>
        </figcaption>
      </figure>

      <ul className="min-w-0 sm:max-h-[calc(100vh-200px)] sm:overflow-y-auto" aria-label="Cameras">
        {sorted.map((c) => {
          const on = c.CameraID === cam.CameraID;
          const tag = JB_CHECKPOINT_CAMERAS.has(c.CameraID) ? "Checkpoint" : REGION_LABEL[regionFromCoords(c.Latitude, c.Longitude)];
          return (
            <li key={c.CameraID}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setSelectedId(c.CameraID)}
                className={`flex min-h-[44px] w-full items-center justify-between gap-3 border-b border-l-[4px] border-b-seam px-3 text-left transition-colors ${
                  on ? "border-l-plate bg-kerb text-chalk" : "border-l-transparent text-haze hover:text-chalk"
                }`}
              >
                <span className="truncate text-[15px] font-bold">{cameraLabel(c.CameraID)}</span>
                <span className="shrink-0 text-[14px]">
                  {tag}, {c.distanceKm} km
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── Alerts ────────────────────────────────────────────────────────────────────

function AlertsView({ incidents }: { incidents: TrafficIncident[] }) {
  if (incidents.length === 0) {
    return <Note tone="verge" title="No incidents reported" body="LTA lists no accidents, breakdowns or roadworks on the expressways right now." />;
  }
  const sorted = [...incidents].sort(
    (a, b) => regionSort(regionFromCoords(a.Latitude, a.Longitude), regionFromCoords(b.Latitude, b.Longitude))
  );
  return (
    <ul>
      {sorted.map((inc, i) => {
        const { Icon, label } = incidentKind(inc.Type);
        const { time, text } = splitMessage(inc.Message);
        const region = REGION_LABEL[regionFromCoords(inc.Latitude, inc.Longitude)];
        return (
          <li
            key={i}
            className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 border-b border-l-[6px] border-b-seam border-l-signal py-2.5 pl-3 pr-3 sm:pl-[14px] sm:pr-[18px]"
          >
            <Icon size={24} className="mt-0.5 text-signal" aria-hidden />
            <div className="min-w-0">
              <p className="flex items-baseline gap-2">
                <span className="font-display text-[24px] font-bold leading-none">{label}</span>
                <span className="text-[14px] text-haze">
                  {region}
                  {time ? `, reported ${time}` : ""}
                </span>
              </p>
              <p className="mt-0.5 text-[15px] leading-snug text-chalk/90">{text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type DrivingTab = "roads" | "camera" | "alerts";

export function DrivingPage() {
  const [tab, setTab] = useState<DrivingTab>("roads");
  const { data, loading, error, lastUpdated, isStale, refresh } = useDrivingData();
  const incidentCount = data?.incidents.length ?? 0;

  const TABS: { id: DrivingTab; label: string }[] = [
    { id: "roads", label: "Expressways" },
    { id: "camera", label: "Cameras" },
    { id: "alerts", label: incidentCount ? `Alerts (${incidentCount})` : "Alerts" },
  ];

  return (
    <div className="flex h-full flex-col">
      <nav className="flex shrink-0 bg-kerb px-2" role="tablist" aria-label="Road views">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`tab px-1 text-[15px] sm:text-[16px] ${t.id === "alerts" && incidentCount ? "!text-signal" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-live="polite">
        {error && !data ? (
          <Note tone="signal" title="Can't get traffic" body={`${error} Tap refresh to try again.`} />
        ) : loading && !data ? (
          <SkeletonRows rows={tab === "camera" ? 3 : 6} />
        ) : tab === "roads" ? (
          <ExpresswaysView expressways={data?.expressways ?? []} travelTimes={data?.travelTimes ?? []} />
        ) : tab === "camera" ? (
          <CamerasView cameras={data?.cameras ?? []} />
        ) : (
          <AlertsView incidents={data?.incidents ?? []} />
        )}
      </main>

      <footer className="flex min-h-[42px] shrink-0 items-center justify-between gap-3 bg-kerb py-0.5 pl-3 pr-1 text-[15px] text-haze sm:pl-[18px]">
        <p className="truncate">Live from LTA DataMall</p>
        <div className="flex shrink-0 items-center">
          <span className={isStale || (error && data) ? "mr-1 font-bold text-signal" : "mr-1"}>
            {lastUpdated
              ? isStale || (error && data)
                ? `May be out of date, last checked ${checkedAt(lastUpdated)}`
                : `Checked ${checkedAt(lastUpdated)}`
              : ""}
          </span>
          <button type="button" className="icon-btn" onClick={() => void refresh()} disabled={loading} aria-label="Refresh traffic">
            <RotateCw size={20} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </footer>
    </div>
  );
}
