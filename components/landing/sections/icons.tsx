/* ──────────────────────────────────────────────────────────────
   Line icons — one consistent set for the content sections.
   24×24, 1.5px stroke, round caps, currentColor. Editorial and
   quiet; they carry meaning without shouting for attention.
   ────────────────────────────────────────────────────────────── */

export type IconProps = { className?: string };

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/* — Trust pillars — */
export function ArrowRight({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M5 12h14m0 0-6-6m6 6-6 6" />
    </svg>
  );
}
