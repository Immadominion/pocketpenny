"use client";

import { useEffect, useRef, useState } from "react";
import { TextBubble } from "@/components/chat/Bubble";
import { Composer } from "@/components/chat/Composer";
import { Face } from "@/components/chat/Face";
import { nameTrouble, tidyName } from "@/lib/brain/names";
import { canUseFace, makePasskey, showPasskey } from "@/lib/app/face";
import type { Guest } from "@/lib/accounts/members";
import { invitation, type Pennywise } from "@/lib/app/usePennywise";
import { SITE_NAME } from "@/lib/site";
import { Notice } from "./Home";

type Said = { from: "me" | "them"; text: string };
type Coin = "USD" | "EUR";
const WORDS = { USD: "Dollars", EUR: "Euros" } as const;

const hello = (g: Guest["guest"]) =>
  g.closed ? "I'm not open yet. Come back soon."
  : g.invited ? `Hi, I'm Pennywise. ${g.from ? `${g.from} wants to pay you here. ` : ""}What do friends call you?`
  : g.spent ? "That invitation was used, or it's too old. Ask for a new one."
  : "Hi, I'm Pennywise. I'm by invitation for now, so ask a friend who has me.";

/** How somebody gets in: a short chat, and a passkey at the end of it. */
export function Door({ guest, act, problem, setProblem }: { guest: Guest["guest"] } & Pick<Pennywise, "act" | "problem" | "setProblem">) {
  const [said, setSaid] = useState<Said[]>([]);
  const [name, setName] = useState("");
  const [coin, setCoin] = useState<Coin | null>(null);
  const [made, setMade] = useState<{ credentialId: string; publicKey: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [able, setAble] = useState(true);
  const [copied, setCopied] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => setAble(canUseFace()), []);
  // in braces, because some browsers answer a scroll with a promise, and React would take that for a clean-up
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [said, able, made]);
  const talk = (...more: Said[]) => setSaid((all) => [...all, ...more]);

  const onName = (text: string) => {
    const mine = tidyName(text), why = nameTrouble(mine);
    talk({ from: "me", text });
    if (why) return talk({ from: "them", text: why });
    setName(mine);
    talk({ from: "them", text: `Hi ${mine}. When a friend pays you, what should land?` });
  };
  const onCoin = (c: Coin) => {
    setCoin(c);
    talk({ from: "me", text: WORDS[c] }, { from: "them", text: "Last one. Your phone makes the key to your account, and there is only one. If you lose it, nobody can get in, not even me." });
  };

  const withFace = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try { await job(); }
    catch { setProblem("Face ID didn't finish. Try once more."); }
    finally { setBusy(false); }
  };
  const make = () => withFace(async () => {
    setMade(await makePasskey(name));
    talk({ from: "them", text: "Got it. Once more, to see that it works." });
  });
  const open = () => withFace(async () => {
    const question = (await act({ do: "question" }))?.question;
    if (!question) return;
    const { answer } = await showPasskey(question, made!.credentialId);
    if (await act({ do: "come in", from: invitation(), name, coin, ...made, answer })) window.history.replaceState(null, "", window.location.pathname);
  });
  const signIn = () => withFace(async () => {
    const question = (await act({ do: "question" }))?.question;
    if (question) await act({ do: "sign in", ...(await showPasskey(question)) });
  });

  const asking = able && guest.invited && !guest.closed;
  return (
    <div className="app-root">
      <header className="flex h-14 shrink-0 items-center justify-between px-5">
        <Face src="/brand/tile.jpg" size={44} priority />
        <h1 className="sr-only">{SITE_NAME}</h1>
        {able && (
          <button type="button" disabled={busy} onClick={signIn} className="press flex h-11 items-center rounded-[14px] bg-white px-4 text-[15px] font-bold text-night disabled:opacity-50">
            Sign in
          </button>
        )}
      </header>
      <section className="relative mt-3 min-h-0 flex-1 overflow-hidden rounded-t-[28px] bg-white">
        <div className="no-scrollbar h-full overflow-y-auto overscroll-contain px-4 pb-[100px] pt-6">
          <ol className="flex flex-col gap-3" aria-live="polite">
            <Line from="them">{able ? hello(guest) : "This browser can't hold your key. Open this page in Safari or Chrome."}</Line>
            {!able && (
              <Choices>
                <Choice onClick={() => void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true))}>{copied ? "Copied" : "Copy the link"}</Choice>
              </Choices>
            )}
            {said.map((s, i) => <Line key={i} from={s.from}>{s.text}</Line>)}
            {asking && name && !coin && (
              <Choices>
                <Choice onClick={() => onCoin("USD")}>Dollars</Choice>
                <Choice onClick={() => onCoin("EUR")}>Euros</Choice>
              </Choices>
            )}
            {asking && coin && (
              <Choices>
                <Choice main disabled={busy} onClick={made ? open : make}>{busy ? "Waiting" : made ? "Open my account" : "Use Face ID"}</Choice>
              </Choices>
            )}
          </ol>
          <div ref={end} />
        </div>
        <div className="app-dock">
          {problem && <Notice>{problem}</Notice>}
          {asking && !name && <Composer placeholder="Your name" label="Your name" onSend={onName} />}
        </div>
      </section>
    </div>
  );
}

/** Somebody whose passkey we knew and whose name we did not. */
export function AskName({ act, problem }: Pick<Pennywise, "act" | "problem">) {
  const [why, setWhy] = useState<string | null>(null);
  return (
    <div className="app-root">
      <section className="relative mt-3 min-h-0 flex-1 overflow-hidden rounded-t-[28px] bg-white">
        <ol className="flex flex-col gap-3 px-4 pt-6" aria-live="polite">
          <Line from="them">Welcome back. What do friends call you?</Line>
          {why && <Line from="them">{why}</Line>}
        </ol>
        <div className="app-dock">
          {problem && <Notice>{problem}</Notice>}
          <Composer placeholder="Your name" label="Your name" onSend={(name) => void act({ do: "name", name }, undefined, setWhy)} />
        </div>
      </section>
    </div>
  );
}

function Line({ from, children }: { from: Said["from"]; children: string }) {
  const me = from === "me";
  return (
    <li className={`pop ${me ? "self-end" : "self-start"}`} data-side={me ? "me" : "them"}>
      <TextBubble side={me ? "me" : "them"} tone={me ? "ink" : "soft"}>{children}</TextBubble>
    </li>
  );
}
const Choices = ({ children }: { children: React.ReactNode }) => (
  <li className="pop flex w-[17.5rem] max-w-full gap-2" data-side="them">{children}</li>
);
const Choice = ({ main, disabled, onClick, children }: { main?: boolean; disabled?: boolean; onClick(): void; children: string }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`press h-12 flex-1 whitespace-nowrap rounded-[18px] text-[16px] font-bold disabled:opacity-60 ${main ? "bg-jade-600 text-white hover:bg-jade-700" : "bg-mist text-night"}`}
  >
    {children}
  </button>
);
