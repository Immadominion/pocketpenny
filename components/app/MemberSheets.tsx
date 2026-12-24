"use client";

import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Face } from "@/components/chat/Face";
import { nameTrouble, tidyName } from "@/lib/brain/names";
import { showPasskey } from "@/lib/demo/face";
import type { Line } from "@/lib/demo/demo";
import type { MemberView } from "@/lib/demo/members";
import type { Invited, Penny } from "@/lib/demo/usePenny";
import { eur, eurExact, usd, usdExact } from "@/lib/money";
import { Sheet } from "./Sheet";

type Me = MemberView["me"];
type Act = Penny["act"];

const Words = ({ children }: { children: ReactNode }) => <p className="mt-1.5 text-[17px] leading-relaxed text-ink/60">{children}</p>;
const Why = ({ children }: { children: string | null }) => (
  <p role="alert" className="min-h-[34px] pt-2.5 text-[15px] font-medium leading-snug text-[#B3372B]">{children}</p>
);
const Main = ({ children, ...rest }: { children: ReactNode; disabled?: boolean; onClick?(): void; type?: "submit" }) => (
  <button type="button" {...rest} className="press h-14 w-full rounded-[20px] bg-night text-[17px] font-bold text-white disabled:opacity-40">{children}</button>
);
const Quiet = ({ children, ...rest }: { children: ReactNode; disabled?: boolean; onClick?(): void }) => (
  <button type="button" {...rest} className="press h-14 w-full rounded-[20px] bg-mist text-[17px] font-bold text-night disabled:opacity-40">{children}</button>
);
function Field({ label, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="mt-4 block">
      <span className="text-[15px] font-medium text-ink/60">{label}</span>
      <input
        autoComplete="off"
        spellCheck={false}
        {...rest}
        className="mt-1.5 h-14 w-full rounded-[18px] bg-mist px-4 text-[17px] text-ink outline-none placeholder:text-ink/40 focus-visible:shadow-[inset_0_0_0_1.5px_rgb(10_10_10/0.7)]"
      />
    </label>
  );
}
function Either<T extends string>({ label, all, value, onPick }: { label: string; all: readonly (readonly [T, string])[]; value: T; onPick(v: T): void }) {
  return (
    <div role="group" aria-label={label} className="mt-2 grid grid-cols-2 gap-0.5 rounded-full bg-mist p-[3px]">
      {all.map(([v, name]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onPick(v)}
          className="press h-11 rounded-full text-[16px] font-bold text-ink/60 aria-pressed:bg-white aria-pressed:text-night aria-pressed:shadow-[0_1px_4px_rgb(10_10_10/0.12)]"
        >
          {name}
        </button>
      ))}
    </div>
  );
}
const COINS = [["USD", "Dollars"], ["EUR", "Euros"]] as const;

/** Puts something on the clipboard, and says so for a moment. */
function useCopy() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 2_000);
    return () => clearTimeout(t);
  }, [done]);
  return { done, copy: (text: string) => void navigator.clipboard.writeText(text).then(() => setDone(true), () => {}) };
}

/** A link for one friend, by the name you will call them. */
export function InviteSheet({ open, people, act, onClose }: { open: boolean; people: Me["people"]; act: Act; onClose(): void }) {
  const [name, setName] = useState("");
  const [made, setMade] = useState<Invited | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const { done, copy } = useCopy();
  useEffect(() => { if (open) { setName(""); setMade(null); setWhy(null); } }, [open]);

  const link = made ? `${window.location.origin}${window.location.pathname}?from=${made.code}` : "";
  const make = async () => {
    const trouble = nameTrouble(tidyName(name), people.map((p) => p.name));
    if (trouble) return setWhy(trouble);
    setWhy(null);
    setMade((await act({ do: "invite", name }, undefined, setWhy))?.invite ?? null);
  };
  const share = () => {
    if (!navigator.share) return copy(link);
    void navigator.share({ url: link }).catch(() => {});
  };
  return (
    <Sheet open={open} onClose={onClose} title={made ? `Send this to ${made.name}.` : "Who do you want to pay?"}>
      <Words>{made ? "To nobody else. Whoever opens it first is who you pay. It works once, for a week." : "They need Penny too. You pick what to call them."}</Words>
      {made ? (
        <>
          <p className="mb-6 mt-5 select-all rounded-[18px] bg-mist px-4 py-4 text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{link}</p>
          <div className="grid gap-2">
            <Main onClick={share}>{done ? "Copied" : "Share"}</Main>
            <Quiet onClick={onClose}>Done</Quiet>
          </div>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void make(); }}>
          <Field label="Their name" value={name} maxLength={20} autoCapitalize="words" onChange={(e) => { setName(e.target.value); setWhy(null); }} />
          <Why>{why}</Why>
          <Main type="submit" disabled={!name.trim()}>Make a link</Main>
        </form>
      )}
    </Sheet>
  );
}

