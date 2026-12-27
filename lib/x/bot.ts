/* Penny on X. Somebody posts "@heypocketpenny tip @leo", or "send 20 pennies to @leo", and that
   post is the order and the yes in one. So:
   - it only counts from the account on X that somebody showed us is theirs, after they
     turned this on in the app, and only up to a little a day;
   - one post pays once, however often X shows it to us, whatever it is edited into, and
     wherever we were when the power went;
   - it gets one short answer, under the post. How much somebody has, and why something did
     not go, is said in their own app and never where others can read it;
   - whoever says stop is never answered again. */

import { postsFrom, postsUpTo, type Accounts, type Member } from "../accounts/accounts.ts";
import { often } from "../accounts/often.ts";
import type { Usernames } from "../accounts/usernames.ts";
import { usual } from "../brain/brain.ts";
import { cleanNote } from "../brain/read.ts";
import { inWords, handleOf, type Handle } from "../handles.ts";
import type { Keep } from "../keep.ts";
import { REAL } from "../mode.ts";
import { are, both, usd, type Cents } from "../money.ts";
import { Lost, XSaid, type Api } from "./api.ts";
import { postIn, readPost, type Order, type Post, type Who } from "./order.ts";

const DAY = 86_400_000, MINUTE = 60_000;
/** An order is for now. After this long they have to say it again. */
const FRESH = 15 * MINUTE;
/** Older than this gets no answer either. */
const OVER = 6 * 60 * MINUTE;
/** X charges for each. Reading this many costs about a dollar and a half, and so does answering this many. */
const READS_A_DAY = 300, ANSWERS_A_DAY = 150;
const PAGES = 5;

/** What we did about one post. Written down before anything is done. */
type Note = {
  by: string; at: number;
  /** the post itself, or what it was last edited into */
  post: string;
  /** "no": nothing was paid. An edit may still make it right. */
  step: "no" | "going" | "done";
  who?: string; to?: Who; cents?: Cents;
};
/** An id on X has the time in it. */
const EPOCH = 1_288_834_974_657n;
export const idAt = (ms: number) => `${((BigInt(Math.trunc(ms)) - EPOCH) << 22n)}`;
const timeOf = (id: string) => Number((BigInt(id) >> 22n) + EPOCH);
const later = (a: string, b: string) => (BigInt(a) > BigInt(b) ? a : b);

/** What names a payment for good: the post it was in, before any edit. */
const payId = (first: string) => `x${first}`, holdId = (first: string) => `hx${first}`;
/** What went out with a post in the last day, or is set aside by one. */
export function byPosts(s: Member, now = Date.now()): Cents {
  const { sent, held } = s.account;
  return [...sent.filter((p) => /^h?x\d/.test(p.id) && p.status !== "failed").map((p) => ({ cents: p.cents, at: p.held?.at ?? p.at })), ...held.filter((h) => /^hx\d/.test(h.id))]
    .reduce((n, p) => (now - p.at < DAY ? n + p.cents : n), 0);
}

const TRY = "Try: tip, and then their @. Or: send 20 pennies to, and then their @.";
/** X turns down the same words twice, so there are a few ways to say it. */
const LANDED = [(n: string, m: string) => `Sent. ${n} has your ${m}.`, (n: string, m: string) => `Done. ${n} got ${m}.`, (n: string, m: string) => `${n} has your ${m} now.`];
const HELD = [
  (n: string, m: string) => `I'm holding ${m} for ${n}. They log in with X at the link in my bio, and it's theirs.`,
  (n: string, m: string) => `${n} isn't here yet, so I'm holding ${m}. It's theirs once they log in with X, at the link in my bio.`,
];
/** Everybody reads these, so practice money is called that. */
const much = (c: Cents) => `${both(c)}${REAL ? "" : " of practice money"}`;
const pick = <T>(all: T[], id: string) => all[Number(BigInt(id) % BigInt(all.length))];

export type Outside = {
  accounts: Accounts; names: Usernames; api: Api; keep: Keep;
  /** Penny's own account there */
  me: Who; renamed?(name: string): void;
  /** False once somebody else took over, or she was taken off. Nothing is begun after that. */
  on?(): boolean;
  now?: () => number;
};

