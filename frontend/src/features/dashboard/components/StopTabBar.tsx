import { Pause, Play } from "lucide-react";
import type { BusStop } from "../../preferences/preferencesStore";

/** Short names so four stops fit one row on the 7" screen. */
const SHORT: Record<string, string> = {
  "16131": "Opp KR Ter",
  "16009": "KR Terminal",
  "17019": "Varsity Pk",
  "17011": "Opp Varsity",
};

interface Props {
  stops: BusStop[];
  activeCode: string;
  /** True while the board is auto-switching; the active tab's bar fills over each cycle. */
  rotating: boolean;
  /** Changes every cycle so the fill animation restarts. */
  cycleKey: number;
  autoRotate: boolean;
  onStopChange: (code: string) => void;
  onToggleAutoRotate: () => void;
}

export function StopTabBar({ stops, activeCode, rotating, cycleKey, autoRotate, onStopChange, onToggleAutoRotate }: Props) {
  return (
    <div className="flex shrink-0 items-stretch bg-kerb pl-2">
      <nav className="flex min-w-0 flex-1" role="tablist" aria-label="Bus stops">
        {stops.map((s) => {
          const on = s.code === activeCode;
          return (
            <button
              key={on && rotating ? `${s.code}-${cycleKey}` : s.code}
              type="button"
              role="tab"
              aria-selected={on}
              title={s.label}
              onClick={() => onStopChange(s.code)}
              className={`tab px-1 text-[14px] sm:px-1.5 sm:text-[16px] ${on && rotating ? "rotating" : ""}`}
            >
              {SHORT[s.code] ?? s.label}
            </button>
          );
        })}
      </nav>
      <button
        type="button"
        onClick={onToggleAutoRotate}
        className="icon-btn mx-1 my-auto text-haze"
        aria-pressed={autoRotate}
        aria-label={autoRotate ? "Stop switching between stops" : "Switch between the two main stops"}
        title={autoRotate ? "Stop switching between stops" : "Switch between the two main stops"}
      >
        {autoRotate ? <Pause size={18} /> : <Play size={18} />}
      </button>
    </div>
  );
}
