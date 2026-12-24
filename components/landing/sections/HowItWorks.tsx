"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Bubble } from "@/components/chat/Bubble";
import { Face } from "@/components/chat/Face";
import { SAMPLE_EUROS } from "@/lib/site";
import { Container, SectionHeading } from "./ui";

/* The one thing nobody else does, shown as three faces: Leo texts from one chat
   app, Pennywise says it back, Maya gets it in a different chat app. */
const FACE = 148;
const steps: { key: string; face: ReactNode; who: string; line: string }[] = [
  {
    key: "leo",
    face: <Face src="/people/leo.jpg" size={FACE} app="imessage" ring="ring-[#E9F3FA]" />,
    who: "Leo",
    line: "send maya 20 for dinner",
  },
  {
    key: "pennywise",
    face: <Face src="/brand/tile.jpg" size={FACE} />,
    who: "Pennywise",
    line: `$20 to Maya for dinner. They get ${SAMPLE_EUROS}. Send it?`,
  },
  {
    key: "maya",
    face: <Face src="/people/maya.jpg" size={FACE} app="telegram" ring="ring-[#E9F3FA]" />,
    who: "Maya",
    line: `Leo sent you ${SAMPLE_EUROS} for dinner.`,
  },
];

/* Scroll-scrubbed: the section is pinned and taller than the viewport. The three
   faces are always there, and progress p in [0,1] draws the line between them
   and has each one speak. It reverses on the way back up. Phones and reduced motion get everything settled. */
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const range = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));

/* The box is 280vh: 180vh of travel, of which the last 100vh is held still while
   the next section slides over it. So the steps finish by p = 0.45. */
const STEP_WIN: [number, number][] = [
  [0, 0.08],
  [0.16, 0.26],
  [0.34, 0.44],
];
const SEG_WIN: [number, number][] = [
  [0.08, 0.2],
  [0.26, 0.38],
];

export default function HowItWorks() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stepRefs = useRef<(HTMLDivElement | null)[]>([]);
  const segRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const desktop = window.matchMedia("(min-width: 768px)").matches;

    if (reduced || !desktop) {
      stepRefs.current.forEach((el) => {
        if (el) {
          el.style.opacity = "1";
          el.style.transform = "none";
        }
      });
      segRefs.current.forEach((el) => {
        if (el) el.style.transform = "scaleX(1)";
      });
      return;
    }

    const section = sectionRef.current;
    if (!section) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const total = section.offsetHeight - window.innerHeight;
      // starts a little before the pin, so the first face is there on arrival
      const lead = window.innerHeight * 0.35;
      const p = total > 0 ? clamp01((lead - section.getBoundingClientRect().top) / (total + lead)) : 0;
      stepRefs.current.forEach((el, i) => {
        if (!el) return;
        const r = range(p, STEP_WIN[i][0], STEP_WIN[i][1]);
        el.style.opacity = String(r);
        el.style.transform = `translateY(${(1 - r) * 18}px) scale(${(0.95 + 0.05 * r).toFixed(3)})`;
      });
      segRefs.current.forEach((el, i) => {
        if (el) el.style.transform = `scaleX(${range(p, SEG_WIN[i][0], SEG_WIN[i][1]).toFixed(3)})`;
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="relative scroll-mt-0 bg-[#E9F3FA] motion-safe:md:h-[280vh]"
    >
      {/* transforms land on this inner element: one on the sticky element's
          ancestor would break its pin */}
      <div
        data-tx-target
        className="flex flex-col justify-center bg-[#E9F3FA] py-20 motion-safe:md:sticky motion-safe:md:top-0 motion-safe:md:h-screen md:py-0"
      >
        <Container>
          <SectionHeading
            center
            className="!max-w-6xl lg:[&_h2]:text-[64px]"
            eyebrow="How it works"
            title={
              <>
                Say who. Say how much. <span className="whitespace-nowrap text-jade">Say yes.</span>
              </>
            }
          />

          <div className="relative mt-14 md:mt-16">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[74px] hidden md:block">
              <div className="mx-auto flex h-px w-2/3">
                {[0, 1].map((seg) => (
                  <div
                    key={seg}
                    ref={(el) => {
                      segRefs.current[seg] = el;
                    }}
                    className="h-full flex-1 origin-left bg-ink/15"
                    style={{ transform: "scaleX(0)" }}
                  />
                ))}
              </div>
            </div>

            <ol className="grid gap-12 md:grid-cols-3 md:gap-6">
              {steps.map((s, i) => (
                <li key={s.key} className="relative">
                  <div className="flex flex-col items-center text-center md:px-3">
                    <div className="relative z-10">{s.face}</div>
                    <h3 className="mb-5 mt-5 font-display text-2xl font-semibold text-ink">{s.who}</h3>
                    <div
                      ref={(el) => {
                        stepRefs.current[i] = el;
                      }}
                      className="origin-top"
                      style={{ opacity: 0, transform: "translateY(18px) scale(0.95)" }}
                    >
                      <Bubble
                        side={s.key === "leo" ? "me" : "them"}
                        tone={s.key === "leo" ? "ink" : "white"}
                        className="max-w-[17.5rem] md:max-w-[20rem]"
                      >
                        <p className="px-5 py-3.5 text-[19px] leading-[25px] tracking-[-0.01em] md:text-[21px] md:leading-[28px]">{s.line}</p>
                      </Bubble>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Container>
      </div>
    </section>
  );
}
