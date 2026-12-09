import { useState, useEffect, useCallback, useRef } from "react";
import { RotateCw, CircleHelp } from "lucide-react";
import clsx from "clsx";
import { useDashboardData } from "./useDashboardData";
import { usePreferences } from "../preferences/usePreferences";
import { preferencesStore, getWalkTimeForStop } from "../preferences/preferencesStore";
import { StopHeader } from "./components/StopHeader";
import { StopTabBar } from "./components/StopTabBar";
import { ServiceList } from "./components/ServiceList";
import { Legend } from "./components/Legend";
import { useNow } from "../../hooks/useNow";
import { formatClock, isSleepHour } from "../../lib/time";
import { shuttleLine } from "../../lib/shuttle";

const PRIMARY_STOPS = ["16131", "17019"];
const ROTATE_MS = 10_000; // auto-switch between the two main stops
const HOLD_MS = 60_000; // after a tap or scroll, stay on the chosen stop this long
const WAKE_MS = 3 * 60_000; // tap-to-wake at night lasts 3 min

function SleepScreen({ onWake }: { onWake: () => void }) {
  const now = useNow(1_000);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Show bus times"
      onClick={onWake}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onWake();
        }
      }}
      className="flex h-full cursor-pointer select-none flex-col items-center justify-center gap-2.5 bg-black text-center text-[#5d6b78]"
    >
      <p className="font-display text-[132px] font-bold leading-none tracking-tight text-[#4a5763]">
        {formatClock(now, false)}
      </p>
      <span className="my-1 h-1 w-16 rounded bg-[#3a3420]" />
      <p className="text-lg">The board wakes at 7 am. Tap to check buses now.</p>
    </div>
  );
}

export function DashboardPage() {
  const [prefs, updatePrefs] = usePreferences();
  const now = useNow(1_000);

  const [wakeUntil, setWakeUntil] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [holdUntil, setHoldUntil] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [, setTick] = useState(0);
  const [showKey, setShowKey] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const listRef = useRef<HTMLElement>(null);

  const active = prefs.activeStopCode;
  const stop = prefs.favoriteStops.find((s) => s.code === active) ?? prefs.favoriteStops[0];
  const walkMin = getWalkTimeForStop(active, prefs.walkTimeMin, prefs.walkOverrides);
  const sleeping = isSleepHour(now) && now > wakeUntil;

  const { dashboard, weather, loading, error, lastUpdated, isStale, refresh } = useDashboardData(active, walkMin);

  // ── Auto-rotate between the two main stops ──
  const holding = now < holdUntil;
  const rotating = autoRotate && !holding && PRIMARY_STOPS.includes(active) && !sleeping;

  useEffect(() => {
    if (!autoRotate || sleeping) return;
    const wait = holdUntil - Date.now();
    if (wait > 0) {
      const t = setTimeout(() => setTick((x) => x + 1), wait + 50);
      return () => clearTimeout(t);
    }
    if (!PRIMARY_STOPS.includes(active)) {
      updatePrefs({ activeStopCode: PRIMARY_STOPS[0] });
      return;
    }
    const t = setTimeout(() => {
      const next = PRIMARY_STOPS[(PRIMARY_STOPS.indexOf(active) + 1) % PRIMARY_STOPS.length];
      updatePrefs({ activeStopCode: next });
      setCycle((c) => c + 1);
    }, ROTATE_MS);
    return () => clearTimeout(t);
  }, [autoRotate, holdUntil, active, cycle, sleeping, updatePrefs]);

  const hold = useCallback(() => setHoldUntil(Date.now() + HOLD_MS), []);

  function handleStopChange(code: string) {
    hold();
    if (code !== active) {
      updatePrefs({ activeStopCode: code });
      listRef.current?.scrollTo({ top: 0 });
    }
  }

  function handleWalkChange(mins: number) {
    updatePrefs({ walkOverrides: { ...(prefs.walkOverrides ?? {}), [active]: mins } });
  }

  function handleTogglePin(no: string) {
    const wasPinned = prefs.pinnedServices.includes(no);
    preferencesStore.togglePin(no);
    setToast({ id: Date.now(), text: wasPinned ? `Unpinned ${no}` : `Pinned ${no} to the top` });
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  if (sleeping) return <SleepScreen onWake={() => setWakeUntil(Date.now() + WAKE_MS)} />;

  const shuttle = shuttleLine(now);
  const checked = lastUpdated ? formatClock(lastUpdated.getTime()) : null;

  return (
    <div className="flex h-full flex-col">
      <StopHeader
        name={stop.label}
        code={stop.code}
        walkMin={walkMin}
        onWalkChange={handleWalkChange}
        weather={weather}
      />

      <StopTabBar
        stops={prefs.favoriteStops}
        activeCode={active}
        rotating={rotating}
        cycleKey={cycle}
        autoRotate={autoRotate}
        onStopChange={handleStopChange}
        onToggleAutoRotate={() => {
          setAutoRotate((v) => !v);
          setHoldUntil(0);
        }}
      />

      <main ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" onScroll={hold} aria-live="polite">
        <ServiceList
          services={dashboard?.services ?? []}
          walkMin={walkMin}
          now={now}
          pinnedServices={prefs.pinnedServices}
          loading={loading}
          error={error}
          onTogglePin={handleTogglePin}
        />
      </main>

      <footer className="flex min-h-[42px] shrink-0 flex-wrap items-center justify-between gap-x-3 bg-kerb py-0.5 pl-3 pr-1 text-[15px] text-haze sm:flex-nowrap sm:pl-[18px]">
        <p className="min-w-0 basis-full truncate sm:basis-auto">
          {shuttle.lead} <b className="font-bold text-chalk">{shuttle.strong}</b>
          {shuttle.tail}
        </p>
        <div className="ml-auto flex shrink-0 items-center">
          <span className={clsx("mr-1", isStale && "font-bold text-signal")}>
            {checked ? (isStale ? `Times may be out of date, last checked ${checked}` : `Checked ${checked}`) : ""}
          </span>
          <button type="button" className="icon-btn text-haze" onClick={() => setShowKey(true)} aria-label="What the board shows">
            <CircleHelp size={20} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh bus times"
          >
            <RotateCw size={20} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </footer>

      {toast && (
        <div
          key={toast.id}
          role="status"
          className="toast-in fixed bottom-[58px] left-1/2 z-30 rounded-md bg-plate px-[18px] py-2.5 text-[17px] font-bold text-asphalt shadow-lg"
        >
          {toast.text}
        </div>
      )}

      {showKey && <Legend onClose={() => setShowKey(false)} />}
    </div>
  );
}
