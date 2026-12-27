"use client";

import { useEffect, useRef, useState } from "react";
import { Someone, type Handle } from "@/components/cast/Someone";
import { TAIL_AT, Tube } from "@/components/cast/Tube";
import { P } from "@/components/app/Money";
import { clamp, easeInOut, easeOut, mix, onFrame, part, still } from "@/lib/motion/frame";
import { onScroll } from "@/lib/motion/scroll";

const STEPS = ["Type their @.", "They get a message.", "They log in with it.", "It's theirs."];
type Size = { w: number; h: number };

/** Everything that depends on the size of the window, worked out once. */
function lay({ w, h }: Size) {
  // the @ on the first screen, so that its tail is the start of the road
  const small = w < 768, at = small ? Math.min(w * 0.94, h * 0.5) : w * 0.56, tube = at * 0.104, x0 = (small ? (w - at) / 2 : w * 0.455) + at * TAIL_AT;
  const y = h * (small ? 0.87 : 0.85), r = Math.min(h * 0.16, w * 0.3), loop = w * (small ? 2.02 : 2.06), R = h * (small ? 0.135 : 0.165);
  const ada = { h: h * (small ? 0.7 : 0.9), w: 0 }; ada.w = ada.h * (913 / 1563);
  const adaX = 4 * w - ada.w - (small ? (w - ada.w) / 2 : w * 0.09), palm = { x: adaX + ada.w * 0.53, y: h - ada.h * 0.475 };
  const lip = { x: Math.max(3 * w + w * 0.06, palm.x - w * (small ? 0.5 : 0.36)), y: y - h * 0.17 };
  const road = `M${x0} ${-h}V${y - r}A${r} ${r} 0 0 0 ${x0 + r} ${y}`
    + `C${w * 1.3} ${y} ${w * 1.36} ${y - h * 0.045} ${w * 1.56} ${y - h * 0.045}S${w * 1.8} ${y} ${loop} ${y}`
    + `A${R} ${R} 0 0 0 ${loop} ${y - 2 * R}A${R} ${R} 0 0 0 ${loop} ${y}`
    + `H${lip.x - w * 0.22}C${lip.x - w * 0.1} ${y} ${lip.x - w * 0.05} ${lip.y + h * 0.05} ${lip.x} ${lip.y}`;
  const top = Math.min(lip.y, palm.y) - h * 0.24, leap = `M${lip.x} ${lip.y}Q${mix(lip.x, palm.x, 0.45)} ${top} ${palm.x} ${palm.y}`;
  return { w, h, small, tube, road, leap, y, loop, R, ada, adaX, palm, who: Math.min(h * 0.2, w * 0.34), wire: y - h * 0.045 };
}
const SPOTS = 700;
/** Where the feet are, all the way along. Asking the drawing in every frame would be slow. */
function walk(road: SVGPathElement, leap: SVGPathElement, tube: number) {
  const a = road.getTotalLength(), b = leap.getTotalLength(), all = a + b, xs = new Float32Array(SPOTS + 1), ys = new Float32Array(SPOTS + 1), turn = new Float32Array(SPOTS + 1);
  for (let i = 0; i <= SPOTS; i++) {
    const s = (i / SPOTS) * all, on = s <= a, p = on ? road.getPointAtLength(s) : leap.getPointAtLength(s - a), q = on ? road.getPointAtLength(Math.min(a, s + 2)) : leap.getPointAtLength(Math.min(b, s - a + 2)), o = on && s + 2 > a ? road.getPointAtLength(a - 2) : null;
    const an = o ? Math.atan2(p.y - o.y, p.x - o.x) : Math.atan2(q.y - p.y, q.x - p.x), up = on ? tube * 0.5 : tube * 0.5 * (1 - (s - a) / b);
    // on top of the line is to the left of where it is going
    xs[i] = p.x + Math.sin(an) * up; ys[i] = p.y - Math.cos(an) * up; turn[i] = on ? an : an * 0.35;
  }
  // the camera follows, and does not go round in the loop
  const cam = new Float32Array(SPOTS + 1), wide = Math.round(SPOTS * 0.07);
  for (let i = 0; i <= SPOTS; i++) { let n = 0, sum = 0; for (let k = -wide; k <= wide; k++) { const j = Math.min(SPOTS, Math.max(0, i + k)); sum += xs[j]; n++; } cam[i] = sum / n; }
  for (let i = 1; i <= SPOTS; i++) cam[i] = Math.max(cam[i], cam[i - 1]);
  return { xs, ys, turn, cam, jump: a / all, all };
}

