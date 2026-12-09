import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { BusTypeIcon, CrowdMeter } from "./BusTypeIcon";

function Row({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <span className="flex w-12 shrink-0 justify-center text-haze">{mark}</span>
      <span className="text-[15px] text-chalk">{children}</span>
    </li>
  );
}

/** A small sheet explaining the colours and pictograms. Opened from the footer. */
export function Legend({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="What the board shows"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] rounded-t-xl border border-seam bg-kerb p-4 outline-none sm:rounded-xl"
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 className="font-display text-[24px] font-bold">What the board shows</h2>
          <button type="button" className="icon-btn text-haze" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="grid gap-x-6 sm:grid-cols-2">
          <ul>
            <Row mark={<span className="h-6 w-1.5 rounded bg-lane" />}>Leave within 5 min</Row>
            <Row mark={<span className="h-6 w-1.5 rounded bg-verge" />}>You have time</Row>
            <Row mark={<span className="h-6 w-1.5 rounded bg-dusk" />}>Too close to catch</Row>
            <Row mark={<span className="plate plate-pin h-6 w-9 text-[15px]">95</span>}>Pinned to the top</Row>
          </ul>
          <ul>
            <Row mark={<BusTypeIcon type="single" className="h-3 w-auto" />}>Single deck</Row>
            <Row mark={<BusTypeIcon type="double" className="h-3 w-auto" />}>Double deck</Row>
            <Row mark={<BusTypeIcon type="bendy" className="h-3 w-auto" />}>Bendy bus</Row>
            <Row mark={<CrowdMeter level="seats" />}>Seats free</Row>
            <Row mark={<CrowdMeter level="standing" />}>Standing room</Row>
            <Row mark={<CrowdMeter level="full" />}>Full, may not stop</Row>
          </ul>
        </div>
        <p className="mt-2 text-[14px] text-haze">
          Times fade once you can no longer walk to the stop in time. Set your walk with − and + under the stop name.
        </p>
      </div>
    </div>
  );
}
