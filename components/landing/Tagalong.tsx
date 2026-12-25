"use client";

import { useEffect, useRef } from "react";
import { Coin, PENNYWISE } from "@/components/coin/Coin";

const SIZE = 30, TURN = 360 / (Math.PI * SIZE);
/** Pennywise, rolling after the pointer. It winks when they click, and gets out of the way of anything they can press. */
export function Tagalong() {
  const me = useRef<HTMLSpanElement>(null), body = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const el = me.current!, coin = body.current!.firstElementChild as HTMLElement;
    let raf = 0, at: [number, number] | null = null, to: [number, number] = [0, 0], turned = 0, wink = 0;
    const tick = () => {
      const dx = (to[0] - at![0]) * 0.14, dy = (to[1] - at![1]) * 0.14;
      at = [at![0] + dx, at![1] + dy];
      turned += dx * TURN;
      // it comes to rest the right way up
      if (Math.abs(dx) < 0.3) turned += (Math.round(turned / 360) * 360 - turned) * 0.12;
      el.style.transform = `translate3d(${at[0]}px, ${at[1]}px, 0)`;
      body.current!.style.rotate = `${turned}deg`;
      const still = Math.abs(dx) + Math.abs(dy) < 0.05 && Math.abs(turned % 360) < 0.5;
      raf = still ? 0 : requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      to = [e.clientX + 16, e.clientY + 18];
      at ??= to;
      el.dataset.on = `${!(e.target as Element).closest?.("a, button, input, label, summary, [data-grab]")}`;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const press = () => { coin.dataset.wink = "true"; clearTimeout(wink); wink = window.setTimeout(() => { coin.dataset.wink = "false"; }, 420); };
    const away = () => { el.dataset.on = "false"; };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    document.documentElement.addEventListener("pointerleave", away);
    return () => { cancelAnimationFrame(raf); clearTimeout(wink); window.removeEventListener("pointermove", move); window.removeEventListener("pointerdown", press); document.documentElement.removeEventListener("pointerleave", away); };
  }, []);
  return <span ref={me} aria-hidden data-on="false" className="tagalong"><span ref={body}><Coin look={PENNYWISE} size={SIZE} /></span></span>;
}
