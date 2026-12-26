"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { helloAt } from "@/components/sky/skies";
import { REAL } from "@/lib/mode";
import { eur, usd } from "@/lib/money";
import { Amount, useCount } from "./Money";
import { useHere } from "./Provider";
import { Tip } from "./Tip";
import { ArrowDownIcon, HandCoinsIcon, PlusIcon, QrIcon, SwapIcon } from "./icons";

/** What you have, up in the sky. When there is more of it, it falls out of there. */
export function HomeSky() {
  const { view, open, askNext, lit, light, act } = useHere();
  const cents = view?.balance ?? 0, shown = useCount(cents), euros = view?.me.euros ?? 0;
  const [rain, setRain] = useState(0), [busy, setBusy] = useState(false), had = useRef<number | null>(null);
  useEffect(() => {
    if (!view) return;
    if (had.current != null && cents > had.current) setRain((n) => n + 1);
    had.current = cents;
  }, [cents, view]);
  // once they are down they are gone
  useEffect(() => { if (!rain) return; const t = window.setTimeout(() => setRain(0), 1_800); return () => clearTimeout(t); }, [rain]);
  // the light moves on as soon as there is money
  useEffect(() => { if (lit === "money" && cents > 0) light("pay"); }, [lit, cents, light]);

  // practice money comes once, and takes a moment the first time
  const coming = !REAL && !!view?.me.practised && !cents && !view.lines.some((l) => l.kind === "money"), free = !REAL && !cents && !view?.me.practised;
  const add = async () => { if (!free) return open("add"); setBusy(true); await act({ do: "practice money" }); setBusy(false); };
  // everything there is to do with it. Before there is any, there is only one thing to do
  const plain = !!view?.me.name && !coming && !busy && !free && lit !== "money";
  const acts = [
    ["Add money", PlusIcon, () => open("add"), true], ["Ask", HandCoinsIcon, () => askNext({}), false], ["Your link", QrIcon, () => open("link"), false],
    ...(cents > 0 || euros > 0 ? [["Take out", ArrowDownIcon, () => open("out"), false] as const] : []),
  ] as const;
  return (
    <div className="relative flex flex-1 flex-col items-center px-5 pt-[clamp(8px,4.5vh,52px)] text-center">
      {rain > 0 && <span key={rain} aria-hidden className="pointer-events-none absolute inset-0">{Array.from({ length: 12 }, (_, i) => <img key={i} src="/things/coin.webp" alt="" className="drop" style={{ left: `${8 + ((i * 37) % 84)}%`, "--d": `${(i % 6) * 0.09}s`, "--t": `${0.8 + (i % 4) * 0.14}s`, "--r": `${(i % 2 ? 1 : -1) * (180 + i * 40)}deg` } as CSSProperties} />)}</span>}
      <p className="min-h-[27px] text-[18px] font-bold">{view?.me.name ? `${helloAt(new Date().getHours())}, ${view.me.name}` : ""}</p>
      <h1 className="mt-1"><span className="sr-only">You have </span><Amount cents={shown} always className="text-[clamp(76px,11.5vw,148px)]" /></h1>
      {view?.swap && <button type="button" onClick={() => open("swap")} className="btn mb-1 mt-1.5 !min-h-[44px] !px-4 !text-[15px]" data-kind="soft">{view.swap.much} XLM<SwapIcon className="h-4 w-4" />{usd(view.swap.cents)}</button>}
      <p className={`mt-1 text-[16px] font-medium opacity-80 ${view?.swap ? "" : "min-h-[24px]"}`}>{[euros > 0 && `and ${eur(euros)}`, !REAL && "practice money"].filter(Boolean).join(", ")}</p>
      {plain ? <div className="acts">
        {acts.map(([label, Icon, go, main]) => <button key={label} type="button" onClick={go} className="act"><span className="btn" data-kind={main ? undefined : "soft"}><Icon className="h-6 w-6" /></span><span className="act-word">{label}</span></button>)}
      </div> : <div className="mt-4 flex gap-2.5">
        <span className={lit === "money" ? "lit" : ""}>
          <button type="button" disabled={!view || busy || coming} onClick={add} className="btn">{coming || busy ? <><span className="typing" aria-hidden><i /><i /><i /></span>$20 on its way</> : free ? "Take $20 to try" : <><PlusIcon />Add money</>}</button>
          {lit === "money" && !coming && !busy && ["below", "right"].map((side) => <Tip key={side} side={side as "below"} onSkip={() => light(null)} className={side === "below" ? "lg:hidden" : "max-lg:hidden"} more={REAL ? "A few dollars is plenty to start." : "It isn't real, so nothing can go wrong."}>{REAL ? "Put some money in" : "Have some practice money"}</Tip>)}
        </span>
      </div>}
    </div>
  );
}
