"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import type { Friend } from "@/lib/app/types";
import { PlusIcon } from "./icons";

const MOST = 6;
/** Everybody you know, standing on the box. Pick one and the box is about them. Pocketpenny stands there too: flip it. */
export function Crew({ people, picked, onPick, onNew }: { people: Friend[]; picked?: string; onPick(p: Friend): void; onNew(): void }) {
  const row = useRef<HTMLDivElement>(null);
  const [wink, setWink] = useState(-1), [flip, setFlip] = useState(false), [side, setSide] = useState<string | null>(null);
  const shown = people.slice(0, MOST), n = shown.length + 1;

  // left alone, one of them winks now and then
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t = 0;
    const again = () => { t = window.setTimeout(() => { setWink(Math.floor(Math.random() * n)); t = window.setTimeout(() => { setWink(-1); again(); }, 240); }, 2_800 + Math.random() * 3_600); };
    again();
    return () => clearTimeout(t);
  }, [n]);
  // and they lean to where the pointer is
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let raf = 0;
    const lean = (e: PointerEvent) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => row.current?.querySelectorAll<HTMLElement>(".crew-one").forEach((el) => {
      const b = el.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2);
      el.style.setProperty("--look", `${Math.max(-11, Math.min(11, dx / 34)).toFixed(1)}deg`);
    })); };
    window.addEventListener("pointermove", lean, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", lean); };
  }, []);

  const toss = useCallback(() => {
    if (flip) return;
    setFlip(true); setSide(null);
    window.setTimeout(() => { setFlip(false); setSide(crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? "Heads" : "Tails"); }, 900);
  }, [flip]);
  useEffect(() => { if (!side) return; const t = window.setTimeout(() => setSide(null), 2_600); return () => clearTimeout(t); }, [side]);

  const size = "clamp(58px, 6.4vw, 78px)";
  return (
    <div ref={row} className="crew no-scrollbar">
      <button type="button" className="crew-one winks" aria-label="Flip a coin" data-flip={flip} data-says={!!side} onClick={toss}>
        <span className="crew-name" aria-live="polite">{side ?? "Flip me"}</span>
        <Coin look={PENNYWISE} size={size} wink={wink === 0 || !!side} />
      </button>
      {shown.map((p, i) => (
        <button key={p.id} type="button" className="crew-one winks" aria-label={`Pay ${p.name}`} data-picked={picked === p.id} onClick={() => onPick(p)}>
          <span className="crew-name">{p.name}</span>
          <Coin look={p.look} size={size} wink={wink === i + 1 || picked === p.id} />
        </button>
      ))}
      <button type="button" className="crew-one" aria-label="Pay somebody new" onClick={onNew}>
        <span className="crew-name">Somebody new</span>
        <span className="grid place-items-center rounded-full bg-white/70 text-night shadow-[inset_0_0_0_2.5px_rgb(10_10_10/0.12)]" style={{ width: size, height: size }}><PlusIcon className="h-7 w-7" /></span>
      </button>
    </div>
  );
}
