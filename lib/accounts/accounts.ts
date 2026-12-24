/* Everybody's account: what was said, what they have, and the payments on their way.
   Who somebody is, and how they got in, is in members.ts. What may be done with a text
   is decided in lib/brain. This holds the two together and passes payments on.

   Every change is written down before anyone is told about it, so a restart goes
   on from the same chat, the same account and the same payment. */

import { randomUUID } from "node:crypto";
import {
  handleButton, handleOther, handleText, newAccount, readBack, receive, sendApart, settle, settled, today, tooMuch, type Account, type Leg, type Outcome, type Sent,
} from "../brain/brain.ts";
import { much } from "../brain/say.ts";
import type { Keep } from "../keep.ts";
import type { Cents } from "../money.ts";
import type { Wallet } from "../pay/house.ts";
import type { Why } from "../pay/once.ts";
import type { Challenge, FaceAnswer, Order, Result, Tell } from "../pay/send.ts";
import type { Key } from "../pay/signing.ts";
import type { Person } from "../people.ts";
import { createCodes } from "./link.ts";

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
  lines: Line[];
  /** something is on its way, so look again soon */
  moving: boolean;
  /** Whose Telegram is on this account, by first name. An iMessage chat is only called that: we know no name there. */
  linked?: string;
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
  passkeyFrom(spki: string): Key;
  /** Opens an account owned by this passkey and nobody else. The same salt finds the same one again. */
  openFor(owner: Key, salt: string): Promise<Wallet>;
};

/** Payments approved together. Kept until the chat has heard how every one of them ended. */
type Job = { pay: { id: string; line: number }[]; face: boolean; via?: Via; why?: Why; said?: boolean; /** the accounts it is going to */ into?: string[] };
export type Passkey = { credentialId: string; publicKey: string };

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
  /** the one who opened Pennywise, who may bring in as many as there is room for */
  first?: true;
  /** how many people they brought in */
  brought?: number;
};

/** An account as it is written down. */
type Kept = {
  id: string;
  /** names payments on the network, so the cookie never has to */
  ref: string;
  seen: number;
  me: Me;
  passkey: Passkey;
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
  /** goes up whenever money sets off from here or to here, or gets there. `at` is when it last did. */
  moves: { count: number; at: number };
};
const written = ({ id, ref, seen, me, passkey, account, wallet, lines, nextLine, jobs, linked }: Member): Kept =>
  ({ id, ref, seen, me, passkey, account, wallet, lines, nextLine, jobs, linked });

/** Told by name, because two parts of the server can each have their own copy of this file. */
export class Busy extends Error { name = "PennywiseBusy"; }
export const isBusy = (e: unknown) => e instanceof Error && e.name === "PennywiseBusy";

const MOST_LINES = 400;
/** the most a plain yes may ever send in a day. The account itself refuses more */
export const MOST_A_DAY: Cents = 5_000;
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

