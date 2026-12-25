"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Press } from "react";
import { Thing } from "@/components/cast/Head";
import type { Act } from "@/components/cast/rig";
import { TONES } from "@/components/cast/shapes";
import { Someone, type Handle } from "@/components/cast/Someone";
import { Tube } from "@/components/cast/Tube";
import { carryCard } from "@/lib/app/carried";
import { FACES, METALS, type Look } from "@/lib/looks";
import { useBox } from "@/lib/motion/box";
import { still, whileSeen } from "@/lib/motion/frame";
import { APP_URL } from "@/lib/site";

const COLOUR: Record<Look["metal"], string> = { copper: "Orange", gold: "Yellow", rose: "Pink", violet: "Violet", blue: "Blue", jade: "Green", silver: "Silver", night: "Night" };
const WEARS: Record<Look["face"], string> = { smile: "Nothing", cap: "Cap", phones: "Headphones", shades: "Shades", glasses: "Glasses", crown: "Crown", grad: "Graduation cap", tophat: "Top hat", sunhat: "Sun hat", bow: "Bow", flower: "Flower" };
/** How tall each thing is drawn, so all of them look the same size on the rail. */
const VIEW: Record<Look["face"], string> = { smile: "0 0 1 1", cap: "34 -8 212 112", phones: "8 16 224 142", shades: "26 74 188 80", glasses: "26 74 188 80", crown: "62 -22 122 96", grad: "14 -16 210 118", tophat: "28 -64 184 142", sunhat: "0 -18 240 106", bow: "92 0 128 84", flower: "122 0 104 104" };
const IDLE: Act[] = ["stand", "stand", "wave", "stand", "stand", "shrug", "stand", "stand"];

