/* The chats. On the test site each visitor is Leo, with an account of their own,
   and Maya is on the other end. Where people are real, everybody is themselves and
   pays their own friends: who they are, and how they got in, is in members.ts.
   This holds what was said and passes payments on; what Penny may do with a text
   is decided in lib/brain.

   Every change is written down before anyone is told about it, so a restart goes
   on from the same chat, the same account and the same payment. */

import { randomUUID } from "node:crypto";
import {
  handleButton, handleOther, handleText, newAccount, readBack, receive, sendApart, settle, settled, today, tooMuch, type Account, type Leg, type Outcome, type Sent,
} from "../brain/brain.ts";
import { handleReceiver, type Received } from "../brain/receive.ts";
import { much, total } from "../brain/say.ts";
import type { Keep } from "../keep.ts";
import { usd, type Cents } from "../money.ts";
import { createCodes, type Side } from "./link.ts";
import { ME, PEOPLE, type Person } from "../people.ts";
import type { Challenge, FaceAnswer, Order, Result, Tell } from "../pay/send.ts";
import type { Key } from "../pay/signing.ts";
import type { Why } from "../pay/once.ts";
import type { Opened, Visitor } from "../pay/treasury.ts";

export type Line =
  | {
      id: number; kind: "text"; from: "me" | "penny"; text: string;
      /** the read-back this line is about */
      asks?: string;
      /** said in the linked chat, not here */
      via?: Via;
      /** the first hello, which also shows the way into a group */
      hello?: true;
      /** the page's own name for this text, so sending it again never says it twice */
      key?: string;
    }
  | {
      /** no photo for a real person: we never ask for one */
      id: number; kind: "money"; dir: "out" | "in"; name: string; photo: string; cents: Cents; eurCents?: Cents; note?: string;
      status: Sent["status"]; receipt?: string;
      /** euros that were theirs already: `eurCents` left, and no dollars did */
      coin?: "EUR";
      /** it came from outside, and nobody said from whom */
      outside?: true;
    };

/** "group": it was asked for in a group, so the group hears how it ends. */
export type Via = "telegram" | "imessage" | "group";
export type View = {
  balance: Cents;
  dailyLimit: Cents;
  waiting: { id: string; needs: "yes" | "face" } | null;
  leo: Line[];
  maya: Line[];
  /** something is on its way, so look again soon */
  moving: boolean;
  /** Whose Telegram is on this account, by first name. An iMessage chat is only called that: Penny knows no name there. */
  linked: { leo?: string; maya?: string };
};

/** Everything the chats need from the money side. Tests pass a pretend one. */
export type Money = {
  warmUp(): void;
  /** `euroRoom` only where the euros are a small stock of our own */
  market(): Promise<{ rateMicros: number; euroRoom?: Cents; fresh: boolean }>;
  roomForOneMore(): boolean;
  takeAccount(): Promise<Visitor>;
  visitorFrom(o: Opened): Visitor;
  sendOnYes(v: Visitor, o: Order, tell: Tell): Promise<Result>;
  /** whether this payment was ever signed, and the way to go on with it if so */
  begun(orderId: string): boolean;
  carryOn(v: Visitor, o: Order, tell: Tell): Promise<Result>;
  challengeFor(v: Visitor, o: Order, passkey: Key): Promise<Challenge>;
  learnFace(v: Visitor, passkey: Key, id: string): Promise<void>;
  passkeyFrom(spki: string): Key;
  /** Opens a real person's account, owned by their passkey and nobody else. The same salt finds the same one again. */
  openFor?(owner: Key, salt: string): Promise<Opened>;
};

/** Payments approved together. Kept until the chat has heard how every one of them ended. */
type Job = { pay: { id: string; line: number }[]; face: boolean; via?: Via; why?: Why; said?: boolean; /** the chats it is going to */ into?: string[] };
export type Passkey = { credentialId: string; publicKey: string };

