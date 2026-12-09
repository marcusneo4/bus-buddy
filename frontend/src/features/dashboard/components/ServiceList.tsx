import { useMemo } from "react";
import type { ServiceData } from "../../../lib/apiClient";
import { planService } from "../../action-engine/plan";
import { ServiceRow } from "./ServiceRow";
import { SkeletonRows } from "./SkeletonRows";

interface Props {
  services: ServiceData[];
  walkMin: number;
  now: number;
  pinnedServices: string[];
  loading: boolean;
  error: string | null;
  onTogglePin: (serviceNo: string) => void;
}

function Note({ title, body }: { title: string; body: string }) {
  return (
    <div className="ml-0 mt-[18px] max-w-[34em] border-l-[6px] border-seam py-10 pl-6 pr-7">
      <p className="mb-2 font-display text-[30px] font-bold leading-[1.1]">{title}</p>
      <p className="text-lg text-haze">{body}</p>
    </div>
  );
}

export function ServiceList({ services, walkMin, now, pinnedServices, loading, error, onTogglePin }: Props) {
  const pinned = useMemo(() => new Set(pinnedServices), [pinnedServices]);

  // Pinned first, then by the bus you'd actually catch, soonest first.
  const rows = useMemo(() => {
    return services
      .map((s) => ({ s, plan: planService(s.arrivals.slice(0, 3), walkMin, now) }))
      .sort((a, b) => {
        const ap = pinned.has(a.s.serviceNo) ? 0 : 1;
        const bp = pinned.has(b.s.serviceNo) ? 0 : 1;
        if (ap !== bp) return ap - bp;
        if (a.plan.sortKey !== b.plan.sortKey) return a.plan.sortKey - b.plan.sortKey;
        return a.s.serviceNo.localeCompare(b.s.serviceNo, undefined, { numeric: true });
      });
  }, [services, walkMin, now, pinned]);

  if (loading && services.length === 0 && !error) return <SkeletonRows count={5} />;

  if (error && services.length === 0) {
    return <Note title="Can't get bus times" body={`${error} The board retries by itself.`} />;
  }

  if (services.length === 0) {
    return (
      <Note
        title="No buses due at this stop"
        body="LTA has no arrivals listed right now. Late at night this is normal; otherwise try another stop above."
      />
    );
  }

  return (
    <div>
      {rows.map(({ s, plan }) => (
        <ServiceRow
          key={s.serviceNo}
          service={s}
          plan={plan}
          now={now}
          isPinned={pinned.has(s.serviceNo)}
          onTogglePin={onTogglePin}
        />
      ))}
    </div>
  );
}
