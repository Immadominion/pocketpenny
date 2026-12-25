"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon } from "@/components/app/icons";
import { TAG_WORDS, Thing } from "@/components/app/tags";
import { Wave } from "@/components/app/Wave";
import { tagOf } from "@/lib/looks";

const NOTES = [
  { who: "@jay", much: 14, words: "Taxi from the airport. Jay paid first." },
  { who: "@noor", much: 26, words: "Dinner with the girls, my half." },
  { who: "@sam", much: 35, words: "Birthday present for Mum." },
  { who: "@leo", much: 9, words: "Wifi, December." },
].map((n, i) => ({ ...n, tag: tagOf(n.words), wave: Array.from({ length: 44 }, (_, k) => 0.16 + 0.84 * Math.abs(Math.sin(k * (0.55 + i * 0.13)) * Math.sin(k * 0.21 + i))) }));
const TINT = { ride: "#FFD66B", food: "#FFB27A", gift: "#F59A8C", bills: "#8FD6B4", rent: "#9CC7F0", fun: "#F3A2BE", work: "#B9A5EC", other: "#D3D4DA" };
const LONG = 3_000;

/** Says what a payment was for, and watches it find its place. */
export default function Voice() {
  const root = useRef<HTMLElement>(null);
  const [at, setAt] = useState(0), [p, setP] = useState(0), [seen, setSeen] = useState(false);
  useEffect(() => { const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.4 }); io.observe(root.current!); return () => io.disconnect(); }, []);
  useEffect(() => {
    if (!seen) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setP(1);
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = (now - t0) / LONG;
      setP(Math.min(1, k));
      if (k < 1.5) raf = requestAnimationFrame(tick); else { setP(0); setAt((i) => (i + 1) % NOTES.length); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, at]);

  const note = NOTES[at], words = note.words.split(" "), done = p >= 1;
  const shown = NOTES.filter((_, i) => i < at || (i === at && done)), sum = shown.reduce((n, x) => n + x.much, 0);
  return (
    <section ref={root} id="notes" className="bg-[#FFF3E6] py-[16vh]">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 lg:grid-cols-[1fr_520px]">
        <div>
          <h2 className="max-w-[9ch] font-display text-[clamp(48px,7.4vw,100px)] font-bold leading-[0.92] tracking-[-0.03em]">What was that ${note.much} for?</h2>
          <p className="mt-6 max-w-[30ch] text-[clamp(18px,1.7vw,21px)] font-medium leading-snug text-ink/65">Say it while you still remember. We write it down, sort it, and add it up.</p>
        </div>
        <div aria-hidden>
          <div className="rounded-[34px] bg-night p-5 text-white shadow-[0_40px_70px_-40px_rgb(120_60_10/0.6)]">
            <p className="flex items-baseline justify-between px-2 text-[17px] font-bold"><span>{note.who}</span><span className="amount text-[34px]">${note.much}</span></p>
            <div className="mt-4 flex items-center gap-4 rounded-[24px] bg-white/10 p-3">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-night"><MicIcon className="h-7 w-7" /></span>
              <Wave wave={note.wave} past={p} className="min-w-0 flex-1" />
              <Thing key={`${at}${done}`} tag={done ? note.tag : "other"} size={46} className={done ? "enter" : "opacity-0"} />
            </div>
            <p className="min-h-[64px] px-2 pb-1 pt-4 text-[22px] font-medium leading-snug">{words.map((w, i) => <span key={`${at}-${i}`} className="transition-opacity duration-200" style={{ opacity: p * (words.length + 1) > i + 1 || done ? 1 : 0.16 }}>{w} </span>)}</p>
          </div>
          <div className="mt-12 flex h-[92px] items-end gap-1.5">
            {shown.map((n) => (
              <div key={n.who} className="enter relative h-[68px] min-w-[52px] text-center" style={{ flexGrow: n.much, flexBasis: 0 }}>
                <Thing tag={n.tag} size={50} className="absolute left-1/2 top-0 z-[1] -translate-x-1/2" />
                <span className="absolute inset-x-0 bottom-0 h-8 rounded-[11px]" style={{ background: TINT[n.tag] }} />
                <span className="absolute inset-x-0 top-full pt-1.5 text-[15px] font-bold">{TAG_WORDS[n.tag]}</span>
              </div>
            ))}
          </div>
          <p className="mt-10 min-h-[36px] text-[17px] font-medium text-ink/60">{sum > 0 && <><span className="amount mr-2 text-[32px] text-ink">${sum}</span>this week</>}</p>
        </div>
      </div>
    </section>
  );
}