/** Somebody real. */
export type Me = {
  /** what they told us to call them, and what friends hear */
  name: string;
  /** what lands when a friend pays them */
  coin: "USD" | "EUR";
  /** their account grows from this */
  salt: string;
  /** who they can pay, by the name they picked for them */
  friends: { chat: string; name: string }[];
  /** the address money can come in by, once they asked for one */
  door?: string;
  /** the one who opened this Penny, who may bring in as many as there is room for */
  first?: true;
  /** how many people they brought in */
  brought?: number;
};

/** A chat as it is written down. */
type Kept = {
  id: string;
  /** names payments on the network, so the cookie never has to */
  ref: string;
  seen: number;
  from?: string;
  account: Account;
  visitor?: Opened;
  leo: Line[];
  maya: Line[];
  got: Received[];
  nextLine: number;
  jobs: Job[];
  passkey?: Passkey;
  /** a passkey on its way to the account. It stays the same one until it is there. */
  learning?: Passkey;
  /** the chats elsewhere that share this account: Telegram's have a number, iMessage's a text that stands for the sender */
  linked: Partial<Record<Side, { chat: number | string; name: string }>>;
  me?: Me;
};
type Session = Kept & {
  /** worth writing down: somebody has said something */
  used: boolean;
  texts: number[];
  opening?: Promise<Visitor>;
  /** payments from one account go one after another */
  work: Promise<void>;
  adding?: Promise<void>;
  face?: { draftId: string; challenges: Challenge[] };
  /** goes up whenever money sets off from here or to here, or gets there. `at` is when it last did. */
  moves: { count: number; at: number };
};
const written = ({ id, ref, seen, from, account, visitor, leo, maya, got, nextLine, jobs, passkey, learning, linked, me }: Session): Kept =>
  ({ id, ref, seen, from, account, visitor, leo, maya, got, nextLine, jobs, passkey, learning, linked, ...(me ? { me } : {}) });

type Linked = { s: Session; side: Side };

/** A chat outside this site. It has no Maya beside it and nowhere to ask for a face. */
export type Outside = { via?: Via; hello?: string };

/** Told by name, because two parts of the server can each have their own copy of this file. */
export class Busy extends Error { name = "PennyBusy"; }
export const isBusy = (e: unknown) => e instanceof Error && e.name === "PennyBusy";

const START: Cents = 10_000;
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** a chat nobody comes back to is forgotten after a week, and one nobody used after two hours */
export const IDLE = 7 * DAY;
const UNUSED = 2 * HOUR;
const MOST_CHATS = 2_000, MOST_LINES = 400;
/** chats one address may have that never opened an account */
const EMPTY_EACH = 20;
/** new accounts from one address */
const EACH_HOUR = 10, EACH_DAY = 30;
/** a yes from before a restart still counts for this long, if nothing was signed yet */
const WARM = 5 * 60_000;
const NO_LINE = "I can't get through right now.";
const WHY: Record<Why, string> = {
  "no line": NO_LINE,
  "rate moved": "The rate just moved.",
  "no euros": "I'm out of test euros for a minute.",
  refused: "That didn't go through.",
  away: "I was away for a bit.",
};
const CHAT = "chat", ADDRESS = "address";

