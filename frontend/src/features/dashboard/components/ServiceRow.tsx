import { Pin } from "lucide-react";
import clsx from "clsx";
import type { ServiceData } from "../../../lib/apiClient";
import { instruction, minutesAwayLabel, type ServicePlan } from "../../action-engine/plan";
import { BusTypeIcon, CrowdMeter } from "./BusTypeIcon";

interface Props {
  service: ServiceData;
  plan: ServicePlan;
  now: number;
  isPinned: boolean;
  onTogglePin: (serviceNo: string) => void;
}

const BAR = {
  go: "border-l-lane bg-[linear-gradient(90deg,rgba(255,199,44,0.09),rgba(255,199,44,0)_70%)]",
  stay: "border-l-verge",
  gone: "border-l-dusk",
  none: "border-l-transparent opacity-50",
} as const;

const SAY = { go: "text-lane", stay: "text-verge", gone: "text-dusk", none: "text-dusk" } as const;

export function ServiceRow({ service, plan, now, isPinned, onTogglePin }: Props) {
  const tone = plan.status ?? "none";
  const msg = instruction(plan);
  const dimPlate = tone === "gone" || tone === "none";

  return (
    <div
      className={clsx(
        "grid items-center gap-x-3 border-b border-l-[6px] border-b-seam py-1 pl-3 pr-1",
        "grid-cols-[72px_minmax(0,1fr)_44px] [grid-template-areas:'plate_say_pin'_'._times_times']",
        "sm:grid-cols-[88px_minmax(0,1fr)_auto_44px] sm:gap-x-4 sm:pl-[14px] sm:[grid-template-areas:'plate_say_times_pin']",
        BAR[tone]
      )}
    >
      <div
        className={clsx(
          "plate min-w-[66px] px-2 py-[2px] text-[32px] [grid-area:plate] justify-self-start sm:min-w-[82px] sm:text-[36px]",
          dimPlate && "plate-dim",
          isPinned && "plate-pin"
        )}
      >
        {service.serviceNo}
      </div>

      <div className="min-w-0 [grid-area:say]">
        <p className={clsx("truncate font-display text-[25px] font-bold leading-[1.05] sm:text-[27px]", SAY[tone])}>
          {msg.say}
        </p>
        <p className="truncate text-[15px] text-haze">{msg.sub}</p>
      </div>

      <div className="mt-1 flex gap-2 [grid-area:times] sm:mt-0 sm:gap-1.5">
        {service.arrivals.slice(0, 3).map((a, i) => {
          const t = minutesAwayLabel(a.estimatedArrival, now);
          const isTarget = i === plan.targetIndex;
          const missed = plan.targetIndex === -1 || i < plan.targetIndex;
          return (
            <div
              key={i}
              className={clsx("min-w-[64px] text-left sm:w-[72px] sm:text-right", missed && "opacity-40")}
              title={[a.busType !== "unknown" && `${a.busType} deck`, a.crowdLevel !== "unknown" && a.crowdLevel]
                .filter(Boolean)
                .join(", ")}
            >
              <p className={clsx("font-display text-[30px] font-bold leading-none", isTarget ? "text-chalk" : "text-chalk/90")}>
                {t.value}
                {t.unit && <small className="ml-0.5 font-sans text-[14px] font-medium text-haze">min</small>}
              </p>
              <p className="mt-[3px] flex h-[14px] items-center gap-[5px] text-haze sm:justify-end">
                <BusTypeIcon type={a.busType} />
                <CrowdMeter level={a.crowdLevel} />
              </p>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => onTogglePin(service.serviceNo)}
        className={clsx("icon-btn self-center [grid-area:pin]", isPinned ? "text-lane" : "text-dusk")}
        aria-pressed={isPinned}
        aria-label={isPinned ? `Unpin ${service.serviceNo}` : `Pin ${service.serviceNo} to the top`}
      >
        <Pin size={18} fill={isPinned ? "currentColor" : "none"} />
      </button>
    </div>
  );
}
