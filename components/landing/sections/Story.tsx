"use client";

import { useEffect, useRef, useState } from "react";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import { Sky } from "@/components/sky/Sky";

const LINE = "@maya 20 for dinner";
const STEPS = [["Type their @.", "And how much. That's it."], ["They get a message.", "With what it's for."], ["They sign in.", "With that same @. No account first."], ["It's theirs.", "To keep, or to send on."]] as const;
const YOU = { face: "cap", metal: "gold" } as const, MAYA = { face: "flower", metal: "rose" } as const;

/** One payment, from the box to the other person, as far as the page is scrolled. */
export default function Story() {
  const root = useRef<HTMLElement>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const look = () => { raf = 0; const b = root.current!.getBoundingClientRect(), far = b.height - window.innerHeight; setP(Math.round(Math.min(1, Math.max(0, -b.top / far)) * 200) / 200); };
    const on = () => { raf ||= requestAnimationFrame(look); };
    window.addEventListener("scroll", on, { passive: true }); window.addEventListener("resize", on);
    look();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", on); window.removeEventListener("resize", on); };
  }, []);
  const step = p < 0.24 ? 0 : p < 0.5 ? 1 : p < 0.76 ? 2 : 3, typed = LINE.slice(0, Math.max(1, Math.round((p / 0.17) * LINE.length)));

  return (
    <section id="how-it-works" ref={root} className="relative h-[380vh]">
      <Sky place="hills" className="story !sticky top-0 h-[100svh] overflow-hidden" style={{ "--cloud": "clamp(110px,14vw,220px)" } as React.CSSProperties}>
        <div className="sr-only"><h2>How it works</h2><ol>{STEPS.map(([a, b]) => <li key={a}>{a} {b}</li>)}</ol></div>
        <div aria-hidden className="relative mx-auto h-full max-w-[1180px] px-5">
          <div key={step} className="enter pt-[11vh] text-center">
            <p className="mx-auto max-w-[13ch] text-balance sm:max-w-none font-display text-[clamp(44px,7.6vw,104px)] font-bold leading-[0.92] tracking-[-0.03em]">{STEPS[step][0]}</p>
            <p className="mt-4 text-[clamp(18px,1.9vw,24px)] font-medium opacity-75">{STEPS[step][1]}</p>
          </div>

          <div className="story-you" data-step={step}>
            <div className="story-line" data-on={step === 0}><span>{typed}</span><i /></div>
            <Coin look={YOU} size="clamp(96px,16.5vw,236px)" wink={step === 3} />
          </div>
          <img src="/things/coin.webp" alt="" className="story-coin" data-step={step} />

          <div className="story-maya" data-step={step}>
            <div className="story-note" data-on={step === 1}>
              <span className="flex items-center gap-2 text-[14px] font-bold text-ink/55"><img src="/apps/telegram.svg" alt="" width={22} height={22} />Pennywise</span>
              <p className="mt-1.5 text-[17px] leading-snug">Hello Maya. Leo sent you <b>$20</b> for dinner.</p>
              <span className="mt-3 block rounded-[14px] bg-[#2AABEE] py-2.5 text-center text-[15px] font-bold text-white">Claim it</span>
            </div>
            <div className="story-env" data-on={step === 2}>
              <div className="env" data-open={p > 0.6}>
                <span className="env-back" />
                <span className="env-letter flex flex-col items-center pt-[7%]"><span className="amount text-[clamp(40px,5.4vw,68px)]">$20</span><span className="text-[15px] font-medium text-ink/60">for dinner</span></span>
                <span className="env-front" /><span className="env-flap" />
                <span className="env-seal"><Coin look={YOU} size={64} /></span>
              </div>
            </div>
            <div className="story-got amount" data-on={step === 3}>+$20</div>
            <Coin look={MAYA} size="clamp(96px,16.5vw,236px)" wink={step === 3} className="story-hop" />
          </div>
          <Coin look={PENNYWISE} size="clamp(44px,6vw,86px)" className="!absolute bottom-[calc(7vh+4px)] left-1/2 -translate-x-1/2 max-sm:!hidden" wink={step === 1} />
        </div>
      </Sky>
    </section>
  );
}