export function createDemo(money: Money, keep: Keep) {
  const sessions = new Map<string, Session>();
  /** People are real here, and nobody has an account they did not open themselves. */
  const byInvitation = !!money.openFor;
  const why = byInvitation ? { ...WHY, "no euros": "I can't get a fair rate right now." } : WHY;
  const accountsFrom = new Map(keep.all<number[]>(ADDRESS));
  const codes = createCodes(keep);
  const watchers: ((s: Session) => void)[] = [];

  // ---------- written down ----------

  function save(s: Session) {
    if (s.used && sessions.has(s.id)) keep.put(CHAT, s.id, written(s));
  }
  const changed = new Set<Session>();
  /** Saved once this step is over, and only then is anyone told. */
  function touch(s: Session) {
    if (!changed.size) queueMicrotask(() => {
      const all = [...changed];
      changed.clear();
      for (const c of all) {
        try { save(c); } catch (e) { console.error("penny: could not write a chat down:", e); }
        for (const tell of watchers) try { tell(c); } catch (e) { console.error("penny:", e); }
      }
    });
    changed.add(s);
  }
  /** Never somebody real: their account, their friends and their passkey are only written down here. */
  function forget(s: Session) {
    if (s.me) throw new Error("a member is never forgotten");
    sessions.delete(s.id);
    keep.drop(CHAT, s.id);
  }

  /** Lets go of whoever has not been here for long. */
  function sweep(now = Date.now()) {
    for (const s of sessions.values()) if (!s.me && now - s.seen > (s.used ? IDLE : UNUSED) && !s.jobs.length) forget(s);
  }

  const isLinked = (s: Session) => Object.keys(s.linked).length > 0;
  /** Nobody loses anything when this one goes. */
  const isEmpty = (s: Session) => !s.me && !s.visitor && !s.opening && !s.jobs.length && !isLinked(s);

  /** `from` stands for the visitor's address when a host tells us, and `instead` is the chat this one replaces. */
  function open(from?: string, instead?: Session, outside?: Outside): Session {
    if (byInvitation) throw new Error("an account needs an invitation here");
    const now = Date.now();
    if (instead) forget(instead);
    sweep(now);
    const all = [...sessions.values()].sort((a, b) => a.seen - b.seen);
    // one address only ever pushes out its own
    const theirs = from ? all.filter((s) => s.from === from && isEmpty(s)) : [];
    if (theirs.length >= EMPTY_EACH) forget(theirs[0]);
    // full: a chat without an account makes room, then the one that has been quiet the longest, for a day at least
    if (sessions.size >= MOST_CHATS) {
      const spare = all.find((s) => sessions.has(s.id) && isEmpty(s)) ?? all.find((s) => !s.me && !s.jobs.length && !isLinked(s) && now - s.seen > DAY);
      if (!spare) throw new Busy();
      forget(spare);
    }
    const s: Session = {
      id: randomUUID(), ref: randomUUID(), seen: now, from, texts: instead?.texts ?? [], account: newAccount({ balance: START, rateMicros: 0 }),
      leo: [], maya: [], got: [], nextLine: 1, jobs: [], work: Promise.resolve(), moves: { count: 0, at: 0 },
      // starting over keeps the same person's chats
      linked: instead?.linked ?? {},
      // nobody opens a chat outside this site by loading a page, and from then on a friend may want to pay them
      used: !!outside || (!!instead && isLinked(instead)),
    };
    sessions.set(s.id, s);
    touch(s);
    if (outside) {
      s.account.noFace = true;
      if (outside.hello) add(s, "leo", { id: s.nextLine++, kind: "text", from: "penny", text: outside.hello, via: outside.via, hello: true });
    } else {
      penny(s, "leo", `Hi ${ME.name}. You have ${usd(START)} to try me with. Who are we paying?`);
      penny(s, "maya", "Hi Maya. I'll text you when money lands.");
    }
    return s;
  }
  const find = (id?: string) => (id ? sessions.get(id) : undefined);

  /** Somebody real, with a passkey that is the only owner of their account. Their account is opened right away. */
  function enroll(me: Me, passkey: Passkey, account: Partial<Account>): Session {
    const now = Date.now();
    const s: Session = {
      id: randomUUID(), ref: randomUUID(), seen: now, texts: [], account: newAccount({ balance: 0, rateMicros: 0, member: true, ...account }),
      leo: [], maya: [], got: [], nextLine: 1, jobs: [], work: Promise.resolve(), moves: { count: 0, at: 0 }, linked: {}, used: true, me, passkey,
    };
    sessions.set(s.id, s);
    save(s);
    touch(s);
    void visitorOf(s)?.catch(() => {});
    return s;
  }
  /** Who can be paid from here. */
  const peopleOf = (s: Session): Person[] => (s.me ? s.me.friends.flatMap(({ chat, name }) => {
    const them = find(chat)?.me;
    return them ? [{ id: `m ${chat}`, name, photo: "", app: "telegram" as const, currency: them.coin, they: "They get" as const }] : [];
  }) : PEOPLE);

  function add(s: Session, to: Side, line: Line) {
    s[to].push(line);
    if (s[to].length > MOST_LINES) s[to] = s[to].slice(-MOST_LINES / 2);
    touch(s);
  }
  const penny = (s: Session, to: Side, text: string, via?: Via, asks?: string) =>
    add(s, to, { id: s.nextLine++, kind: "text", from: "penny", text, ...(asks ? { asks } : {}), ...(via ? { via } : {}) });
  const typed = (s: Session, by: Side, text: string, via?: Via, key?: string) =>
    add(s, by, { id: s.nextLine++, kind: "text", from: "me", text, ...(via ? { via } : {}), ...(key ? { key } : {}) });

  /** Penny's replies, in the chat that asked, with the last one tied to the payment it asks about. */
  function reply(s: Session, o: Outcome, via?: Via) {
    s.account = o.account;
    touch(s);
    o.say.forEach((text, i) => penny(s, "leo", text, via, i === o.say.length - 1 ? o.account.draft?.id : undefined));
  }

  /** Everything a person does comes through here first. */
  function hear(s: Session) {
    const now = Date.now();
    s.seen = now;
    s.texts = s.texts.filter((t) => now - t < 60_000);
    if (s.texts.length >= 40) throw new Busy();
    s.texts.push(now);
    s.used = true;
    s.account = today(s.account, now);
    touch(s);
  }

  /** One address cannot use up everybody's accounts. */
  function fairShare(from?: string) {
    if (!from) return true;
    const now = Date.now();
    if (accountsFrom.size > 5_000)
      for (const [who, times] of accountsFrom) if (now - times.at(-1)! > DAY) { accountsFrom.delete(who); keep.drop(ADDRESS, who); }
    const times = (accountsFrom.get(from) ?? []).filter((t) => now - t < DAY);
    if (times.length >= EACH_DAY || times.filter((t) => now - t < HOUR).length >= EACH_HOUR) return false;
    accountsFrom.set(from, [...times, now]);
    keep.put(ADDRESS, from, [...times, now]);
    return true;
  }

  /** The visitor's account is opened when they first say something, not when a page loads. */
  function visitorOf(s: Session): Promise<Visitor> | null {
    if (s.visitor) return (s.opening ??= Promise.resolve(money.visitorFrom(s.visitor)));
    if (s.me) {
      if (!s.opening) {
        // in a promise from the first step on: one chat that cannot be opened must never stop the rest
        const { me, passkey } = s;
        s.opening = Promise.resolve().then(() => money.openFor!(money.passkeyFrom(passkey!.publicKey), me.salt));
        s.opening.then(({ account, salt }) => { s.visitor = { account, salt }; touch(s); }, () => { s.opening = undefined; });
      }
      return s.opening;
    }
    if (!s.opening) {
      if (!money.roomForOneMore() || !fairShare(s.from)) return null;
      s.opening = money.takeAccount();
      s.opening.then(({ account, salt }) => { s.visitor = { account, salt }; touch(s); }, () => { s.opening = undefined; });
    }
    return s.opening;
  }

  /** `seen` answers whether that payment's read-back was on their screen when they typed this. A yes to anything else is not a yes. */
  async function text(s: Session, from: Side, words: string, seen: (draftId: string) => boolean, { via, key }: { via?: Via; key?: string } = {}) {
    // the same text again, because the page never heard that it arrived
    if (key && s[from].some((l) => l.kind === "text" && l.key === key)) return;
    hear(s);
    typed(s, from, words, via, key);
    if (from === "maya") return void penny(s, "maya", handleReceiver(s.got, words), via);
    if (!visitorOf(s)) return void penny(s, "leo", "A lot of people are trying me right now. Come back in a few minutes.", via);
    const m = await money.market();
    // started over in the meantime: nobody would ever hear of a payment from here
    if (find(s.id) !== s) return;
    prune(s);
    // looked at only now, because a payment that failed may have been offered again while we waited
    const { draft } = s.account;
    const o = handleText({ ...s.account, rateMicros: m.rateMicros, euroRoom: m.euroRoom }, peopleOf(s), words, Date.now(), !!draft && !seen(draft.id));
    // no rate means no promise about euros
    if (!m.fresh && (o.pay ?? o.account.draft?.legs)?.some((l) => l.person.currency === "EUR"))
      return void penny(s, "leo", `${NO_LINE} Nothing has left your account.`, via);
    reply(s, o, via);
    if (o.pay) release(s, o.pay, via);
  }

  /** A picture, a forward, an edit: Penny says so, and a waiting payment keeps waiting. */
  function other(s: Session, line: string, side: Side = "leo", via?: Via) {
    hear(s);
    if (side === "maya") penny(s, "maya", line, via);
    else reply(s, handleOther(s.account, line), via);
  }

  function button(s: Session, does: "yes" | "no", id: string, via?: Via) {
    hear(s);
    prune(s);
    if (s.account.draft?.id === id) typed(s, "leo", does === "yes" ? "Yes" : "Not now", via);
    const o = handleButton(s.account, { does, id });
    reply(s, o, via);
    if (o.pay) release(s, o.pay, via);
  }

  /** A payment to somebody they no longer know is not waiting for anything. */
  function prune(s: Session) {
    const { draft } = s.account;
    if (!s.me || !draft) return;
    const know = new Set(peopleOf(s).map((p) => p.id));
    if (draft.legs.some((l) => !l.out && !know.has(l.person.id))) s.account = { ...s.account, draft: null };
  }

  // ---------- money on its way ----------

  const stir = (s: Session) => { s.moves = { count: s.moves.count + 1, at: Date.now() }; };
  /** Where a friend's money goes, and who they hear it is from: whatever they call the sender. */
  function intoOf(s: Session, person: Person): NonNullable<Sent["into"]> {
    const chat = person.id.replace(/^m /, ""), them = find(chat);
    return { chat, from: them?.me?.friends.find((f) => f.chat === s.id)?.name ?? s.me!.name, account: them?.visitor?.account };
  }
  const orderOf = (s: Session, id: string, l: Leg, into?: Sent["into"]): Order =>
    ({ id: `${s.ref}.${id}`, person: l.person, to: l.out ?? into?.account, cents: l.cents, eurCents: l.eurCents, ...(l.coin ? { coin: l.coin } : {}) });

  type ByFace = { challenges: Challenge[]; answers: FaceAnswer[] };
  function release(s: Session, pay: Sent[], via?: Via, byFace?: ByFace) {
    for (const p of pay) if (s.me && !p.out) p.into ??= intoOf(s, p.person);
    const into = [...new Set(pay.flatMap((p) => p.into?.chat ?? []))];
    for (const x of [s, ...into.map(find)]) if (x) stir(x);
    const job: Job = {
      face: !!byFace, via, ...(into.length ? { into } : {}),
      pay: pay.map((p) => {
        const line = s.nextLine++;
        add(s, "leo", {
          id: line, kind: "money", dir: "out", name: p.person.name, photo: p.person.photo,
          cents: p.cents, eurCents: p.eurCents, note: p.note, status: "going", ...(p.coin ? { coin: p.coin } : {}),
        });
        return { id: p.id, line };
      }),
    };
    s.jobs.push(job);
    run(s, job, byFace);
  }

  /** Every step of a job can be done again, so whatever goes wrong with one, it is simply done again. */
  function run(s: Session, job: Job, byFace?: ByFace, again = false) {
    s.work = s.work.then(async () => {
      for (let wait = 1_000; ; wait = Math.min(wait * 2, 60_000)) {
        try { await carryAll(s, job, byFace, again); break; }
        catch (e) { console.error("penny:", e); }
        await new Promise((r) => setTimeout(r, wait));
      }
      s.jobs = s.jobs.filter((j) => j !== job);
      for (const x of [s, ...(job.into ?? []).map(find)]) if (x) stir(x);
      touch(s);
    });
  }

  /** The payment itself. One that was signed is carried on, never signed again. */
  async function pay(s: Session, p: Sent, i: number, tell: Tell, byFace?: ByFace, again = false): Promise<Result> {
    const visitor = await visitorOf(s)?.catch(() => undefined);
    if (!visitor) return { status: "failed", why: "no line" };
    if (p.into && !p.into.account) {
      const them = find(p.into.chat), theirs = them && (await visitorOf(them)?.catch(() => undefined));
      if (!theirs) return { status: "failed", why: "no line" };
      save(them!);
      p.into.account = theirs.account;
    }
    const order = orderOf(s, p.id, p, p.into);
    // whose money it is, and that it may go, are on disk before anything is signed
    save(s);
    if (money.begun(order.id)) return money.carryOn(visitor, order, tell);
    if (p.face) return byFace ? byFace.challenges[i].send(byFace.answers[i], tell) : { status: "failed", why: "away" };
    if (again && Date.now() - p.at > WARM) return { status: "failed", why: "away" };
    return money.sendOnYes(visitor, order, tell);
  }

  async function carryAll(s: Session, job: Job, byFace?: ByFace, again = false) {
    const { via } = job;
    const now = (id: string) => s.account.sent.find((x) => x.id === id)!;
    const mark = ({ id, line }: Job["pay"][number], status: Sent["status"], r?: Extract<Result, { status: "landed" }>) => {
      const shown = s.leo.find((l) => l.id === line);
      if (shown?.kind === "money") Object.assign(shown, { status, receipt: r?.receipt, eurCents: r?.eurCents ?? shown.eurCents });
      s.account = settle(s.account, [{ id, status, eurCents: r?.eurCents, receipt: r?.receipt }]);
      touch(s);
    };
    const patience = setTimeout(() => penny(s, "leo", "One moment.", via), 9_000).unref();
    let late: NodeJS.Timeout | undefined;
    try {
      for (const [i, part] of job.pay.entries()) {
        const p = now(part.id);
        // they heard about this one before a restart
        if (p.status === "landed" || p.status === "failed") continue;
        late = setTimeout(() =>
          penny(s, "leo", `This is taking a while. The ${much([p])} to ${p.person.name} hasn't left yet. I'm still trying.`, via), 25_000).unref();
        const tell: Tell = {
          leaving: () => clearTimeout(late),
          slow() {
            if (now(part.id).status === "unsure") return;
            mark(part, "unsure");
            penny(s, "leo", `The network is slow. I don't know yet if ${p.person.name} has it. I'll text you when I do.`, via);
          },
        };
        const result = await pay(s, p, i, tell, byFace, again);
        clearTimeout(late);
        if (result.status === "failed") { job.why = result.why; mark(part, "failed"); continue; }
        // theirs first: stopped between the two, this one is looked up again, and they still get it once
        if (p.into) credit(s, p, result);
        mark(part, "landed", result);
        if (p.person.id === "maya") arrive(s, p, result);
      }
    } finally { clearTimeout(patience); clearTimeout(late); }

    const done = job.pay.map(({ id }) => now(id)), failed = done.filter((x) => x.status === "failed");
    if (!job.said) {
      job.said = true;
      if (!failed.length || failed.length < done.length) penny(s, "leo", settled(done), via);
      else penny(s, "leo", `${why[job.why ?? "refused"]} Your ${much(failed)} never left.`, via);
    }
    // a group asks for a new yes in the group
    if (failed.length && via !== "group") await offerAgain(s, failed, via);
  }

  /** What did not go is read back once more, at today's rate, unless they have moved on. */
  async function offerAgain(s: Session, failed: Sent[], via?: Via) {
    // whoever typed an address can type it again
    if (failed.some((f) => f.out)) return;
    const m = await money.market();
    if (!m.fresh || !m.rateMicros) return;
    // whoever is not a friend any more is not offered again
    const now = peopleOf(s);
    const legs: Leg[] = failed.flatMap(({ person, cents, note }) => { const them = now.find((x) => x.id === person.id); return them ? [{ person: them, cents, note }] : []; });
    if (!legs.length) return;
    reply(s, readBack({ ...s.account, rateMicros: m.rateMicros, euroRoom: m.euroRoom }, legs), via);
  }

  function arrive(s: Session, p: Sent, r: Extract<Result, { status: "landed" }>) {
    s.got.push({ from: ME.name, cents: p.cents, eurCents: r.eurCents, note: p.note, at: Date.now() });
    add(s, "maya", {
      id: s.nextLine++, kind: "money", dir: "in", name: ME.name, photo: ME.photo, cents: p.cents, eurCents: r.eurCents, note: p.note,
      status: "landed", receipt: r.receipt,
    });
  }

  // ---------- from one person here to another ----------

  /** Why this much cannot go from here on a yes. Only its owner may read that. */
  const cannotSend = (s: Session, cents: Cents) => tooMuch(today(s.account), cents);

  /** A payment its owner approved in a group. The same id again changes nothing.
      Whatever stops it comes back in words that only its owner may read. */
  function give(s: Session, to: Session, { id, from, ...leg }: Omit<Leg, "eurCents"> & { id: string; from: string }): string | undefined {
    if (s.account.sent.some((x) => x.id === id)) return;
    hear(s);
    // they hear the name they picked, never one the sender could pick to look like somebody else
    const known = to.me?.friends.find((f) => f.chat === s.id)?.name;
    const o = sendApart(s.account, leg, id, { chat: to.id, from: known ?? (to.me ? `${from} from a group` : from) });
    if ("why" in o) return o.why;
    s.account = o.account;
    Object.assign(to, { used: true, seen: Date.now() });
    void visitorOf(to);
    touch(to);
    release(s, [o.pay], "group");
  }

  /** No receipt on their side: it would lead to the sender's account, and to what is in it. */
  function credit(s: Session, p: Sent, { eurCents }: Extract<Result, { status: "landed" }>) {
    // a payment's own number only counts for its sender: everybody's first one is 1.0
    const to = find(p.into!.chat), id = `${s.ref}.${p.id}`;
    if (!to || to.account.got?.some((g) => g.id === id)) return;
    to.account = receive(to.account, { id, from: p.into!.from, cents: p.cents, eurCents, note: p.note, at: Date.now() });
    add(to, "leo", { id: to.nextLine++, kind: "money", dir: "in", name: p.into!.from, photo: "", cents: p.cents, eurCents, note: p.note, status: "landed" });
    save(to);
  }

  // ---------- Face ID ----------

  /** First time: the browser has to make a passkey. After that: what it has to sign. */
  async function faceAsk(s: Session, draftId: string): Promise<{ make: string } | { credentialId: string; challenges: string[] }> {
    hear(s);
    prune(s);
    const { draft } = s.account;
    if (!draft || draft.id !== draftId || draft.needs !== "face") throw new Busy();
    // cut short last time: the same passkey again, never a second one
    if (s.learning) await learn(s);
    if (!s.passkey) return { make: s.ref };
    const visitor = await visitorOf(s);
    if (!visitor) throw new Busy();
    const { credentialId, publicKey } = s.passkey, key = money.passkeyFrom(publicKey);
    const into = await Promise.all(draft.legs.map(async (l) => {
      if (!s.me || l.out) return undefined;
      const to = intoOf(s, l.person), them = find(to.chat);
      return { ...to, account: (them && (await visitorOf(them)))?.account };
    }));
    const challenges = await Promise.all(draft.legs.map((l, i) => money.challengeFor(visitor, orderOf(s, `${draft.id}.${i}`, l, into[i]), key)));
    s.face = { draftId, challenges };
    return { credentialId, challenges: challenges.map((c) => c.challenge) };
  }

  async function faceLearn(s: Session, credentialId: string, publicKey: string) {
    hear(s);
    // one passkey for one account, and never a quiet yes to a second
    if (s.passkey || s.learning) throw new Busy();
    money.passkeyFrom(publicKey);
    s.learning = { credentialId, publicKey };
    touch(s);
    await learn(s);
  }
  const learn = (s: Session) => (s.adding ??= (async () => {
    const visitor = await visitorOf(s);
    if (!visitor) throw new Busy();
    save(s);
    await money.learnFace(visitor, money.passkeyFrom(s.learning!.publicKey), `${s.ref}.passkey`);
    s.passkey = s.learning;
    s.learning = undefined;
    touch(s);
  })().finally(() => { s.adding = undefined; }));

  function faceSend(s: Session, draftId: string, answers: FaceAnswer[]) {
    hear(s);
    prune(s);
    const face = s.face;
    s.face = undefined;
    if (!face || face.draftId !== draftId || answers.length !== face.challenges.length) throw new Busy();
    const o = handleButton(s.account, { does: "face", id: draftId });
    reply(s, o);
    if (o.pay) release(s, o.pay, undefined, { challenges: face.challenges, answers });
  }

  /** Lowers what a plain yes may send. The account's own limit stays where it was opened. */
  function limit(s: Session, cents: Cents) {
    s.used = true;
    s.account = { ...s.account, dailyLimit: Math.min(Math.max(0, Math.round(cents)), 5_000) };
    touch(s);
  }

  /** Money on its way from here, or to here. */
  const moving = (s: Session) => s.jobs.length > 0 || [...sessions.values()].some((x) => x.jobs.some((j) => j.into?.includes(s.id)));
  const view = (s: Session): View => ({
    balance: s.account.balance,
    dailyLimit: s.account.dailyLimit,
    waiting: s.account.draft && { id: s.account.draft.id, needs: s.account.draft.needs },
    leo: s.leo.slice(-200),
    maya: s.maya.slice(-200),
    moving: moving(s),
    linked: { leo: s.linked.leo?.name, maya: s.linked.maya?.name },
  });

  // ---------- the same account in another chat ----------

  function linkCode(s: Session, side: Side) {
    hear(s);
    // the code points at this chat, so the chat has to survive a restart too
    save(s);
    return codes.make(s.id, side);
  }
  /** Whether a code would work, for asking first. */
  const codeWorks = (code: string) => !!find(codes.look(code)?.chat);
  /** One chat is on one account, and one side of an account is on one chat outside this site. `app` is where that chat is. */
  function link(code: string, chat: number | string, name: string, app = "Telegram"): Linked | null {
    const made = codes.use(code), s = find(made?.chat);
    if (!made || !s) return null;
    const old = linkedTo(chat);
    if (old) unlink(old.s, old.side);
    s.linked[made.side] = { chat, name };
    penny(s, "leo", made.side === "leo" ? `You can text me from ${app} now, too.` : `Maya is on ${app} now.`);
    return { s, side: made.side };
  }
  function unlink(s: Session, side: Side) {
    delete s.linked[side];
    touch(s);
  }
  /** No chat outside this site is on this account any more, or can still get there with a code. */
  function cutOff(s: Session) {
    codes.drop(s.id);
    unlink(s, "leo");
    unlink(s, "maya");
  }
  function linkedTo(chat: number | string): Linked | undefined {
    for (const s of sessions.values())
      for (const side of ["leo", "maya"] as const) if (s.linked[side]?.chat === chat) return { s, side };
  }

  // ---------- after a restart ----------

  for (const [id, k] of keep.all<Kept>(CHAT)) {
    if (!k.me && Date.now() - k.seen > IDLE && !k.jobs.length) { keep.drop(CHAT, id); continue; }
    const s: Session = { ...k, used: true, texts: [], work: Promise.resolve(), moves: { count: 0, at: Date.now() } };
    // it used to be one chat, by itself
    for (const j of s.jobs) if (j.into) j.into = [j.into].flat();
    sessions.set(id, s);
  }
  for (const s of sessions.values()) {
    for (const job of s.jobs) run(s, job, undefined, true);
    // somebody whose account was being opened when the last server stopped
    if (s.me && !s.visitor) void visitorOf(s)?.catch(() => {});
  }

  return {
    byInvitation, open, find, enroll, peopleOf, reply, hear, say: penny, add, touch, save, visitorOf, members: () => [...sessions.values()].filter((s) => s.me), text, other, button, give, cannotSend, faceAsk, faceLearn, faceSend, limit, view, moving, linkCode, codeWorks, link, unlink, cutOff, linkedTo, sweep, warmUp: money.warmUp,
    /** Called with a chat after anything in it changed, once that is on disk. */
    watch: (tell: (s: Session) => void) => void watchers.push(tell),
  };
}
export type Demo = ReturnType<typeof createDemo>;
export { START, type Session };
