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
import type { FaceAnswer } from "../pay/send.ts";
import { Busy, type Demo, type Me, type Session } from "./demo.ts";
import { createQuestions, questionIn, signedBy } from "./passkey.ts";

/** What people with accounts of their own need from the money side. Tests pass a pretend one. */
export type House = {
  /** whether Penny has started, and one more account can be opened */
  room(): boolean;
  holds(account: string): Promise<{ dollars: Cents; euros: Cents }>;
  saltFor(credentialId: string): string;
  addressFor(salt: string): string;
  ownerOf(account: string): Promise<Key | null>;
  /** an ordinary address anyone can pay into, and the way from there to the account */
  openDoor(salt: string): Promise<string>;
  carryIn(o: { account: string; salt: string }): Promise<Cents>;
  mayGo(account: string, to: string, coin?: "EUR"): Promise<"yes" | "not yet" | "never">;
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
export class No extends Error { name = "PennyNo"; }
export const isNo = (e: unknown): e is No => e instanceof Error && e.name === "PennyNo";

type Invite = { by: string; name: string; until: number };
type Door = { chat: string; at: number };
const INVITE = "invite", KEY = "key";
const DAY = 86_400_000;
export const INVITE_DAYS = 7;
/** a browser nobody opened Penny in for this long has to show the passkey again */
export const KEY_DAYS = 180;
const OPEN_INVITES = 10, MOST_FRIENDS = 50;
/** a server may be a few ledgers behind, so right after a payment nobody is asked what is there */
const SETTLES = 15_000;
const NO_INVITE = "That invitation was used, or it's too old. Ask for a new one.";

export function createMembers(demo: Demo, house: House, keep: Keep, rules: Rules) {
  const questions = createQuestions();
  const members = demo.members;
  const named = (what: string, code: string) => house.nameless(`${what} ${code}`);
  /** The very first person has nobody to invite them. This gets one person in, while there is nobody. */
  const first = () => house.nameless("the first one in");

  function checkName(said: string, s?: Session, instead?: string): string {
    const name = tidyName(said);
    const why = nameTrouble(name, s?.me!.friends.filter((f) => f.chat !== instead).map((f) => f.name));
    if (why) throw new No(why);
    return name;
  }

  const room = () => members().length < rules.most && house.room();

  // ---------- getting in ----------

  /** A new word for this browser's cookie. Only what stands for it is written down. */
  function letIn(s: Session): string {
    const word = randomBytes(32).toString("base64url");
    keep.put(KEY, named(KEY, word), { chat: s.id, at: Date.now() } satisfies Door);
    return word;
  }
  function byKey(word?: string): Session | undefined {
    if (!word) return;
    const id = named(KEY, word), door = keep.get<Door>(KEY, id), now = Date.now();
    if (!door) return;
    if (now - door.at > KEY_DAYS * DAY) return void keep.drop(KEY, id);
    if (now - door.at > DAY) keep.put(KEY, id, { ...door, at: now });
    return demo.find(door.chat);
  }
  /** This browser, or every one of them. The chats that were linked stay. */
  function signOut(s: Session, word: string, everywhere: boolean) {
    if (!everywhere) return keep.drop(KEY, named(KEY, word));
    for (const [id, door] of keep.all<Door>(KEY)) if (door.chat === s.id) keep.drop(KEY, id);
  }

  function invitation(code?: string): { by?: Session; name?: string } | undefined {
    if (!code) return;
    if (!members().length && code === first()) return {};
    const made = keep.get<Invite>(INVITE, named(INVITE, code)), by = demo.find(made?.by);
    return made && by?.me && made.until > Date.now() ? { by, name: made.name } : undefined;
  }
  /** Who an invitation is from, for the page. */
  const from = (code?: string) => { const i = invitation(code); return i && { from: i.by?.me!.name }; };

  /** A new account, for whoever was invited. */
  function comeIn(w: { code: string; name: string; coin: Me["coin"]; credentialId: string; publicKey: string }): Session {
    const invited = invitation(w.code);
    if (!invited) throw new No(NO_INVITE);
    if (!room()) throw new No("Penny is full for now.");
    const name = checkName(w.name);
    if (invited.by) checkName(invited.name!, invited.by);
    if (members().some((s) => s.passkey!.credentialId === w.credentialId)) throw new Busy();
    const s = demo.enroll({ name, coin: w.coin, salt: house.saltFor(w.credentialId), friends: [] }, { credentialId: w.credentialId, publicKey: w.publicKey }, rules.account);
    demo.say(s, "leo", `Hi ${name}. I'm Penny.${invited.by ? "" : " Add a friend and some money, and you can pay them here."}`);
    if (invited.by) meet(invited.by, invited.name!, s, unlike(s, invited.by.me!.name), w.code);
    return s;
  }

  // ---------- who knows whom ----------

  /** Somebody else picked this name for themselves, so it may get in the way here. */
  function unlike(s: Session, name: string): string {
    if (!nameTrouble(name, s.me!.friends.map((f) => f.name))) return name;
    for (const more of ["friend", "two", "three", "four", "five", "six"]) if (!nameTrouble(name + more, s.me!.friends.map((f) => f.name))) return name + more;
    throw new No("Pick another name for them.");
  }
  function meet(by: Session, theirName: string, s: Session, byName: string, code: string) {
    keep.drop(INVITE, named(INVITE, code));
    by.me!.friends.push({ chat: s.id, name: theirName });
    s.me!.friends.push({ chat: by.id, name: byName });
    demo.save(by);
    demo.save(s);
    // anybody could have used that invitation, so they hear who says they did
    demo.say(by, "leo", s.me!.name === theirName ? `${theirName} is here. You can pay them now.` : `${theirName} is here, and goes by ${s.me!.name}. You can pay them now.`);
    demo.say(s, "leo", `You can pay ${byName}. Like: send ${byName.toLowerCase()} 5 for coffee.`);
  }

  function invite(s: Session, said: string) {
    demo.hear(s);
    if (!s.me!.name) throw new No("Tell me your own name first.");
    const name = checkName(said, s), now = Date.now();
    if (s.me!.friends.length >= MOST_FRIENDS) throw new No("That's as many people as I can keep.");
    const mine = keep.all<Invite>(INVITE).filter(([id, i]) => { if (i.until <= now) keep.drop(INVITE, id); return i.until > now && i.by === s.id; });
    // a new one for the same person replaces the old one
    for (const [id, i] of mine) if (i.name === name) keep.drop(INVITE, id);
    if (mine.filter(([, i]) => i.name !== name).length >= OPEN_INVITES) throw new No("You have ten invitations out. Wait for one of them.");
    const code = randomBytes(16).toString("base64url"), until = now + INVITE_DAYS * DAY;
    keep.put(INVITE, named(INVITE, code), { by: s.id, name, until } satisfies Invite);
    return { code, name, until };
  }
  /** Somebody who has an account already takes an invitation. */
  function accept(s: Session, code: string, said: string) {
    demo.hear(s);
    const invited = invitation(code);
    if (!invited?.by) throw new No(NO_INVITE);
    if (invited.by === s) throw new No("That's your own invitation. Send it to them.");
    if (s.me!.friends.some((f) => f.chat === invited.by!.id)) throw new No("You two know each other already.");
    if (s.me!.friends.length >= MOST_FRIENDS) throw new No("That's as many people as I can keep.");
    const name = checkName(said, s);
    checkName(invited.name!, invited.by);
    meet(invited.by, invited.name!, s, name, code);
  }
  /** From then on neither can pay the other. */
  function remove(s: Session, chat: string) {
    demo.hear(s);
    const them = demo.find(chat);
    for (const [a, b] of [[s, chat], [them, s.id]] as const) {
      if (!a?.me) continue;
      a.me.friends = a.me.friends.filter((f) => f.chat !== b);
      // a payment to them that was read back is over too
      if (a.account.draft?.legs.some((l) => l.person.id === `m ${b}`)) a.account = { ...a.account, draft: null };
      a.account = { ...a.account, open: null };
      demo.touch(a);
    }
  }
  function setName(s: Session, said: string) { demo.hear(s); s.me!.name = checkName(said); demo.touch(s); }
  function setCoin(s: Session, coin: Me["coin"]) { demo.hear(s); s.me!.coin = coin; demo.touch(s); }

  // ---------- by passkey ----------

  function proven(s: Session, origin: string, answer: FaceAnswer): boolean {
    const q = questionIn(answer);
    if (!signedBy(s.passkey!.publicKey, q, origin, answer) || !questions.answered(q)) return false;
    if (!s.me!.proved) { s.me!.proved = true; demo.touch(s); }
    return true;
  }
  /** Lets somebody back in on any device that has their passkey. If we ever lose our list, the network still knows whose account it is. */
  async function signIn(credentialId: string, origin: string, answer: FaceAnswer): Promise<Session> {
    const known = members().find((s) => s.passkey!.credentialId === credentialId);
    if (known) {
      if (!proven(known, origin, answer)) throw new Busy();
      known.seen = Date.now();
      return known;
    }
    const q = questionIn(answer);
    if (!questions.answered(q)) throw new Busy();
    const salt = house.saltFor(credentialId), owner = await house.ownerOf(house.addressFor(salt));
    if (!owner) throw new No("I don't know that passkey. You need an invitation first.");
    const publicKey = written(owner.publicKey).toString("base64url");
    if (!signedBy(publicKey, q, origin, answer)) throw new Busy();
    const again = members().find((s) => s.passkey!.credentialId === credentialId);
    if (again) return again;
    const s = demo.enroll({ name: "", coin: "USD", salt, friends: [], proved: true }, { credentialId, publicKey }, rules.account);
    demo.say(s, "leo", "Welcome back. Your money is here. Your friends have to be added again.");
    return s;
  }

  // ---------- money in and out ----------

  const looking = new Map<string, number>();
  const seen = new Map<string, string>();
  /** Looks at what the account holds. What came in from outside is told once two looks in a row agree. */
  async function look(s: Session, every = 10_000) {
    const now = Date.now();
    // something new was seen, so the second look comes sooner
    const wait = seen.has(s.id) ? Math.min(every, 3_000) : every;
    if (!s.visitor || demo.moving(s) || now - s.moves.at < SETTLES || now - (looking.get(s.id) ?? 0) < wait) return;
    looking.set(s.id, now);
    const { count } = s.moves, held = await house.holds(s.visitor.account);
    if (s.moves.count !== count || demo.moving(s)) return;
    const { balance, euros = 0 } = s.account, more = { dollars: held.dollars - balance, euros: held.euros - euros };
    if (!more.dollars && !more.euros) return void seen.delete(s.id);
    const what = `${held.dollars} ${held.euros} ${count}`;
    if (seen.get(s.id) !== what) return void seen.set(s.id, what);
    seen.delete(s.id);
    s.account = { ...s.account, balance: held.dollars, euros: held.euros };
    if (more.dollars > 0) came(s, more.dollars);
    if (more.euros > 0) came(s, 0, more.euros);
    demo.touch(s);
  }
  const came = (s: Session, cents: Cents, eurCents?: Cents) =>
    demo.add(s, "leo", { id: s.nextLine++, kind: "money", dir: "in", name: "", photo: "", cents, ...(eurCents != null ? { eurCents } : {}), status: "landed", outside: true });

  /** Brings in what is waiting at somebody's door, then looks. */
  async function fetch(s: Session, every?: number) {
    if (s.me!.door && s.visitor) await house.carryIn(s.visitor);
    await look(s, every);
  }

  /** The address money comes in by. They show their passkey first: an account nobody can open should have nothing in it. */
  async function add(s: Session, origin: string, answer?: FaceAnswer): Promise<{ prove: string; credentialId: string } | { address: string }> {
    demo.hear(s);
    if (answer && !proven(s, origin, answer)) throw new Busy();
    if (!s.me!.proved) return { prove: questions.ask(), credentialId: s.passkey!.credentialId };
    if (!(await demo.visitorOf(s))) throw new Busy();
    if (!s.me!.door) {
      s.me!.door = await house.openDoor(s.me!.salt);
      demo.touch(s);
    }
    return { address: s.me!.door };
  }

  /** Reads back a payment of their own money to an address they typed. Nothing moves without their face. */
  async function out(s: Session, cents: Cents, coin: Me["coin"], to: string) {
    demo.hear(s);
    if (demo.moving(s)) throw new No("Wait for the last one to land first.");
    const visitor = await demo.visitorOf(s);
    if (!visitor) throw new Busy();
    const euros = coin === "EUR", have = euros ? s.account.euros ?? 0 : s.account.balance;
    if (cents > have) throw new No("That's more than you have.");
    if (to === s.me!.door) throw new No("That's your own address here.");
    const may = await house.mayGo(visitor.account, to, euros ? "EUR" : undefined);
    if (may === "never") throw new No("That address isn't right. It starts with G.");
    if (may === "not yet") throw new No(`That address can't take ${euros ? "euros" : "dollars"} yet.`);
    demo.reply(s, takeOut(s.account, {
      person: { id: `out ${to}`, name: `${to.slice(0, 4)}…${to.slice(-4)}`, photo: "", app: "telegram", currency: "USD", they: "They get" },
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
      })().catch((e) => console.warn(`penny: looking for money: ${(e as Error).message}`));
    }, every);
    t.unref();
    return () => clearInterval(t);
  }

  const view = (s: Session) => ({
    ...demo.view(s), maya: [],
    me: {
      name: s.me!.name, coin: s.me!.coin, ready: !!s.visitor, euros: s.account.euros ?? 0,
      people: demo.peopleOf(s).map((p) => ({ id: p.id.slice(2), name: p.name })),
    },
  });

  return { first, from, room, comeIn, signIn, signOut, byKey, letIn, ask: () => questions.ask(), invite, accept, remove, setName, setCoin, add, out, look, fetch, rounds, view };
}
export type Members = ReturnType<typeof createMembers>;
export type MemberView = ReturnType<Members["view"]>;
export type Guest = { guest: { from?: string; invited: boolean; spent?: boolean; closed?: boolean } };
