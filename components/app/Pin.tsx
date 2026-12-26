"use client";

import { useEffect, useRef, useState } from "react";
import { FORGOT, type PinNeed } from "@/lib/app/usePennywise";
import { TOO_EASY, tooEasy } from "@/lib/pin";
import { useMine } from "./Provider";
import { Sheet } from "./Sheet";
import { Why, Words } from "./Sheets";
import { LockIcon } from "./icons";

const LONG = 6, KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

/** Comes up when a payment needs their PIN, and then the payment goes on by itself. Also where they pick one, by typing it twice. */
export function PinSheet() {
  const { need } = useMine(), now = need?.error === "pin" ? need : null;
  const [last, setLast] = useState<PinNeed | null>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState<string | null>(null);
  // what they typed is in here until it is sent, and not a moment longer
  const [said, setSaid] = useState(""), [once, setOnce] = useState<string | null>(null);
  useEffect(() => {
    setSaid(""); setOnce(null); setBusy(false);
    if (!now) return;
    setLast(now);
    setWhy(now.left ? `Not that one. ${now.left === 1 ? "One try" : `${now.left} tries`} left.` : now.why ?? null);
  }, [now]);

  const say = (typed: string) => {
    if (!now || busy) return;
    const pin = typed.replace(/\D/g, "").slice(0, LONG);
    setWhy(null);
    if (pin.length < LONG) return setSaid(pin);
    setSaid("");
    if (now.pin === "pick") {
      if (once == null) return tooEasy(pin) ? setWhy(TOO_EASY) : setOnce(pin);
      setOnce(null);
      if (pin !== once) return setWhy("Those two weren't the same. Start again.");
    }
    setBusy(true);
    now.done(pin);
  };
  const press = (key: string) => say(key === "back" ? said.slice(0, -1) : said + key);

  // on a computer they type, wherever the light is. A phone has our keys, so its own stay down
  const box = useRef<HTMLInputElement>(null), pressed = useRef(press), open = !!(now && last);
  pressed.current = press;
  useEffect(() => { if (open && !matchMedia("(pointer: coarse)").matches) box.current?.focus({ preventScroll: true }); }, [open, now]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.target === box.current || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) pressed.current(e.key);
      else if (e.key === "Backspace") pressed.current("back");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  if (!last) return null;
  const picks = last.pin === "pick", title = !picks ? "Your PIN" : once == null ? "Pick a PIN" : "Once more", on = busy ? LONG : said.length;
  return (
    <Sheet open={open} onClose={() => now?.done(null)} title={title}>
      {picks && <Words>{once == null ? "Six numbers. You type them when you pay." : "The same six numbers."}</Words>}
      <div className="pin mt-6">
        {Array.from({ length: LONG }, (_, i) => <i key={i} aria-hidden data-on={i < on} />)}
        <input ref={box} data-pad type="text" inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other" aria-label={`${title}, six numbers`} readOnly={busy} value={said} onChange={(e) => say(e.target.value)} />
      </div>
      <p role="status" className="sr-only">{busy ? "Checking" : said ? `${said.length} of ${LONG}` : `${title}, six numbers`}</p>
      <div className="text-center"><Why>{why}</Why></div>
      <div className="pin-pad">
        {KEYS.map((k) => (k ? <button key={k} type="button" disabled={busy} aria-label={k === "back" ? "Take one back" : k} onClick={() => press(k)} className="press pin-key">{k === "back" ? <Back /> : k}</button> : <span key="none" />))}
      </div>
      {!picks && <button type="button" disabled={busy} onClick={() => now?.done(FORGOT)} className="quiet mx-auto !flex">Forgot it?</button>}
    </Sheet>
  );
}
const Back = () => <svg viewBox="0 0 28 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-[22px] w-[28px]"><path d="M9 2.5h14.5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H9L2.5 11 9 2.5ZM13.5 8l6 6M19.5 8l-6 6" /></svg>;

/** Under You: how it is with their PIN, and another one. */
export function PinRow() {
  const { me, act } = useMine(), [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = window.setTimeout(() => setDone(false), 2_500); return () => clearTimeout(t); }, [done]);
  return (
    <div className="flex max-w-[460px] items-center gap-3.5">
      <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-mist text-ink/70"><LockIcon className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1" aria-live="polite">
        <span className="block text-[18px] font-bold leading-snug tracking-[-0.01em]">{done ? "That's your PIN now" : me.pin === "on" ? "Six numbers" : me.pin ? "Off" : "None yet"}</span>
        <span className="block text-[15px] leading-snug text-ink/60">{me.pin === "off" ? "It was wrong five times" : me.pin ? "The same on every device" : "You pick one before you pay"}</span>
      </span>
      <button type="button" onClick={() => void act({ do: "new pin" }).then((a) => setDone(!!a))} className="btn shrink-0" data-size="s" data-kind={me.pin === "on" ? "soft" : undefined}>{me.pin ? "New PIN" : "Pick one"}</button>
    </div>
  );
}
