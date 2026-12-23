/* The two chats. Each visitor is Leo, with an account of their own, and Maya is
   on the other end. This holds what was said and passes payments on; what Penny
   may do with a text is decided in lib/brain. */

import { randomUUID } from "node:crypto";
import { handleButton, handleOther, handleText, newAccount, readBack, settle, settled, type Account, type Leg, type Outcome, type Sent } from "../brain/brain.ts";
import { handleReceiver, type Received } from "../brain/receive.ts";
import { total } from "../brain/say.ts";
import { usd, type Cents } from "../money.ts";
import { ME, PEOPLE } from "../people.ts";
import type { Challenge, FaceAnswer, Order, Result, Tell } from "../pay/send.ts";
import type { Key } from "../pay/signing.ts";
import type { Visitor } from "../pay/treasury.ts";

export type Line =
  | { id: number; kind: "text"; from: "me" | "penny"; text: string; /** the read-back this line is about */ asks?: string }
  | {
      id: number; kind: "money"; dir: "out" | "in"; name: string; photo: string; cents: Cents; eurCents?: Cents; note?: string;
      status: Sent["status"]; receipt?: string;
    };

export type View = {
  balance: Cents;
  dailyLimit: Cents;
  waiting: { id: string; needs: "yes" | "face" } | null;
  leo: Line[];
  maya: Line[];
  /** something is on its way, so look again soon */
  moving: boolean;
};

/** Everything the chats need from the money side. Tests pass a pretend one. */
export type Money = {
  warmUp(): void;
  market(): Promise<{ rateMicros: number; euroRoom: Cents; fresh: boolean }>;
  roomForOneMore(): boolean;
  takeAccount(): Promise<Visitor>;
  sendOnYes(v: Visitor, o: Order, tell: Tell): Promise<Result>;
  challengeFor(v: Visitor, o: Order, passkey: Key): Promise<Challenge>;
  learnFace(v: Visitor, passkey: Key, id: string): Promise<void>;
  passkeyFrom(spki: string): Key;
};

type Session = {
  id: string;
  /** names payments on the network, so the cookie never has to */
  ref: string;
  seen: number;
  from?: string;
  texts: number[];
  account: Account;
  visitor?: Promise<Visitor>;
  leo: Line[];
  maya: Line[];
  got: Received[];
  nextLine: number;
  moving: number;
  /** payments from one account go one after another */
  work: Promise<void>;
  passkey?: { credentialId: string; key: Key };
  learning?: boolean;
  face?: { draftId: string; challenges: Challenge[] };
  /** called whenever Leo's chat has something new to show */
  changed?: () => void;
};

/** A chat outside this site. It has no Maya beside it and nowhere to ask for a face. */
export type Outside = { hello?: string; changed: () => void };

/** Told by name, because two parts of the server can each have their own copy of this file. */
export class Busy extends Error { name = "PennyBusy"; }
export const isBusy = (e: unknown) => e instanceof Error && e.name === "PennyBusy";

