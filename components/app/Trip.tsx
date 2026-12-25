"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { Coin } from "@/components/coin/Coin";
import type { Leg } from "@/lib/app/types";
import { lookOf, type Look } from "@/lib/looks";

/** You on one side, them on the other, and the money rolling across as far as the button is held. */
export function Trip({ mine, legs, done, road }: { mine: Look; legs: Pick<Leg, "name" | "look" | "to" | "out">[]; done: boolean; road: RefObject<HTMLDivElement | null> }) {
  const me = useRef<HTMLSpanElement>(null), them = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = road.current;
    if (!el) return;
    const fit = () => {
      if (!me.current || !them.current) return;
      el.style.setProperty("--from", `${me.current.offsetLeft + me.current.offsetWidth + 4}px`);
      el.style.setProperty("--to", `${them.current.offsetLeft - (legs[0].to ? -14 : 40)}px`);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [road, legs]);

  return (
    <div ref={road} className="trip" data-done={done}>
      <span ref={me} className="trip-end"><Coin look={mine} size={68} wink={done} /></span>
      <img src="/things/coin.webp" alt="" className="trip-coin" draggable={false} />
      <span ref={them} className="trip-end trip-them">
        {legs[0].to ? <img src="/things/envelope.webp" alt="" width={84} height={84} draggable={false} className="-mb-3" />
          : legs[0].out ? <img src="/things/money.webp" alt="" width={78} height={78} draggable={false} />
          : <span className="flex -space-x-5">{legs.slice(0, 3).map((l) => <Coin key={l.name} look={l.look ?? lookOf(l.name)} size={68} wink={done} />)}</span>}
      </span>
    </div>
  );
}
