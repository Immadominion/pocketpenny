"use client";

import { useCopy } from "./Sheets";
import { CopyIcon } from "./icons";

/** For whoever runs this: how many more people fit, and where to send what they cost. */
export function Seats({ left, missed, fill }: { left: number; missed: number; fill: string }) {
  const { done, copy } = useCopy();
  return (
    <div className="grid gap-4">
      <p className="font-display text-[44px] font-semibold leading-none tracking-[-0.03em]">{left ? `Room for ${left} more` : "Full"}</p>
      {missed > 0 && <p className="text-[17px] font-bold">{missed} {missed === 1 ? "person" : "people"} logged in this month and found no seat.</p>}
      <p className="text-pretty text-[16px] leading-snug text-ink/60">{left ? "" : "Nobody new can come in, unless money is waiting for them. "}100 XLM is room for about 50 people. Send it here, on Stellar, with no memo. It opens within a minute.</p>
      <p className="select-all rounded-[20px] bg-mist px-5 py-4 font-mono text-[14px] font-medium leading-relaxed [word-break:break-all]">{fill}</p>
      <button type="button" className="btn w-full" onClick={() => copy(fill)}>{done ? "Copied" : <><CopyIcon />Copy address</>}</button>
    </div>
  );
}