/** Make one here, and it is yours when you go in. The whole room takes its colour. */
export default function YourCard() {
  const router = useRouter(), root = useRef<HTMLElement>(null), me = useRef<Handle>(null), swing = useRef<HTMLDivElement>(null), rope = useRef<SVGSVGElement>(null), wash = useRef<HTMLSpanElement>(null);
  const [name, setName] = useState(""), [look, setLook] = useState<Look>({ face: "shades", metal: "violet", sky: "clock" }), [base, setBase] = useState<Look["metal"]>("violet"), [over, setOver] = useState<string | null>(null), [happy, setHappy] = useState(0);
  const { w, h } = useBox(root);
  const go = () => { carryCard(name.trim(), look); router.push(APP_URL); };
  const pick = (more: Partial<Look>, e?: { currentTarget: HTMLElement }) => {
    const next = { ...look, ...more };
    if (next.metal !== look.metal && e && !still()) {
      // the colour comes out of whoever was asked
      const r = root.current!.getBoundingClientRect(), b = e.currentTarget.getBoundingClientRect(), x = b.left + b.width / 2 - r.left, y = b.top + b.height / 2 - r.top, far = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) * 2.04, c = next.metal, el = wash.current!;
      setBase(look.metal);
      Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${far}px`, height: `${far}px`, background: TONES[c].base });
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ transform: "translate(-50%,-50%) scale(0)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1 }], { duration: 560, easing: "cubic-bezier(.3,0,.15,1)" }).finished.then(() => setBase(c), () => {});
    } else setBase(next.metal);
    setLook(next); setHappy((n) => n + 1);
  };
  useEffect(() => { if (!happy) return; me.current?.act("cheer", "grin"); const t = setTimeout(() => me.current?.act("stand", "smile"), 1_100); return () => clearTimeout(t); }, [happy]);

  // it hangs from the top on the blue line, and can be pulled about
  const held = useRef<{ x: number; y: number } | null>(null), at = useRef({ x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 });
  useEffect(() => {
    const el = swing.current!, paths = [...rope.current!.querySelectorAll("path")], b = at.current;
    const cx = el.offsetLeft + el.offsetWidth / 2, cy = el.offsetTop, wide = el.offsetWidth * 0.42, half = paths.length / 2;
    const put = () => {
      const x = cx + b.x, y = cy + b.y + 14;
      [-1, 1].forEach((side, i) => { const d = `M${(cx + side * wide).toFixed(1)} -80Q${(cx + side * 34 + b.x * 0.42).toFixed(1)} ${(y * 0.5).toFixed(1)} ${(x + side * 7).toFixed(1)} ${y.toFixed(1)}`; for (let k = 0; k < half; k++) paths[i * half + k].setAttribute("d", d); });
      el.style.transform = `translate3d(${b.x.toFixed(2)}px,${b.y.toFixed(2)}px,0) rotate(${(-b.x * 0.05).toFixed(3)}deg)`;
    };
    put();
    if (still()) return;
    let y0 = window.scrollY;
    const tick = (now: number, dt: number) => {
      const y = window.scrollY, push = Math.max(-60, Math.min(60, y - y0));
      y0 = y;
      if (held.current) { b.vx = (b.tx - b.x) * 18; b.vy = (b.ty - b.y) * 18; }
      else { b.vx += (-b.x * 46 - b.vx * 3.6 + Math.sin(now * 1.1) * 60 + push * 26) * dt; b.vy += (-b.y * 190 - b.vy * 11) * dt; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      put();
    };
    return whileSeen(root.current!, tick);
  }, [w, h]);
  const grab = (e: Press<HTMLDivElement>) => { if ((e.target as HTMLElement).closest("input")) return; e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX - at.current.x, y: e.clientY - at.current.y }; at.current.tx = at.current.x; at.current.ty = at.current.y; me.current?.act("jump", "oh"); };
  const pull = (e: Press) => { if (!held.current) return; const soft = (v: number, m: number) => m * Math.tanh(v / m); at.current.tx = soft(e.clientX - held.current.x, 240); at.current.ty = soft(e.clientY - held.current.y, 120); };
  const drop = () => { if (!held.current) return; held.current = null; me.current?.act("stand", "smile"); };

  return (
    <section ref={root} id="card" className="mine" data-look={look.metal} style={{ background: TONES[base].base }}>
      <span ref={wash} aria-hidden className="mine-wash" />
      <div className="mine-words">
        <h2 className="big">{name.trim() ? <>Hi,<br /><span style={{ fontSize: `${Math.min(1, 8.6 / (name.trim().length + 1))}em` }}>{name.trim()}.</span></> : <>This<br />one&apos;s you.</>}</h2>
        <p>Pick a colour and something to wear. It&apos;s who people see when your money lands.</p>
        <div role="group" aria-label="Something to wear" className="mine-rail">
          {FACES.filter((f) => f !== "smile").map((f) => (
            <button key={f} type="button" aria-label={WEARS[f]} title={WEARS[f]} aria-pressed={look.face === f} onClick={() => pick({ face: look.face === f ? "smile" : f })}><svg viewBox={VIEW[f]} aria-hidden><Thing face={f} /></svg></button>
          ))}
        </div>
        <button type="button" onClick={go} className="fat">Keep this one</button>
      </div>

      <svg ref={rope} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"><Tube d="M0 0" w={15} shine={false} /><Tube d="M0 0" w={15} shine={false} /></svg>
      <div ref={swing} className="mine-card" onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}>
        <i aria-hidden className="mine-clip" />
        <div className="mine-photo" style={{ background: TONES[look.metal].light }}><Someone ref={me} look={look} size="96%" shoes={look.metal === "copper" ? "#0B4FE0" : "#F0432A"} /></div>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={14} autoComplete="given-name" autoCapitalize="words" spellCheck={false} aria-label="Your name" placeholder="Your name" onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} style={{ "--fit": Math.min(1, 8.5 / Math.max(1, name.length)) } as CSSProperties} />
      </div>

      <div role="group" aria-label="Colour" className="mine-row">
        {METALS.map((m, i) => (
          <button key={m} type="button" aria-label={COLOUR[m]} title={COLOUR[m]} aria-pressed={look.metal === m} onClick={(e) => pick({ metal: m }, e)} onPointerEnter={() => setOver(m)} onPointerLeave={() => setOver(null)}>
            <Someone look={{ face: "smile", metal: m }} seed={i} act={look.metal === m ? "jump" : over === m ? "wave" : IDLE[i]} mouth={over === m || look.metal === m ? "grin" : "smile"} size="100%" shoes={m === "copper" ? "#0B4FE0" : "#F0432A"} />
          </button>
        ))}
      </div>
    </section>
  );
}
