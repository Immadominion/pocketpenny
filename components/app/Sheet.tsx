"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { XIcon } from "./icons";

/** Comes up over the page. Escape and a tap outside close it, and focus goes back to where it was. */
export function Sheet({ open, onClose, title, art, bare, children }: { open: boolean; onClose(): void; title: string; art?: string; /** what is in it says it already */ bare?: boolean; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    // when it opened by itself nobody is using keys yet, so nothing in it is marked
    const alone = !before || before === document.body;
    ((!alone && panel.current?.querySelector<HTMLElement>("input:not([data-pad]), button.btn")) || panel.current)?.focus({ preventScroll: true });
    // one can lie on top of another, and only that one goes
    const top = () => [...document.querySelectorAll(".sheet[data-open=true]")].at(-1) === panel.current?.parentElement;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && top()) close.current(); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <div className="sheet" data-open={open} inert={!open}>
      <button type="button" aria-label="Close" tabIndex={-1} className="sheet-scrim" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal aria-label={title} tabIndex={-1} className="sheet-panel text-left outline-none">
        <button type="button" aria-label="Close" onClick={onClose} className="press absolute right-5 top-5 grid h-11 w-11 place-items-center rounded-full bg-mist text-ink/60"><XIcon className="h-4 w-4" /></button>
        {art && <img src={`/things/${art}.webp`} alt="" width={64} height={64} className="mb-4" />}
        {!bare && <h2 className="pr-12 font-display text-[30px] font-semibold leading-[1.08] tracking-[-0.02em]">{title}</h2>}
        {children}
      </div>
    </div>
  );
}
