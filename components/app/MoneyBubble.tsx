import { Bubble, type Tone } from "@/components/chat/Bubble";
import { Face } from "@/components/chat/Face";
import { eur, usd } from "@/lib/money";
import type { Line } from "@/lib/demo/demo";

export type MoneyLine = Extract<Line, { kind: "money" }>;

const SENT: Record<MoneyLine["status"], (name: string) => string> = {
  going: (n) => `Sending to ${n}`,
  unsure: (n) => `Still on its way to ${n}`,
  landed: (n) => `You sent ${n}`,
  failed: (n) => `Not sent to ${n}`,
};

/** A payment is a message. Who, how much, what for, and a receipt once it is there. */
export function MoneyBubble({ dir, name, photo, cents, eurCents, note, status, receipt, coin, outside, tone }: MoneyLine & { tone?: Tone }) {
  const out = dir === "out";
  const moving = status === "going" || status === "unsure";
  return (
    <Bubble side={out ? "me" : "them"} tone={tone ?? (out ? "ink" : "soft")} className="min-w-[212px] max-w-[17.5rem]">
      <div className={`p-4 ${receipt ? "pb-1" : "pb-[18px]"}`}>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full py-1 ${photo ? "pl-1" : "pl-3"} pr-3 text-[13px] font-bold ${
            out ? "bg-white/[0.12] text-white/85" : "bg-ink/[0.06] text-ink/70"
          }`}
        >
          {photo && (
            <span className={moving ? "sending" : undefined}>
              <Face src={photo} size={20} />
            </span>
          )}
          {out ? SENT[status](name) : outside ? "Money in" : `${name} sent you`}
        </span>
        <p className={`mt-2.5 text-[36px] font-bold leading-[1.05] tracking-[-0.035em] ${status === "failed" ? "line-through opacity-50" : ""}`}>
          {(!out || coin) && eurCents != null ? eur(eurCents) : usd(cents)}
        </p>
        {note && <p className="mt-1 text-[17px] leading-snug first-letter:uppercase [overflow-wrap:anywhere]">{`For ${note}`}</p>}
        {out && !coin && eurCents != null && status !== "failed" && (
          <p className="mt-0.5 text-[15px] leading-snug text-white/60">{`${name} ${moving ? "gets" : "got"} ${eur(eurCents)}`}</p>
        )}
        {receipt && (
          <a
            href={receipt}
            target="_blank"
            rel="noreferrer"
            className={`-mx-2 mt-1 flex h-11 w-fit items-center gap-1.5 rounded-xl px-2 text-[15px] font-bold ${
              out ? "text-white/85 hover:text-white" : "text-ink/70 hover:text-ink"
            }`}
          >
            Receipt
            <svg aria-hidden width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 9 9 2M3.500 2H9v5.500" />
            </svg>
          </a>
        )}
      </div>
    </Bubble>
  );
}
