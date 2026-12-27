/* Everybody's account: what was said, what they have, and the payments on their way.
   Who somebody is, and how they got in, is in members.ts. What may be done with a text
   is decided in lib/brain. This holds the two together and passes payments on.

   Every change is written down before anyone is told about it, so a restart goes
   on from the same chat, the same account and the same payment. */

import { randomBytes, randomUUID } from "node:crypto";
import {
  change, fillIn, forSomebody, handleButton, holdFor, handleOther, handleText, isYes, letGo, newAccount, readBack, receive, sendApart, settle, settled, takeBack, today, tooMuch,
  putBy, type Account, type Every, type Held, type Leg, type Outcome, type Sent,
} from "../brain/brain.ts";
import { fitting } from "../brain/names.ts";
import { much } from "../brain/say.ts";
import { inWords, shown, type Handle } from "../handles.ts";
import type { Keep } from "../keep.ts";
import type { Saves } from "./savings.ts";
import { lookOf, type Look, type Tag } from "../looks.ts";
import { are, both, eur, type Cents } from "../money.ts";
import type { Wallet } from "../pay/house.ts";
import type { Why } from "../pay/once.ts";
import type { Challenge, FaceAnswer, Order, Result, Tell } from "../pay/send.ts";
import type { Key } from "../pay/signing.ts";
import type { Person } from "../people.ts";
import { createCodes } from "./link.ts";
import type { Pin } from "./pin.ts";

export type Line =
  | {
      id: number; kind: "text"; from: "me" | "pennywise"; text: string;
      /** the read-back this line is about */
      asks?: string;
      /** said in the linked chat, not here */
      via?: Via;
      /** the page's own name for this text, so sending it again never says it twice */
      key?: string;
    }
  | {
      id: number; kind: "money"; dir: "out" | "in"; name: string; cents: Cents; eurCents?: Cents; note?: string;
      /** "held" is set aside for somebody who is not here yet, and "back" is that same money when it is theirs again */
      status: Sent["status"] | "held" | "back"; receipt?: string;
      /** missing on lines from before we wrote it down */
      at?: number;
      /** the friend on the other side, by the id the page knows them by */
      person?: string;
      /** the username it was sent to, before anybody here had it, and the code of the link to it */
      to?: Handle; code?: string;
      /** what they said it was for. Nobody else sees it. */
      said?: Said;
      /** euros that were theirs already: `eurCents` left, and no dollars did */
      coin?: "EUR";
      /** it came from outside, and nobody said from whom */
      outside?: true;
      /** what was put by along with it */
      saved?: Cents;
    }
  | {
      /** from what they spend to what they saved. Below nothing, it came back */
      id: number; kind: "saved"; cents: Cents; at: number;
      /** what the goal was called then */
      goal?: string;
      /** because it does so every week or month */
      itself?: true;
    };

export type MoneyLine = Extract<Line, { kind: "money" }>;
/** `voice`: we have the sound too. */
export type Said = { words: string; tag: Tag; seconds: number; wave: number[]; voice?: true };

/** "group": it was asked for in a group, so the group hears how it ends. "x": in a post, and it is answered there. */
export type Via = "telegram" | "imessage" | "group" | "x";
export type View = {
  balance: Cents;
  dailyLimit: Cents;
  waiting: {
    id: string; needs: "yes" | "face";
    legs: { name: string; cents: Cents; eurCents?: Cents; coin?: "EUR"; note?: string; out?: string; person?: string; look?: Look; to?: Handle; every?: Every }[];
  } | null;
  /** set aside for people who are not here yet, newest first */
  held: Pick<Held, "id" | "to" | "cents" | "note" | "at" | "until" | "code" | "told">[];
  lines: Line[];
  /** something is on its way, so look again soon */
  moving: boolean;
  /** Whose Telegram is on this account, by first name. An iMessage chat is only called that: we know no name there. */
  linked?: string;
  linkedIn?: "telegram" | "imessage";
};

/** Where somebody's money is, and what its address grew from. */

/** Everything an account needs from the money side. Tests pass a pretend one. */
export type Money = {
  market(): Promise<{ rateMicros: number; fresh: boolean }>;
  sendOnYes(from: Wallet, o: Order, tell: Tell): Promise<Result>;
  /** whether this payment was ever signed, and the way to go on with it if so */
  begun(orderId: string): boolean;
  carryOn(from: Wallet, o: Order, tell: Tell): Promise<Result>;
  challengeFor(from: Wallet, o: Order, passkey: Key): Promise<Challenge>;
  passkeyFrom(spki: string, rule?: number): Key;
  /** Opens an account owned by this passkey and nobody else. The same salt finds the same one again. `begin` is what they signed when they came in,
      and `alone` says that it came too late: every payment takes their face until they pick a limit. */
  openFor(owner: Key, salt: string, begin?: string): Promise<Wallet & { alone?: true }>;
};

