/* Real people: how they get in, who they know, and how their money comes in and out.

   - Somebody comes in with an invitation from a friend, and a passkey they make
     there and then. The passkey is the only owner of their account. We never have it.
   - They can only pay people they know here. Two people know each other once one
     of them sent an invitation and the other took it, and each picks what to call
     the other. An invitation works once.
   - A browser is let in by a long random word in its cookie. Whoever has that word
     can do what a plain yes can, and no more: anything bigger needs the passkey.
   - What somebody has is what the network says they have. */

import { randomBytes } from "node:crypto";
import { takeOut, type Account } from "../brain/brain.ts";
import { nameTrouble, tidyName } from "../brain/names.ts";
import type { Keep } from "../keep.ts";
import type { Cents } from "../money.ts";
import { written, type Key } from "../pay/signing.ts";
import type { FaceAnswer, LimitChange } from "../pay/send.ts";
import { Busy, MOST_A_DAY, type Accounts, type Me, type Member } from "./accounts.ts";
import { createQuestions, isKey, questionIn, signedBy } from "./passkey.ts";

/** What the door needs from the money side. Tests pass a pretend one. */
export type House = {
  /** whether Pennywise has started, and one more account can be opened */
  room(): boolean;
  holds(account: string): Promise<{ dollars: Cents; euros: Cents }>;
  saltFor(credentialId: string): string;
  addressFor(salt: string): string;
  ownerOf(account: string): Promise<Key | null>;
  /** an ordinary address anyone can pay into, and the way from there to the account */
  openDoor(salt: string): Promise<string>;
  /** the one they have already, if they have one */
  doorFor(salt: string): Promise<string | undefined>;
  carryIn(o: { account: string; salt: string }): Promise<Cents>;
  mayGo(account: string, to: string, coin?: "EUR"): Promise<"yes" | "not yet" | "never" | "memo">;
  /** the daily limit as the network has it, and another one for their passkey to approve */
  limitOf(account: string): Promise<Cents>;
  limitFor(account: string, cents: Cents, passkey: string): Promise<LimitChange>;
  /** stands for something without saying what it is */
  nameless(what: string): string;
};
export type Rules = {
  /** how many people there may be */
  most: number;
  /** what every account starts with, such as the most one person can be sent at once */
  account: Partial<Account>;
};

/** Said to whoever asked, as it is. */
export class No extends Error { name = "PennywiseNo"; }
export const isNo = (e: unknown): e is No => e instanceof Error && e.name === "PennywiseNo";

type Invite = { by: string; name: string; until: number };
type Door = { chat: string; at: number };
const INVITE = "invite", KEY = "key";
const DAY = 86_400_000;
export const INVITE_DAYS = 7;
/** a browser nobody opened Pennywise in for this long has to show the passkey again */
export const KEY_DAYS = 180;
const OPEN_INVITES = 10, MOST_FRIENDS = 50;
/** Every account costs us something and takes a place, so one person can only bring in so many. */
const BRINGS = 5;
/** Anybody can leave money at a door, and carrying it in costs us a fee. After this many in a day, the rest waits for an hour. */
const CARRIES = 20;
/** a server may be a few ledgers behind, so right after a payment nobody is asked what is there */
const SETTLES = 15_000;
/** Each payment lands rounded down to a cent, so what the network has runs a little ahead. That is no news. */
const NEWS: Cents = 5;
/** we pay for each change */
const LIMITS_A_DAY = 20;
const NO_INVITE = "That invitation was used, or it's too old. Ask for a new one.";

