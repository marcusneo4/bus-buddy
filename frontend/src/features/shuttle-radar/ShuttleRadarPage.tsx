import clsx from "clsx";
import { useNow } from "../../hooks/useNow";
import { BusTypeIcon } from "../dashboard/components/BusTypeIcon";
import { SHUTTLE, SHUTTLE_STOPS, depLabel, shuttleState } from "../../lib/shuttle";

/** Minutes before departure when you should head down (from the old radar's "run" window). */
const LEAVE_WINDOW_MIN = 6;
const READY_WINDOW_MIN = 10;

function whereIsTheBus(loopMin: number | null): string {
  if (loopMin === null) return "Waiting at Varsity Park";
  if (loopMin < 1) return "Leaving Varsity Park";
  for (let i = 1; i < SHUTTLE_STOPS.length; i++) {
    const stop = SHUTTLE_STOPS[i];
    if (loopMin < stop.minute - 0.5) {
      const mins = Math.max(1, Math.ceil(stop.minute - loopMin));
      return `On the way to ${stop.name}, about ${mins} min away`;
    }
    if (loopMin < stop.minute + 1) return `At ${stop.name}`;
  }
  return "Back at Varsity Park";
}

function RouteLine({ loopMin }: { loopMin: number | null }) {
  const pos = loopMin === null ? 0 : Math.min(1, loopMin / SHUTTLE.loopMin);
  return (
    <div className="relative ml-1 h-[276px] sm:h-[300px]" aria-label="Shuttle route">
      {/* Track */}
      <span className="absolute left-[11px] top-[6px] bottom-[6px] w-[6px] rounded-full bg-seam" aria-hidden />
      <span
        className="absolute left-[11px] top-[6px] w-[6px] rounded-full bg-plate transition-[height] duration-1000"
        style={{ height: `calc((100% - 12px) * ${pos})` }}
        aria-hidden
      />

      {SHUTTLE_STOPS.map((stop, i) => {
        const top = stop.minute / SHUTTLE.loopMin;
        const passed = loopMin !== null && loopMin >= stop.minute;
        return (
          <div
            key={i}
            className="absolute left-0 flex -translate-y-1/2 items-center gap-3"
            style={{ top: `calc(6px + (100% - 12px) * ${top})` }}
          >
            <span
              className={clsx(
                "box-border h-7 w-7 rounded-full border-[5px] bg-asphalt",
                passed || (i === 0 && loopMin !== null) ? "border-plate" : "border-haze"
              )}
              aria-hidden
            />
            <span className="text-[17px] font-bold leading-tight">
              {stop.name}
              <span className="ml-2 text-[14px] font-medium text-haze">
                {i === 0 ? "departs" : i === SHUTTLE_STOPS.length - 1 ? `back at ${stop.minute} min` : `${stop.minute} min`}
              </span>
            </span>
          </div>
        );
      })}

      {loopMin !== null && (
        <span
          className="plate absolute left-[-6px] h-[24px] w-[40px] -translate-y-1/2 shadow-md transition-[top] duration-1000"
          style={{ top: `calc(6px + (100% - 12px) * ${pos})` }}
          role="img"
          aria-label="Shuttle position"
        >
          <BusTypeIcon type="single" className="h-[13px] w-auto" />
        </span>
      )}
    </div>
  );
}

export function ShuttleRadarPage() {
  const now = useNow(1_000);
  const s = shuttleState(now);
  const minsToNext = s.secondsToNext / 60;
  const tomorrow = s.nextDepMin >= 1440;
  const longWait = tomorrow || minsToNext > 60;

  let say: string;
  let tone: "lane" | "verge" | "haze";
  if (longWait) {
    say = s.nowMin < SHUTTLE.firstDep ? "Shuttle starts at 6:00 am" : "Done for today";
    tone = "haze";
  } else if (minsToNext <= LEAVE_WINDOW_MIN) {
    say = "Leave now";
    tone = "lane";
  } else if (minsToNext <= READY_WINDOW_MIN) {
    say = `Leave in ${Math.ceil(minsToNext - LEAVE_WINDOW_MIN)} min`;
    tone = "lane";
  } else {
    say = `Leave in ${Math.ceil(minsToNext - LEAVE_WINDOW_MIN)} min`;
    tone = "verge";
  }

  const mm = Math.floor(s.secondsToNext / 60);
  const ss = s.secondsToNext % 60;
  const countdown = `${mm}:${ss < 10 ? "0" : ""}${ss}`;

  return (
    <div className="flex h-full flex-col">
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-6 px-4 py-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] sm:gap-8 sm:px-[22px]">
          <section aria-live="polite">
            <p
              className={clsx(
                "font-display text-[44px] font-extrabold leading-none",
                tone === "lane" ? "text-lane" : tone === "verge" ? "text-verge" : "text-chalk"
              )}
            >
              {say}
            </p>
            {longWait ? (
              <p className="mt-2 text-[18px] text-haze">
                First shuttle from Varsity Park {tomorrow ? "tomorrow" : "today"} at{" "}
                <b className="font-bold text-chalk">{depLabel(s.nextDepMin)}</b>
              </p>
            ) : (
              <>
                <p className="mt-2 text-[18px] text-haze">
                  The <b className="font-bold text-chalk">{depLabel(s.nextDepMin)}</b> shuttle leaves Varsity Park in
                </p>
                <p className="font-display text-[96px] font-extrabold leading-[0.95] tracking-tight sm:text-[112px]">
                  {countdown}
                </p>
              </>
            )}
            <div className="mt-4 border-t border-seam pt-3">
              <p className="text-[15px] text-haze">After that</p>
              <p className="mt-0.5 flex flex-wrap gap-x-5 font-display text-[26px] font-bold">
                {s.upcoming.slice(1, 4).map((d) => (
                  <span key={d}>{depLabel(d)}</span>
                ))}
              </p>
            </div>
          </section>

          <section>
            <p className="mb-3 text-[17px] font-bold">{whereIsTheBus(s.loopMin)}</p>
            <RouteLine loopMin={s.loopMin} />
          </section>
        </div>
      </main>

      <footer className="flex min-h-[42px] shrink-0 items-center bg-kerb px-3 py-1 text-[15px] text-haze sm:px-[18px]">
        <p className="sm:truncate">
          Condo shuttle every 30 min from {depLabel(SHUTTLE.firstDep)}, last run {depLabel(SHUTTLE.lastDep)}. The loop takes{" "}
          {SHUTTLE.loopMin} min.
        </p>
      </footer>
    </div>
  );
}
