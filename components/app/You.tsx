"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { pushHere, pushOff } from "@/lib/app/push";
import { EUROS } from "@/lib/mode";
import type { Look } from "@/lib/looks";
import { SITE_NAME } from "@/lib/site";
import { LimitDial } from "@/components/LimitDial";
import { CardEditor } from "./Card";
import { Connect, Part } from "./Connect";
import { useFaceWord } from "./Enter";
import { KeyNews, Keys } from "./Key";
import { PageName } from "./PageName";
import { PinRow } from "./Pin";
import { useHere, useMine } from "./Provider";
import { COINS, Either } from "./Sheets";
import { PlusIcon } from "./icons";
import { Switch } from "./Switch";
import { useInstall, useTell } from "./useTell";

export default function You() { return useHere().view ? <Mine /> : null; }
function Mine() {
  const { view, me, act, setLook, setLimit } = useMine();
  const word = useFaceWord(), router = useRouter();
  // whoever is here next starts at the front
  const bye = async () => { await pushOff(); await act({ do: "sign out" }); router.replace("/app"); };
  const [look, show] = useState(me.look), [name, setName] = useState(me.name), [why, setWhy] = useState<string | null>(null);
  const [limit, setShown] = useState<number | null>(null), [busy, setBusy] = useState(false), [others, setOthers] = useState<"in" | "sure" | "out">("in");
  const byeOthers = async () => { if (others !== "sure") return setOthers("sure"); setOthers((await act({ do: "sign out", everywhere: true, endpoint: await pushHere() })) ? "out" : "in"); };
  // tried on here first, and kept once they settle on it
  const t = useRef(0), latest = useRef<Look | null>(null), keep = useRef(setLook);
  keep.current = setLook;
  const wear = (l: Look) => { show(l); latest.current = l; clearTimeout(t.current); t.current = window.setTimeout(() => { latest.current = null; void keep.current(l); }, 700); };
  useEffect(() => () => { clearTimeout(t.current); if (latest.current) void keep.current(latest.current); }, []);

  const daily = limit ?? view.dailyLimit / 100;
  return (
    <main className="mx-auto grid w-full max-w-[1180px] items-start gap-x-16 gap-y-12 px-5 pb-24 pt-6 sm:pt-10 lg:grid-cols-[440px_1fr]">
      <PageName className="col-span-full -mb-4 px-1">You</PageName>
      <div>
        <CardEditor look={look} onLook={wear} name={name} onName={(n) => { setName(n); setWhy(null); }} onNameDone={() => { if (name.trim() && name !== me.name) void act({ do: "name", name }, setWhy); else setName(me.name); }} />
        <p role="alert" className="px-7 pt-3 text-[15px] font-medium text-[#B3372B]">{why}</p>
      </div>
      <div className="grid gap-11">
        <KeyNews />
        <Connect />
        <Part title="Your PIN" words="Logging in shows your money. Your PIN sends it."><PinRow /></Part>
        <Part title="Your key" words="For big payments, taking money out, and a new PIN. It never leaves your devices."><Keys /></Part>
        <Part title={`When to ask for ${word}`} words="Up to this much a day, your PIN is enough. Past it, you show your key.">
          <div className="max-w-[420px]"><LimitDial value={daily} onChange={setShown} /></div>
          {limit != null && limit * 100 !== view.dailyLimit && (
            <div className="enter mt-4 flex gap-2">
              <button type="button" disabled={busy} className="btn" data-size="s" onClick={async () => { setBusy(true); await setLimit(limit * 100); setBusy(false); setShown(null); }}>{busy ? "Waiting" : `Make it $${limit}`}</button>
              <button type="button" disabled={busy} className="btn" data-size="s" data-kind="soft" onClick={() => setShown(null)}>Leave it</button>
            </div>
          )}
        </Part>
        {EUROS && <Part title="When I'm paid, I get"><Either label="What you get" all={COINS} value={me.coin} onPick={(coin) => void act({ do: "coin", coin })} /></Part>}
        <Tell />
        <div className="flex flex-wrap gap-x-7 border-t border-ink/10 pt-5">
          <button type="button" onClick={() => void bye()} className="quiet">Log out</button>
          <button type="button" data-sure={others === "sure"} disabled={others === "out"} onBlur={() => setOthers((o) => (o === "sure" ? "in" : o))} onClick={() => void byeOthers()} className="quiet text-left">{others === "sure" ? "Sure? It also stops your links and what repeats" : others === "out" ? "Only this device now" : "Log out everywhere else"}</button>
        </div>
      </div>
    </main>
  );
}
/** Notifications, and a place on the home screen, which an iPhone wants first. */
function Tell() {
  const { view, act } = useMine(), { telling, busy, turn } = useTell(), install = useInstall();
  const put = install && <Part title="Keep it with your apps" words="It opens in a window of its own, with no browser around it."><button type="button" onClick={install} className="btn" data-size="s"><PlusIcon />Put it there</button></Part>;
  if (!telling || telling === "cannot") return put;
  return (
    <>{put}<Part title="Tell me when money comes" words={telling === "home" ? `Put ${SITE_NAME} on your home screen first. Tap Share, then Add to Home Screen, and open it from there.` : telling === "never" ? "Notifications are off for this site. Turn them on in your browser's settings." : "And when a friend asks, or a payment on repeat goes."}>
      {(telling === "on" || telling === "off") && <div className="max-w-[420px]"><Switch on={telling === "on"} disabled={busy} onTurn={(on) => { if (on && !view.unlocked) void act({ do: "open" }); else void turn(on); }} label={telling === "on" ? "On, for this device" : "Off"} /></div>}
    </Part></>
  );
}