/** Payments approved together. Kept until the chat has heard how every one of them ended. */
type Job = { pay: { id: string; line: number }[]; face: boolean; via?: Via; why?: Why; said?: boolean; /** the accounts it is going to */ into?: string[]; /** it was set aside, and somebody claimed it */ claimed?: true };
/** `rule` is the account's own number for it. The one it was opened with has none. */
export type Passkey = { credentialId: string; publicKey: string; rule?: number; at?: number };
/** A username somebody showed us they have. `uid` is what that app itself calls the person for good, because a username can pass to somebody else. */
export type Proved = Handle & { uid?: string; /** when they showed it */ at?: number; /** they signed in over there from the browser they are signed in on here. One that came by a link never pays with a post */ here?: true };
/** An account in another app that opens this one, on any device. It is known by what that app calls it for good, and an address by itself. */
export type Login = Handle & { uid?: string; at: number };

/** Ways to add money that are on their way. */
export const WAYS = ["bank", "card", "apple", "google"] as const;
export type Way = (typeof WAYS)[number];

export type Me = {
  /** what they told us to call them, and what friends hear */
  name: string;
  /** what lands when a friend pays them */
  coin: "USD" | "EUR";
  /** their account grows from this */
  salt: string;
  /** who they can pay, by the name they picked for them */
  friends: { chat: string; name: string; /** the username they were found by */ handle?: Handle; /** the name is the one they gave themselves */ given?: true }[];
  /** the usernames that are theirs. Each is on one account only */
  handles?: Proved[];
  /** What they log in with. This is apart from their usernames: one of those can go to somebody else, and this cannot. */
  logins?: Login[];
  /** more passkeys of theirs, for devices that the first one is not on */
  keys?: Passkey[];
  /** the numbers they pay with, or rather what is left of them */
  pin?: Pin;
  /** They say that every passkey of theirs is gone. From then on a login is enough for what a plain yes can do, unless one is shown before. */
  lost?: { until: number };
  /** until they pick one, it follows from their name */
  look?: Look;
  /** when they were given money to practise with */
  practised?: number;
  /** the address money can come in by, once they asked for one */
  door?: string;
  /** how much of the network's own coin at that address they have heard of */
  heardOf?: number;
  /** ways to add money that are not there yet, and that they want to hear of */
  wants?: Way[];
  /** the one who opened Pocketpenny, who may bring in as many as there is room for */
  first?: true;
  /** how many people they brought in, and how many of those by a link that asks for money */
  brought?: number;
  byLink?: number;
  /** They can pay with a post on X, from the moment they showed us one. This is what X calls the account of theirs that may, and no other. */
  posts?: string;
  /** That came on by itself, and they have not said "Got it" yet. */
  newPosts?: true;
  /** they turned that off, so showing us another X does not turn it on */
  noPosts?: true;
  /** what posts may send in a day, once they picked something else than POSTS_A_DAY */
  postsUpTo?: Cents;
  /** their goals, what goes there by itself, and what of it is lent out */
  saves?: Saves;
  /** Why their last post paid nobody. Only they are told, here, until they have seen it. */
  unpaid?: { why: string; at: number };
};

/** An account as it is written down. */
type Kept = {
  id: string;
  /** names payments on the network, so the cookie never has to */
  ref: string;
  seen: number;
  me: Me;
  passkey: Passkey;
  /** what they signed when they came in, until it is on the network */
  begin?: string;
  account: Account;
  wallet?: Wallet;
  lines: Line[];
  nextLine: number;
  jobs: Job[];
  /** the chat elsewhere that shares this account: Telegram's have a number, iMessage's a text that stands for the sender */
  linked?: { chat: number | string; name: string };
};
export type Member = Kept & {
  texts: number[];
  opening?: Promise<Wallet>;
  /** payments from one account go one after another */
  work: Promise<void>;
  face?: { draftId: string; challenges: Challenge[] };
  /** their daily limit is being changed right now, so nothing more is set aside under the old one */
  limiting?: boolean;
  /** goes up whenever money sets off from here or to here, or gets there. `at` is when it last did. */
  moves: { count: number; at: number };
};
const written = ({ id, ref, seen, me, passkey, begin, account, wallet, lines, nextLine, jobs, linked }: Member): Kept =>
  ({ id, ref, seen, me, passkey, begin, account, wallet, lines, nextLine, jobs, linked });

/** Told by name, because two parts of the server can each have their own copy of this file. */
export class Busy extends Error { name = "PennywiseBusy"; }
export const isBusy = (e: unknown) => e instanceof Error && e.name === "PennywiseBusy";

/** Words go first, half of them at a time. What happened to money is kept far longer. */
const MOST_LINES = 400, MOST_MONEY = 5_000;
/** what the page is sent: the newest of everything, and more of what is about money */
const SHOWN = 200, SHOWN_MONEY = 400;
export const MOST_FRIENDS = 50;
/** the most a plain yes may ever send in a day. The account itself refuses more */
export const MOST_A_DAY: Cents = 5_000;
/** What posts on X may send in a day, until somebody picks something else. Never more than their limit for everything. */
export const POSTS_A_DAY: Cents = 2_000;
/** The X whose posts can pay from this account. Asked again for every post, so nothing written down earlier is enough. */
export const postsFrom = (s: Member): Proved | undefined => handlesOf(s).find((h) => h.app === "x" && h.here && !!h.uid && h.uid === s.me.posts);
export const postsUpTo = (s: Member): Cents => Math.min(s.me.postsUpTo ?? POSTS_A_DAY, s.account.dailyLimit);
/** a yes from before a restart still counts for this long, if nothing was signed yet */
const WARM = 5 * 60_000;
const NO_LINE = "I can't get through right now.";
const WHY: Record<Why, string> = {
  "no line": NO_LINE,
  "rate moved": "The rate just moved.",
  "no euros": "I can't get a fair rate right now.",
  refused: "That didn't go through.",
  away: "I was away for a bit.",
};
const KIND = "account";
/** Something to tell somebody who is not looking. `to` is the page it is about. */
export type News = { title: string; body?: string; to?: string; /** nothing that comes after may push it out */ stays?: true; /** worth a letter too, to whoever logs in with an address */ letter?: true };
/** What a sound is filed under. */
export const VOICE = "voice";
export const voiceOf = (s: { id: string }, line: number) => `${s.id} ${line}`;