/** Four rooms in a row, and one line through them. The scroll runs along it. */
export default function HowItWorks() {
  const root = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null), runner = useRef<HTMLDivElement>(null), penny = useRef<Handle>(null);
  const road = useRef<SVGPathElement>(null), leap = useRef<SVGPathElement>(null), finger = useRef<HTMLImageElement>(null), cap = useRef<HTMLImageElement>(null), bird = useRef<HTMLDivElement>(null), said = useRef<HTMLDivElement>(null), key = useRef<HTMLDivElement>(null), ada = useRef<HTMLImageElement>(null), boom = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<Size>({ w: 1440, h: 800 }), [flat, setFlat] = useState(false);
  const L = lay(size);

  useEffect(() => {
    setFlat(still());
    const on = () => setSize((s) => { const w = document.documentElement.clientWidth, h = root.current!.querySelector<HTMLElement>(".how-stage")!.offsetHeight; return s.w === w && s.h === h ? s : { w, h }; });
    const ro = new ResizeObserver(on);
    ro.observe(root.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const way = walk(road.current!, leap.current!, L.tube), { w, h } = L, words = [...track.current!.querySelectorAll<HTMLElement>("[data-words]")];
    let target = 0, at = 0, was = 0, swing = 0, speed = 0, cam = 0, off = () => {};
    const show = (k: number, dt: number) => {
      const f = clamp(k) * SPOTS, i = Math.min(SPOTS - 1, Math.floor(f)), m = f - i, x = mix(way.xs[i], way.xs[i + 1], m), y = mix(way.ys[i], way.ys[i + 1], m);
      const d = way.turn[i + 1] - way.turn[i], turn = way.turn[i] + (Math.abs(d) > 3 ? 0 : d * m);
      const old = cam;
      // it waits in the first room until the key is down, then catches up
      cam = clamp(mix(way.cam[i], way.cam[i + 1], m) - w * (L.small ? 0.42 : 0.36), 0, 3 * w) * easeInOut(part(k, 0.13, 0.36));
      track.current!.style.transform = `translate3d(${(-cam).toFixed(1)}px,0,0)`;
      runner.current!.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${turn.toFixed(4)}rad)`;
      const air = k > way.jump + 0.002, there = k > 0.992;
      penny.current?.act(there ? "cheer" : air ? "jump" : Math.abs(turn) > 1.2 && k < 0.2 ? "jump" : Math.abs(speed) > 0.012 ? "run" : "stand", there || air ? "grin" : "smile");
      penny.current?.stride((k * way.all) / (L.who * 0.92));
      if (Math.abs(speed) > 0.012) penny.current?.turn(speed < 0);
      words.forEach((el, n) => { el.style.transform = `translate3d(${((n * w - cam) * 0.16).toFixed(1)}px,0,0)`; });
      // the finger comes down, and the key goes with it
      const down = part(k, 0.05, 0.14), press = down < 0.7 ? easeInOut(down / 0.7) : 1 - easeOut((down - 0.7) / 0.3) * 0.12, push = clamp((press - 0.86) / 0.14);
      finger.current!.style.transform = `translate3d(0,${(-(1 - press) * h * 0.34 + push * h * 0.018).toFixed(1)}px,0)`;
      cap.current!.style.transform = `translate3d(0,${(push * h * 0.018).toFixed(1)}px,0) scale(${(1 + push * 0.012).toFixed(3)},${(1 - push * 0.045).toFixed(3)})`;
      // the pigeon hops when somebody runs past
      const near = 1 - clamp(Math.abs(x - w * 1.6) / (w * 0.13)), read = part(cam, w * 0.52, w * 0.8);
      bird.current!.style.transform = `translate3d(0,${(-Math.sin(near * Math.PI * 0.5) * h * 0.06).toFixed(1)}px,0) rotate(${(-near * 5).toFixed(2)}deg)`;
      said.current!.style.transform = `scale(${easeOut(read).toFixed(3)}) rotate(${((1 - easeOut(read)) * -14 - 3).toFixed(1)}deg)`;
      // the key hangs, and swings with the speed of the page
      const pull = (cam - old) / Math.max(dt, 0.008) / w;
      swing += (clamp(pull * 16, -24, 24) - swing) * (1 - Math.exp(-4 * dt));
      key.current!.style.transform = `rotate(${swing.toFixed(2)}deg)`;
      const hit = part(k, 0.985, 1);
      ada.current!.style.transform = `translate3d(0,${(Math.sin(hit * Math.PI) * h * 0.012).toFixed(1)}px,0)`;
      boom.current!.style.transform = `translate(-50%,-50%) scale(${easeOut(hit).toFixed(3)})`;
    };
    if (still()) { show(1, 1); track.current!.style.transform = ""; words.forEach((el) => { el.style.transform = ""; }); return; }
    const tick = (_: number, dt: number) => {
      const next = at + (target - at) * (1 - Math.exp(-14 * dt)), v = (next - at) / Math.max(dt, 0.008);
      speed += (v - speed) * (1 - Math.exp(-12 * dt));
      at = Math.abs(target - next) < 0.00002 ? target : next;
      if (at !== was || Math.abs(speed) > 0.0005 || Math.abs(swing) > 0.05) show(at, dt);
      was = at;
    };
    show(0, 1);
    const stop = onScroll(root.current!, ({ top, h: vh, held }) => { target = top > 0 ? clamp(1 - top / vh) * 0.045 : 0.045 + clamp(held / 0.965) * 0.955; });
    const io = new IntersectionObserver(([e]) => { off(); off = e.isIntersecting ? onFrame(tick) : () => {}; });
    io.observe(root.current!);
    return () => { off(); io.disconnect(); stop(); };
  }, [L.w, L.h]); // eslint-disable-line react-hooks/exhaustive-deps

  const { w, h } = L;
  return (
    <section ref={root} id="how-it-works" className="how" data-flat={flat || undefined}>
      <h2 className="sr-only">How it works</h2>
      <div className="how-stage" {...(flat ? { tabIndex: 0, role: "group", "aria-label": "How it works, four steps, side by side" } : {})}>
        <div ref={track} className="how-track">
          <ol className="contents">
            {STEPS.map((s, i) => <li key={s} className="how-room" data-room={i + 1}><p data-words className="big how-words">{s}</p></li>)}
          </ol>
          <div aria-hidden className="how-press"><img ref={cap} src="/people/keycap.webp" alt="" decoding="async" className="how-cap" /><div className="how-hand"><img ref={finger} src="/people/finger.webp" alt="" decoding="async" className="how-finger" /></div></div>
          <div aria-hidden className="how-bird" style={{ bottom: h - L.wire + L.tube * 0.26 }}>
            <div ref={bird} className="origin-bottom"><img src="/people/pigeon.webp" alt="" decoding="async" loading="lazy" /></div>
            <div ref={said} className="how-said">Maya sent you <b><P cents={350} /></b><small>100 pennies = $1</small></div>
          </div>
          <div aria-hidden ref={key} className="how-key"><i /><img src="/people/atkey.webp" alt="" decoding="async" loading="lazy" /></div>
          <img ref={ada} aria-hidden src="/people/ada.webp" alt="" decoding="async" loading="lazy" className="how-ada" style={{ left: L.adaX, height: L.ada.h }} />
          <svg aria-hidden width={4 * w} height={h} viewBox={`0 0 ${4 * w} ${h}`} className="absolute left-0 top-0 overflow-visible"><Tube d={L.road} w={L.tube} /><path ref={road} d={L.road} fill="none" /><path ref={leap} d={L.leap} fill="none" /></svg>
          <svg ref={boom} aria-hidden viewBox="0 0 200 200" className="how-boom" style={{ left: L.palm.x, top: L.palm.y - L.who * 0.55, width: L.who * 2.3 }}>{/* to the sides only: her face is above and her hands are below */[60, 90, 120, 240, 270, 300].map((a) => <path key={a} d="M100 6V30" transform={`rotate(${a} 100 100)`} stroke="#141210" strokeWidth="8" strokeLinecap="round" />)}</svg>
          <div ref={runner} className="how-runner" style={{ width: L.who }}><Someone ref={penny} look={{ face: "smile", metal: "copper" }} act="run" watch={false} size="100%" /></div>
        </div>
      </div>
    </section>
  );
}