/** One home has a whole block of long addresses, so they count as one. */
export function household(ip: string): string {
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (v4 || !ip.includes(":")) return v4 ?? ip;
  const [head, tail = ""] = ip.toLowerCase().split("%")[0].split("::");
  const left = head.split(":").filter(Boolean), right = tail.split(":").filter(Boolean);
  const all = ip.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

const START: Cents = 10_000;
const IDLE = 2 * 3_600_000;
/** new accounts an hour from one address */
const ACCOUNTS_EACH = 30;
const NO_LINE = "I can't get through right now.";
const WHY: Record<Extract<Result, { status: "failed" }>["why"], string> = {
  "no line": NO_LINE,
  "rate moved": "The rate just moved.",
  "no euros": "I'm out of test euros for a minute.",
  refused: "That didn't go through.",
};

export function createDemo(money: Money) {
  const sessions = new Map<string, Session>();
  const accountsFrom = new Map<string, number[]>();

  /** `from` is the visitor's address when a host tells us, and `instead` is the chat this one replaces. */
  function open(from?: string, instead?: Session, outside?: Outside): Session {
    const now = Date.now();
    if (instead) sessions.delete(instead.id);
    for (const [id, s] of sessions) if (now - s.seen > IDLE && !s.moving) sessions.delete(id);
    // full: the longest-idle page that never sent anything makes room
    if (sessions.size >= 2_000) {
      const spare = [...sessions.values()].find((s) => !s.visitor);
      if (!spare) throw new Busy();
      sessions.delete(spare.id);
    }
    const s: Session = {
      id: randomUUID(), ref: randomUUID(), seen: now, from, texts: instead?.texts ?? [], account: newAccount({ balance: START, rateMicros: 0 }),
      leo: [], maya: [], got: [], nextLine: 1, moving: 0, work: Promise.resolve(), changed: outside?.changed,
    };
    if (outside) {
      s.account.noFace = true;
      if (outside.hello) penny(s, "leo", outside.hello);
    } else {
      penny(s, "leo", `Hi ${ME.name}. You have ${usd(START)} to try me with. Who are we paying?`);
      penny(s, "maya", "Hi Maya. I'll text you when money lands.");
    }
    sessions.set(s.id, s);
    return s;
  }
  const find = (id?: string) => (id ? sessions.get(id) : undefined);

  const penny = (s: Session, to: "leo" | "maya", text: string, asks?: string) => {
    s[to].push({ id: s.nextLine++, kind: "text", from: "penny", text, ...(asks ? { asks } : {}) });
    s.changed?.();
  };
  const typed = (s: Session, by: "leo" | "maya", text: string) => s[by].push({ id: s.nextLine++, kind: "text", from: "me", text });

  /** Penny's replies, with the last one tied to the payment it asks about. */
  function reply(s: Session, o: Outcome) {
    s.account = o.account;
    o.say.forEach((text, i) => penny(s, "leo", text, i === o.say.length - 1 ? o.account.draft?.id : undefined));
  }

  function countText(s: Session) {
    const now = Date.now();
    s.seen = now;
    s.texts = s.texts.filter((t) => now - t < 60_000);
    if (s.texts.length >= 40) throw new Busy();
    s.texts.push(now);
  }

  /** One address cannot use up everybody's accounts. */
  function fairShare(from?: string) {
    if (!from) return true;
    const now = Date.now();
    from = household(from);
    const recent = (accountsFrom.get(from) ?? []).filter((t) => now - t < 3_600_000);
    if (accountsFrom.size > 5_000) accountsFrom.clear();
    accountsFrom.set(from, [...recent, now].slice(-ACCOUNTS_EACH - 1));
    return recent.length < ACCOUNTS_EACH;
  }

  /** The visitor's account is opened when they first say something, not when a page loads. */
  function visitorOf(s: Session): Promise<Visitor> | null {
    if (!s.visitor) {
      if (!money.roomForOneMore() || !fairShare(s.from)) return null;
      s.visitor = money.takeAccount();
      s.visitor.catch(() => { s.visitor = undefined; });
    }
    return s.visitor;
  }

  /** `seen` answers whether that payment's read-back was on their screen when they typed this. A yes to anything else is not a yes. */
  async function text(s: Session, from: "leo" | "maya", words: string, seen: (draftId: string) => boolean) {
    countText(s);
    typed(s, from, words);
    if (from === "maya") return void penny(s, "maya", handleReceiver(s.got, words));
    if (!visitorOf(s)) return void penny(s, "leo", "A lot of people are trying me right now. Come back in a few minutes.");
    const m = await money.market();
    // looked at only now, because a payment that failed may have been offered again while we waited
    const { draft } = s.account;
    const o = handleText({ ...s.account, rateMicros: m.rateMicros, euroRoom: m.euroRoom }, PEOPLE, words, Date.now(), !!draft && !seen(draft.id));
    // no rate means no promise about euros
    if (!m.fresh && (o.pay ?? o.account.draft?.legs)?.some((l) => l.person.currency === "EUR"))
      return void penny(s, "leo", `${NO_LINE} Nothing has left your account.`);
    reply(s, o);
    if (o.pay) release(s, o.pay);
  }

  /** A picture, a forward, an edit: Penny says so, and a waiting payment keeps waiting. */
  function other(s: Session, line: string) {
    countText(s);
    reply(s, handleOther(s.account, line));
  }

  function button(s: Session, does: "yes" | "no", id: string) {
    countText(s);
    if (s.account.draft?.id === id) typed(s, "leo", does === "yes" ? "Yes" : "Not now");
    const o = handleButton(s.account, { does, id });
    reply(s, o);
    if (o.pay) release(s, o.pay);
  }

  // ---------- money on its way ----------

  function release(s: Session, pay: Sent[], byFace?: { challenges: Challenge[]; answers: FaceAnswer[] }) {
    const lines = new Map(pay.map((p) => {
      const line: Line = {
        id: s.nextLine++, kind: "money", dir: "out", name: p.person.name, photo: p.person.photo,
        cents: p.cents, eurCents: p.eurCents, note: p.note, status: "going",
      };
      s.leo.push(line);
      return [p.id, line] as const;
    }));
    s.moving++;
    s.changed?.();
    s.work = s.work.then(() => carryAll(s, pay, lines, byFace)).catch((e) => console.error("penny:", e)).finally(() => { s.moving--; });
  }

  async function carryAll(s: Session, pay: Sent[], lines: Map<string, Line>, byFace?: { challenges: Challenge[]; answers: FaceAnswer[] }) {
    const mark = (p: Sent, status: Sent["status"], r?: Extract<Result, { status: "landed" }>) => {
      const line = lines.get(p.id)!;
      if (line.kind === "money") Object.assign(line, { status, receipt: r?.receipt, eurCents: r?.eurCents ?? line.eurCents });
      s.account = settle(s.account, [{ id: p.id, status, eurCents: r?.eurCents, receipt: r?.receipt }]);
      s.changed?.();
    };
    const patience = setTimeout(() => penny(s, "leo", "One moment."), 9_000);
    let why: keyof typeof WHY | undefined;

    for (const [i, p] of pay.entries()) {
      const order: Order = { id: `${s.ref}.${p.id}`, person: p.person, cents: p.cents, eurCents: p.eurCents };
      const late = setTimeout(() =>
        penny(s, "leo", `This is taking a while. The ${usd(p.cents)} to ${p.person.name} hasn't left yet. I'm still trying.`), 25_000);
      const tell: Tell = {
        leaving: () => clearTimeout(late),
        slow() {
          mark(p, "unsure");
          penny(s, "leo", `The network is slow. I don't know yet if ${p.person.name} has it. I'll text you when I do.`);
        },
      };
      const visitor = await s.visitor?.catch(() => undefined);
      const result: Result = !visitor ? { status: "failed", why: "no line" }
        : byFace ? await byFace.challenges[i].send(byFace.answers[i], tell)
        : await money.sendOnYes(visitor, order, tell);
      clearTimeout(late);
      if (result.status === "failed") { why = result.why; mark(p, "failed"); continue; }
      mark(p, "landed", result);
      if (p.person.id === "maya") arrive(s, p, result);
    }
    clearTimeout(patience);

    const done = s.account.sent.filter((x) => lines.has(x.id));
    const failed = done.filter((x) => x.status === "failed");
    if (!failed.length || failed.length < done.length) penny(s, "leo", settled(done));
    else penny(s, "leo", `${WHY[why!]} Your ${usd(total(failed))} never left.`);
    if (failed.length) await offerAgain(s, failed);
  }

  /** What did not go is read back once more, at today's rate, unless they have moved on. */
  async function offerAgain(s: Session, failed: Sent[]) {
    const m = await money.market();
    if (!m.fresh || !m.rateMicros) return;
    const legs: Leg[] = failed.map(({ person, cents, note }) => ({ person, cents, note }));
    reply(s, readBack({ ...s.account, rateMicros: m.rateMicros, euroRoom: m.euroRoom }, legs));
  }

  function arrive(s: Session, p: Sent, r: Extract<Result, { status: "landed" }>) {
    s.got.push({ from: ME.name, cents: p.cents, eurCents: r.eurCents, note: p.note, at: Date.now() });
    s.maya.push({
      id: s.nextLine++, kind: "money", dir: "in", name: ME.name, photo: ME.photo, cents: p.cents, eurCents: r.eurCents, note: p.note,
      status: "landed", receipt: r.receipt,
    });
  }

  // ---------- Face ID ----------

  /** First time: the browser has to make a passkey. After that: what it has to sign. */
  async function faceAsk(s: Session, draftId: string): Promise<{ make: string } | { credentialId: string; challenges: string[] }> {
    countText(s);
    const { draft } = s.account;
    if (!draft || draft.id !== draftId || draft.needs !== "face") throw new Busy();
    if (!s.passkey) return { make: s.ref };
    const visitor = await visitorOf(s);
    if (!visitor) throw new Busy();
    const { key, credentialId } = s.passkey;
    const challenges = await Promise.all(draft.legs.map((l, i) =>
      money.challengeFor(visitor, { id: `${s.ref}.${draft.id}.${i}`, person: l.person, cents: l.cents, eurCents: l.eurCents }, key)));
    s.face = { draftId, challenges };
    return { credentialId, challenges: challenges.map((c) => c.challenge) };
  }

  async function faceLearn(s: Session, credentialId: string, publicKey: string) {
    countText(s);
    // one passkey for one account, and never a quiet yes to a second
    if (s.passkey || s.learning) throw new Busy();
    const key = money.passkeyFrom(publicKey);
    s.learning = true;
    try {
      const visitor = await visitorOf(s);
      if (!visitor) throw new Busy();
      await money.learnFace(visitor, key, `${s.ref}.passkey`);
      s.passkey = { credentialId, key };
    } finally { s.learning = false; }
  }

  function faceSend(s: Session, draftId: string, answers: FaceAnswer[]) {
    countText(s);
    const face = s.face;
    s.face = undefined;
    if (!face || face.draftId !== draftId || answers.length !== face.challenges.length) throw new Busy();
    const o = handleButton(s.account, { does: "face", id: draftId });
    reply(s, o);
    if (o.pay) release(s, o.pay, { challenges: face.challenges, answers });
  }

  /** Lowers what a plain yes may send. The account's own limit stays where it was opened. */
  function limit(s: Session, cents: Cents) {
    s.account = { ...s.account, dailyLimit: Math.min(Math.max(0, Math.round(cents)), 5_000) };
  }

  const view = (s: Session): View => ({
    balance: s.account.balance,
    dailyLimit: s.account.dailyLimit,
    waiting: s.account.draft && { id: s.account.draft.id, needs: s.account.draft.needs },
    leo: s.leo.slice(-200),
    maya: s.maya.slice(-200),
    moving: s.moving > 0,
  });

  return { open, find, text, other, button, faceAsk, faceLearn, faceSend, limit, view, warmUp: money.warmUp };
}
export type Demo = ReturnType<typeof createDemo>;
export { START, type Session };
