"use client";

import { useEffect, useState } from "react";
import { Face } from "@/components/chat/Face";
import type { View } from "@/lib/demo/demo";
import type { Side } from "@/lib/demo/link";
import type { Code } from "@/lib/demo/usePenny";
import { ME, personById } from "@/lib/people";
import { Sheet } from "./Sheet";

const SIDES = [["leo", ME.name, ME.photo], ["maya", "Maya", personById("maya")!.photo]] as const;

/** Where Penny can be texted: a bot's name on Telegram, or her number on iMessage. */
export type There = { app: "Telegram" | "iMessage"; to: string };
/** +12025550100, the way people write it, and never cut in two at the end of a line. */
const written = (number: string) => number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1\u00a0($1)\u00a0$2-$3");
/** Opens their chat with Penny, with the code already in it. */
const chatWith = ({ app, to }: There, code?: string) =>
  app === "iMessage" ? `sms:${to}${code ? `?&body=${code}` : ""}` : `https://t.me/${to}${code ? `?start=${code.replace("-", "")}` : ""}`;

/** Puts a chat app on this same account. Whoever texts the code to Penny becomes Leo there, or Maya. */
export function LinkSheet({ solo, open, there, linked, link, unlink, onClose }: {
  /** there is only you: no Maya to put on a chat app */
  solo?: boolean;
  open: boolean;
  there: There;
  linked: View["linked"];
  link(side: Side): Promise<Code | null>;
  unlink(side: Side): Promise<unknown>;
  onClose(): void;
}) {
  const [side, setSide] = useState<Side>("leo");
  const [code, setCode] = useState<(Code & { side: Side }) | null>(null);
  const [left, setLeft] = useState(0);
  const on = linked[side], chat = on === "iMessage" ? on : `${on}'s chat`, mine = code?.side === side ? code : null;

  // a code for whoever is picked, as soon as they are
  useEffect(() => {
    if (!open || on || mine) return;
    let gone = false;
    const get = async () => { const made = await link(side); if (made && !gone) setCode({ ...made, side }); };
    void get();
    const t = window.setInterval(get, 3_000);
    return () => { gone = true; clearInterval(t); };
  }, [open, on, mine, side, link]);
  // used, run out, or put away: that code is over
  useEffect(() => { if (!open || on) setCode(null); }, [open, on]);
  useEffect(() => {
    if (!mine) return;
    const tick = () => {
      const seconds = Math.ceil((mine.until - Date.now()) / 1_000);
      setLeft(Math.max(0, seconds));
      if (seconds <= 0) setCode(null);
    };
    tick();
    const t = window.setInterval(tick, 1_000);
    return () => clearInterval(t);
  }, [mine]);

  return (
    <Sheet open={open} onClose={onClose} title={`Penny on ${there.app}.`}>
      <p className="mt-1.5 text-[17px] leading-relaxed text-ink/60">
        {on
          ? side === "leo" ? `${chat} has this same money.` : `Maya's money lands in ${chat}.`
          : `Text this to ${there.app === "iMessage" ? written(there.to) : `@${there.to}`}, nobody else. ${side === "leo" ? "Same money in both." : "Maya's money lands there."}`}
      </p>
      {!solo && <div role="group" aria-label={`Whose ${there.app}`} className="mt-6 grid grid-cols-2 gap-0.5 rounded-full bg-mist p-[3px]">
        {SIDES.map(([who, label, photo]) => (
          <button
            key={who}
            type="button"
            aria-pressed={side === who}
            onClick={() => setSide(who)}
            className="press flex h-11 items-center justify-center gap-2 rounded-full text-[16px] font-bold text-ink/60 aria-pressed:bg-white aria-pressed:text-night aria-pressed:shadow-[0_1px_4px_rgb(10_10_10/0.12)]"
          >
            <Face src={photo} size={26} />
            {label}
          </button>
        ))}
      </div>}
      <div className="grid h-[132px] place-content-center text-center" aria-live="polite">
        {on ? (
          <p className="text-[28px] font-bold tracking-[-0.03em]">Linked</p>
        ) : mine ? (
          <>
            <p className="select-all text-[40px] font-bold leading-none tracking-[-0.01em] tabular-nums">{mine.code}</p>
            <p className="mt-3 text-[15px] font-medium tabular-nums text-ink/60">
              Works once. {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left
            </p>
          </>
        ) : (
          <p className="text-[17px] font-medium text-ink/60">Making a code</p>
        )}
      </div>
      {on ? (
        <button type="button" onClick={() => void unlink(side)} className="press h-14 w-full rounded-[20px] bg-mist text-[17px] font-bold text-night">
          Unlink
        </button>
      ) : (
        <a
          href={chatWith(there, mine?.code)}
          {...(there.app === "Telegram" ? { target: "_blank", rel: "noreferrer" } : {})}
          className="press flex h-14 w-full items-center justify-center rounded-[20px] bg-night text-[17px] font-bold text-white"
        >
          Open {there.app === "iMessage" ? "Messages" : there.app}
        </a>
      )}
    </Sheet>
  );
}
