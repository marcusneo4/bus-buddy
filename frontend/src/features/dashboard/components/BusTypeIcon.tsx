import type { ArrivalSlot } from "../../../lib/apiClient";

interface Props {
  type: ArrivalSlot["busType"];
  className?: string;
}

const LABEL: Record<ArrivalSlot["busType"], string> = {
  single: "Single deck",
  double: "Double deck",
  bendy: "Bendy bus",
  unknown: "",
};

/**
 * Bus pictograms in one signage style: outlined body, filled windows and wheels,
 * drawn in currentColor so they sit quietly next to the numbers.
 * Same drawings as the Lite board's sprite.
 */
export function BusTypeIcon({ type, className = "h-[11px] w-auto" }: Props) {
  if (type === "unknown") return null;
  const common = { className, role: "img" as const, "aria-label": LABEL[type] };

  if (type === "double") {
    return (
      <svg viewBox="0 0 22 12" {...common}>
        <rect x="1" y=".7" width="20" height="8.7" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <rect x="3.2" y="2.4" width="16" height="1.9" rx=".5" fill="currentColor" />
        <rect x="3.2" y="5.6" width="12.6" height="1.9" rx=".5" fill="currentColor" />
        <rect x="17.4" y="5.6" width="1.9" height="2.3" rx=".5" fill="currentColor" />
        <circle cx="5.6" cy="10.4" r="1.5" fill="currentColor" />
        <circle cx="16.4" cy="10.4" r="1.5" fill="currentColor" />
      </svg>
    );
  }

  if (type === "bendy") {
    return (
      <svg viewBox="0 0 33 12" {...common}>
        <rect x="1" y="1" width="14" height="8" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <rect x="18" y="1" width="14" height="8" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M15.6 2.5v5M17.4 2.5v5" stroke="currentColor" strokeWidth="1" />
        <rect x="3" y="3.1" width="10" height="2.4" rx=".6" fill="currentColor" />
        <rect x="20" y="3.1" width="7.6" height="2.4" rx=".6" fill="currentColor" />
        <rect x="28.4" y="3.1" width="1.9" height="4" rx=".5" fill="currentColor" />
        <circle cx="5" cy="10.2" r="1.5" fill="currentColor" />
        <circle cx="21.5" cy="10.2" r="1.5" fill="currentColor" />
        <circle cx="28.4" cy="10.2" r="1.5" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 22 12" {...common}>
      <rect x="1" y="1" width="20" height="8" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="3.2" y="3.1" width="12.6" height="2.4" rx=".6" fill="currentColor" />
      <rect x="17.4" y="3.1" width="1.9" height="4" rx=".5" fill="currentColor" />
      <circle cx="5.6" cy="10.2" r="1.6" fill="currentColor" />
      <circle cx="16.4" cy="10.2" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function CrowdMeter({ level }: { level: ArrivalSlot["crowdLevel"] }) {
  if (level === "unknown") return null;
  const label = level === "seats" ? "Seats available" : level === "standing" ? "Standing room" : "Full";
  return (
    <span className="load" data-l={level} role="img" aria-label={label}>
      <i />
      <i />
      <i />
    </span>
  );
}
