import { ReactNode } from "react";

/* ──────────────────────────────────────────────────────────────
   Shared layout primitives for the marketing sections.
   Intentionally light on styling — the design-system pass will
   restyle from here, so keep visual decisions centralised.
   ────────────────────────────────────────────────────────────── */

export function Container({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`mx-auto w-full max-w-6xl px-5 ${className}`}>{children}</div>;
}

export function Section({
  id,
  className = "",
  children,
  full = false,
  stage = false,
  pin = false,
  dwell = false,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
  /** fill the viewport (min 100svh) with content vertically centred — desktop
      up; on mobile it falls back to natural height so phones don't over-scroll */
  full?: boolean;
  /** Staged panel: on desktop+motion the section becomes a 200vh box whose inner
      panel pins (sticky) and is pulled up over the previous section (-mt-[100vh]),
      so ScrollTransitions can transition it in as a solid full-viewport panel
      that covers its neighbour — the "genuine page-transition" model, rather
      than transforming content in place against a matching background. The
      transform lands on the [data-tx-target] inner so it can't break the pin.
      Mobile / reduced-motion: natural stacked flow. */
  stage?: boolean;
  /** Pinned panel: like `stage` but WITHOUT the pull-up — it enters the
      viewport in normal flow (so an in-flow effect like fade/from-bottom can
      bring it in), then pins for 100vh so the NEXT staged section has a held
      surface to cover. Use when a section is covered by its successor but
      should not itself cover its predecessor. */
  pin?: boolean;
  /** Add ~¾-viewport of extra pinned height AFTER the section has fully
      arrived, so it rests on screen (fully settled, nothing transitioning)
      before the next section's cover transition begins on further scroll —
      i.e. it doesn't immediately jump into the next screen. The extra height
      lands at the bottom of the box, so the section's own arrival is unchanged;
      only its exit (the next section covering it) is delayed. */
  dwell?: boolean;
}) {
  if (stage || pin) {
    return (
      <section
        id={id}
        {...(stage ? { "data-stage": "" } : { "data-pin": "" })}
        className={`relative scroll-mt-24 ${
          dwell ? "motion-safe:md:h-[275vh]" : "motion-safe:md:h-[200vh]"
        } ${stage ? "motion-safe:md:-mt-[100vh]" : ""}`}
      >
        <div
          data-tx-target
          className={`flex min-h-[100svh] flex-col justify-center py-8 md:py-10 motion-safe:md:sticky motion-safe:md:top-0 motion-safe:md:h-screen motion-safe:md:min-h-0 motion-safe:md:overflow-hidden ${className}`}
        >
          {children}
        </div>
      </section>
    );
  }
  return (
    <section
      id={id}
      className={`scroll-mt-24 ${
        full
          ? "flex flex-col justify-center py-16 md:min-h-[100svh] md:py-20"
          : "py-20 md:py-28"
      } ${className}`}
    >
      {children}
    </section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-mid">
      <span className="h-1 w-1 rounded-full bg-jade" />
      {children}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  sub,
  center = false,
  className = "",
}: {
  eyebrow?: string;
  title: ReactNode;
  sub?: ReactNode;
  center?: boolean;
  className?: string;
}) {
  return (
    <div className={`${center ? "mx-auto max-w-4xl text-center" : "max-w-2xl"} ${className}`}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <h2 className="mt-4 font-display text-4xl font-semibold leading-[1.02] tracking-tight text-ink [text-wrap:balance] md:text-5xl">
        {title}
      </h2>
      {sub ? <p className="mt-4 text-lg leading-relaxed text-ink/65">{sub}</p> : null}
    </div>
  );
}