export const lookFor = (me: Me): Look => me.look ?? lookOf(me.name);
export const handlesOf = (s: { me: Me }): Proved[] => s.me.handles ?? [];
/** It can still change, so it is never thrown away. */
const isOpen = (l: MoneyLine) => l.status === "going" || l.status === "unsure" || l.status === "held";

export function createAccounts(money: Money, keep: Keep) {
  const all = new Map<string, Member>();
  const codes = createCodes(keep);
  const watchers: ((s: Member) => void)[] = [];
  const setAside: ((s: Member, h: Held) => void)[] = [];
  const saved: ((s: Member, cents: Cents) => void)[] = [], paid: ((s: Member, line: MoneyLine) => void)[] = [];
  const landings: ((s: Member, p: Sent) => void)[] = [], listening: ((s: Member, n: News) => void)[] = [];
  const tellAll = <A extends unknown[]>(all: ((...a: A) => void)[], ...a: A) => { for (const tell of all) try { tell(...a); } catch (e) { console.error("pocketpenny:", e); } };
  const news = (s: Member, n: News) => tellAll(listening, s, n);

  // ---------- written down ----------

  const save = (s: Member) => keep.put(KIND, s.id, written(s));
  const changed = new Set<Member>();
  /** Saved once this step is over, and only then is anyone told. */
  function touch(s: Member) {
    if (!changed.size) queueMicrotask(() => {
      const now = [...changed];
      changed.clear();
      for (const c of now) {
        try { save(c); } catch (e) { console.error("pocketpenny: could not write an account down:", e); }
        for (const tell of watchers) try { tell(c); } catch (e) { console.error("pocketpenny:", e); }
      }
    });
    changed.add(s);
  }

  const find = (id?: string) => (id ? all.get(id) : undefined);

  /** Somebody new, with a passkey that is the only owner of their account. It is opened right away. */
  function enroll(me: Me, passkey: Passkey, account: Partial<Account> = {}, begin?: string): Member {
    const now = Date.now();
    const s: Member = {
      id: randomUUID(), ref: randomUUID(), seen: now, me, passkey, begin, account: newAccount(account),
      lines: [], nextLine: 1, jobs: [], texts: [], work: Promise.resolve(), moves: { count: 0, at: 0 },
    };
    all.set(s.id, s);
    save(s);
    touch(s);
    walletOf(s).catch(() => {});
    return s;
  }
  /** Who can be paid from here. */
  const peopleOf = (s: Member): Person[] => s.me.friends.flatMap(({ chat, name, given }) => {
    const them = find(chat)?.me;
    return them ? [{ id: `m ${chat}`, name, currency: them.coin, ...(given ? { given } : {}) }] : [];
  });

  function add(s: Member, line: Line) {
    s.lines.push(line);
    const words = s.lines.length > MOST_LINES ? s.lines.filter((l) => l.kind === "text") : [];
    if (words.length > MOST_LINES) { const from = words.at(-MOST_LINES / 2)!.id; s.lines = s.lines.filter((l) => l.kind !== "text" || l.id >= from); }
    if (s.lines.length > MOST_MONEY) {
      const over = new Set<Line>(s.lines.filter((l) => l.kind !== "text").slice(0, -MOST_MONEY).filter((l) => l.kind !== "money" || !isOpen(l)));
      if (over.size) s.lines = s.lines.filter((l) => !over.has(l));
      for (const l of over) if (l.kind === "money" && l.said?.voice) keep.drop(VOICE, voiceOf(s, l.id));
    }
    touch(s);
  }
  const say = (s: Member, text: string, via?: Via, asks?: string) =>
    add(s, { id: s.nextLine++, kind: "text", from: "pennywise", text, ...(asks ? { asks } : {}), ...(via ? { via } : {}) });
  const typed = (s: Member, text: string, via?: Via, key?: string) =>
    add(s, { id: s.nextLine++, kind: "text", from: "me", text, ...(via ? { via } : {}), ...(key ? { key } : {}) });

  /** The replies, in the chat that asked, with the last one tied to the payment it asks about. */
  function reply(s: Member, o: Outcome, via?: Via) {
    s.account = o.account;
    touch(s);
    o.say.forEach((text, i) => say(s, text, via, i === o.say.length - 1 ? o.account.draft?.id : undefined));
  }

  /** What an answer changes, said and done. */
  function act(s: Member, o: Outcome, via?: Via) {
    if (o.held && s.limiting) throw new Busy();
    if (o.held) { s.account = o.account; putAside(s, o.held, via); }
    reply(s, o, via);
    if (o.pay) release(s, o.pay, via);
  }

  /** Everything a person does comes through here first. */
  function hear(s: Member) {
    const now = Date.now();
    s.seen = now;
    s.texts = s.texts.filter((t) => now - t < 60_000);
    if (s.texts.length >= 40) throw new Busy();
    s.texts.push(now);
    s.account = today(s.account, now);
    touch(s);
  }

  /** Their account on the network. In a promise from the first step on: one that cannot be opened must never stop the rest. */
  function walletOf(s: Member): Promise<Wallet> {
    if (s.wallet) return Promise.resolve(s.wallet);
    if (!s.opening) {
      s.opening = Promise.resolve().then(() => money.openFor(money.passkeyFrom(s.passkey.publicKey), s.me.salt, s.begin)).then(({ alone, ...wallet }) => {
        s.wallet = wallet;
        s.begin = undefined;
        if (alone) { s.account = { ...s.account, dailyLimit: 0 }; say(s, "Every payment asks for you, for now. You can change that on your page."); }
        touch(s);
        return wallet;
      });
      s.opening.catch(() => { s.opening = undefined; });
    }
    return s.opening;
  }

  /** `seen` answers whether that payment's read-back was on their screen when they typed this. A yes to anything else is not a yes. */
  async function text(s: Member, words: string, seen: (draftId: string) => boolean, { via, key }: { via?: Via; key?: string } = {}) {
    // the same text again, because the page never heard that it arrived
    if (key && s.lines.some((l) => l.kind === "text" && l.key === key)) return;
    hear(s);
    typed(s, words, via, key);
    walletOf(s).catch(() => {});
    const m = await money.market();
    prune(s);
    // looked at only now, because a payment that failed may have been offered again while we waited
    const { draft } = s.account;
    const o = handleText({ ...s.account, rateMicros: m.rateMicros }, peopleOf(s), words, Date.now(), !!draft && !seen(draft.id));
    // no rate means no promise about euros
    if (!m.fresh && (o.pay ?? o.account.draft?.legs)?.some((l) => l.person.currency === "EUR"))
      return void say(s, `${NO_LINE} Nothing has left your account.`, via);
    act(s, o, via);
  }

  /** Whether a payment waits that a yes lets go, and nothing more is needed for it. */
  const waitsForYes = (s: Member) => s.account.draft?.needs === "yes";
  /** Whether a text would let it go. */
  const saysYes = (s: Member, words: string) => waitsForYes(s) && isYes(words, peopleOf(s));

  /** A picture, a forward, an edit: it is said so, and a waiting payment keeps waiting. */
  function other(s: Member, line: string, via?: Via) {
    hear(s);
    reply(s, handleOther(s.account, line), via);
  }

  function button(s: Member, does: "yes" | "no", id: string, via?: Via) {
    hear(s);
    prune(s);
    if (s.account.draft?.id === id) typed(s, does === "yes" ? "Yes" : "Not now", via);
    act(s, handleButton(s.account, { does, id }), via);
  }

  /** A payment whose parts were filled in on the page. It is read back like one that was typed, and takes the place of any that was waiting.
      What stops it comes back in words. */
  async function pay(s: Member, to: { chat: string; by?: Handle } | { to: Handle }, cents: Cents, note?: string, more: Pick<Leg, "ask" | "every"> = {}): Promise<string | undefined> {
    hear(s);
    s.account = { ...s.account, draft: null, open: null };
    walletOf(s).catch(() => {});
    const m = await money.market();
    // looked at only now: they may have done something else while we waited
    s.account = today(s.account);
    let o: Outcome | { why: string };
    if ("to" in to) o = forSomebody(s.account, { to: to.to, code: randomBytes(16).toString("base64url"), cents, note });
    else {
      const known = peopleOf(s).find((p) => p.id === `m ${to.chat}`);
      if (!known) return "I don't know them anymore.";
      // by a username we made sure of, it is read back by that username and not by a name they could have picked
      const person = known.given && to.by ? { id: known.id, name: inWords(to.by), currency: known.currency } : known;
      if (!m.fresh && person.currency === "EUR") return `${NO_LINE} Nothing has left your account.`;
      o = fillIn({ ...s.account, rateMicros: m.rateMicros }, { person, cents, note, ...more });
    }
    if ("why" in o) return o.why;
    reply(s, o);
  }

  /** A payment to somebody they no longer know is not waiting for anything. */
  function prune(s: Member) {
    const { draft } = s.account;
    if (!draft) return;
    const know = new Set(peopleOf(s).map((p) => p.id));
    if (draft.legs.some((l) => !l.out && !l.to && !know.has(l.person.id))) s.account = { ...s.account, draft: null };
  }

  // ---------- money on its way ----------

  const stir = (s: Member) => { s.moves = { count: s.moves.count + 1, at: Date.now() }; };
  /** Where a friend's money goes, and who they hear it is from: whatever they call the sender. */
  function intoOf(s: Member, person: Person): NonNullable<Sent["into"]> {
    const chat = person.id.replace(/^m /, ""), them = find(chat), known = them?.me.friends.find((f) => f.chat === s.id)?.name;
    return { chat, from: known ?? s.me.name, account: them?.wallet?.account, ...(them && !known ? { meet: true as const } : {}) };
  }
  /** From now on they know each other, under a name that gets in nobody's way. What they call them already stays.
      It is only the name the other one gave, so it takes no payments yet: a cent from "Mum" would make them Mum.
      Nothing when they know too many people, or no name fits. */
  function befriend(s: Member, them: Member, handle?: Handle): string | undefined {
    const known = s.me.friends.find((f) => f.chat === them.id);
    if (known) { if (handle) known.handle = handle; touch(s); return known.name; }
    const name = s.me.friends.length < MOST_FRIENDS ? fitting(them.me.name || "Friend", s.me.friends.map((f) => f.name)) : undefined;
    if (name) s.me.friends.push({ chat: them.id, name, given: true, ...(handle ? { handle } : {}) });
    touch(s);
    return name;
  }
  const orderOf = (s: Member, id: string, l: Leg, to: string): Order =>
    ({ id: `${s.ref}.${id}`, to, cents: l.cents, eurCents: l.eurCents, ...(l.coin ? { coin: l.coin } : {}) });

  type ByFace = { challenges: Challenge[]; answers: FaceAnswer[] };
  function release(s: Member, pay: Sent[], via?: Via, byFace?: ByFace) {
    for (const p of pay) if (!p.out) p.into ??= intoOf(s, p.person);
    const into = [...new Set(pay.flatMap((p) => p.into?.chat ?? []))];
    setOff(s, {
      face: !!byFace, via, ...(into.length ? { into } : {}),
      pay: pay.map((p) => {
        const line = s.nextLine++;
        add(s, {
          id: line, kind: "money", dir: "out", at: p.at, name: p.person.name, ...friendIn(p.person),
          cents: p.cents, eurCents: p.eurCents, note: p.note, status: "going", ...(p.coin ? { coin: p.coin } : {}),
        });
        return { id: p.id, line };
      }),
    }, byFace);
  }
  /** Only a friend. Somebody paid in a group has an account here too, and which one is nobody's business. */
  const friendIn = (p: Person) => (p.id.startsWith("m ") ? { person: p.id.slice(2) } : {});
  function setOff(s: Member, job: Job, byFace?: ByFace) {
    for (const x of [s, ...(job.into ?? []).map(find)]) if (x) stir(x);
    s.jobs.push(job);
    touch(s);
    run(s, job, byFace);
  }

  /** Every step of a job can be done again, so whatever goes wrong with one, it is simply done again. */
  function run(s: Member, job: Job, byFace?: ByFace, again = false) {
    s.work = s.work.then(async () => {
      for (let wait = 1_000; ; wait = Math.min(wait * 2, 60_000)) {
        try { await carryAll(s, job, byFace, again); break; }
        catch (e) { console.error("pocketpenny:", e); }
        await new Promise((r) => setTimeout(r, wait));
      }
      s.jobs = s.jobs.filter((j) => j !== job);
      for (const x of [s, ...(job.into ?? []).map(find)]) if (x) stir(x);
      touch(s);
    });
  }

  /** The payment itself. One that was signed is carried on, never signed again. */
  async function deliver(s: Member, p: Sent, i: number, tell: Tell, byFace?: ByFace, again = false): Promise<Result> {
    const wallet = await walletOf(s).catch(() => undefined);
    if (!wallet) return { status: "failed", why: "no line" };
    if (p.into && !p.into.account) {
      const them = find(p.into.chat), theirs = them && (await walletOf(them).catch(() => undefined));
      if (!theirs) return { status: "failed", why: "no line" };
      save(them!);
      p.into.account = theirs.account;
    }
    const order = orderOf(s, p.id, p, p.out ?? p.into!.account!);
    // whose money it is, and that it may go, are on disk before anything is signed
    save(s);
    if (money.begun(order.id)) return money.carryOn(wallet, order, tell);
    if (p.face) return byFace ? byFace.challenges[i].send(byFace.answers[i], tell) : { status: "failed", why: "away" };
    // a yes grows old. What somebody claimed is theirs, however long we were away
    if (again && !p.held && Date.now() - p.at > WARM) return { status: "failed", why: "away" };
    return money.sendOnYes(wallet, order, tell);
  }

  async function carryAll(s: Member, job: Job, byFace?: ByFace, again = false) {
    const { via } = job, quiet = !!job.claimed;
    const now = (id: string) => s.account.sent.find((x) => x.id === id)!;
    const mark = ({ id, line }: Job["pay"][number], status: Sent["status"], r?: Extract<Result, { status: "landed" }>) => {
      const row = s.lines.find((l) => l.id === line);
      // what somebody claimed and did not get is set aside for them again, in the same step
      if (row?.kind === "money") Object.assign(row, { status: quiet && status === "failed" ? "held" : status, receipt: r?.receipt, eurCents: r?.eurCents ?? row.eurCents });
      s.account = settle(s.account, [{ id, status, eurCents: r?.eurCents, receipt: r?.receipt }]);
      touch(s);
    };
    // whoever sent what is claimed now did so days ago, and is not waiting for an answer
    const patience = quiet ? undefined : setTimeout(() => say(s, "One moment.", via), 9_000).unref();
    let late: NodeJS.Timeout | undefined;
    try {
      for (const [i, part] of job.pay.entries()) {
        const p = now(part.id);
        // they heard about this one before a restart
        if (p.status === "landed" || p.status === "failed") continue;
        late = quiet ? undefined : setTimeout(() =>
          say(s, `This is taking a while: ${much([p])} to ${p.person.name}. Nothing has left yet, and I'm still trying.`, via), 25_000).unref();
        const tell: Tell = {
          leaving: () => clearTimeout(late),
          slow() {
            if (now(part.id).status === "unsure") return;
            mark(part, "unsure");
            if (!quiet) say(s, `The network is slow. I don't know yet if ${p.person.name} has it. I'll text you when I do.`, via);
          },
        };
        const result = await deliver(s, p, i, tell, byFace, again);
        clearTimeout(late);
        if (result.status === "failed") { job.why = result.why; mark(part, "failed"); continue; }
        // theirs first: stopped between the two, this one is looked up again, and they still get it once
        if (p.into) credit(s, p, result);
        mark(part, "landed", result);
        saveChange(s, now(part.id), part.line);
        tellAll(landings, s, now(part.id));
      }
    } finally { clearTimeout(patience); clearTimeout(late); }

    const done = job.pay.map(({ id }) => now(id)), failed = done.filter((x) => x.status === "failed");
    if (!job.said) {
      job.said = true;
      if (quiet) { if (!failed.length) { const line = `${done[0].person.name} has your ${much(done)}.`; say(s, line, via); news(s, { title: line }); } }
      else if (!failed.length || failed.length < done.length) say(s, settled(done), via);
      else say(s, `${WHY[job.why ?? "refused"]} Your ${much(failed)} never left.`, via);
    }
    // a group asks for a new yes in the group, and a post is only ever about the one payment
    if (failed.length && !quiet && via !== "group" && via !== "x") await offerAgain(s, failed, via);
  }

  /** What did not go is read back once more, at today's rate, unless they have moved on. */
  async function offerAgain(s: Member, failed: Sent[], via?: Via) {
    // whoever typed an address can type it again
    if (failed.some((f) => f.out)) return;
    const m = await money.market();
    if (!m.fresh) return;
    // whoever is not a friend any more is not offered again
    const now = peopleOf(s);
    const legs: Leg[] = failed.flatMap(({ person, cents, note }) => { const them = now.find((x) => x.id === person.id); return them ? [{ person: them.given ? { id: them.id, name: person.name, currency: them.currency } : them, cents, note }] : []; });
    if (!legs.length) return;
    reply(s, readBack({ ...s.account, rateMicros: m.rateMicros }, legs), via);
  }

  // ---------- from one person here to another ----------

  /** Why this much cannot go from here on a yes. Only its owner may read that. */
  const cannotSend = (s: Member, cents: Cents) => tooMuch(today(s.account), cents);

  /** A payment its owner approved where others can see it: in a group, or with a post. The same id again changes nothing.
      Whatever stops it comes back in words that only its owner may read. */
  function give(s: Member, to: Member, { id, from, via = "group", ...leg }: Omit<Leg, "eurCents"> & { id: string; /** who they hear it is from, if they have no name for them */ from: string; via?: Via }): string | undefined {
    if (s.account.sent.some((x) => x.id === id)) return;
    hear(s);
    // they hear the name they picked, never one the sender could pick to look like somebody else
    const known = to.me.friends.find((f) => f.chat === s.id)?.name;
    const o = sendApart(s.account, leg, id, { chat: to.id, from: known ?? from });
    if ("why" in o) return o.why;
    s.account = o.account;
    walletOf(to).catch(() => {});
    release(s, [o.pay], via);
  }
  /** The same, to somebody who is not here yet. It waits for them like any other. */
  function giveLater(s: Member, { id, to, uid, cents, note, via }: Pick<Held, "id" | "to" | "uid" | "cents" | "note"> & { via: Via }): string | undefined {
    if (s.account.held.some((h) => h.id === id) || s.account.sent.some((x) => x.held?.id === id)) return;
    if (s.limiting) throw new Busy();
    hear(s);
    const o = holdFor(s.account, { id, to, uid, cents, note, code: randomBytes(16).toString("base64url") });
    if ("why" in o) return o.why;
    s.account = o.account;
    putAside(s, o.held, via);
  }

  /** No receipt on their side: it would lead to the sender's account, and to what is in it. */
  function credit(s: Member, p: Sent, { eurCents }: Extract<Result, { status: "landed" }>) {
    // a payment's own number only counts for its sender: everybody's first one is 1.0
    const to = find(p.into!.chat), id = `${s.ref}.${p.id}`;
    if (!to || to.account.got.some((g) => g.id === id)) return;
    // somebody new to them is somebody they can pay back from now on
    const at = Date.now(), from = (p.into!.meet && befriend(to, s)) || p.into!.from, friend = to.me.friends.some((f) => f.chat === s.id);
    to.account = receive(to.account, { id, from, cents: p.cents, eurCents, note: p.note, at });
    add(to, { id: to.nextLine++, kind: "money", dir: "in", at, name: from, ...(friend ? { person: s.id } : {}), cents: p.cents, eurCents, note: p.note, status: "landed" });
    if (eurCents == null) cameIn(to, to.nextLine - 1);
    save(to);
    news(to, { title: `${from} sent you ${eurCents != null ? eur(eurCents) : both(p.cents)}`, ...(p.note ? { body: `For ${p.note}` } : {}) });
  }

  /** Dollars came in, and this is the line that says so. */
  function cameIn(s: Member, line: number) { const row = s.lines.findLast((l) => l.id === line); if (row?.kind === "money") tellAll(paid, s, row); }

  /** A payment they approved once, going again by itself. The same id again changes nothing. */
  function sendAgain(s: Member, chat: string, { cents, note, id }: { cents: Cents; note?: string; id: string }): { ok: true } | { why: string } {
    if (s.account.sent.some((x) => x.id === id)) return { ok: true };
    const person = peopleOf(s).find((p) => p.id === `m ${chat}`);
    if (!person) return { why: "I don't know them anymore." };
    // dollars, whatever they get otherwise: euros take somebody's face, and nobody is here
    const o = sendApart(today(s.account), { person, cents, note }, id, intoOf(s, person));
    if ("why" in o) return o;
    s.account = o.account;
    release(s, [o.pay]);
    // on disk before whoever asked writes down that it went
    save(s);
    return { ok: true };
  }

  // ---------- put by along the way ----------

  function roundUp(s: Member, on: boolean) { hear(s); s.account = { ...s.account, roundUp: on }; }
  function saveChange(s: Member, p: Sent, line: number) {
    const cents = change(s.account, p), o = cents ? putBy(s.account, cents) : undefined, row = s.lines.find((l) => l.id === line);
    if (!o || "why" in o) return;
    s.account = o.account;
    if (row?.kind === "money") row.saved = cents;
    tellAll(saved, s, cents);
    touch(s);
  }

  // ---------- set aside for somebody who is not here yet ----------

  const lineOf = (s: Member, h: Held) => s.lines.find((l): l is MoneyLine => l.kind === "money" && l.code === h.code);
  /** On a yes. Nothing is signed and nothing moves: it waits in their own account, and we only write down who it is for. */
  function putAside(s: Member, h: Held, via?: Via) {
    if (via) h.via = via;
    add(s, { id: s.nextLine++, kind: "money", dir: "out", at: h.at, name: shown(h.to), cents: h.cents, note: h.note, status: "held", to: h.to, code: h.code });
    // by then it is on disk
    queueMicrotask(() => { for (const tell of setAside) try { tell(s, h); } catch (e) { console.error("pocketpenny:", e); } });
  }

  /** Somebody claimed it. From here on it is a payment like any other: on disk before anything is signed, and signed once.
      It leaves the pile in the same step it becomes a payment, so whoever comes second finds nothing there: another claim, the sender calling it back, or its last day. */
  function handOver(s: Member, id: string, to: Member): boolean {
    const now = Date.now(), h = s.account.held.find((x) => x.id === id);
    if (!h || s === to || h.until <= now || (h.claimed && (h.claimed.chat !== to.id || h.claimed.next > now))) return false;
    // from now on they know each other
    const person: Person = { id: `m ${to.id}`, name: befriend(s, to, h.to) ?? shown(h.to), currency: "USD" };
    befriend(to, s);
    const o = letGo(s.account, id, person, intoOf(s, person), now)!, line = lineOf(s, h);
    s.account = o.account;
    if (line) Object.assign(line, { status: "going", name: person.name, person: to.id });
    setOff(s, { face: false, claimed: true, via: h.via as Via | undefined, into: [to.id], pay: [{ id: o.pay.id, line: line?.id ?? 0 }] });
    return true;
  }

  /** Theirs again: they called it back, or nobody came for it in time. False when it is not there to take, because it is on its way or already gone. */
  function giveBack(s: Member, id: string, late = false): boolean {
    const o = takeBack(s.account, id);
    if (!o) return false;
    const { to, cents, via } = o.held, line = lineOf(s, o.held);
    s.account = o.account;
    if (line) line.status = "back";
    say(s, late ? `${shown(to)} didn't claim it, so your ${both(cents)} ${are(cents)} back.` : `Your ${both(cents)} for ${shown(to)} ${are(cents)} back.`, via as Via | undefined);
    return true;
  }
  /** What nobody claimed in time goes back by itself. */
  function sweep(now = Date.now()) {
    for (const s of all.values()) for (const h of s.account.held) if (h.until <= now) giveBack(s, h.id, true);
  }
  /** We wrote to them ourselves, so the sender need not. */
  function told(s: Member, id: string) {
    if (!s.account.held.some((h) => h.id === id)) return;
    s.account = { ...s.account, held: s.account.held.map((h) => (h.id === id ? { ...h, told: true as const } : h)) };
    touch(s);
  }

  // ---------- Face ID ----------

  /** What their passkey has to sign, for exactly the payment on the screen. */
  async function faceAsk(s: Member, draftId: string, by: Passkey = s.passkey): Promise<{ credentialId: string; challenges: string[] }> {
    hear(s);
    prune(s);
    const { draft } = s.account;
    if (!draft || draft.id !== draftId || draft.needs !== "face") throw new Busy();
    const wallet = await walletOf(s), key = money.passkeyFrom(by.publicKey, by.rule);
    const challenges = await Promise.all(draft.legs.map(async (l, i) => {
      const them = l.out ? undefined : find(intoOf(s, l.person).chat);
      if (!l.out && !them) throw new Busy();
      return money.challengeFor(wallet, orderOf(s, `${draft.id}.${i}`, l, l.out ?? (await walletOf(them!)).account), key);
    }));
    s.face = { draftId, challenges };
    return { credentialId: by.credentialId, challenges: challenges.map((c) => c.challenge) };
  }

  function faceSend(s: Member, draftId: string, answers: FaceAnswer[]) {
    hear(s);
    prune(s);
    const face = s.face;
    s.face = undefined;
    if (!face || face.draftId !== draftId || answers.length !== face.challenges.length) throw new Busy();
    const o = handleButton(s.account, { does: "face", id: draftId });
    reply(s, o);
    if (o.pay) release(s, o.pay, undefined, { challenges: face.challenges, answers });
  }

  /** What a plain yes may send, once the network has it. */
  function limit(s: Member, cents: Cents) {
    s.account = { ...s.account, dailyLimit: cents };
    touch(s);
  }

  /** Money on its way from here, or to here. */
  const moving = (s: Member) => s.jobs.length > 0 || [...all.values()].some((x) => x.jobs.some((j) => j.into?.includes(s.id)));
  function shownOf(lines: Line[]) {
    const from = lines.at(-SHOWN)?.id ?? 0, money = lines.filter((l) => l.kind !== "text").at(-SHOWN_MONEY)?.id ?? 0;
    return lines.length <= SHOWN ? lines : lines.filter((l) => l.id >= from || (l.kind !== "text" && l.id >= money));
  }
  const view = (s: Member): View => ({
    balance: s.account.balance,
    dailyLimit: s.account.dailyLimit,
    waiting: s.account.draft && {
      id: s.account.draft.id, needs: s.account.draft.needs,
      legs: s.account.draft.legs.map(({ person: p, cents, eurCents, coin, note, out, to, every }) => {
        const { person } = friendIn(p), them = find(person);
        return { name: p.name, cents, eurCents, coin, note, out, to, every, ...(them ? { person, look: lookFor(them.me) } : {}) };
      }),
    },
    held: s.account.held.map(({ id, to, cents, note, at, until, code, told }) => ({ id, to, cents, note, at, until, code, ...(told ? { told } : {}) })).reverse(),
    lines: shownOf(s.lines),
    moving: moving(s),
    linked: s.linked?.name, linkedIn: s.linked && (typeof s.linked.chat === "number" ? "telegram" : "imessage"),
  });

  // ---------- the same account in another chat ----------

  function linkCode(s: Member) {
    hear(s);
    return codes.make(s.id);
  }
  /** The account a code leads to, without using it. */
  const codeFor = (code: string) => find(codes.look(code)?.chat);
  /** One chat is on one account, and one account is on one chat outside this site. `app` is where that chat is.
      A chat never goes from one account to another in one step: a code can come from anybody, and leaving is its owner's own doing. */
  function link(code: string, chat: number | string, name: string, app = "Telegram"): Member | null {
    if (linkedTo(chat)) return null;
    const s = find(codes.use(code)?.chat);
    if (!s) return null;
    s.linked = { chat, name };
    say(s, `You can text me from ${app} now, too.`);
    return s;
  }
  function unlink(s: Member) {
    s.linked = undefined;
    touch(s);
  }
  /** No chat outside this site is on this account any more, or can still get there with a code. */
  function cutOff(s: Member) {
    codes.drop(s.id);
    unlink(s);
  }
  const linkedTo = (chat: number | string) => [...all.values()].find((s) => s.linked?.chat === chat);

  // ---------- after a restart ----------

  for (const [id, k] of keep.all<Kept>(KIND)) all.set(id, { ...k, account: newAccount(k.account), texts: [], work: Promise.resolve(), moves: { count: 0, at: Date.now() } });
  for (const s of all.values()) {
    for (const job of s.jobs) run(s, job, undefined, true);
    // somebody whose account was being opened when the last server stopped
    if (!s.wallet) walletOf(s).catch(() => {});
  }

  return {
    find, all: () => [...all.values()], enroll, peopleOf, walletOf, save, touch, add, say, reply, hear, text, waitsForYes, saysYes, other, button, pay, cannotSend, give, giveLater, befriend, handOver, giveBack, sweep, told, sendAgain, roundUp, news, stir, cameIn, faceAsk, faceSend, limit,
    moving, view, linkCode, codeFor, link, unlink, cutOff, linkedTo,
    /** Gets today's rate ready before anyone asks. */
    warmUp: () => void money.market(),
    /** Called with an account after anything in it changed, once that is on disk. */
    watch: (tell: (s: Member) => void) => void watchers.push(tell),
    /** Called when somebody set money aside, once that is on disk. */
    whenHeld: (tell: (s: Member, h: Held) => void) => void setAside.push(tell),
    /** Called when the change of a payment was put by, and when dollars came in. That one hears before the line is written down. */
    whenSaved: (tell: (s: Member, cents: Cents) => void) => void saved.push(tell),
    whenPaid: (tell: (s: Member, line: MoneyLine) => void) => void paid.push(tell),
    /** Called when a payment of theirs has landed. */
    whenLanded: (tell: (s: Member, p: Sent) => void) => void landings.push(tell),
    /** Called with what somebody may want to know while they are not looking. */
    whenNews: (tell: (s: Member, n: News) => void) => void listening.push(tell),
  };
}
export type Accounts = ReturnType<typeof createAccounts>;
