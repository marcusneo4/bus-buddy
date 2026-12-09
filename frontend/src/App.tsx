import { Suspense, lazy, useState } from "react";
import { BusFront, CarFront, Route } from "lucide-react";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { useNow } from "./hooks/useNow";
import { formatClock } from "./lib/time";

const DrivingPage = lazy(async () => ({ default: (await import("./features/driving/DrivingPage")).DrivingPage }));
const ShuttleRadarPage = lazy(async () => ({
  default: (await import("./features/shuttle-radar/ShuttleRadarPage")).ShuttleRadarPage,
}));

type AppMode = "bus" | "driving" | "shuttle-radar";
const MODE_KEY = "busBuddyMode_v1";

const MODES: { id: AppMode; label: string; Icon: typeof BusFront }[] = [
  { id: "bus", label: "Buses", Icon: BusFront },
  { id: "driving", label: "Roads", Icon: CarFront },
  { id: "shuttle-radar", label: "Shuttle", Icon: Route },
];

function loadMode(): AppMode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m === "bus" || m === "driving" || m === "shuttle-radar") return m;
  } catch {
    /* private mode */
  }
  return "bus";
}

function Clock() {
  const now = useNow(1_000);
  return (
    <time className="font-display text-[28px] font-extrabold leading-none tracking-tight" aria-label="Time now">
      {formatClock(now, false)}
    </time>
  );
}

export default function App() {
  const [mode, setModeState] = useState<AppMode>(loadMode);
  const setMode = (m: AppMode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex h-full flex-col bg-asphalt text-chalk">
      <header className="flex h-[46px] shrink-0 items-center gap-3 border-b border-seam px-3 sm:px-[18px]">
        <div className="flex shrink-0 items-center gap-2">
          <span className="plate h-[26px] w-[34px] text-[17px]" aria-hidden>
            BB
          </span>
          <span className="hidden font-display text-[22px] font-extrabold leading-none tracking-tight min-[560px]:inline">
            Bus Buddy
          </span>
        </div>

        <nav className="flex min-w-0 flex-1 justify-center gap-1" role="tablist" aria-label="Mode">
          {MODES.map(({ id, label, Icon }) => {
            const on = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setMode(id)}
                className={`flex min-h-[38px] min-w-0 items-center gap-1.5 rounded-lg px-2.5 text-[15px] font-bold sm:px-3 transition-colors ${
                  on ? "bg-kerb-hi text-chalk" : "text-haze hover:text-chalk"
                }`}
              >
                <Icon size={18} strokeWidth={2.2} className={`hidden min-[440px]:block ${on ? "text-lane" : ""}`} aria-hidden />
                <span className={on ? "border-b-2 border-lane min-[440px]:border-0" : ""}>{label}</span>
              </button>
            );
          })}
        </nav>

        <Clock />
      </header>

      <div className="min-h-0 flex-1">
        {mode === "bus" && <DashboardPage />}
        {mode !== "bus" && (
          <Suspense fallback={<p className="p-6 text-lg text-haze">Loading…</p>}>
            {mode === "driving" && <DrivingPage />}
            {mode === "shuttle-radar" && <ShuttleRadarPage />}
          </Suspense>
        )}
      </div>
    </div>
  );
}
