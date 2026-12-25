"use client";

import { useEffect, useRef, type ReactNode } from "react";

const LONG = 720;
/** Sends when it was held long enough. Let go early and it rolls back. `onMove` hears how far it is, from 0 to 1. */
export function Hold({ children, disabled, onMove, onDone }: { children: ReactNode; disabled?: boolean; onMove?(p: number): void; onDone(): void }) {
  const me = useRef<HTMLButtonElement>(null), raf = useRef(0), p = useRef(0), down = useRef(false), over = useRef(false);
  const tell = (v: number) => { p.current = v; me.current?.style.setProperty("--p", `${v}`); onMove?.(v); };

  const run = () => {
    cancelAnimationFrame(raf.current);
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last; last = now;
      const next = Math.min(1, Math.max(0, p.current + (down.current ? dt / LONG : -dt / 260)));
      tell(next);
      if (next >= 1) { over.current = true; down.current = false; navigator.vibrate?.(14); return onDone(); }
      if (down.current || next > 0) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const press = () => { if (disabled || over.current) return; down.current = true; run(); };
  const release = () => { down.current = false; };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  // it did not go through, so it can be held again
  useEffect(() => { if (!disabled && over.current) { over.current = false; tell(0); } }, [disabled]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <button
      ref={me}
      type="button"
      disabled={disabled}
      className="btn hold"
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); press(); }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); press(); } }}
      onKeyUp={release}
      onBlur={release}
      // a screen reader presses once and cannot hold: it reads the amount and the name first, so once is enough
      onClick={(e) => { if (e.detail === 0 && !down.current && !over.current && p.current === 0) { over.current = true; tell(1); onDone(); } }}
    >
      {children}
    </button>
  );
}
