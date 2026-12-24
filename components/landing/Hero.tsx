"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import gsap from "gsap";
import { BridgeSceneBoundary, BridgeFallback } from "./BridgeSceneBoundary";
import { isWebglAvailable } from "@/lib/webgl";
import { APP_URL, CHAT_URL, SITE_NAME, START } from "@/lib/site";

const BridgeScene = dynamic(() => import("./BridgeScene"), { ssr: false });

/* a slim long arrow that nudges forward (paired with `animate-nudge`) */
function LongArrow({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="26"
      height="10"
      viewBox="0 0 26 10"
      fill="none"
      aria-hidden
    >
      <path
        d="M0 5h23M19.5 1 24 5l-4.5 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  const [reduce, setReduce] = useState(false);
  const [webglOk, setWebglOk] = useState(true);

  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setWebglOk(isWebglAvailable());
  }, []);

  useLayoutEffect(() => {
    if (new URLSearchParams(window.location.search).has("still")) return; // freeze for capture
    // respect reduced-motion: skip the intro tween so .intro elements stay at
    // their natural (visible) state rather than animating in from opacity:0
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // on a slow line the words have been up for a while: hiding them now to bring them in again would only be in the way
    const words = performance.getEntriesByName("first-contentful-paint")[0];
    if (words && performance.now() - words.startTime > 700) return;
    const ctx = gsap.context(() => {
      gsap.from(".intro", {
        y: 24,
        opacity: 0,
        duration: 0.9,
        ease: "power3.out",
        stagger: 0.08,
        delay: 0.15,
      });
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={root} className="relative min-h-[100svh] overflow-hidden">
      {/* base sky — a quiet wash so there's no flash before the 3D scene mounts.
          Once the bridge canvas loads it paints its own (opaque) sky over this. */}
      <div
        className="absolute inset-0 -z-10"
        style={{
          background:
            "linear-gradient(180deg,#84bde3 0%,#9ec8e0 32%,#c4dbe1 62%,#ece3cf 100%)",
        }}
      />

      {/* live 3D bridge and vans —
          falls back to a static photo if WebGL is unavailable or the scene
          throws (unsupported GPU, driver crash, lost context). */}
      <div className="absolute inset-0 z-0">
        {webglOk ? (
          <BridgeSceneBoundary>
            <BridgeScene reduce={reduce} />
          </BridgeSceneBoundary>
        ) : (
          <BridgeFallback />
        )}
      </div>

      {/* ── nav ── plain links, no capsule; wordmark in the poster face ── */}
      <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between px-5 pt-6">
        <a href="#" className="flex items-center gap-2.5">
          <Image
            src="/brand/coin.webp"
            alt=""
            width={36}
            height={36}
            priority
            className="h-9 w-9 object-contain"
          />
          <span className="font-display text-2xl font-bold leading-none tracking-tight text-ink">
            {SITE_NAME}
          </span>
        </a>

        <nav className="hidden items-center gap-7 text-sm font-medium text-ink/65 md:flex">
          {[
            { l: "How it works", href: "#how-it-works" },
            { l: "Your limit", href: "#money" },
            { l: "Questions", href: "#faq" },
          ].map(({ l, href }) => (
            <a key={l} href={href} className="transition-colors hover:text-ink">
              {l}
            </a>
          ))}
        </nav>

        <a
          href={APP_URL}
          className="press group inline-flex items-center gap-2.5 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-bone shadow-sm hover:bg-ink-700"
        >
          Open {SITE_NAME}
          <LongArrow className="animate-nudge text-bone/90" />
        </a>
      </header>

      {/* ── copy (centered) ── */}
      <div className="pointer-events-none relative z-10 mx-auto max-w-6xl px-5 pt-16 md:pt-20">
        <div className="mx-auto max-w-4xl text-center">
          {/* Same frame as before: the first line is set to the width of JUST, so the pylon
              stays clear, and the last tucks to the final T. */}
          <h1 className="mx-auto w-max max-w-full font-display font-bold uppercase leading-[0.9] tracking-tight text-ink">
            <span className="intro block text-left text-[6.1vw] tracking-[0.01em] md:text-[clamp(17.5px,3.2vw,39px)]">
              Sending money?
            </span>
            {/* the big line: stretched ~12% taller than the face draws it, with a hairline
                stroke (em-scaled) fattening the 700 cut a touch beyond its native weight.
                Mobile stacks JUST over TEXT; md+ restores the side-by-side frame. */}
            <span className="intro my-[0.05em] flex scale-y-[1.12] flex-col items-start [-webkit-text-stroke:0.012em_currentColor] md:flex-row md:items-baseline md:gap-[clamp(40px,9vw,150px)]">
              <span className="text-[clamp(74px,21vw,134px)] md:text-[clamp(60px,11vw,134px)]">
                Just
              </span>
              <span className="-mt-[0.1em] text-[clamp(74px,21vw,134px)] md:mt-0 md:text-[clamp(52px,9.5vw,116px)]">
                text
              </span>
            </span>
            <span className="intro block text-right text-[clamp(34px,5vw,64px)] tracking-[0.01em]">
              {SITE_NAME}.
            </span>
          </h1>

          <p className="intro mx-auto mt-7 max-w-md text-balance text-[21px] font-bold leading-snug tracking-[-0.01em] text-ink">
            Save one contact. Pay anyone from the chat you&apos;re already in.
          </p>

          {/* ── CTAs (centered; stack on mobile) ── */}
          <div className="intro pointer-events-auto mt-12 flex flex-col items-center justify-center gap-3 sm:flex-row md:mt-9">
            <a
              href={START.href}
              className="press group inline-flex items-center gap-2.5 rounded-full bg-jade-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-jade-700"
            >
              {START.label}
              <LongArrow className="animate-nudge text-white/90" />
            </a>
            {CHAT_URL && (
              <a
                href={APP_URL}
                className="press group inline-flex items-center gap-2.5 rounded-full border border-ink/10 bg-white/70 px-6 py-3.5 text-sm font-semibold text-ink backdrop-blur hover:bg-white"
              >
                Open the app
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