export function createMembers(accounts: Accounts, house: House, keep: Keep, rules: Rules) {
  const questions = createQuestions((what) => house.nameless(`question ${what}`));
  const members = accounts.all;
  const named = (what: string, code: string) => house.nameless(`${what} ${code}`);
  /** The very first person has nobody to invite them. This gets one person in, while there is nobody.
      It is made anew with every file, so one from an old log opens nothing if ours is ever lost. */
  const first = () => {
    const word = keep.get<{ word: string }>("mode", "first")?.word ?? randomBytes(16).toString("base64url");
    keep.put("mode", "first", { word });
    return word;
  };

  function checkName(said: string, others: string[] = []): string {
    const name = tidyName(said), why = nameTrouble(name, others);
    if (why) throw new No(why);
    return name;
  }

  const friendsOf = (s: Member) => s.me.friends.map((f) => f.name);
  const invitesOf = (s: Member) => keep.all<Invite>(INVITE).filter(([, i]) => i.by === s.id);

  const room = () => members().length < rules.most && house.room();

  // ---------- getting in ----------

  /** A new word for this browser's cookie. Only what stands for it is written down. */
  function letIn(s: Member): string {
    const word = randomBytes(32).toString("base64url");
    keep.put(KEY, named(KEY, word), { chat: s.id, at: Date.now() } satisfies Door);
    return word;
  }
  function byKey(word?: string): Member | undefined {
    if (!word) return;
    const id = named(KEY, word), door = keep.get<Door>(KEY, id), now = Date.now();
    if (!door) return;
    if (now - door.at > KEY_DAYS * DAY) return void keep.drop(KEY, id);
    if (now - door.at > DAY) keep.put(KEY, id, { ...door, at: now });
    return accounts.find(door.chat);
  }
  /** This browser. Or everything somebody could have got hold of in it: every browser, every linked chat, codes for new ones, and invitations. */
  function signOut(s: Member, word: string, everywhere: boolean) {
    if (!everywhere) return keep.drop(KEY, named(KEY, word));
    for (const [id, door] of keep.all<Door>(KEY)) if (door.chat === s.id) keep.drop(KEY, id);
    for (const [id] of invitesOf(s)) keep.drop(INVITE, id);
    accounts.cutOff(s);
  }

  const mayBring = (s: Member) => !!s.me.first || (s.me.brought ?? 0) < BRINGS;
  /** `anew` is for somebody without an account, who takes a place. */
  function invitation(code?: string, anew = false): { by?: Member; name?: string } | undefined {
    if (!code) return;
    if (!members().length && code === first()) return {};
    const made = keep.get<Invite>(INVITE, named(INVITE, code)), by = accounts.find(made?.by);
    if (!made || !by || made.until <= Date.now()) return;
    // the two may have become friends of a name like it since. Whoever was invited hears nothing of that
    if (nameTrouble(made.name, friendsOf(by)) || (anew && !mayBring(by))) return;
    return { by, name: made.name };
  }
  /** Who an invitation is from, for the page. */
  const from = (code?: string, anew = false) => { const i = invitation(code, anew); return i && { from: i.by?.me.name }; };

  /** A new account, for whoever was invited. They show that their passkey opens it before anybody can send money there. */
  function comeIn(w: { code: string; name: string; coin: Me["coin"]; credentialId: string; publicKey: string; origin: string; answer: FaceAnswer }): Member {
    if (!isKey(w.publicKey)) throw new No("I can't use that passkey. Try another phone.");
    const invited = invitation(w.code, true);
    if (!invited) throw new No(NO_INVITE);
    if (!room()) throw new No("Pennywise is full for now.");
    const name = checkName(w.name);
    if (members().some((s) => s.passkey.credentialId === w.credentialId) || !proven(w.publicKey, w.origin, w.answer)) throw new Busy();
    const s = accounts.enroll({ name, coin: w.coin, salt: house.saltFor(w.credentialId), friends: [], ...(invited.by ? {} : { first: true as const }) }, { credentialId: w.credentialId, publicKey: w.publicKey }, rules.account);
    accounts.say(s, `Hi ${name}. I'm Pennywise.${invited.by ? "" : " Add a friend and some money, and you can pay them here."}`);
    if (!invited.by) keep.drop("mode", "first");
    else {
      invited.by.me.brought = (invited.by.me.brought ?? 0) + 1;
      meet(invited.by, invited.name!, s, unlike(s, invited.by.me.name), w.code);
    }
    return s;
  }

  // ---------- who knows whom ----------

  /** Somebody else picked this name for themselves, so it may get in the way here. */
  function unlike(s: Member, name: string): string {
    if (!nameTrouble(name, friendsOf(s))) return name;
    for (const more of ["friend", "two", "three", "four", "five", "six"]) if (!nameTrouble(name + more, friendsOf(s))) return name + more;
    throw new No("Pick another name for them.");
  }
  function meet(by: Member, theirName: string, s: Member, byName: string, code: string) {
    by.me.friends.push({ chat: s.id, name: theirName });
    s.me.friends.push({ chat: by.id, name: byName });
    accounts.save(by);
    accounts.save(s);
    // last, so that a stop in between loses an invitation and never a friend. With the name taken it opens nothing twice
    keep.drop(INVITE, named(INVITE, code));
    // anybody could have used that invitation, so they hear who says they did
    accounts.say(by, s.me.name === theirName ? `${theirName} is here. You can pay them now.` : `${theirName} is here, and goes by ${s.me.name}. You can pay them now.`);
    accounts.say(s, `You can pay ${byName}. Like: send ${byName.toLowerCase()} 5 for coffee.`);
  }

  function invite(s: Member, said: string) {
    accounts.hear(s);
    if (!s.me.name) throw new No("Tell me your own name first.");
    if (!mayBring(s)) throw new No("You've brought in five people. That's the most for now, but anyone here can invite you.");
    const now = Date.now();
    for (const [id, i] of keep.all<Invite>(INVITE)) if (i.until <= now) keep.drop(INVITE, id);
    const mine = invitesOf(s);
    const name = checkName(said, [...friendsOf(s), ...mine.map(([, i]) => i.name).filter((n) => n !== tidyName(said))]);
    if (s.me.friends.length >= MOST_FRIENDS) throw new No("That's as many people as I can keep.");
    // a new one for the same person replaces the old one
    for (const [id, i] of mine) if (i.name === name) keep.drop(INVITE, id);
    if (mine.filter(([, i]) => i.name !== name).length >= OPEN_INVITES) throw new No("You have ten invitations out. Wait for one of them.");
    const code = randomBytes(16).toString("base64url"), until = now + INVITE_DAYS * DAY;
    keep.put(INVITE, named(INVITE, code), { by: s.id, name, until } satisfies Invite);
    return { code, name, until };
  }
  /** Somebody who has an account already takes an invitation. */
  function accept(s: Member, code: string, said: string) {
    accounts.hear(s);
    const invited = invitation(code);
    if (!invited?.by) throw new No(NO_INVITE);
    if (invited.by === s) throw new No("That's your own invitation. Send it to them.");
    if (s.me.friends.some((f) => f.chat === invited.by!.id)) throw new No("You two know each other already.");
    if (s.me.friends.length >= MOST_FRIENDS) throw new No("That's as many people as I can keep.");
    const name = checkName(said, friendsOf(s));
    meet(invited.by, invited.name!, s, name, code);
  }
  /** From then on neither can pay the other. */
  function remove(s: Member, chat: string) {
    accounts.hear(s);
    const them = accounts.find(chat);
    for (const [a, b] of [[s, chat], [them, s.id]] as const) {
      if (!a) continue;
      a.me.friends = a.me.friends.filter((f) => f.chat !== b);
      // a payment to them that was read back is over too
      if (a.account.draft?.legs.some((l) => l.person.id === `m ${b}`)) a.account = { ...a.account, draft: null };
      a.account = { ...a.account, open: null };
      accounts.touch(a);
    }
  }
  function setName(s: Member, said: string) { accounts.hear(s); s.me.name = checkName(said); accounts.touch(s); }
  function setCoin(s: Member, coin: Me["coin"]) { accounts.hear(s); s.me.coin = coin; accounts.touch(s); }

  // ---------- by passkey ----------

  /** Whoever has this passkey just answered a question of ours. */
  function proven(publicKey: string, origin: string, answer: FaceAnswer): boolean {
    const q = questionIn(answer);
    return signedBy(publicKey, q, origin, answer) && questions.answered(q);
  }
  const limits = new Map<string, { cents: Cents; change: LimitChange }>();
  const limited = new Map<string, number[]>();
  /** What a plain yes may send in a day. The network keeps to it, so up or down it is theirs to approve. Asked first, it says what their passkey has to sign. */
  async function setLimit(s: Member, said: Cents, answer?: FaceAnswer): Promise<{ prove: string; credentialId: string } | undefined> {
    accounts.hear(s);
    const { account } = await accounts.walletOf(s), cents = Math.min(Math.max(0, said), MOST_A_DAY);
    if (!answer) {
      if (cents === s.account.dailyLimit) return;
      const change = await house.limitFor(account, cents, s.passkey.publicKey);
      limits.set(s.id, { cents, change });
      return { prove: change.challenge, credentialId: s.passkey.credentialId };
    }
    const asked = limits.get(s.id), now = Date.now(), lately = (limited.get(s.id) ?? []).filter((t) => now - t < DAY);
    limits.delete(s.id);
    if (!asked || asked.cents !== cents) throw new Busy();
    if (lately.length >= LIMITS_A_DAY) throw new No("You changed that a lot today. Try again tomorrow.");
    limited.set(s.id, [...lately, now]);
    let done: boolean | undefined;
    try { done = await asked.change.set(answer); }
    catch (e) { console.warn(`pennywise: changing a limit: ${(e as Error).message}`); }
    if (done === false) throw new Busy();
    // without an answer it may still have gone through, so the network says how it is
    accounts.limit(s, done ? cents : await house.limitOf(account));
    if (s.account.dailyLimit !== cents) throw new No("That didn't go through. Your limit stays as it was.");
  }
  /** Lets somebody back in on any device that has their passkey. If we ever lose our list, the network still knows whose account it is. */
  async function signIn(credentialId: string, origin: string, answer: FaceAnswer): Promise<Member> {
    const known = members().find((s) => s.passkey.credentialId === credentialId);
    if (known) {
      if (!proven(known.passkey.publicKey, origin, answer)) throw new Busy();
      known.seen = Date.now();
      return known;
    }
    const q = questionIn(answer);
    if (!questions.answered(q)) throw new Busy();
    const salt = house.saltFor(credentialId), account = house.addressFor(salt), owner = await house.ownerOf(account);
    if (!owner) throw new No("I don't know that passkey. You need an invitation first.");
    const publicKey = written(owner.publicKey).toString("base64url");
    if (!signedBy(publicKey, q, origin, answer)) throw new Busy();
    // what we knew about them that the network knows too
    const [door, limit] = await Promise.all([house.doorFor(salt).catch(() => undefined), house.limitOf(account).catch(() => undefined)]);
    const again = members().find((s) => s.passkey.credentialId === credentialId);
    if (again) return again;
    const s = accounts.enroll({ name: "", coin: "USD", salt, friends: [], ...(door ? { door } : {}) }, { credentialId, publicKey }, { ...rules.account, ...(limit != null ? { dailyLimit: limit } : {}) });
    accounts.say(s, "Welcome back. Your money is here. Your friends have to be added again.");
    return s;
  }

  // ---------- money in and out ----------

  const looking = new Map<string, number>();
  const seen = new Map<string, string>();
  /** Looks at what the account holds. What came in from outside is told once two looks in a row agree. */
  async function look(s: Member, every = 10_000) {
    const now = Date.now();
    // something new was seen, so the second look comes sooner
    const wait = seen.has(s.id) ? Math.min(every, 3_000) : every;
    if (!s.wallet || accounts.moving(s) || now - s.moves.at < SETTLES || now - (looking.get(s.id) ?? 0) < wait) return;
    looking.set(s.id, now);
    const { count } = s.moves, held = await house.holds(s.wallet.account);
    if (s.moves.count !== count || accounts.moving(s)) return;
    const { balance, euros } = s.account, more = { dollars: held.dollars - balance, euros: held.euros - euros };
    if (!more.dollars && !more.euros) return void seen.delete(s.id);
    const what = `${held.dollars} ${held.euros} ${count}`;
    if (seen.get(s.id) !== what) return void seen.set(s.id, what);
    seen.delete(s.id);
    s.account = { ...s.account, balance: held.dollars, euros: held.euros };
    if (more.dollars >= NEWS) came(s, more.dollars);
    if (more.euros >= NEWS) came(s, 0, more.euros);
    accounts.touch(s);
  }
  const came = (s: Member, cents: Cents, eurCents?: Cents) =>
    accounts.add(s, { id: s.nextLine++, kind: "money", dir: "in", name: "", cents, ...(eurCents != null ? { eurCents } : {}), status: "landed", outside: true });

  const carried = new Map<string, number[]>();
  /** Brings in what is waiting at somebody's door, then looks. */
  async function fetch(s: Member, every?: number) {
    const now = Date.now(), lately = (carried.get(s.id) ?? []).filter((t) => now - t < DAY);
    if (s.me.door && s.wallet && (lately.length < CARRIES || now - lately.at(-1)! > DAY / 24) && (await house.carryIn(s.wallet))) carried.set(s.id, [...lately, now]);
    await look(s, every);
  }

  /** The address money comes in by. */
  async function add(s: Member): Promise<{ address: string }> {
    accounts.hear(s);
    await accounts.walletOf(s);
    if (!s.me.door) {
      s.me.door = await house.openDoor(s.me.salt);
      accounts.touch(s);
    }
    return { address: s.me.door };
  }

  /** Reads back a payment of their own money to an address they typed. Nothing moves without their face. */
  async function out(s: Member, cents: Cents, coin: Me["coin"], to: string) {
    accounts.hear(s);
    if (accounts.moving(s)) throw new No("Wait for the last one to land first.");
    const { account } = await accounts.walletOf(s);
    const euros = coin === "EUR", have = euros ? s.account.euros : s.account.balance;
    if (cents > have) throw new No("That's more than you have.");
    if (to === s.me.door) throw new No("That's your own address here.");
    const may = await house.mayGo(account, to, euros ? "EUR" : undefined);
    if (may === "never") throw new No("That address isn't right. It starts with G.");
    if (may === "memo") throw new No("That's an exchange that needs a memo, and I can't send one. Use a wallet of your own.");
    if (may === "not yet") throw new No(`That address can't take ${euros ? "euros" : "dollars"} yet.`);
    accounts.reply(s, takeOut(s.account, {
      person: { id: `out ${to}`, name: `${to.slice(0, 4)}…${to.slice(-4)}`, currency: "USD" },
      cents: euros ? 0 : cents, ...(euros ? { eurCents: cents, coin: "EUR" as const } : {}), out: to,
    }));
  }

  /** One after another, so that money is noticed even when nobody has the page open. */
  let turn = 0;
  function rounds(every = 3_000) {
    const t = setInterval(() => {
      const all = members(), s = all[turn++ % all.length];
      if (s) void (async () => {
        await fetch(s, 0);
        if (!seen.has(s.id)) return;
        await new Promise((r) => setTimeout(r, 4_000));
        await look(s, 0);
      })().catch((e) => console.warn(`pennywise: looking for money: ${(e as Error).message}`));
    }, every);
    t.unref();
    return () => clearInterval(t);
  }

  const view = (s: Member) => ({
    ...accounts.view(s),
    me: {
      name: s.me.name, coin: s.me.coin, ready: !!s.wallet, euros: s.account.euros,
      people: accounts.peopleOf(s).map((p) => ({ id: p.id.slice(2), name: p.name })),
    },
  });

  return { first, from, room, comeIn, signIn, signOut, byKey, letIn, ask: () => questions.ask(), invite, accept, remove, setName, setCoin, setLimit, add, out, look, fetch, rounds, view };
}
export type Members = ReturnType<typeof createMembers>;
export type MemberView = ReturnType<Members["view"]>;
export type Guest = { guest: { from?: string; invited: boolean; spent?: boolean; closed?: boolean } };
