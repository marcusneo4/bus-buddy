import type { WeatherResponse } from "../../lib/apiClient";

export function WeatherGlyph({
  ambiance,
  className = "h-7 w-7",
}: {
  ambiance: WeatherResponse["ambiance"];
  className?: string;
}) {
  const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (ambiance === "sunny") {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <circle cx="16" cy="16" r="6" {...stroke} />
        <path d="M16 3v4M16 25v4M3 16h4M25 16h4M6.8 6.8l2.8 2.8M22.4 22.4l2.8 2.8M6.8 25.2l2.8-2.8M22.4 9.6l2.8-2.8" {...stroke} />
      </svg>
    );
  }
  if (ambiance === "rain") {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d="M9.5 19h13a5.5 5.5 0 0 0 .6-11A7.5 7.5 0 0 0 8.8 10.2 4.4 4.4 0 0 0 9.5 19z" {...stroke} />
        <path d="M11 23l-1.5 4M17 23l-1.5 4M23 23l-1.5 4" {...stroke} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M9.5 24h13a5.5 5.5 0 0 0 .6-11A7.5 7.5 0 0 0 8.8 15.2 4.4 4.4 0 0 0 9.5 24z" {...stroke} />
    </svg>
  );
}
