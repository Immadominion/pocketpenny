"use client";

import { useEffect, useState } from "react";
import type { Code } from "@/lib/app/usePennywise";
import { SITE_NAME } from "@/lib/site";
import { Sheet } from "./Sheet";

/** Where we can be texted: a bot's name on Telegram, or a number on iMessage. */
export type There = { app: "Telegram" | "iMessage"; to: string };
/** +12025550100, the way people write it, and never cut in two at the end of a line. */
const written = (number: string) => number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1\u00a0($1)\u00a0$2-$3");
/** Opens that chat, with the code already in it. */
const chatWith = ({ app, to }: There, code?: string) =>
  app === "iMessage" ? `sms:${to}${code ? `?&body=${code}` : ""}` : `https://t.me/${to}${code ? `?start=${code.replace("-", "")}` : ""}`;

/** Puts a chat app on this same account, for whoever texts the code from there. */
export function LinkSheet({ open, there, linked, link, unlink, onClose }: {
  open: boolean;
  there: There;
  linked?: string;
  link(): Promise<Code | null>;
  unlink(): Promise<unknown>;
  onClose(): void;
}) {
  const [code, setCode] = useState<Code | null>(null);
  const [left, setLeft] = useState(0);

  // a code as soon as it opens
  useEffect(() => {
    if (!open || linked || code) return;
    let gone = false;
    const get = async () => { const made = await link(); if (made && !gone) setCode(made); };
    void get();
    const t = window.setInterval(get, 3_000);
    return () => { gone = true; clearInterval(t); };
  }, [open, linked, code, link]);
  // used, run out, or put away: that code is over
  useEffect(() => { if (!open || linked) setCode(null); }, [open, linked]);
  useEffect(() => {
    if (!code) return;
    const tick = () => {
      const seconds = Math.ceil((code.until - Date.now()) / 1_000);
      setLeft(Math.max(0, seconds));
      if (seconds <= 0) setCode(null);
    };
    tick();
    const t = window.setInterval(tick, 1_000);
    return () => clearInterval(t);
  }, [code]);

  return (
    <Sheet open={open} onClose={onClose} title={`${SITE_NAME} on ${there.app}.`}>
      <p className="mt-1.5 text-[17px] leading-relaxed text-ink/60">
        {linked
          ? `${linked === "iMessage" ? linked : `${linked}'s chat`} has this same money.`
          : `Text this to ${there.app === "iMessage" ? written(there.to) : `@${there.to}`}, nobody else. Same money in both.`}
      </p>
      <div className="grid h-[132px] place-content-center text-center" aria-live="polite">
        {linked ? (
          <p className="text-[28px] font-bold tracking-[-0.03em]">Linked</p>
        ) : code ? (
          <>
            <p className="select-all text-[40px] font-bold leading-none tracking-[-0.01em] tabular-nums">{code.code}</p>
            <p className="mt-3 text-[15px] font-medium tabular-nums text-ink/60">
              Works once. {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left
            </p>
          </>
        ) : (
          <p className="text-[17px] font-medium text-ink/60">Making a code</p>
        )}
      </div>
      {linked ? (
        <button type="button" onClick={() => void unlink()} className="press h-14 w-full rounded-[20px] bg-mist text-[17px] font-bold text-night">
          Unlink
        </button>
      ) : (
        <a
          href={chatWith(there, code?.code)}
          {...(there.app === "Telegram" ? { target: "_blank", rel: "noreferrer" } : {})}
          className="press flex h-14 w-full items-center justify-center rounded-[20px] bg-night text-[17px] font-bold text-white"
        >
          Open {there.app === "iMessage" ? "Messages" : there.app}
        </a>
      )}
    </Sheet>
  );
}
