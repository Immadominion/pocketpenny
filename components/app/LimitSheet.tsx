"use client";

import { useEffect, useRef } from "react";
import { LimitDial } from "@/components/LimitDial";

export function LimitSheet({
  open,
  value,
  onChange,
  onClose,
}: {
  open: boolean;
  value: number;
  onChange: (v: number) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  return (
    <div className="sheet" data-open={open} inert={!open}>
      <button type="button" aria-label="Close" tabIndex={-1} className="sheet-scrim" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal aria-labelledby="limit-title" className="sheet-panel">
        <h2 id="limit-title" className="text-[28px] font-bold leading-tight tracking-[-0.03em]">
          Just say yes.
        </h2>
        <p className="mt-1.5 text-[17px] leading-relaxed text-ink/60">
          Up to this much a day. Above it, Penny asks for Face ID.
        </p>
        <div className="mt-8">
          <LimitDial value={value} onChange={onChange} max={50} step={5} />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="press mt-6 h-14 w-full rounded-[20px] bg-night text-[17px] font-bold text-white"
        >
          Done
        </button>
      </div>
    </div>
  );
}
