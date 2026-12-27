"use client";

import { useEffect, useState } from "react";
import type { Held } from "@/lib/app/types";
import { appOf, shown } from "@/lib/handles";
import { usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { CheckIcon, CopyIcon, LinkIcon } from "./icons";

/** Tells them there is money: the app where they have that name, or the link on its own. */
export function ShareClaim({ held, small }: { held: Held; small?: boolean }) {
  const [copied, setCopied] = useState(false), [paste, setPaste] = useState(false);
  useEffect(() => { if (!copied) return; const t = window.setTimeout(() => { setCopied(false); setPaste(false); }, paste ? 9_000 : 1_800); return () => clearTimeout(t); }, [copied, paste]);
  const link = `${window.location.origin}/claim#c=${held.code}`, a = appOf(held.to.app)!;
  const words = `I sent you ${usd(held.cents)}${held.note ? ` for ${held.note}` : ""}. Log in as ${shown(held.to)} and it's yours: ${link}`;
  const copy = () => void navigator.clipboard.writeText(words).then(() => setCopied(true), () => {});
  return (
    <div className={small ? "" : "mt-3"}>
      {!small && <p className="mx-auto max-w-[40ch] text-balance text-[17px] leading-snug text-ink/60">{held.told ? `Pocketpenny told them on ${a.label}.` : paste ? `It's copied. Paste it to them on ${a.label}.` : "They don't know yet. Send them the link."}</p>}
      <div className={`flex flex-wrap gap-2 ${small ? "" : "mt-4 justify-center"}`}>
        {a.write && !held.told && <a href={a.write(held.to.name, words)} target="_blank" rel="noreferrer" onClick={held.to.app === "telegram" || held.to.app === "email" ? undefined : () => { copy(); setPaste(true); }} className="btn" data-size="s" data-kind={small ? "soft" : undefined}><AppMark app={held.to.app} size={22} className="-ml-1" />{small && paste ? "Now paste it" : "Tell them"}</a>}
        <button type="button" onClick={copy} className="btn" data-size="s" data-kind="soft">{copied && !paste ? <><CheckIcon className="h-4 w-4" />Copied</> : <>{small ? <LinkIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}Copy link</>}</button>
      </div>
    </div>
  );
}