/** Somebody who is in already opened an invitation. */
export function AcceptSheet({ from, act, onClose }: { from?: string; act: Act; onClose(): void }) {
  const [name, setName] = useState(from ?? "");
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => { if (from) setName(from); }, [from]);
  const yes = async () => {
    const code = new URLSearchParams(window.location.search).get("from");
    if (await act({ do: "accept", from: code, name }, undefined, setWhy)) onClose();
  };
  return (
    <Sheet open={!!from} onClose={onClose} title={`${from ?? ""} wants to pay you.`}>
      <Words>Then you can pay them, too.</Words>
      <form onSubmit={(e) => { e.preventDefault(); void yes(); }}>
        <Field label="What you call them" value={name} maxLength={20} autoCapitalize="words" onChange={(e) => { setName(e.target.value); setWhy(null); }} />
        <Why>{why}</Why>
        <Main type="submit" disabled={!name.trim()}>Add them</Main>
      </form>
    </Sheet>
  );
}

type Money = Extract<Line, { kind: "money" }>;
/** Where money comes in. The one place that has to say which money, because any other kind is lost there. */
export function AddSheet({ open, lines, act, setWatching, onClose }: { open: boolean; lines: Line[]; act: Act; setWatching(on: boolean): void; onClose(): void }) {
  const [at, setAt] = useState<string | null>(null);
  const [prove, setProve] = useState<{ prove: string; credentialId: string } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [since, setSince] = useState(0);
  const { done, copy } = useCopy();

  useEffect(() => {
    setWatching(open);
    if (!open) return;
    setWhy(null);
    setSince(lines.at(-1)?.id ?? 0);
    let gone = false;
    void act({ do: "add" }, undefined, setWhy).then((a) => {
      if (gone || !a?.add) return;
      if ("address" in a.add) setAt(a.add.address); else setProve(a.add);
    });
    return () => { gone = true; };
    // only when it opens: what is on the screen then is what is old
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const show = async () => {
    try {
      const { answer } = await showPasskey(prove!.prove, prove!.credentialId);
      const a = await act({ do: "add", answer }, undefined, setWhy);
      if (a?.add && "address" in a.add) { setAt(a.add.address); setProve(null); }
    } catch { setWhy("Face ID didn't finish. Close this and try once more."); }
  };
  const came = lines.findLast((l): l is Money => l.kind === "money" && !!l.outside && l.id > since);
  return (
    <Sheet open={open} onClose={onClose} title={came ? `${came.eurCents != null ? eur(came.eurCents) : usd(came.cents)} is in.` : "Add money."}>
      <Words>{at ? "Send USDC on Stellar to this address, $1 or more. Any other coin or network is lost. Try a few dollars first." : prove ? "First, check that your key works." : "One moment."}</Words>
      {at && (
        <p className="mt-5 select-all rounded-[18px] bg-mist px-4 py-4 text-[16px] font-medium leading-relaxed tracking-[0.02em] [word-break:break-all]">{at}</p>
      )}
      <p aria-live="polite" className="min-h-[52px] py-3.5 text-[15px] font-medium leading-snug text-ink/60">{why ?? (at && !came ? "It takes about a minute to show up here." : "")}</p>
      {at ? <Main onClick={() => (came ? onClose() : copy(at))}>{came ? "Done" : done ? "Copied" : "Copy address"}</Main> : <Main disabled={!prove} onClick={show}>Use Face ID</Main>}
    </Sheet>
  );
}

const centsIn = (s: string) => {
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s.trim().replace(/^[$€]/, ""));
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : 0;
};
/** Their own money, to an address of their own. Penny reads it back in the chat, and only a face sends it. */
export function OutSheet({ open, balance, euros, act, onClose }: { open: boolean; balance: number; euros: number; act: Act; onClose(): void }) {
  const [coin, setCoin] = useState<"USD" | "EUR">("USD");
  const [much, setMuch] = useState("");
  const [to, setTo] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  useEffect(() => { if (open) { setMuch(""); setTo(""); setWhy(null); setCoin(!balance && euros ? "EUR" : "USD"); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = coin === "EUR" ? euros : balance, cents = centsIn(much);
  const go = async () => {
    if (await act({ do: "take out", cents, coin, to: to.trim() }, undefined, setWhy)) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Take money out.">
      <Words>To a Stellar wallet of your own. Not straight to an exchange: it can get lost there.</Words>
      {euros > 0 && balance > 0 && <div className="mt-3"><Either label="Which money" all={COINS} value={coin} onPick={(c) => { setCoin(c); setMuch(""); }} /></div>}
      <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <div className="relative">
          <Field label="How much" inputMode="decimal" placeholder={coin === "EUR" ? "€0" : "$0"} value={much} maxLength={10} onChange={(e) => { setMuch(e.target.value); setWhy(null); }} />
          <button type="button" disabled={!have} onClick={() => setMuch((have / 100).toFixed(2))} className="press absolute bottom-1.5 right-1.5 h-11 rounded-[14px] bg-white px-3.5 text-[15px] font-bold tabular-nums text-night disabled:opacity-40">
            All {coin === "EUR" ? eurExact(have) : usdExact(have)}
          </button>
        </div>
        <Field label="Address" placeholder="G…" value={to} maxLength={80} autoCapitalize="characters" onChange={(e) => { setTo(e.target.value); setWhy(null); }} />
        <Why>{why}</Why>
        <Main type="submit" disabled={!cents || !to.trim()}>Read it back</Main>
      </form>
    </Sheet>
  );
}

/** Who you are here: what lands when you are paid, who you know, and the way out. */
export function YouSheet({ open, me, chat, act, onChat, onClose }: { open: boolean; me: Me; chat?: string; act: Act; onChat(): void; onClose(): void }) {
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => { if (open) setSure(null); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={me.name}>
      <p className="mt-4 text-[15px] font-medium text-ink/60">When a friend pays you, you get</p>
      <Either label="What you get" all={COINS} value={me.coin} onPick={(coin) => void act({ do: "coin", coin })} />
      {me.people.length > 0 && (
        <ul aria-label="People" className="no-scrollbar mt-4 max-h-[236px] overflow-y-auto">
          {me.people.map((p) => (
            <li key={p.id} className="flex h-[58px] items-center gap-3">
              <Face src="" name={p.name} size={40} />
              <span className="min-w-0 flex-1 truncate text-[17px] font-medium">{p.name}</span>
              <button
                type="button"
                onClick={() => (sure === p.id ? void act({ do: "remove", id: p.id }) : setSure(p.id))}
                className={`press h-11 rounded-[14px] px-3.5 text-[15px] font-bold ${sure === p.id ? "bg-[#B3372B] text-white" : "bg-mist text-night"}`}
              >
                {sure === p.id ? "Remove them" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 grid gap-2">
        {chat && <Main onClick={onChat}>{`Penny on ${chat}`}</Main>}
        <Quiet onClick={() => void act({ do: "sign out" })}>Sign out</Quiet>
      </div>
    </Sheet>
  );
}