export function createBot({ accounts, names, api, keep, me, renamed, on = () => true, now = Date.now }: Outside) {
  const K = `x ${me.id}`, NOTES = `${K} post`, HUSHED = `${K} hushed`;
  const notes = new Map<string, Note>(keep.all<Note>(NOTES)), met = new Set<string>();
  const write = (first: string, n: Note) => { notes.set(first, n); keep.put(NOTES, first, n); };
  const strangers = often(1, DAY), answered = often(12, 60 * MINUTE);
  let us = me, work: Promise<void> = Promise.resolve(), quiet = 0;

  /** What today has cost so far. */
  type Spent = { day: string; read: number; said: number };
  let spent: Spent = keep.get<Spent>(K, "spent") ?? { day: "", read: 0, said: 0 };
  const today = () => { const day = new Date(now()).toISOString().slice(0, 10); return spent.day === day ? spent : (spent = { day, read: 0, said: 0 }); };
  const count = (what: "read" | "said", n = 1) => { today()[what] += n; keep.put(K, "spent", spent); };

  /** One answer, under the post. It is not worth a second try once X said no: they see it all in the app, too. */
  function answer(p: { id: string; by: string; named?: Who[] }, text: string) {
    if (keep.get(HUSHED, p.by) || today().said >= ANSWERS_A_DAY || answered(p.by, now())) return;
    count("said");
    // whoever else is named did not call us, so they are left out of it
    const without = (p.named ?? []).map((n) => n.id).filter((id) => id !== p.by && id !== me.id);
    work = work.then(() => api.reply(p.id, text, `pennywise-${me.id}-${p.id}`, [...new Set(without)])).catch((e) => {
      if (now() - quiet < 10 * MINUTE) return;
      quiet = now();
      console.warn(`pocketpenny on x: could not answer a post: ${e instanceof XSaid ? e.message : "failed"}`);
    });
  }

  // ---------- one post ----------

  /** What X calls somebody now, in the way we write a username down. */
  const known = (w: Who): Handle | null => { const h = handleOf("x", w.name); if (h) names.nowCalled("x", w.id, w.name); return h; };

  async function pay(p: Post, first: string, s: Member, { to, cents = usual(s.account), note: said }: Order): Promise<void> {
    const handle = known(to), mine = known({ id: p.by.id, name: p.by.name || (s.me.handles?.find((h) => h.app === "x" && h.uid === p.by.id)?.name ?? "") });
    const nope = (why: string) => {
      write(first, { by: p.by.id, at: p.at, post: p.id, step: "no" });
      s.me.unpaid = { why, at: now() };
      accounts.say(s, `Your post on X paid nobody. ${why}`);
      answer({ id: p.id, by: p.by.id, named: p.named }, "That one didn't go. Your Pocketpenny says why.");
    };
    if (!handle) return nope("I can't read that username.");
    const them = await names.whose(handle);
    if (them === s) return nope("That's you.");
    const most = postsUpTo(s), room = most - byPosts(s, now());
    if (cents > room) return nope(`Your posts can send ${usd(most)} a day, and ${room > 0 ? `you have ${usd(room)} of that left` : "that's gone for today"}. You can change that on your page.`);

    // before anything is learned about whoever has that name
    const cannot = accounts.cannotSend(s, cents);
    if (cannot) return nope(cannot);

    const note = said && cleanNote(said), what = { cents, ...(note ? { note } : {}), via: "x" as const };
    // on disk before a cent moves. A payment is found again by the same name, and never sent twice
    write(first, { by: p.by.id, at: p.at, post: p.id, step: "going", who: s.id, to, cents });
    let why: string | undefined;
    try {
      if (them) {
        const name = accounts.befriend(s, them, handle), friend = s.me.friends.find((f) => f.chat === them.id);
        why = accounts.give(s, them, {
          ...what, id: payId(first), from: mine ? inWords(mine) : "Someone on X",
          // a name they gave themselves could be anybody's, so until the sender picks one it is their username
          person: { id: name ? `m ${them.id}` : `x ${to.id}`, name: name && !friend?.given ? name : inWords(handle), currency: "USD" },
        });
      } else why = accounts.giveLater(s, { ...what, id: holdId(first), to: handle, uid: to.id });
    } catch (e) { nope("Try it again in a minute."); throw e; }
    if (why) return nope(why);
    delete s.me.unpaid;
    if (!them) accounts.say(s, `${both(cents)} ${are(cents)} set aside for ${inWords(handle)}, from your post. You can call it back until they claim it.`);
    accounts.save(s);
    follow(s);
  }

  /** Everything about one post. Nothing here happens twice for the same one. */
  async function take(p: Post) {
    // an edit takes the place of what it was before, so only the newest one says anything
    if (p.by.id === me.id || (p.was && p.was.at(-1) !== p.id)) return;
    // they call us by what we are called there now
    const now_ = p.named.find((n) => n.id === me.id)?.name;
    if (now_ && now_ !== us.name) { us = { id: me.id, name: now_ }; renamed?.(now_); }
    const r = readPost(p, us);
    if (!r) return;
    const first = p.was?.[0] ?? p.id, was = keep.get<Note>(NOTES, first), who = { id: p.id, by: p.by.id, named: p.named };
    if (was && (was.step !== "no" || was.post === p.id)) return;
    const no = (text?: string) => { write(first, { by: p.by.id, at: p.at, post: p.id, step: "no" }); if (text) answer(who, text); };
    if ("stop" in r) { if (r.stop) keep.put(HUSHED, p.by.id, { at: now() }); else keep.drop(HUSHED, p.by.id); return no(); }

    const s = names.byUid("x", p.by.id), age = now() - p.at;
    if (age > OVER) return no();
    if (!s) return no(strangers(p.by.id, now()) ? undefined : "You need a Pocketpenny first. The link's in my bio.");
    if (postsFrom(s)?.uid !== p.by.id) return no("Paying with a post is off for this X. Turn it on in your Pocketpenny first.");
    if ("no" in r) return no({
      how: `I didn't get all of that, so I sent nothing. ${TRY}`, who: `Who gets it? ${TRY}`, amount: `How much? A plain number is pennies, and 100 of them are $1. ${TRY}`, many: `One person in each post, so I sent nothing. ${TRY}`,
      us: "That's me. Pick somebody else.", you: "That's you. Pick somebody else.", nobody: `I can't find ${r.name} on X, so I sent nothing.`,
    }[r.no]);
    if (age > FRESH) return no("I was away. Post it again if you still want it.");
    // without knowing what a post was before, an edit would pay a second time
    if (!p.was?.includes(p.id)) { console.error("pocketpenny on x: X does not say whether a post was edited, so nothing is paid."); return no("I can't tell if that was edited, so I sent nothing."); }
    await pay(p, first, s, r.order);
  }

  // ---------- how it ends ----------

  /** Says under their posts how the payments ended, once they have. */
  function follow(s: Member) {
    for (const [first, was] of notes) {
      if (was.step !== "going" || was.who !== s.id) continue;
      // another one of us may have said it already
      const n = keep.get<Note>(NOTES, first);
      if (n?.step !== "going") { if (n) notes.set(first, n); continue; }
      const { sent, held } = s.account, p = sent.find((x) => x.id === payId(first)), waits = held.some((h) => h.id === holdId(first)) || sent.some((x) => x.held?.id === holdId(first));
      if (p && p.status !== "landed" && p.status !== "failed") continue;
      // written down first, so it is never said twice
      write(first, { ...n, step: "done" });
      if (waits) answer({ id: n.post, by: n.by, named: [n.to!] }, pick(HELD, n.post)(n.to!.name, much(n.cents!)));
      else answer({ id: n.post, by: n.by, named: [n.to!] }, p?.status === "landed" ? pick(LANDED, n.post)(n.to!.name, much(n.cents!)) : "That one didn't go, and nothing left your account. Post it again if you still want it.");
    }
  }
  accounts.watch((s) => { if (on() && [...notes.values()].some((n) => n.step === "going" && n.who === s.id)) follow(s); });

  // ---------- looking ----------

  let odd = false;
  /** Everything since last time, oldest first. */
  async function look() {
    const room = READS_A_DAY - today().read;
    if (room <= 0) return;
    const last = keep.get<{ id: string }>(K, "after")?.id ?? idAt(now() - MINUTE);
    // a post can show up a little late, so each look goes back a minute further than it has to
    const after = later(idAt(timeOf(last) - MINUTE), idAt(now() - OVER)), found = new Map<string, Post>();
    let page: string | undefined, seen = last;
    for (let n = 0; n < PAGES; n++) {
      const got = await api.mentions(me.id, { after, page, most: Math.min(100, Math.max(5, room - found.size)) });
      for (const raw of got.posts) {
        const id = (raw as { id?: unknown } | null)?.id;
        if (typeof id !== "string" || !/^\d{1,19}$/.test(id)) continue;
        seen = later(seen, id);
        if (met.has(id)) continue;
        const p = postIn(raw, got.people);
        if (p) { found.set(id, p); continue; }
        met.add(id);
        if (!odd) console.error("pocketpenny on x: a post came without what we need to read it. X may have changed something.");
        odd = true;
      }
      page = got.next;
      if (!page || found.size >= room) break;
    }
    if (found.size) count("read", found.size);
    for (const [id, p] of [...found].sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : 1))) {
      if (!on()) return;
      met.add(id);
      await take(p).catch((e) => console.error("pocketpenny on x:", e instanceof Error && !(e instanceof XSaid) ? e.name : "failed"));
    }
    if (seen !== last || !keep.get(K, "after")) keep.put(K, "after", { id: seen });
    if (met.size > 5_000) for (const id of [...met].slice(0, 2_500)) met.delete(id);
  }

  /** What is long over is of no more use to anybody. */
  function tidy() { for (const [first, n] of notes) if (n.step !== "going" && now() - n.at > 3 * DAY) { notes.delete(first); keep.drop(NOTES, first); } }
  // whatever the last server was in the middle of
  for (const id of new Set([...notes.values()].flatMap((n) => (n.step === "going" && n.who ? [n.who] : [])))) { const s = accounts.find(id); if (s) follow(s); }
  tidy();

  return { look, take, tidy, /** when every answer is out */ said: () => work };
}
export type Bot = ReturnType<typeof createBot>;
export { Lost };
