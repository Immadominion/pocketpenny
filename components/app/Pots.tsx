"use client";

import { dayOf } from "@/lib/app/when";
import { usd } from "@/lib/money";
import { Glass } from "./JarSheet";
import { useCount } from "./Money";
import { useMine } from "./Provider";

/** What is put by, and what goes by itself. */
export function Pots() {
  const { view, open } = useMine();
  const { cents, roundUp } = view.jar, shown = useCount(cents), [soon] = view.repeats;
  const pot = "press card flex min-w-0 items-center gap-3 !rounded-[28px] px-4 py-4 text-left sm:gap-5 sm:px-6";
  return (
    <section aria-label="Put by" className="grid grid-cols-2 gap-3 px-1">
      <button type="button" onClick={() => open("jar")} className={pot}>
        <Glass cents={cents} className="w-[52px] shrink-0 sm:w-[66px]" />
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-bold text-ink/60">Penny jar</span>
          <span className="amount block truncate text-[26px] sm:text-[32px]">{usd(shown)}</span>
          <span className="block truncate text-[14px] text-ink/60">{roundUp ? "Keeping the change" : "Keep the change"}</span>
        </span>
      </button>
      <button type="button" onClick={() => open("repeats")} className={pot}>
        <img src="/things/calendar.webp" alt="" className="w-[52px] shrink-0 sm:w-[66px]" />
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-bold text-ink/60">On repeat</span>
          <span className="amount block truncate text-[26px] sm:text-[32px]">{soon ? usd(soon.cents) : "None"}</span>
          <span className="block truncate text-[14px] text-ink/60">{!soon ? "Rent, pocket money" : soon.why ? `${soon.name}, didn't go` : `${soon.name}, ${dayOf(soon.next)}`}</span>
        </span>
      </button>
    </section>
  );
}
