import { Minus, Plus } from "lucide-react";
import clsx from "clsx";
import type { WeatherResponse } from "../../../lib/apiClient";
import { WeatherGlyph } from "../../weather/WeatherGlyph";

interface Props {
  name: string;
  code: string;
  walkMin: number;
  onWalkChange: (mins: number) => void;
  weather: WeatherResponse | null;
}

export function StopHeader({ name, code, walkMin, onWalkChange, weather }: Props) {
  const umbrella = weather ? weather.ambiance === "rain" || weather.rainProbabilityPct >= 50 : false;

  return (
    <header className="flex shrink-0 items-end justify-between gap-4 px-3 pb-0.5 pt-1.5 sm:px-[18px]">
      <div className="min-w-0">
        <h1 className="truncate font-display text-[30px] font-extrabold leading-none sm:text-[34px]">{name}</h1>
        <div className="mt-0.5 flex items-center gap-1 text-[15px] text-haze">
          <button
            type="button"
            className="icon-btn -ml-2 min-h-[32px] min-w-[32px]"
            onClick={() => onWalkChange(Math.max(0, walkMin - 1))}
            disabled={walkMin <= 0}
            aria-label="Shorter walk"
          >
            <Minus size={15} />
          </button>
          <span className="whitespace-nowrap">
            <b className="font-bold text-chalk">{walkMin} min</b> walk
          </span>
          <button
            type="button"
            className="icon-btn min-h-[32px] min-w-[32px]"
            onClick={() => onWalkChange(Math.min(30, walkMin + 1))}
            disabled={walkMin >= 30}
            aria-label="Longer walk"
          >
            <Plus size={15} />
          </button>
          <span className="truncate">stop {code}</span>
        </div>
      </div>

      {weather && (
        <div className={clsx("flex shrink-0 items-center gap-2 pb-1", umbrella ? "text-lane" : "text-haze")}>
          <WeatherGlyph ambiance={weather.ambiance} className="h-[30px] w-[30px]" />
          <div className="text-right leading-[1.15]">
            <p className={clsx("font-display text-[26px] font-bold leading-none", umbrella ? "text-lane" : "text-chalk")}>
              {Math.round(weather.temperatureC)}°
            </p>
            <p className="hidden text-[15px] text-haze sm:block">
              {umbrella ? `Take an umbrella, ${weather.rainProbabilityPct}% rain` : `${weather.rainProbabilityPct}% chance of rain`}
            </p>
          </div>
        </div>
      )}
    </header>
  );
}
