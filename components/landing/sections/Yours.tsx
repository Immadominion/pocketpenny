"use client";

import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from "react";
import { Someone, type Handle } from "@/components/cast/Someone";
import { Tube } from "@/components/cast/Tube";
import { easeInOut, easeOut, follow, onFrame, still, whileSeen } from "@/lib/motion/frame";
import { onScroll } from "@/lib/motion/scroll";

/** Three promises, and each of them is something to try. */
export default function Yours() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (still()) return;
    const cols = [...root.current!.querySelectorAll<HTMLElement>(".promise")];
    // they come up one behind the other
    return onScroll(root.current!, ({ top, h, w }) => { if (w < 768) return; cols.forEach((c, i) => { c.style.transform = `translate3d(0,${(Math.max(0, top / h) * i * 34).toFixed(2)}svh,0)`; }); });
  }, []);
  return (
    <section ref={root} aria-label="It stays yours" className="promises">
      <Hold /><Back /><Key />
    </section>
  );
}
const Vow = ({ room, title, children, toy }: { room: string; title: string; children: ReactNode; toy: ReactNode }) => (
  <div className="promise" style={{ background: `var(--${room})` }}><div className="promise-toy">{toy}</div><h3 className="big">{title}</h3><p>{children}</p></div>
);

function Hold() {
  const fill = useRef<HTMLSpanElement>(null), who = useRef<Handle>(null), jump = useRef<HTMLDivElement>(null), down = useRef(false);
  const [said, setSaid] = useState("Hold me");
  useEffect(() => {
    let k = 0, gone = 0, off = onFrame((now, dt) => {
      if (gone) {
        const t = now - gone;
        jump.current!.style.transform = `translate3d(0,${(t < 0.7 ? -easeOut(t / 0.7) * 130 : t < 1.5 ? 90 - easeOut((t - 0.7) / 0.8) * 90 : 0).toFixed(1)}%,0)`;
        if (t > 1.5) { gone = 0; k = 0; who.current?.act("stand", "smile"); setSaid("Hold me"); }
        return;
      }
      if (!down.current && k === 0) return;
      k = Math.max(0, Math.min(1, k + dt * (down.current ? 0.9 : -2.6)));
      fill.current!.style.transform = `translate3d(${((k - 1) * 100).toFixed(1)}%,0,0)`;
      who.current?.act(k > 0 ? "tiptoe" : "stand", k > 0.6 ? "grin" : k > 0 ? "oh" : "smile"); who.current?.stride(now * 3 * k);
      if (k >= 1) { down.current = false; gone = now; setSaid("Sent"); who.current?.act("jump", "grin"); fill.current!.style.transform = "translate3d(-100%,0,0)"; }
    });
    return () => { off(); off = () => {}; };
  }, []);
  const go = (on: boolean) => () => { if (down.current && !on) setSaid("Not sent"); else if (on) setSaid("Keep holding"); down.current = on; };
  return (
    <Vow room="green" title="Hold to send." toy={<>
      <div ref={jump} className="hold-who"><Someone ref={who} look={{ face: "smile", metal: "copper" }} size="100%" /></div>
      <button type="button" className="fat hold" onPointerDown={go(true)} onPointerUp={go(false)} onPointerLeave={() => down.current && go(false)()} onPointerCancel={go(false)} onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); go(true)(); } }} onKeyUp={go(false)} onContextMenu={(e) => e.preventDefault()}><span ref={fill} aria-hidden /><b aria-live="polite">{said}</b></button>
    </>}>We read it back first. Let go and it stays.</Vow>
  );
}

function Back() {
  const string = useRef<SVGSVGElement>(null), end = useRef<HTMLDivElement>(null), who = useRef<Handle>(null), up = useRef(0);
  useEffect(() => {
    const lines = [...string.current!.querySelectorAll("path")], box = string.current!;
    let w = 0, h = 0, bar = 0;
    const size = () => { w = box.clientWidth; h = box.clientHeight; bar = end.current!.offsetWidth * 0.27; };
    const put = (k: number, sway: number) => {
      const y = h * (0.3 - 0.25 * k), x = w / 2 + sway;
      for (const l of lines) l.setAttribute("d", `M${w / 2} -60Q${w / 2} ${(y * 0.5).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}M${(x - bar).toFixed(1)} ${y.toFixed(1)}H${(x + bar).toFixed(1)}`);
      end.current!.style.transform = `translate3d(${sway.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    };
    size(); put(0, 0);
    const ro = new ResizeObserver(() => { size(); if (still()) put(0, 0); });
    ro.observe(box);
    if (still()) return () => ro.disconnect();
    const off = whileSeen(box, (now) => {
      const t = up.current ? now - up.current : 9;
      const k = t < 0.45 ? easeOut(t / 0.45) : t < 1.7 ? 1 : t < 2.8 ? 1 - easeInOut((t - 1.7) / 1.1) : 0;
      if (t > 2.8 && up.current && up.current !== -1) { up.current = 0; who.current?.act("hang", "smile"); }
      put(k, Math.sin(now * 1.5) * 26 * (1 - k * 0.8));
    });
    return () => { off(); ro.disconnect(); };
  }, []);
  return (
    <Vow room="pink" title="Call it back." toy={<>
      <svg ref={string} aria-hidden className="absolute inset-0 h-full w-full overflow-visible"><Tube d="M0 0" w={16} shine={false} /></svg>
      <div ref={end} className="back-who"><Someone ref={who} look={{ face: "flower", metal: "rose" }} act="hang" seed={2} size="100%" /></div>
      <button type="button" className="fat back" onClick={() => { up.current = performance.now() / 1_000; who.current?.act("hang", "grin"); }}>Come back</button>
    </>}>Not claimed yet? It&apos;s still yours. After 7 days it comes home by itself.</Vow>
  );
}

function Key() {
  const key = useRef<HTMLDivElement>(null), who = useRef<Handle>(null), held = useRef<{ x: number; y: number } | null>(null), b = useRef({ x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 });
  useEffect(() => {
    if (still()) return;
    return onFrame((_, dt) => {
      const p = b.current;
      if (held.current) { p.x += (p.tx - p.x) * follow(20, dt); p.y += (p.ty - p.y) * follow(20, dt); p.vx = p.vy = 0; }
      else if (Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.vx) + Math.abs(p.vy) < 0.2) return;
      else { p.vx += (-p.x * 320 - p.vx * 21) * dt; p.vy += (-p.y * 320 - p.vy * 21) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      key.current!.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) rotate(${(14 + p.x * 0.06).toFixed(2)}deg)`;
    });
  }, []);
  const grab = (e: Press<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX, y: e.clientY }; who.current?.act("carry", "flat"); };
  const pull = (e: Press) => { if (!held.current) return; const s = (v: number) => 70 * Math.tanh(v / 130); b.current.tx = s(e.clientX - held.current.x); b.current.ty = s(e.clientY - held.current.y); };
  const drop = () => { if (!held.current) return; held.current = null; who.current?.act("stand", "smirk"); };
  return (
    <Vow room="yellow" title="Your key stays put." toy={<>
      <div ref={key} className="key-it" onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}><img src="/people/atkey.webp" alt="" decoding="async" draggable={false} loading="lazy" /></div>
      <div className="key-who"><Someone ref={who} look={{ face: "tophat", metal: "silver" }} mouth="smirk" size="100%" /></div>
    </>}>It&apos;s made on your phone or laptop, and we don&apos;t have a copy. Go on, try to take it.</Vow>
  );
}
