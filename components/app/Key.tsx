"use client";

import { useEffect, useState, type ReactNode } from "react";
import { hasKey, showPasskey } from "@/lib/app/face";
import type { KeyNeed } from "@/lib/app/usePennywise";
import { usd } from "@/lib/money";
import { useAble, useFaceWord } from "./Enter";
import { useMine } from "./Provider";
import { Sheet } from "./Sheet";
import { Why, Words } from "./Sheets";
import { FingerprintIcon, LockIcon } from "./icons";

/** "Tuesday 29 December, 14:05", where they are. */
const when = (at: number) => new Date(at).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** What picking a PIN takes first. */
const FOR_PIN = { none: "Then pick a PIN to pay with.", on: "Then pick a new PIN.", off: "Your PIN was wrong five times, so it's off. Show your key, then pick a new one." };
/** Before anything big leaves, or something new gets in, this comes up. */
export function KeySheet() {
  const { need: any, view, me, act } = useMine(), need = any?.error === "key" ? any : null, word = useFaceWord(), able = useAble();
  const [last, setLast] = useState<KeyNeed | null>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState<string | null>(null), [lost, setLost] = useState(false);
  useEffect(() => { if (need) { setLast(need); setWhy(null); setLost(false); } }, [need]);
  const close = () => need?.done(null);
  const show = async () => {
    if (!need) return;
    setBusy(true); setWhy(null);
    try { need.done(await showPasskey(need.question, ...need.keys)); }
    catch { setWhy("That didn't finish. Try once more."); }
    finally { setBusy(false); }
  };
  // what they were about to do is over, and this goes instead of it
  const gone = async () => { close(); await new Promise((r) => setTimeout(r)); await act({ do: "lost" }); };
  if (!last) return null;
  // the page may not have heard yet that it is off
  const pays = me.pin === "on" && last.pin !== "off";
  return lost ? (
    <Sheet open={!!need} onClose={close} title="Lost your key?">
      <Words>{pays ? `Your PIN still pays, up to ${usd(view.dailyLimit)} a day. Forgot that too? Then in 3 days logging in is enough.` : `In 3 days, logging in will be enough to send up to ${usd(view.dailyLimit)} a day.`} We tell your other devices, and any of them can stop it.</Words>
      <Words>Bigger payments and taking money out never work again without the key. So send what you have to a new account of yours, bit by bit.</Words>
      <div className="mt-7 grid gap-2.5">
        <button type="button" onClick={() => void gone()} className="btn w-full">{pays ? "Both are gone, start the 3 days" : "It's gone, start the 3 days"}</button>
        <button type="button" onClick={() => setLost(false)} className="btn w-full" data-kind="soft">Back</button>
      </div>
    </Sheet>
  ) : (
    <Sheet open={!!need} onClose={close} title="Show it's you">
      <Words>{!able ? "This browser can't use your key. Open this page in Safari or Chrome." : last.pin ? FOR_PIN[last.pin] : view.unlocked ? "Once more for this one." : "This one takes your key."}</Words>
      <Why>{why}</Why>
      {able && <>
        <button type="button" disabled={busy} onClick={() => void show()} className="btn w-full"><FingerprintIcon className="h-6 w-6" />{busy ? "Waiting" : `Use ${word}`}</button>
        <p className="mt-3 text-[14px] leading-snug text-ink/60">Is your key on your phone? Press it anyway, then pick your phone.</p>
      </>}
      {(!view.unlocked || last.pin) && !me.lost && <button type="button" onClick={() => setLost(true)} className="quiet mt-1">I lost my key</button>}
    </Sheet>
  );
}

/** The PIN was wrong too often, or somebody said that every key is gone. Everybody who can get in sees it, and can do something about it. */
export function KeyNews() {
  const { me } = useMine();
  return <>{me.pin === "off" && <PinOff />}{me.lost && <Lost at={me.lost} />}</>;
}
export const pinWords = { title: "Your PIN is off", words: "It was wrong five times. Not you? Log out everywhere else, under You." };
export function lostWords(at: number, limit: number) {
  const over = at <= Date.now();
  return { over, title: over ? "You're in without your key" : "Did you lose your key?", press: over ? "I found it" : "Stop it", words: over ? `You can send up to ${usd(limit)} a day. Move what you have to a new account of yours.` : `From ${when(at)}, logging in is enough to send up to ${usd(limit)} a day. If that wasn't you, stop it.` };
}
const Said = ({ label, icon, title, words, children }: { label: string; icon: ReactNode; title: string; words: string; children: ReactNode }) => (
  <section aria-label={label} className="enter flex flex-wrap items-center gap-x-3.5 gap-y-3 px-3">
    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-mist text-ink/70">{icon}</span>
    <span className="min-w-0 flex-1 basis-[220px]">
      <span className="block text-[18px] font-bold leading-snug tracking-[-0.01em]">{title}</span>
      <span className="block text-pretty text-[16px] leading-snug text-ink/60">{words}</span>
    </span>
    {children}
  </section>
);
function PinOff() {
  const { act } = useMine();
  return <Said label="Your PIN" icon={<LockIcon className="h-6 w-6" />} {...pinWords}><button type="button" onClick={() => void act({ do: "new pin" })} className="btn shrink-0" data-size="s">New PIN</button></Said>;
}
function Lost({ at }: { at: number }) {
  const { view, act } = useMine(), { over, title, words, press } = lostWords(at, view.dailyLimit);
  return <Said label="Your key" icon={<FingerprintIcon className="h-6 w-6" />} title={title} words={words}><button type="button" onClick={() => void act({ do: "not lost" })} className="btn shrink-0" data-size="s" data-kind={over ? "soft" : undefined}>{press}</button></Said>;
}

/** The passkeys that move their money. A browser wants a press for every look at a finger, so adding one takes a few, and the button says which. */
export function Keys() {
  const { me, view, act, makeKey, letIn } = useMine(), word = useFaceWord(), able = useAble();
  const [busy, setBusy] = useState(false), [here, setHere] = useState(true), [shown, setShown] = useState(false), [made, setMade] = useState<Awaited<ReturnType<typeof makeKey>>>(null);
  useEffect(() => setHere(hasKey(me.keys.map((k) => k.id))), [me.keys]);
  const full = me.keys.length >= 5, can = able && !here && !full && view.dailyLimit > 0;
  const press = async () => {
    setBusy(true);
    if (made) { if (await letIn(made)) setMade(null); }
    else if (!view.unlocked) setShown(!!(await act({ do: "open" })));
    else setMade(await makeKey());
    setBusy(false);
  };
  const says = here ? "On this device" : made ? "Made. Now let it in with the key you had" : full ? "That's as many as I can keep" : !able ? "This browser can't hold one" : shown ? "That was you. Now make one here" : !view.dailyLimit ? "Pick a daily limit first, then this device can have one too" : `Not on this device yet. ${word} works here too`;
  return (
    <div className="flex max-w-[460px] items-center gap-3.5">
      <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] bg-mist text-ink/70"><FingerprintIcon className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[18px] font-bold leading-snug tracking-[-0.01em]">{me.keys.length === 1 ? "One key" : `${me.keys.length} keys`}</span>
        <span className="block text-[15px] leading-snug text-ink/60">{says}</span>
      </span>
      {can && <button type="button" disabled={busy} onClick={() => void press()} className="btn shrink-0" data-size="s" data-kind={made || shown ? undefined : "soft"}>{busy ? "Waiting" : made ? "Let it in" : shown ? "Make it" : "Add one"}</button>}
    </div>
  );
}
