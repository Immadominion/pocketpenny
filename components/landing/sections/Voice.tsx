"use client";

import { useEffect, useRef } from "react";
import { P, Sign } from "@/components/app/Money";
import { TAG_WORDS } from "@/components/app/tags";
import { Someone, type Handle } from "@/components/cast/Someone";
import { Tube } from "@/components/cast/Tube";
import { tagOf, type Look } from "@/lib/looks";
import { count } from "@/lib/money";
import { useBox } from "@/lib/motion/box";
import { clamp, easeInOut, easeOut, follow, mix, onFrame, part, still } from "@/lib/motion/frame";
import { onScroll } from "@/lib/motion/scroll";

/** Everybody looks at the words, so where they stand depends on which way they look. */
const NOTES = ([
  { who: "sam", much: 950, say: "Birthday present for Mum.", room: "pink", side: "left", metal: "rose", face: "bow" },
  { who: "jay", much: 740, say: "Taxi from the airport.", room: "tomato", side: "right", metal: "gold", face: "cap" },
  { who: "leo", much: 600, say: "Wifi. December.", room: "yellow", side: "left", metal: "violet", face: "smile" },
  { who: "noor", much: 820, say: "Dinner with the girls, my half.", room: "lilac", side: "right", metal: "jade", face: "phones" },
] as const).map((n) => ({ ...n, words: n.say.split(" "), tag: TAG_WORDS[tagOf(n.say)], look: { face: n.face, metal: n.metal } as Pick<Look, "face" | "metal"> }));
const TOTAL = NOTES.reduce((n, x) => n + x.much, 0), MOST = Math.max(...NOTES.map((n) => n.much));

/* In screens of scroll: the hole is open at OPEN, each of them has the floor for TURN, and then they are added up. */
const OPEN = 0.72, TURN = 0.92, WIPE = 0.4, SUM = OPEN + TURN * NOTES.length, LONG = SUM + 1.15;
/** The side of a curtain, 1000 tall and 100 wide: the line, with the next colour behind it. */
const EDGE = "M50 -60C112 90 -12 210 50 340S112 610 50 720S-10 930 50 1060", FLAT = "M-60 50C90 -12 210 112 340 50S610 -12 720 50S930 110 1060 50S1300 -10 1420 50S1700 110 1800 50S1960 0 2060 50";

/** The same side as a hole to look through, for a window this big. The curtain is a line's width wider than the window on both sides. */
function hole(w: number, h: number, flip: boolean) {
  const k = h / 1000, all = w + 228 * k, P = EDGE.replace("S112 610 50 720", "C112 470 112 610 50 720").replace("S-10 930 50 1060", "C-12 830 -10 930 50 1060");
  let i = 0;
  const d = P.replace(/-?\d+/g, (n) => { const v = Number(n) * k; return (i++ % 2 ? v : flip ? all - v : v).toFixed(1); });
  return `path("${d}H${flip ? 0 : all.toFixed(1)}V${(-60 * k).toFixed(1)}Z")`;
}

function Edge({ room, flip, lying }: { room: string; flip?: boolean; lying?: boolean }) {
  return (
    <svg aria-hidden viewBox={lying ? "0 0 2000 100" : "0 0 100 1000"} className="curtain-edge" data-lying={lying || undefined} data-flip={flip || undefined}>
      {lying && <path d={`${FLAT}V120H-60Z`} fill={`var(--${room})`} />}
      <Tube d={lying ? FLAT : EDGE} w={lying ? 52 : 44} />
    </svg>
  );
}

