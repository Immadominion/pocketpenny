/** On or off, with what it does next to it. The whole line can be pressed. */
export function Switch({ on, onTurn, label, words, disabled }: { on: boolean; onTurn(on: boolean): void; label: string; words?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onTurn(!on)} className="flex w-full items-center gap-4 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1"><span className="block text-[18px] font-bold">{label}</span>{words && <span className="block text-[16px] leading-snug text-ink/60">{words}</span>}</span>
      <span className="switch" data-on={on}><i /></span>
    </button>
  );
}