export function createAccounts(money: Money, keep: Keep) {
  const all = new Map<string, Member>();
  const codes = createCodes(keep);
  const watchers: ((s: Member) => void)[] = [];

  // ---------- written down ----------

  const save = (s: Member) => keep.put(KIND, s.id, written(s));
  const changed = new Set<Member>();
  /** Saved once this step is over, and only then is anyone told. */
  function touch(s: Member) {
    if (!changed.size) queueMicrotask(() => {
      const now = [...changed];
      changed.clear();
      for (const c of now) {
        try { save(c); } catch (e) { console.error("pennywise: could not write an account down:", e); }
        for (const tell of watchers) try { tell(c); } catch (e) { console.error("pennywise:", e); }
      }
    });
    changed.add(s);
  }

  const find = (id?: string) => (id ? all.get(id) : undefined);

  /** Somebody new, with a passkey that is the only owner of their account. It is opened right away. */
  function enroll(me: Me, passkey: Passkey, account: Partial<Account> = {}): Member {
    const now = Date.now();
    const s: Member = {
      id: randomUUID(), ref: randomUUID(), seen: now, me, passkey, account: newAccount(account),
      lines: [], nextLine: 1, jobs: [], texts: [], work: Promise.resolve(), moves: { count: 0, at: 0 },
    };
    all.set(s.id, s);
    save(s);
    touch(s);
    walletOf(s).catch(() => {});
    return s;
  }
  /** Who can be paid from here. */
  const peopleOf = (s: Member): Person[] => s.me.friends.flatMap(({ chat, name }) => {
    const them = find(chat)?.me;
    return them ? [{ id: `m ${chat}`, name, currency: them.coin }] : [];
  });

  function add(s: Member, line: Line) {
    s.lines.push(line);
    if (s.lines.length > MOST_LINES) s.lines = s.lines.slice(-MOST_LINES / 2);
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
      s.opening = Promise.resolve().then(() => money.openFor(money.passkeyFrom(s.passkey.publicKey), s.me.salt));
      s.opening.then((wallet) => { s.wallet = wallet; touch(s); }, () => { s.opening = undefined; });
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
    reply(s, o, via);
    if (o.pay) release(s, o.pay, via);
  }

  /** A picture, a forward, an edit: it is said so, and a waiting payment keeps waiting. */
  function other(s: Member, line: string, via?: Via) {
    hear(s);
    reply(s, handleOther(s.account, line), via);
  }

  function button(s: Member, does: "yes" | "no", id: string, via?: Via) {
    hear(s);
    prune(s);
    if (s.account.draft?.id === id) typed(s, does === "yes" ? "Yes" : "Not now", via);
    const o = handleButton(s.account, { does, id });
    reply(s, o, via);
    if (o.pay) release(s, o.pay, via);
  }

  /** A payment to somebody they no longer know is not waiting for anything. */
  function prune(s: Member) {
    const { draft } = s.account;
    if (!draft) return;
    const know = new Set(peopleOf(s).map((p) => p.id));
    if (draft.legs.some((l) => !l.out && !know.has(l.person.id))) s.account = { ...s.account, draft: null };
  }

  // ---------- money on its way ----------

  const stir = (s: Member) => { s.moves = { count: s.moves.count + 1, at: Date.now() }; };
  /** Where a friend's money goes, and who they hear it is from: whatever they call the sender. */
  function intoOf(s: Member, person: Person): NonNullable<Sent["into"]> {
    const chat = person.id.replace(/^m /, ""), them = find(chat);
    return { chat, from: them?.me.friends.find((f) => f.chat === s.id)?.name ?? s.me.name, account: them?.wallet?.account };
  }
  const orderOf = (s: Member, id: string, l: Leg, to: string): Order =>
    ({ id: `${s.ref}.${id}`, to, cents: l.cents, eurCents: l.eurCents, ...(l.coin ? { coin: l.coin } : {}) });

  type ByFace = { challenges: Challenge[]; answers: FaceAnswer[] };
  function release(s: Member, pay: Sent[], via?: Via, byFace?: ByFace) {
    for (const p of pay) if (!p.out) p.into ??= intoOf(s, p.person);
    const into = [...new Set(pay.flatMap((p) => p.into?.chat ?? []))];
    for (const x of [s, ...into.map(find)]) if (x) stir(x);
    const job: Job = {
      face: !!byFace, via, ...(into.length ? { into } : {}),
      pay: pay.map((p) => {
        const line = s.nextLine++;
        add(s, {
          id: line, kind: "money", dir: "out", name: p.person.name,
          cents: p.cents, eurCents: p.eurCents, note: p.note, status: "going", ...(p.coin ? { coin: p.coin } : {}),
        });
        return { id: p.id, line };
      }),
    };
    s.jobs.push(job);
    run(s, job, byFace);
  }

  /** Every step of a job can be done again, so whatever goes wrong with one, it is simply done again. */
  function run(s: Member, job: Job, byFace?: ByFace, again = false) {
    s.work = s.work.then(async () => {
      for (let wait = 1_000; ; wait = Math.min(wait * 2, 60_000)) {
        try { await carryAll(s, job, byFace, again); break; }
        catch (e) { console.error("pennywise:", e); }
        await new Promise((r) => setTimeout(r, wait));
      }
      s.jobs = s.jobs.filter((j) => j !== job);
      for (const x of [s, ...(job.into ?? []).map(find)]) if (x) stir(x);
      touch(s);
    });
  }

  /** The payment itself. One that was signed is carried on, never signed again. */
  async function pay(s: Member, p: Sent, i: number, tell: Tell, byFace?: ByFace, again = false): Promise<Result> {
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
    if (again && Date.now() - p.at > WARM) return { status: "failed", why: "away" };
    return money.sendOnYes(wallet, order, tell);
  }

  async function carryAll(s: Member, job: Job, byFace?: ByFace, again = false) {
    const { via } = job;
    const now = (id: string) => s.account.sent.find((x) => x.id === id)!;
    const mark = ({ id, line }: Job["pay"][number], status: Sent["status"], r?: Extract<Result, { status: "landed" }>) => {
      const shown = s.lines.find((l) => l.id === line);
      if (shown?.kind === "money") Object.assign(shown, { status, receipt: r?.receipt, eurCents: r?.eurCents ?? shown.eurCents });
      s.account = settle(s.account, [{ id, status, eurCents: r?.eurCents, receipt: r?.receipt }]);
      touch(s);
    };
    const patience = setTimeout(() => say(s, "One moment.", via), 9_000).unref();
    let late: NodeJS.Timeout | undefined;
    try {
      for (const [i, part] of job.pay.entries()) {
        const p = now(part.id);
        // they heard about this one before a restart
        if (p.status === "landed" || p.status === "failed") continue;
        late = setTimeout(() =>
          say(s, `This is taking a while. The ${much([p])} to ${p.person.name} hasn't left yet. I'm still trying.`, via), 25_000).unref();
        const tell: Tell = {
          leaving: () => clearTimeout(late),
          slow() {
            if (now(part.id).status === "unsure") return;
            mark(part, "unsure");
            say(s, `The network is slow. I don't know yet if ${p.person.name} has it. I'll text you when I do.`, via);
          },
        };
        const result = await pay(s, p, i, tell, byFace, again);
        clearTimeout(late);
        if (result.status === "failed") { job.why = result.why; mark(part, "failed"); continue; }
        // theirs first: stopped between the two, this one is looked up again, and they still get it once
        if (p.into) credit(s, p, result);
        mark(part, "landed", result);
      }
    } finally { clearTimeout(patience); clearTimeout(late); }

    const done = job.pay.map(({ id }) => now(id)), failed = done.filter((x) => x.status === "failed");
    if (!job.said) {
      job.said = true;
      if (!failed.length || failed.length < done.length) say(s, settled(done), via);
      else say(s, `${WHY[job.why ?? "refused"]} Your ${much(failed)} never left.`, via);
    }
    // a group asks for a new yes in the group
    if (failed.length && via !== "group") await offerAgain(s, failed, via);
  }

  /** What did not go is read back once more, at today's rate, unless they have moved on. */
  async function offerAgain(s: Member, failed: Sent[], via?: Via) {
    // whoever typed an address can type it again
    if (failed.some((f) => f.out)) return;
    const m = await money.market();
    if (!m.fresh || !m.rateMicros) return;
    // whoever is not a friend any more is not offered again
    const now = peopleOf(s);
    const legs: Leg[] = failed.flatMap(({ person, cents, note }) => { const them = now.find((x) => x.id === person.id); return them ? [{ person: them, cents, note }] : []; });
    if (!legs.length) return;
    reply(s, readBack({ ...s.account, rateMicros: m.rateMicros }, legs), via);
  }

  // ---------- from one person here to another ----------

  /** Why this much cannot go from here on a yes. Only its owner may read that. */
  const cannotSend = (s: Member, cents: Cents) => tooMuch(today(s.account), cents);

  /** A payment its owner approved in a group. The same id again changes nothing.
      Whatever stops it comes back in words that only its owner may read. */
  function give(s: Member, to: Member, { id, from, ...leg }: Omit<Leg, "eurCents"> & { id: string; from: string }): string | undefined {
    if (s.account.sent.some((x) => x.id === id)) return;
    hear(s);
    // they hear the name they picked, never one the sender could pick to look like somebody else
    const known = to.me.friends.find((f) => f.chat === s.id)?.name;
    const o = sendApart(s.account, leg, id, { chat: to.id, from: known ?? `${from} from a group` });
    if ("why" in o) return o.why;
    s.account = o.account;
    walletOf(to).catch(() => {});
    release(s, [o.pay], "group");
  }

  /** No receipt on their side: it would lead to the sender's account, and to what is in it. */
  function credit(s: Member, p: Sent, { eurCents }: Extract<Result, { status: "landed" }>) {
    // a payment's own number only counts for its sender: everybody's first one is 1.0
    const to = find(p.into!.chat), id = `${s.ref}.${p.id}`;
    if (!to || to.account.got.some((g) => g.id === id)) return;
    to.account = receive(to.account, { id, from: p.into!.from, cents: p.cents, eurCents, note: p.note, at: Date.now() });
    add(to, { id: to.nextLine++, kind: "money", dir: "in", name: p.into!.from, cents: p.cents, eurCents, note: p.note, status: "landed" });
    save(to);
  }

  // ---------- Face ID ----------

  /** What their passkey has to sign, for exactly the payment on the screen. */
  async function faceAsk(s: Member, draftId: string): Promise<{ credentialId: string; challenges: string[] }> {
    hear(s);
    prune(s);
    const { draft } = s.account;
    if (!draft || draft.id !== draftId || draft.needs !== "face") throw new Busy();
    const wallet = await walletOf(s), key = money.passkeyFrom(s.passkey.publicKey);
    const challenges = await Promise.all(draft.legs.map(async (l, i) => {
      const them = l.out ? undefined : find(intoOf(s, l.person).chat);
      if (!l.out && !them) throw new Busy();
      return money.challengeFor(wallet, orderOf(s, `${draft.id}.${i}`, l, l.out ?? (await walletOf(them!)).account), key);
    }));
    s.face = { draftId, challenges };
    return { credentialId: s.passkey.credentialId, challenges: challenges.map((c) => c.challenge) };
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
  const view = (s: Member): View => ({
    balance: s.account.balance,
    dailyLimit: s.account.dailyLimit,
    waiting: s.account.draft && { id: s.account.draft.id, needs: s.account.draft.needs },
    lines: s.lines.slice(-200),
    moving: moving(s),
    linked: s.linked?.name,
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

  for (const [id, k] of keep.all<Kept>(KIND)) all.set(id, { ...k, texts: [], work: Promise.resolve(), moves: { count: 0, at: Date.now() } });
  for (const s of all.values()) {
    for (const job of s.jobs) run(s, job, undefined, true);
    // somebody whose account was being opened when the last server stopped
    if (!s.wallet) walletOf(s).catch(() => {});
  }

  return {
    find, all: () => [...all.values()], enroll, peopleOf, walletOf, save, touch, add, say, reply, hear, text, other, button, cannotSend, give, faceAsk, faceSend, limit,
    moving, view, linkCode, codeFor, link, unlink, cutOff, linkedTo,
    /** Gets today's rate ready before anyone asks. */
    warmUp: () => void money.market(),
    /** Called with an account after anything in it changed, once that is on disk. */
    watch: (tell: (s: Member) => void) => void watchers.push(tell),
  };
}
export type Accounts = ReturnType<typeof createAccounts>;