/** One question, four people, and what became of it. */
export default function Voice() {
  const root = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), sum = useRef<HTMLDivElement>(null), total = useRef<HTMLSpanElement>(null), penny = useRef<Handle>(null), runner = useRef<HTMLDivElement>(null);
  const rooms = useRef<(HTMLDivElement | null)[]>([]), bars = useRef<(HTMLDivElement | null)[]>([]);
  const { w, h, flat } = useBox(stage);

  useEffect(() => {
    if (still()) return;
    const el = stage.current!, small = w < 768;
    const parts = rooms.current.map((r) => ({ in: r!.querySelector<HTMLElement>("[data-in]")!, who: r!.querySelector<HTMLElement>("[data-who]")!, ask: r!.querySelector<HTMLElement>("[data-ask]")!, said: r!.querySelector<HTMLElement>("[data-said]")!, words: [...r!.querySelectorAll<HTMLElement>("[data-word]")], line: [...r!.querySelectorAll<SVGPathElement>("[data-line] path")], on: -1 }));
    const inside = sum.current!.querySelector<HTMLElement>("[data-in]")!, lineY = h * (small ? 0.9 : 0.86), tall = h * 0.075;
    let t = 0, at = 0, loud = 0, x = -1, strides = 0, seen = "", off = () => {};
    // the line, talking: high in the middle of a word and still at both ends of the page
    const wave = (now: number, a: number) => {
      const N = 12, p: [number, number][] = [];
      for (let i = 0; i <= N; i++) { const u = i / N, env = Math.sin(u * Math.PI) ** 0.6; p.push([mix(-w * 0.05, w * 1.05, u), lineY + Math.sin(u * 15 - now * 7) * Math.sin(u * 7.3 + now * 3.1) * tall * a * env]); }
      let d = `M${p[0][0].toFixed(0)} ${p[0][1].toFixed(1)}`;
      for (let i = 0; i < N; i++) { const [ax, ay] = p[Math.max(0, i - 1)], [bx, by] = p[i], [cx, cy] = p[i + 1], [ex, ey] = p[Math.min(N, i + 2)]; d += `C${(bx + (cx - ax) / 6).toFixed(0)} ${(by + (cy - ay) / 6).toFixed(1)} ${(cx - (ex - bx) / 6).toFixed(0)} ${(cy - (ey - by) / 6).toFixed(1)} ${cx.toFixed(0)} ${cy.toFixed(1)}`; }
      return d;
    };
    const yAt = (now: number, a: number, px: number) => { const u = clamp((px + w * 0.05) / (w * 1.1)); return lineY + Math.sin(u * 15 - now * 7) * Math.sin(u * 7.3 + now * 3.1) * tall * a * Math.sin(u * Math.PI) ** 0.6; };
    const tick = (now: number, dt: number) => {
      const was = at;
      at += (t - at) * follow(16, dt);
      if (Math.abs(t - at) < 0.0004) at = t;
      // 1. a hole opens in the heap
      const open = easeInOut(part(at, 0.02, OPEN)), r = open * Math.hypot(w, h) * 1.02;
      const clip = open >= 1 ? "none" : `circle(${r.toFixed(0)}px at 50% ${mix(82, 46, open).toFixed(1)}%)`;
      if (clip !== seen) { el.style.clipPath = clip; el.style.visibility = open <= 0.0005 ? "hidden" : "visible"; seen = clip; }
      // 2. one after the other, from the side they are not standing on
      let talk = 0, floor = 0;
      parts.forEach((p, i) => {
        const start = OPEN + TURN * i, k = i ? easeInOut(part(at, start - WIPE, start)) : 1, gone = part(at, start + TURN - WIPE, start + TURN) >= 1 && (i < NOTES.length - 1 || at > SUM);
        const room = rooms.current[i]!, show = k > 0 && !gone, dir = NOTES[i].side === "right" ? -1 : 1;
        if (room.dataset.show !== String(show)) { room.dataset.show = String(show); room.style.visibility = show ? "visible" : "hidden"; }
        if (!show) return;
        if (k > 0.5) floor = i;
        const from = i ? (1 - k) * dir * 118 : 0;
        room.style.transform = `translate3d(${from.toFixed(3)}%,0,0)`;
        p.in.style.transform = `translate3d(${(-from * 0.72).toFixed(3)}%,0,0)`;
        const mine = part(at, start - 0.2, start + TURN - 0.05);
        p.who.style.transform = `translate3d(${((1 - easeOut(part(at, start - WIPE, start + 0.1))) * dir * -w * 0.1).toFixed(1)}px,${((0.5 - mine) * h * 0.03).toFixed(1)}px,0)`;
        p.ask.style.transform = `translate3d(0,${((0.5 - mine) * h * 0.11).toFixed(1)}px,0)`;
        const told = part(at, start - 0.02, start + TURN * 0.42), n = Math.round(told * p.words.length + 0.35 * Math.sign(told));
        if (n !== p.on) { p.words.forEach((s, j) => { s.dataset.on = String(j < n); }); p.said.dataset.on = String(n > 0); p.on = n; }
        if (k > 0.5 && told > 0 && told < 1) talk = 1;
      });
      loud += ((talk && Math.abs(at - was) > 0.0002 ? 1 : talk ? 0.55 : 0.08) - loud) * follow(6, dt);
      const d = wave(now, loud);
      parts.forEach((p, i) => { if (rooms.current[i]!.dataset.show === "true") for (const l of p.line) l.setAttribute("d", d); });
      // 3. somebody writes it down, on whichever side there is room
      const to = NOTES[floor].side === "right" ? w * (small ? 0.14 : 0.065) : w * (small ? 0.86 : 0.935);
      if (x < 0) x = to;
      const step = clamp((to - x) * 3.4, -w * 1.5, w * 1.5) * dt;
      x += step; strides += Math.abs(step) / (h * 0.15);
      const fast = Math.abs(step) / dt > w * 0.05;
      penny.current?.turn(fast ? step < 0 : x > w / 2); penny.current?.stride(strides); penny.current?.act(fast ? "run" : talk ? "point" : "stand", talk ? "oh" : "smile");
      runner.current!.style.transform = `translate3d(${x.toFixed(1)}px,${(yAt(now, loud, x) - h * 0.03).toFixed(1)}px,0)`;
      // 4. all of it, added up
      const s = easeInOut(part(at, SUM - WIPE, SUM + 0.05));
      sum.current!.style.transform = `translate3d(0,${((1 - s) * 114).toFixed(3)}%,0)`;
      sum.current!.style.visibility = s > 0 ? "visible" : "hidden";
      inside.style.transform = `translate3d(0,${(-(1 - s) * 60).toFixed(3)}%,0)`;
      let sofar = 0;
      bars.current.forEach((b, i) => { const g = easeOut(part(at, SUM - 0.1 + i * 0.09, SUM + 0.5 + i * 0.09)); b!.style.transform = `translate3d(${((g - 1) * 100).toFixed(2)}%,0,0)`; sofar += g * NOTES[i].much; });
      total.current!.textContent = count(Math.round(sofar));
    };
    const stop = onScroll(root.current!, ({ top, h: vh }) => { t = -top / vh; });
    // the pictures are unpacked before their turn, not in it
    const io = new IntersectionObserver(([e]) => { off(); off = () => {}; if (!e.isIntersecting) return; off = onFrame(tick); for (const p of parts) (p.who as HTMLImageElement).decode().catch(() => {}); });
    io.observe(root.current!);
    return () => { off(); io.disconnect(); stop(); };
  }, [w, h]);

  return (
    <section ref={root} id="notes" className="say" data-flat={flat || undefined} style={{ height: flat ? undefined : `${(LONG + 1) * 100}svh` }}>
      <div ref={stage} className="say-stage">
        {NOTES.map((n, i) => (
          <div key={n.who} ref={(e) => { rooms.current[i] = e; }} className="curtain" data-side={n.side}>
            <div className="curtain-in" data-wide style={{ background: `var(--${n.room})`, clipPath: i && !flat ? hole(w, h, n.side === "right") : undefined }}><div data-in className="say-room">
              <div data-ask className="say-ask">
                {i ? <p className="big">What was that <P cents={n.much} /> for?</p> : <h2 className="big">What was that <P cents={n.much} /> for?</h2>}
              </div>
              <svg data-line aria-hidden className="absolute inset-0 h-full w-full overflow-visible"><Tube d={`M0 ${h * 0.86}H${w}`} w={Math.max(22, w * 0.03)} shine={false} /></svg>
              <img data-who src={`/people/${n.who}.webp`} alt="" decoding="async" loading="lazy" className="say-who" />
              <p data-said className="say-said">{n.words.map((x, j) => <span key={j} data-word>{x} </span>)}</p>
            </div></div>
            {i > 0 && <Edge room={n.room} flip={n.side === "right"} />}
          </div>
        ))}
        <div ref={runner} aria-hidden className="say-penny"><Someone ref={penny} look={{ face: "smile", metal: "copper" }} size="100%" watch={false} /></div>
        <div ref={sum} className="curtain say-sum" data-sum>
          <Edge room="white" lying />
          <div className="curtain-in"><div data-in className="say-sum-in">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end md:gap-6">
              <h3 className="big max-w-[8.4em] text-[clamp(38px,5.6vw,92px)]">Say it. It&apos;s written down, sorted and added up.</h3>
              <p className="big shrink-0 whitespace-nowrap text-[clamp(56px,10vw,170px)] tabular-nums md:text-right"><Sign /><span ref={total}>{count(TOTAL)}</span><span className="sr-only"> pennies</span></p>
            </div>
            <ul className="say-bars">
              {NOTES.map((n, i) => (
                <li key={n.who} style={{ width: `${w < 768 ? 38 + (n.much / MOST) * 36 : 13 + (n.much / MOST) * 69}%` }}>
                  <div ref={(e) => { bars.current[i] = e; }} className="say-bar">
                    <span style={{ background: `var(--${n.room})` }}><b>{n.tag}</b><b><P cents={n.much} /></b></span>
                    <Someone look={n.look} act={i % 2 ? "sit" : "cheer"} mouth="grin" seed={i} size="auto" className="say-rider" />
                  </div>
                </li>
              ))}
            </ul>
          </div></div>
        </div>
      </div>
    </section>
  );
}
