"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Slides up over the app. Escape and a tap outside close it, and focus goes back to where it was. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose(): void; title: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    // when it opened by itself nobody is using keys yet, so nothing in it is marked
    const alone = !before || before === document.body;
    (alone ? panel.current : panel.current?.querySelector<HTMLElement>("input, button"))?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <div className="sheet" data-open={open} inert={!open}>
      <button type="button" aria-label="Close" tabIndex={-1} className="sheet-scrim" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal aria-label={title} tabIndex={-1} className="sheet-panel outline-none">
        <h2 className="text-[28px] font-bold leading-tight tracking-[-0.03em]">{title}</h2>
        {children}
      </div>
    </div>
  );
}
