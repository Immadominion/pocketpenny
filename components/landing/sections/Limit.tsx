"use client";

import { useState } from "react";
import { LimitDial } from "@/components/LimitDial";
import { Sky } from "@/components/sky/Sky";

const FACTS = [["Hold to send", "Every payment is read back first. Let go and it stays."], ["Call it back", "Not claimed yet? It's still yours. After 7 days it comes home by itself."], ["Your key", "It's made on your phone or laptop, and it stays there. We don't have a copy."]] as const;
/** The part for whoever is up at night about it. */
export default function Limit() {
  const [limit, setLimit] = useState(50);
  return (
    <section id="limit">
      <Sky place="lake" className="flex min-h-[100svh] flex-col justify-center pb-[26vh] pt-24">
        <div className="mx-auto w-full max-w-6xl px-5">
          <h2 className="max-w-[13ch] font-display text-[clamp(46px,7.4vw,102px)] font-bold leading-[0.92] tracking-[-0.03em]">Sleep. Past ${limit}, it needs your face.</h2>
          <div className="mt-12 grid items-start gap-12 lg:grid-cols-[440px_1fr]">
            <div className="card p-8"><LimitDial value={limit} onChange={setLimit} /><p className="mt-4 text-[16px] leading-snug text-ink/60">Slide it down, even to nothing. Past it, every payment waits for your face or your finger.</p></div>
            <dl className="grid gap-7">{FACTS.map(([a, b]) => <div key={a}><dt className="font-display text-[26px] font-semibold tracking-[-0.02em]">{a}</dt><dd className="mt-1 max-w-[44ch] text-[18px] leading-snug text-white/75">{b}</dd></div>)}</dl>
          </div>
        </div>
      </Sky>
    </section>
  );
}
