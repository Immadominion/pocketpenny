import type { ReactNode } from "react";

/* One bubble for the whole product: the landing, the app and the two-chat demo.
   The corner radius is fixed at 22 because the tail is drawn to meet it. */

export type Side = "me" | "them";
export type Tone = "ink" | "soft" | "white";

const TONES: Record<Tone, string> = {
  ink: "bg-night text-white",
  soft: "bg-mist text-ink",
  white: "bg-white text-ink",
};
const TAILS: Record<Tone, string> = { ink: "text-night", soft: "text-mist", white: "text-white" };

function Tail({ side, tone }: { side: Side; tone: Tone }) {
  return (
    <svg
      aria-hidden
      width="26"
      height="24"
      viewBox="0 0 26 24"
      className={`pointer-events-none absolute bottom-0 ${TAILS[tone]} ${
        side === "me" ? "-right-1.5" : "-left-1.5 -scale-x-100"
      }`}
    >
      <path
        fill="currentColor"
        d="M20 0v9c0 7 2 11.5 6 14.2-6 1.4-11.5-.2-15-3.6L0 10 10 0z"
      />
    </svg>
  );
}

export function Bubble({
  side,
  tone,
  tail = true,
  className = "",
  children,
}: {
  side: Side;
  tone: Tone;
  tail?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`relative w-fit rounded-[22px] text-left ${TONES[tone]} ${className}`}>
      {tail && <Tail side={side} tone={tone} />}
      <div className="relative">{children}</div>
    </div>
  );
}

export function TextBubble({
  side,
  tone,
  tail,
  children,
}: {
  side: Side;
  tone: Tone;
  tail?: boolean;
  children: ReactNode;
}) {
  return (
    <Bubble side={side} tone={tone} tail={tail} className="max-w-[17.5rem]">
      <p className="px-4 py-[11px] text-[17px] leading-[22px] tracking-[-0.01em] [overflow-wrap:anywhere]">
        {children}
      </p>
    </Bubble>
  );
}
