"use client";

import { LimitDial } from "@/components/LimitDial";
import { Sheet } from "./Sheet";

export function LimitSheet({ open, value, busy, onChange, onClose }: { open: boolean; value: number; busy: boolean; onChange(v: number): void; onClose(): void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Just say yes.">
      <p className="mt-1.5 text-[17px] leading-relaxed text-ink/60">
        Up to this much a day. Above it, Pennywise asks for Face ID.
      </p>
      <div className="mt-8">
        <LimitDial value={value} onChange={onChange} max={50} step={5} />
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onClose}
        className="press mt-6 h-14 w-full rounded-[20px] bg-night text-[17px] font-bold text-white disabled:opacity-40"
      >
        {busy ? "Waiting" : "Done"}
      </button>
    </Sheet>
  );
}
