"use client";

import { useEffect, useRef, useState } from "react";
import { INK } from "@/components/cast/shapes";
import { Someone, type Handle } from "@/components/cast/Someone";
import { Tube } from "@/components/cast/Tube";
import { useBox } from "@/lib/motion/box";
import { easeInOut, follow, mix, onFrame, part, pointer, still } from "@/lib/motion/frame";
import { onScroll } from "@/lib/motion/scroll";

const MOST = 60;
/** How far along the line an amount is, out of 1. */
const spot = (n: number) => 0.075 + (n / MOST) * 0.85;

/** Somebody asleep, a line you draw, and a payment you can push over it. */
export default function Limit() {
  const root = useRef<HTMLElement>(null), penny = useRef<Handle>(null), eyes = useRef<SVGSVGElement>(null), lid = useRef<HTMLDivElement>(null), touched = useRef(false);
  const [limit, setLimit] = useState(20), [pay, setPay] = useState(8);
  const awake = pay > limit, live = useRef(awake);
  live.current = awake;
  const { w, h } = useBox(root);

  // the first time, it shows what happens
  useEffect(() => {
    if (still()) return;
    let off = () => {}, t0 = 0, done = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || done) return;
      done = true;
      off = onFrame((now) => {
        t0 ||= now;
        const t = now - t0;
        if (touched.current || t > 6.2) return off();
        setPay(Math.round(t < 1.8 ? mix(8, 34, easeInOut(part(t, 0.4, 1.8))) : mix(34, 12, easeInOut(part(t, 4.2, 5.6)))));
      });
    }, { threshold: 0.75 });
    io.observe(root.current!);
    return () => { off(); io.disconnect(); };
  }, []);

  // eyes on the mask: shut until something is over the line, and then they follow you
  useEffect(() => {
    const el = eyes.current!, lids = [...el.querySelectorAll<SVGElement>("[data-lid]")], pupils = [...el.querySelectorAll<SVGElement>("[data-pupil]")];
    let shut = 1, x = 0, y = 0, blink = 3, off = () => {};
    const put = () => { for (const l of lids) l.setAttribute("transform", `translate(0 ${((shut - 1) * 80).toFixed(1)})`); for (const p of pupils) p.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`); };
    if (still()) { shut = live.current ? 0 : 1; put(); return; }
    const tick = (now: number, dt: number) => {
      if (now > blink + 0.14) blink = now + 2 + ((now * 5) % 3);
      const to = live.current ? (now > blink ? 1 : 0) : 1;
      shut += (to - shut) * follow(live.current ? 30 : 9, dt);
      const b = el.getBoundingClientRect(), dx = pointer.here ? pointer.x - b.left - b.width / 2 : -1, dy = pointer.here ? pointer.y - b.top - b.height / 2 : 0.6, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 120) * 13;
      x += ((dx / far) * k - x) * follow(16, dt); y += ((dy / far) * k - y) * follow(16, dt);
      put();
    };
    const io = new IntersectionObserver(([e]) => { off(); off = e.isIntersecting ? onFrame(tick) : () => {}; });
    io.observe(root.current!);
    // the room closes over the last one like an eyelid
    const stop = onScroll(root.current!, ({ top, h: vh }) => { lid.current!.style.transform = `scaleY(${Math.sin(Math.max(0, Math.min(1, top / vh)) * Math.PI).toFixed(4)})`; });
    return () => { off(); io.disconnect(); stop(); };
  }, []);
  useEffect(() => { if (still()) { const el = eyes.current!; el.querySelectorAll("[data-lid]").forEach((l) => l.setAttribute("transform", `translate(0 ${awake ? -80 : 0})`)); } }, [awake]);

  const was = useRef(pay), rest = useRef(0);
  useEffect(() => {
    const d = pay - was.current;
    was.current = pay;
    if (d) { penny.current?.turn(d < 0); penny.current?.stride(pay * 0.42); }
    penny.current?.act(awake ? "shrug" : d ? "run" : "stand", awake ? "oh" : "smile");
    clearTimeout(rest.current);
    if (!awake) rest.current = window.setTimeout(() => penny.current?.act("stand", "smile"), 160);
  }, [pay, awake]);

  const y = h * 0.86, tube = Math.max(24, w * 0.034), set = (f: (n: number) => void) => (e: { target: { value: string } }) => { touched.current = true; f(Number(e.target.value)); };
  return (
    <section ref={root} id="limit" className="night" data-awake={awake || undefined}>
      <div ref={lid} aria-hidden className="night-lid" />
      <div aria-hidden className="night-light" />
      <div className="night-words">
        <h2 className="big"><b>Sleep.</b> <span>Past ${limit}, it needs your face.</span></h2>
        <p>You draw the line, even at nothing. Go on, push one over it.</p>
      </div>
      <div aria-hidden className="night-man">
        <img src="/people/sleeper.webp" alt="" decoding="async" loading="lazy" />
        <svg ref={eyes} viewBox="0 0 220 110" className="night-eyes">
          {[52, 168].map((x, i) => (
            <g key={x}>
              <circle cx={x} cy="55" r="36" fill="#fff" />
              <g data-pupil><circle cx={x} cy="56" r="18" fill={INK} /><circle cx={x + 7} cy="49" r="6" fill="#fff" /></g>
              <clipPath id={`mask${i}`}><circle cx={x} cy="55" r="36" /></clipPath>
              <g clipPath={`url(#mask${i})`}><g data-lid><path d={`M${x - 50} -60H${x + 50}V96H${x - 50}Z`} fill="#1A4FC4" /><path d={`M${x - 24} 58Q${x} 80 ${x + 24} 58M${x - 13} 68L${x - 18} 78M${x + 13} 68L${x + 18} 78M${x} 70V81`} fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" /></g></g>
              <circle cx={x} cy="55" r="36" fill="none" stroke={INK} strokeWidth="7" />
            </g>
          ))}
        </svg>
        <span className="night-z" /><span className="night-z" /><span className="night-z" />
      </div>
      <svg aria-hidden className="absolute inset-0 h-full w-full overflow-visible"><Tube d={`M-60 ${y}H${w + 60}`} w={tube} /></svg>
      <div className="night-line" style={{ top: y - tube / 2 }}>
        <div aria-hidden className="night-gate" style={{ transform: `translate3d(${(spot(limit) * w).toFixed(1)}px,0,0)` }}><span><b>${limit}</b> is your line</span><i /></div>
        <div aria-hidden className="night-pay" style={{ transform: `translate3d(${(spot(pay) * w).toFixed(1)}px,0,0)` }}>
          <span style={{ marginLeft: Math.min(0, w - 24 - spot(pay) * w - Math.max(130, w * 0.125)) }}>{awake ? <>${pay}? Show me your face.</> : <>${pay}, sent.</>}</span>
          <Someone ref={penny} look={{ face: "smile", metal: "copper" }} size="100%" watch={false} />
        </div>
        <input type="range" min="0" max="50" step="5" value={limit} onChange={set(setLimit)} aria-label="Your daily limit" aria-valuetext={`$${limit}`} className="night-drag" data-top />
        <input type="range" min="1" max={MOST} value={pay} onChange={set(setPay)} aria-label="A payment to try" aria-valuetext={awake ? `$${pay}, needs your face` : `$${pay}, goes through`} className="night-drag" />
      </div>
      <p className="sr-only" aria-live="polite">{awake ? "Over the line. It needs your face." : ""}</p>
    </section>
  );
}
