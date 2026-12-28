/* Real people: how they get in, who they know, and how their money comes in and out.

   - Everybody logs in with an account they have already: Google, X and so on. That says who
     they are, and it opens the same account here on any device.
   - Somebody new needs an invitation from a friend, or money that waits for a username of
     theirs. Where Pocketpenny is open, anybody can come. They make a card, and then a passkey.
     The passkey is the only owner of their money. We never have it.
   - They pay people they know here, and anyone whose username they know. Two people
     know each other once one took the other's invitation, or once one has paid the other.
     An invitation works once.
   - A browser is let in by a long random word in its cookie. After a login that is only
     for looking and for being paid. A yes takes their PIN, typed there a moment ago, and goes
     up to the daily limit. Anything bigger takes the passkey.
   - Five wrong ones and the PIN is off. They show the passkey and pick another.
   - Whoever lost every passkey can still pay with the PIN. Whoever lost that too says so, and
     waits. Everybody who can still get in hears of it and can stop it. After that a login can
     do what a yes can.
   - What somebody has is what the network says they have. */

import { randomBytes } from "node:crypto";
import { MOST_USUAL, takeOut, usual, type Account, type Every } from "../brain/brain.ts";
import { fitting, nameTrouble, tidyName } from "../brain/names.ts";
import { cleanNote } from "../brain/read.ts";
import { total } from "../brain/say.ts";
import { appOf, inWords, sameHandle, type AppId, type Handle } from "../handles.ts";
import type { Keep } from "../keep.ts";
import { tidyLook, type Look } from "../looks.ts";
import { both, eur, usd, type Cents } from "../money.ts";
import { written, type Key } from "../pay/signing.ts";
import type { Seats } from "../pay/seats.ts";
import type { FaceAnswer, Change } from "../pay/send.ts";
import { Busy, handlesOf, lookFor, MOST_A_DAY, MOST_FRIENDS, postsFrom, postsUpTo, WAYS, type Accounts, type Me, type Member, type Passkey, type Proved, type Way } from "./accounts.ts";
import { createAsks } from "./asks.ts";
import { No } from "./no.ts";
import { often } from "./often.ts";
import { MOST_WRONG, TOO_EASY, isPin, tooEasy } from "../pin.ts";
import { samePin, writtenPin, wrongs, type Pepper } from "./pin.ts";
import { createQuestions, isKey, questionIn, signedBy } from "./passkey.ts";
import { createRepeats } from "./repeats.ts";
import { createSavings, type Lender } from "./savings.ts";
import { bare, createUsernames, loginFrom, type From } from "./usernames.ts";

/** What the door needs from the money side. Tests pass a pretend one. */
export type House = Lender & {
  /** how many more accounts can be opened, and for whom. None before Pocketpenny has started */
  room(): Seats;
  /** where whoever runs this sends more, so that more people fit */
  fill(): string;
  /** there is no room only because the server has just started */
  soon?(): boolean;
  holds(account: string): Promise<{ dollars: Cents; euros: Cents }>;
  saltFor(credentialId: string): string;
  addressFor(salt: string): string;
  ownerOf(account: string): Promise<Key | null>;
  /** The first thing a new passkey signs, good until that ledger: that our key may send its dollars, up to the daily limit. `yes` is that approval, once it is signed. */
  beginning(account: string, until: number, passkey: string): { question: string; yes(answer: FaceAnswer): string | undefined };
  /** an ordinary address anyone can pay into, and the way from there to the account */
  openDoor(salt: string): Promise<string>;
  /** the one they have already, if they have one */
  doorFor(salt: string): Promise<string | undefined>;
  /** what was carried in, and how much of the network's own coin still lies there */
  carryIn(o: { account: string; salt: string }): Promise<{ cents: Cents; own: number }>;
  /** what that comes to in dollars right now */
  worth(own: number): Promise<Cents>;
  /** Swaps it for dollars at the same address. Undefined when they would get less than they saw. */
  swapAt(o: { salt: string }, much: number, seen: Cents): Promise<Cents | undefined>;
  mayGo(account: string, to: string, coin?: "EUR"): Promise<"yes" | "not yet" | "never" | "memo">;
  /** the daily limit as the network has it, and another one for their passkey to approve */
  limitOf(account: string): Promise<Cents>;
  limitFor(account: string, cents: Cents, passkey: string, rule?: number): Promise<Change>;
  /** One more passkey on an account, for one that is on it already to approve. Null when they have to pick a limit first. */
  keyFor(account: string, more: string, passkey: string, rule?: number): Promise<Change | null>;
  /** the number the account gave it, once it is there */
  ruleOn(account: string, more: string, after?: number): Promise<number | undefined>;
  /** stands for something without saying what it is */
  nameless(what: string): string;
  /** our secret, mixed into a PIN before it is written down */
  pepper: Pepper;
  /** Puts free money in an account. Only where money is for practice. */
  practice?(account: string, cents: Cents): Promise<void>;
};
export type Rules = {
  /** how many people there may be */
  most: number;
  /** what every account keeps to, such as the most one person can be sent at once */
  account: Partial<Account>;
  /** anybody may come in, for as long as there is room */
  open?: boolean;
  /** where somebody can show that a username is theirs, besides the apps we are in ourselves */
  apps?: () => AppId[];
};
export { isNo } from "./no.ts";

type Invite = { by: string; name: string; until: number };
/** `key`: when their passkey was last shown in this browser, and `by` which one. `pin`: when their PIN was last right here. Without either nothing leaves from here.
    `heard`: up to when it was told the news. */
type Door = { chat: string; at: number; key?: number; by?: string; pin?: number; heard?: number };
const INVITE = "invite", KEY = "key", MISSED = "missed";
const MISSED_FOR = 30 * 86_400_000;
/** So many seats left is news, for whoever runs this. */
const FEW = [10, 3, 0];
const DAY = 86_400_000;
export const INVITE_DAYS = 7;
/** a browser nobody opened Pocketpenny in for this long has to show the passkey again */
export const KEY_DAYS = 180;
/** How long somebody who lost every passkey waits. Long enough for them to hear of it, if it was not them. */
export const LOST_DAYS = 3;
/** How long a PIN counts for in the browser it was typed in. */
export const PIN_LASTS = 10 * 60_000;
const MOST_KEYS = 5;
const OPEN_INVITES = 10;
/** Every account costs us something and takes a place. Where it is not open to anybody, one person can only bring in so many. */
const BRINGS = 5;
/** Anybody can leave money at a door, and carrying it in costs us a fee. After this many in a day, the rest waits for an hour. */
const CARRIES = 20;
/** Less than this is not worth a swap, or a word about it. */
const LEAST_SWAP: Cents = 5;
/** How long a price is shown before we ask again. */
const PRICE_FOR = 30_000;
/** So much of the network's own coin, the way people write it. Never more than there is. */
const coins = (own: number) => (own < 10_000_000 ? Math.floor(own / 1_000) / 10_000 : Math.floor(own / 100_000) / 100).toLocaleString("en-US", { maximumFractionDigits: 4 });
/** a server may be a few ledgers behind, so right after a payment nobody is asked what is there */
const SETTLES = 15_000;
/** Each payment lands rounded down to a cent, so what the network has runs a little ahead. That is no news. */
const NEWS: Cents = 5;
/** we pay for each change to an account */
const CHANGES_A_DAY = 20;
/** Paying somebody by their username tells whether they are here. That is for friends, not for going through a list. */
const USERNAMES_AN_HOUR = 30;
/** What somebody gets to practise with, and how many people a day. */
const PRACTICE: Cents = 2_000, PRACTICES_A_DAY = 40;
const NO_INVITE = "That invitation was used, or it's too old. Ask for a new one.";

export function createMembers(accounts: Accounts, house: House, keep: Keep, rules: Rules) {
  const questions = createQuestions((what) => house.nameless(`question ${what}`));
  // whoever was here before a rule changed keeps to the new one
  for (const s of accounts.all()) s.account = { ...s.account, ...rules.account };
  const members = accounts.all, names = createUsernames(accounts, keep, house.nameless, rules.apps);
  const asks = createAsks(accounts, keep), repeats = createRepeats(accounts, keep), savings = createSavings(accounts, house);
  accounts.whenLanded((s, p) => { asks.landed(s, p); repeats.begin(s, p); if (p.face) found(s); });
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

  /** What they call people. A name somebody gave themselves keeps nobody else from having it. */
  const friendsOf = (s: Member) => s.me.friends.filter((f) => !f.given).map((f) => f.name);
  /** Whoever gave themselves a name that is taken now goes by another one. */
  function makeWay(s: Member) {
    const taken = friendsOf(s);
    for (const f of s.me.friends) if (f.given) taken.push((f.name = fitting(f.name, taken) ?? fitting("Friend", taken) ?? f.name));
  }
  const invitesOf = (s: Member) => keep.all<Invite>(INVITE).filter(([, i]) => i.by === s.id);

  /** Whoever came in and whose account is still being opened has a seat, and it is not paid for yet. */
  const opening = () => members().filter((s) => !s.wallet).length;
  /** How many more can come in. Fewer when nothing waits for them, so that money never waits for somebody who can't get in. */
  const seats = (owed = false) => Math.max(0, Math.min(rules.most - members().length, house.room()[owed ? "owed" : "anybody"] - opening()));
  const starting = () => !seats(true) && !!house.soon?.();

  /** Somebody logged in and there was no seat. Kept without their name, so whoever runs this knows how many. */
  const missedAs = (p: Proved) => house.nameless(`missed ${p.app} ${p.uid ?? p.name}`);
  function missed(): number {
    const all = keep.all<{ at: number }>(MISSED), old = all.filter(([, m]) => m.at < Date.now() - MISSED_FOR);
    for (const [id] of old) keep.drop(MISSED, id);
    return all.length - old.length;
  }
  /** Whoever runs this hears it when seats run out, once for each step down. */
  function fewLeft() {
    const runs = members().find((s) => s.me.first);
    if (!runs || house.soon?.()) return;
    const left = seats(), step = FEW.findLast((n) => left <= n), told = keep.get<{ step: number }>("mode", "seats")?.step;
    if (step === told) return;
    if (step === undefined) return keep.drop("mode", "seats");
    keep.put("mode", "seats", { step });
    // there are more than when they last heard
    if (told !== undefined && told < step) return;
    accounts.news(runs, { title: left ? `Room for ${left} more ${left === 1 ? "person" : "people"}` : "Pocketpenny is full", body: left ? "Add to it before it's full." : "Nobody new can come in until you add to it.", to: "/app/you#seats", stays: true, letter: true });
  }

  // ---------- getting in ----------

  const keysOf = (s: Member): Passkey[] => [s.passkey, ...(s.me.keys ?? [])];
  /** A new word for this browser's cookie. Only what stands for it is written down. `by` is the passkey they showed, if they did. */
  function letIn(s: Member, by?: string): string {
    const word = randomBytes(32).toString("base64url"), at = Date.now();
    keep.put(KEY, named(KEY, word), { chat: s.id, at, heard: at, ...(by ? { key: at, by } : {}) } satisfies Door);
    return word;
  }
  const doorOf = (s: Member, word?: string) => { const d = word ? keep.get<Door>(KEY, named(KEY, word)) : undefined; return d?.chat === s.id ? d : undefined; };
  /** Up to when this browser was told the news, or that it was just now. */
  function heard(s: Member, word?: string, at?: number): number {
    const door = doorOf(s, word);
    if (door && at) keep.put(KEY, named(KEY, word!), { ...door, heard: at } satisfies Door);
    return at ?? door?.heard ?? 0;
  }
  /** Whether their passkey was shown in this browser. `lately`: this short a time ago. */
  function unlocked(s: Member, word?: string, lately = Infinity): boolean {
    const shown = doorOf(s, word)?.key;
    return shown != null && Date.now() - shown <= lately;
  }
  const pinOf = (s: Member): "on" | "off" | undefined => { const { pin } = s.me; return pin && (pin.off || wrongs(pin) >= MOST_WRONG ? "off" : "on"); };
  /** Whether their PIN was right in this browser, and is still the same one. */
  function entered(s: Member, word?: string, lately = Infinity): boolean {
    const at = pinOf(s) === "on" ? doorOf(s, word)?.pin : undefined;
    return at != null && at >= s.me.pin!.at && Date.now() - at <= lately;
  }
  /** With every key lost and the days over, a login is enough for a yes. For nothing else, ever. */
  const waited = (s: Member, word?: string) => !!s.me.lost && s.me.lost.until <= Date.now() && !!doorOf(s, word);
  /** Whether a yes counts here, so whether money may leave. */
  const mayPay = (s: Member, word?: string) => entered(s, word, PIN_LASTS) || waited(s, word);
  /** Whether it has shown more than a login. That is enough to get a payment ready, and for what stays in their account. */
  const trusted = (s: Member, word?: string) => unlocked(s, word) || entered(s, word) || waited(s, word);

  /** They typed their PIN. What comes back is how many tries are left, or nothing when it was right. */
  async function tryPin(s: Member, word: string, said: string): Promise<number | undefined> {
    const id = named(KEY, word), { pin } = s.me;
    if (!pin || !doorOf(s, word)) throw new Busy();
    if (pinOf(s) === "off") return 0;
    if (pins(id)) throw new Busy();
    // it counts as wrong until it is right, and that is on disk first. So neither a hundred at once nor a restart in between is worth another try
    pin.wrong = { ...pin.wrong, [id]: (pin.wrong?.[id] ?? 0) + 1 };
    accounts.save(s);
    const right = await samePin(house.pepper, pin, said), door = doorOf(s, word);
    if (s.me.pin !== pin || !door) throw new Busy();
    if (pin.off) return 0;
    if (right) {
      delete pin.wrong![id];
      accounts.save(s);
      return void keep.put(KEY, id, { ...door, pin: Date.now() } satisfies Door);
    }
    const left = Math.max(0, MOST_WRONG - wrongs(pin));
    if (!left) {
      pin.off = true;
      accounts.say(s, "Your PIN is off. It was wrong five times. Show your key and pick a new one.");
      accounts.news(s, { title: "Your PIN is off", body: "It was wrong five times. Not you? Log out everywhere else.", to: "/app", stays: true });
      accounts.save(s);
    }
    return left;
  }
  /** The first one, or another. Whoever asks for this has just seen their passkey. */
  async function setPin(s: Member, word: string, said: string) {
    accounts.hear(s);
    if (!isPin(said)) throw new No("Six numbers.");
    if (tooEasy(said)) throw new No(TOO_EASY);
    const had = !!s.me.pin, made = await writtenPin(house.pepper, said), door = doorOf(s, word), at = Date.now();
    if (!door) throw new Busy();
    s.me.pin = { ...made, at };
    accounts.save(s);
    keep.put(KEY, named(KEY, word), { ...door, pin: at } satisfies Door);
    if (!had) return;
    accounts.say(s, "You have a new PIN.");
    accounts.news(s, { title: "You have a new PIN", body: "Not you? Log out everywhere else.", to: "/app/you" });
  }
  /** The passkey that was shown in this browser. The next thing to approve is for that one. */
  const keyIn = (s: Member, word?: string): Passkey => { const by = doorOf(s, word)?.by; return keysOf(s).find((k) => k.credentialId === by) ?? s.passkey; };
  /** They showed it, so from here on money can go from this browser. */
  function unlock(s: Member, word: string, credentialId: string, origin: string, answer: FaceAnswer) {
    // counted for this browser alone, or one that has only a login could keep the others from doing it
    if (tries(named(KEY, word))) throw new Busy();
    const key = keysOf(s).find((k) => k.credentialId === credentialId), door = doorOf(s, word);
    if (!key) throw new No("That key is for another account.");
    if (!door || !proven(key.publicKey, origin, answer)) throw new Busy();
    keep.put(KEY, named(KEY, word), { ...door, key: Date.now(), by: credentialId } satisfies Door);
    found(s);
  }
  function byKey(word?: string): Member | undefined {
    if (!word) return;
    const id = named(KEY, word), door = keep.get<Door>(KEY, id), now = Date.now();
    if (!door) return;
    if (now - door.at > KEY_DAYS * DAY) return void keep.drop(KEY, id);
    if (now - door.at > DAY) keep.put(KEY, id, { ...door, at: now });
    return accounts.find(door.chat);
  }
  /** This browser. Or everything somebody could have got hold of: every other browser, every linked chat, codes for new ones, invitations, links, payments that go by themselves, and posts that pay. */
  function signOut(s: Member, word: string, everywhere: boolean): string | undefined {
    if (!everywhere) return void keep.drop(KEY, named(KEY, word));
    // this one goes on under a new word, in case somebody has a copy of the old one
    const here = doorOf(s, word), anew = here && randomBytes(32).toString("base64url");
    for (const [id, door] of keep.all<Door>(KEY)) if (door.chat === s.id) keep.drop(KEY, id);
    if (here) keep.put(KEY, named(KEY, anew!), here);
    for (const [id] of invitesOf(s)) keep.drop(INVITE, id);
    repeats.stopAll(s);
    asks.dropLinks(s);
    // it takes their key, and whoever said that it is lost may be who this is about
    found(s);
    // whoever sat here could have signed in to an X of their own, so each has to be shown again before it can pay
    delete s.me.posts;
    delete s.me.newPosts;
    s.me.handles = handlesOf(s).map(({ here: _, ...h }) => h);
    accounts.cutOff(s);
    return anew;
  }

  const mayBring = (s: Member) => !!rules.open || !!s.me.first || (s.me.brought ?? 0) < BRINGS;
  /** A link for being paid may be anywhere, so it only ever lets a few in, whoever it belongs to. */
  const mayBringByLink = (s: Member) => mayBring(s) && (s.me.byLink ?? 0) < BRINGS;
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

  /** What a page may know when nobody is signed in on it: what its link leads to, and what its ticket says. */
  function guest({ code, ticket, link, claim, ask }: { code?: string; /** they logged in, and no account is theirs yet */ ticket?: string; /** our bot's link says that a username is theirs */ link?: string; claim?: string; ask?: string } = {}) {
    const by = from(code, true), login = names.look(ticket), linked = names.links.look(link), proved = [login, linked].filter((p) => !!p), here = proved.map((p) => names.hasStill(p)?.passkey.credentialId).find((id) => !!id);
    const asked = asks.look(ask), lets = !!asked && mayBringByLink(asked.by);
    const waiting = proved.flatMap(names.waiting), closed = !seats(!!waiting.length), soon = starting();
    if (closed && !soon && login && names.opens(login) && !here && !keep.get(MISSED, missedAs(login))) keep.put(MISSED, missedAs(login), { at: Date.now() });
    return {
      invited: !!by || lets, from: by?.from, spent: !!code && !by, ...(ask ? { asked: asks.shown(ask) } : {}), closed, ...(soon ? { soon: true as const } : {}), open: !!rules.open, apps: names.apps(), doors: names.doors(),
      ...(login && names.opens(login) ? { login: bare(login) } : {}), proved: proved.map(bare), ...(here ? { here } : {}), waiting, claim: names.claim(claim, proved),
    };
  }

  /** What somebody's new passkey is asked to sign, and a slip that comes back with it. */
  function begin(credentialId: string, publicKey: string, until: number): { question: string; slip: string } {
    if (!isKey(publicKey)) throw new No("I can't use that passkey. Try another phone.");
    return { question: house.beginning(house.addressFor(house.saltFor(credentialId)), until, publicKey).question, slip: questions.slip(`${credentialId} ${publicKey}`, until) };
  }
  /** That they signed it, here, and what they signed. */
  function begun(w: { credentialId: string; publicKey: string; slip: string; origin: string; answer: FaceAnswer }): string {
    const until = questions.slipped(w.slip, `${w.credentialId} ${w.publicKey}`);
    if (until == null) throw new Busy();
    const { question, yes } = house.beginning(house.addressFor(house.saltFor(w.credentialId)), until, w.publicKey), signed = signedBy(w.publicKey, question, w.origin, w.answer) && yes(w.answer);
    if (!signed) throw new Busy();
    return signed;
  }

  /** A new account: for whoever was invited, whoever has money waiting for them, or anybody where it is open. They logged in first, so they can get back in.
      They show that their passkey opens it before anybody can send money there. */
  function comeIn(w: { code?: string; /** from logging in, in this very browser */ ticket?: string; /** from our bot's link, which can be passed on */ link?: string; ask?: string; name: string; coin?: Me["coin"]; look?: unknown; credentialId: string; publicKey: string; slip: string; origin: string; answer: FaceAnswer }): Member {
    if (!isKey(w.publicKey)) throw new No("I can't use that passkey. Try another phone.");
    const login = names.look(w.ticket), linked = names.links.look(w.link), shown = [login, linked].filter((p) => !!p);
    if (!login || !names.opens(login)) throw new No("Log in first.");
    const invited = invitation(w.code, true), asked = asks.look(w.ask), byLink = !invited && !rules.open && asked && mayBringByLink(asked.by) ? asked.by : undefined;
    const owed = shown.some((p) => names.waiting(p).length);
    if (!invited && !byLink && !rules.open && !owed) throw new No(w.code ? NO_INVITE : "Nothing is waiting for you. Ask a friend for an invitation.");
    if (!seats(owed)) throw new No(starting() ? "I'm just waking up. Try again in a few seconds." : `Every seat is taken for now. ${owed ? "Your money waits for you." : "Come back in a while."}`);
    // one person, one account
    for (const p of shown) if (names.loginOf(p) || names.hasStill(p)) throw new No(`${inWords(p)} has an account already. Log in to that one.`);
    const name = checkName(w.name);
    if (members().some((s) => keysOf(s).some((k) => k.credentialId === w.credentialId))) throw new Busy();
    const signed = begun(w);
    const first = invited && !invited.by;
    const s = accounts.enroll({
      name, coin: w.coin ?? "USD", salt: house.saltFor(w.credentialId), friends: [], logins: [loginFrom(login)], ...(first ? { first: true as const } : {}),
      ...(w.look ? { look: tidyLook(w.look, lookFor({ name } as Me)) } : {}),
    }, { credentialId: w.credentialId, publicKey: w.publicKey, at: Date.now() }, rules.account, signed);
    accounts.say(s, `Hi ${name}. I'm Pocketpenny.${first ? " Add a friend and some money, and you can pay them here." : invited || names.waiting(login).length || linked ? "" : " Add some money, and you can pay anyone whose username you know."}`);
    if (first) keep.drop("mode", "first");
    if (invited?.by) {
      invited.by.me.brought = (invited.by.me.brought ?? 0) + 1;
      meet(invited.by, invited.name!, s, invited.by.me.name, w.code!, true);
    }
    if (byLink) {
      byLink.me.brought = (byLink.me.brought ?? 0) + 1;
      byLink.me.byLink = (byLink.me.byLink ?? 0) + 1;
      accounts.save(byLink);
    }
    // they came to pay somebody, who hears of them once they do
    if (asked) accounts.befriend(s, asked.by);
    names.drop(w.ticket!);
    keep.drop(MISSED, missedAs(login));
    names.take(s, login, true);
    if (linked) { names.links.drop(w.link!); names.take(s, linked); }
    return s;
  }

  // ---------- who knows whom ----------

  /** `given`: nobody said what they call whoever invited them, so it is the name on the invitation. */
  function meet(by: Member, theirName: string, s: Member, byName: string, code: string, given = false) {
    by.me.friends.push({ chat: s.id, name: theirName });
    s.me.friends.push({ chat: by.id, name: byName, ...(given ? { given } : {}) });
    makeWay(by);
    makeWay(s);
    accounts.save(by);
    accounts.save(s);
    // last, so that a stop in between loses an invitation and never a friend. With the name taken it opens nothing twice
    keep.drop(INVITE, named(INVITE, code));
    // anybody could have used that invitation, so they hear who says they did
    accounts.say(by, s.me.name === theirName ? `${theirName} is here. You can pay them now.` : `${theirName} is here, and goes by ${s.me.name}. You can pay them now.`);
    accounts.say(s, given ? `${byName} brought you in. Tap them to say what you call them, and you can pay them.` : `You can pay ${byName}. Like: send ${byName.toLowerCase()} 5 for coffee.`);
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
  /** What they call somebody they know. A name they typed themselves cannot have been picked to look like somebody else's. */
  function call(s: Member, chat: string, said: string) {
    accounts.hear(s);
    const f = s.me.friends.find((x) => x.chat === chat);
    if (!f) throw new No("I don't know them anymore.");
    f.name = checkName(said, s.me.friends.filter((x) => x !== f && !x.given).map((x) => x.name));
    delete f.given;
    makeWay(s);
    accounts.touch(s);
  }
  /** From then on neither can pay the other. */
  function remove(s: Member, chat: string) {
    accounts.hear(s);
    const them = accounts.find(chat);
    asks.part(s.id, chat);
    repeats.part(s.id, chat);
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
  function setLook(s: Member, look: unknown) { accounts.hear(s); s.me.look = tidyLook(look, lookFor(s.me)); accounts.touch(s); }
  function setCoin(s: Member, coin: Me["coin"]) { accounts.hear(s); s.me.coin = coin; accounts.touch(s); }

  // ---------- by passkey ----------

  /** Whoever has this passkey just answered a question of ours. */
  function proven(publicKey: string, origin: string, answer: FaceAnswer): boolean {
    const q = questionIn(answer);
    return signedBy(publicKey, q, origin, answer) && questions.answered(q);
  }
  /** What of the daily limit is spoken for by money that waits for somebody, or that somebody just claimed. */
  const spokenFor = (s: Member): Cents => total(s.account.held) + total(s.account.sent.filter((x) => x.held && (x.status === "going" || x.status === "unsure")));
  const limits = new Map<string, { cents: Cents; change: Change }>();
  const changes = new Map<string, number[]>();
  function paidFor(s: Member) {
    const now = Date.now(), lately = (changes.get(s.id) ?? []).filter((t) => now - t < DAY);
    if (lately.length >= CHANGES_A_DAY) throw new No("You changed that a lot today. Try again tomorrow.");
    changes.set(s.id, [...lately, now]);
  }
  /** What a plain yes may send in a day. The network keeps to it, so up or down it is theirs to approve. Asked first, it says what their passkey has to sign. */
  async function setLimit(s: Member, said: Cents, answer?: FaceAnswer, by: Passkey = s.passkey): Promise<{ prove: string; credentialId: string } | undefined> {
    accounts.hear(s);
    const { account } = await accounts.walletOf(s), cents = Math.min(Math.max(0, said), MOST_A_DAY), waits = spokenFor(s);
    // it could not go anymore once somebody claims it
    if (cents < waits) throw new No(`You set ${both(waits)} aside for people. Call that back first, or pick more.`);
    if (!answer) {
      if (cents === s.account.dailyLimit) return;
      const change = await house.limitFor(account, cents, by.publicKey, by.rule);
      limits.set(s.id, { cents, change });
      return { prove: change.challenge, credentialId: by.credentialId };
    }
    const asked = limits.get(s.id);
    limits.delete(s.id);
    if (!asked || asked.cents !== cents) throw new Busy();
    paidFor(s);
    let done: boolean | undefined;
    s.limiting = true;
    try {
      try { done = await asked.change.set(answer); }
      catch (e) { console.warn(`pocketpenny: changing a limit: ${(e as Error).message}`); }
      if (done === false) throw new Busy();
      // without an answer it may still have gone through, so the network says how it is
      accounts.limit(s, done ? cents : await house.limitOf(account));
    } finally { s.limiting = false; }
    if (s.account.dailyLimit !== cents) throw new No("That didn't go through. Your limit stays as it was.");
    found(s);
  }
  const adding = new Map<string, { publicKey: string; change: Change }>();
  /** One more passkey, for a device that the others are not on. One of theirs approves it, on the network. Asked first, it says what that one has to sign. */
  async function addKey(s: Member, credentialId: string, publicKey: string, answer?: FaceAnswer, by: Passkey = s.passkey): Promise<{ prove: string; credentialId: string } | undefined> {
    accounts.hear(s);
    if (!isKey(publicKey)) throw new No("I can't use that passkey. Try another phone.");
    const mine = keysOf(s);
    if (mine.some((k) => k.credentialId === credentialId)) return;
    if (members().some((x) => keysOf(x).some((k) => k.credentialId === credentialId))) throw new Busy();
    if (mine.length >= MOST_KEYS) throw new No("That's as many keys as I can keep.");
    const { account } = await accounts.walletOf(s);
    if (!answer) {
      const change = await house.keyFor(account, publicKey, by.publicKey, by.rule);
      if (!change) throw new No("Pick a daily limit first.");
      adding.set(s.id, { publicKey, change });
      return { prove: change.challenge, credentialId: by.credentialId };
    }
    const asked = adding.get(s.id);
    adding.delete(s.id);
    if (!asked || asked.publicKey !== publicKey) throw new Busy();
    paidFor(s);
    let done: boolean | undefined;
    try { done = await asked.change.set(answer); }
    catch (e) { console.warn(`pocketpenny: adding a key: ${(e as Error).message}`); }
    if (done === false) throw new Busy();
    // without an answer it may still have gone through, so the network says whether it is there
    const rule = await house.ruleOn(account, publicKey, Math.max(1, ...keysOf(s).map((k) => k.rule ?? 0)));
    if (rule == null) throw new No("That didn't go through. Try once more.");
    found(s);
    s.me.keys = [...(s.me.keys ?? []), { credentialId, publicKey, rule, at: Date.now() }];
    accounts.say(s, "There's one more key to your account now.");
    accounts.news(s, { title: "One more key to your account", to: "/app/you" });
  }

  /** A browser with only a login may do a little a minute, and leaves the rest of what we take from one account to the others. */
  const looks = often(15, 60_000), tries = often(10, 60_000), pins = often(10, 60_000);
  const cries = often(3, DAY);
  /** Every passkey is gone. Whoever logged in says so, and everybody who can still get in hears it. */
  function lose(s: Member) {
    accounts.hear(s);
    if (s.me.lost) return;
    if (!s.account.dailyLimit) throw new No("Your daily limit is $0, so nothing can go without your key.");
    if (cries(s.id)) throw new Busy();
    s.me.lost = { until: Date.now() + LOST_DAYS * DAY };
    accounts.say(s, `You said your key is lost. In ${LOST_DAYS} days a login is enough to send up to ${usd(s.account.dailyLimit)} a day.${pinOf(s) === "on" ? " Your PIN still works." : ""} If that wasn't you, stop it.`);
    accounts.news(s, { title: "Did you lose your key?", body: "If not, open Pocketpenny and stop it.", to: "/app", stays: true });
  }
  /** One was shown, or somebody who can still get in says that it was not them. */
  function found(s: Member) {
    if (!s.me.lost) return;
    delete s.me.lost;
    accounts.say(s, "Your key isn't lost anymore. A login alone sends nothing.");
  }

  /** Lets somebody back in on any device that has their passkey. If we ever lose our list, the network still knows whose account it is. */
  async function signIn(credentialId: string, origin: string, answer: FaceAnswer): Promise<Member> {
    const known = members().find((s) => keysOf(s).some((k) => k.credentialId === credentialId));
    if (known) {
      if (!proven(keysOf(known).find((k) => k.credentialId === credentialId)!.publicKey, origin, answer)) throw new Busy();
      known.seen = Date.now();
      found(known);
      return known;
    }
    const q = questionIn(answer);
    if (!questions.answered(q)) throw new Busy();
    const salt = house.saltFor(credentialId), account = house.addressFor(salt), owner = await house.ownerOf(account);
    if (!owner) throw new No("I don't know that key. Log in another way.");
    const publicKey = written(owner.publicKey).toString("base64url");
    if (!signedBy(publicKey, q, origin, answer)) throw new Busy();
    // what we knew about them that the network knows too
    const [door, limit] = await Promise.all([house.doorFor(salt).catch(() => undefined), house.limitOf(account).catch(() => undefined)]);
    const again = members().find((s) => s.passkey.credentialId === credentialId);
    if (again) return again;
    const s = accounts.enroll({ name: "", coin: "USD", salt, friends: [], ...(door ? { door } : {}) }, { credentialId, publicKey, at: Date.now() }, { ...rules.account, ...(limit != null ? { dailyLimit: limit } : {}) });
    accounts.say(s, "Welcome back. Your money is here. Your friends have to be added again.");
    return s;
  }

  // ---------- paying by username ----------

  const asked = new Map<string, Map<string, number>>();
  /** How many different usernames somebody tried lately. The same one again is no news to them. */
  function tooCurious(s: Member, h: Handle): boolean {
    const now = Date.now(), all = asked.get(s.id) ?? asked.set(s.id, new Map()).get(s.id)!, key = `${h.app} ${h.name}`;
    for (const [k, at] of all) if (now - at > DAY / 24) all.delete(k);
    if (!all.has(key) && all.size >= USERNAMES_AN_HOUR) return true;
    all.set(key, all.get(key) ?? now);
    return false;
  }
  /** Reads back a payment to a friend, or to whoever has a username. Somebody who is here becomes a friend. For anybody else it is set aside. */
  async function pay(s: Member, to: Handle | { person: string }, cents: Cents, said?: string, { ask, every }: { ask?: string; every?: Every } = {}) {
    const note = said && cleanNote(said);
    if (every) { if (!("person" in to)) throw new No("They have to be here before it can go by itself."); repeats.room(s); }
    const why = await (async () => {
      if ("person" in to) {
        if (!s.me.friends.some((f) => f.chat === to.person)) throw new No("I don't know them anymore.");
        return accounts.pay(s, { chat: to.person }, cents, note, { ask: asks.fits(s, to.person, cents, ask), every });
      }
      if (tooCurious(s, to)) throw new No("That's a lot of new people. Try again in an hour.");
      const them = await names.whose(to);
      if (them === s) throw new No("That's you.");
      if (them) {
        if (!accounts.befriend(s, them, bare(to))) throw new No("That's as many people as I can keep.");
        return accounts.pay(s, { chat: them.id, by: bare(to) }, cents, note);
      }
      if (!names.apps().includes(to.app)) throw new No(`Nobody can get money by ${appOf(to.app)!.label} yet.`);
      return accounts.pay(s, { to: bare(to) }, cents, note);
    })();
    if (why) throw new No(why);
  }
  /** They opened a link that asks for money, and want to pay whoever made it. */
  function meetAsker(s: Member, code?: string) {
    accounts.hear(s);
    const a = asks.look(code);
    if (!a) throw new No("That link is too old. Ask for a new one.");
    if (a.by === s) throw new No("That's your own link. Send it to somebody.");
    if (!accounts.befriend(s, a.by)) throw new No("That's as many people as I can keep.");
  }
  /** Before anybody claimed it, it is still theirs. */
  function callBack(s: Member, id: string) {
    accounts.hear(s);
    if (!accounts.giveBack(s, id)) throw new No("That one isn't waiting anymore.");
  }
  /** The X of theirs that could: only one they signed in to themselves, from here. */
  const canPost = (s: Member) => handlesOf(s).find((h) => h.app === "x" && h.uid && h.here);
  /** Whether a post on X may pay from here. It is on once they connect an X (`take`), and only for that one. */
  function posts(s: Member, on: boolean) {
    accounts.hear(s);
    const mine = canPost(s);
    if (on && !mine) throw new No("Connect your X first.");
    delete s.me.newPosts;
    if (on) { s.me.posts = mine!.uid; delete s.me.noPosts; } else { delete s.me.posts; s.me.noPosts = true; }
    accounts.touch(s);
  }
  /** Up to how much a day. More than their limit for everything takes their face, over there. */
  function postsMost(s: Member, cents: Cents) {
    accounts.hear(s);
    s.me.postsUpTo = Math.min(Math.max(100, cents), MOST_A_DAY);
    accounts.touch(s);
  }
  /** What "tip" sends without an amount. */
  function setUsual(s: Member, cents: Cents) {
    accounts.hear(s);
    if (cents < 1 || cents > MOST_USUAL) throw new No(`A usual tip is 1 to ${MOST_USUAL} pennies.`);
    s.account = { ...s.account, usual: cents };
    accounts.touch(s);
  }
  function sawWhy(s: Member) { delete s.me.unpaid; accounts.touch(s); }
  function sawPosts(s: Member) { delete s.me.newPosts; accounts.touch(s); }

  /** Free money to try things with, once each. It shows up like any other money. */
  const tooEager = often(3, DAY / 24);
  function practice(s: Member) {
    accounts.hear(s);
    const { practice: give } = house, now = Date.now();
    if (!give) throw new No("Nothing is free here. This is real money.");
    if (s.me.practised) throw new No("You had your practice money already.");
    if (members().filter((x) => now - (x.me.practised ?? 0) < DAY).length >= PRACTICES_A_DAY) throw new No("That's all the practice money for today. Try again tomorrow.");
    if (tooEager(s.id)) throw new Busy();
    s.me.practised = now;
    accounts.touch(s);
    void accounts.walletOf(s).then((w) => give(w.account, PRACTICE)).catch((e) => {
      console.warn(`pocketpenny: practice money: ${(e as Error).message}`);
      delete s.me.practised;
      accounts.say(s, "The practice money didn't come. Try again in a minute.");
    });
  }

  // ---------- money in and out ----------

  const looking = new Map<string, number>();
  const seen = new Map<string, string>();
  /** Looks at what the account holds. What came in from outside is told once two looks in a row agree. */
  async function look(s: Member, every = 10_000) {
    const now = Date.now();
    // something new was seen, so the second look comes sooner
    const wait = seen.has(s.id) ? Math.min(every, 3_000) : every;
    if (!s.wallet || accounts.moving(s) || savings.moving(s) || now - s.moves.at < SETTLES || now - (looking.get(s.id) ?? 0) < wait) return;
    looking.set(s.id, now);
    const { count } = s.moves, held = await house.holds(s.wallet.account);
    if (s.moves.count !== count || accounts.moving(s) || savings.moving(s)) return;
    // what is set aside is still there, but it is neither news nor theirs to spend
    const { balance, euros } = s.account, free = Math.max(0, held.dollars - total(s.account.held)), jar = Math.min(s.account.jar, free);
    const more = { dollars: free - balance - s.account.jar, euros: held.euros - euros };
    if (!more.dollars && !more.euros) return void seen.delete(s.id);
    const what = `${held.dollars} ${held.euros} ${count}`;
    if (seen.get(s.id) !== what) return void seen.set(s.id, what);
    seen.delete(s.id);
    s.account = { ...s.account, balance: free - jar, jar, euros: held.euros };
    if (more.dollars >= NEWS) came(s, more.dollars);
    if (more.euros >= NEWS) came(s, 0, more.euros);
    accounts.touch(s);
  }
  const came = (s: Member, cents: Cents, eurCents?: Cents) => {
    accounts.news(s, { title: `${eurCents != null ? eur(eurCents) : both(cents)} came in` });
    accounts.add(s, { id: s.nextLine++, kind: "money", dir: "in", at: Date.now(), name: "", cents, ...(eurCents != null ? { eurCents } : {}), status: "landed", outside: true });
    if (eurCents == null) accounts.cameIn(s, s.nextLine - 1);
  };

  const carried = new Map<string, number[]>();
  /** Brings in what is waiting at somebody's door, then looks. */
  async function fetch(s: Member, every?: number) {
    await names.pickUp(s);
    await savings.mind(s).catch((e) => console.warn(`pocketpenny: looking for savings: ${(e as Error).message}`));
    const now = Date.now(), lately = (carried.get(s.id) ?? []).filter((t) => now - t < DAY);
    if (s.me.door && s.wallet && (lately.length < CARRIES || now - lately.at(-1)! > DAY / 24)) {
      const { cents, own } = await house.carryIn(s.wallet);
      if (cents) carried.set(s.id, [...lately, now]);
      // no price is no reason not to look for dollars
      if (!swapping.has(s.id)) await price(s, own).catch((e) => console.warn(`pocketpenny: asking for a price: ${(e as Error).message}`));
    }
    await look(s, every);
  }

  /** The network's own coin at somebody's door, and what it was worth when we last asked. Only dollars can be spent here, so it waits for them to swap it. */
  const lying = new Map<string, { own: number; cents: Cents; at: number }>(), swapping = new Set<string>(), tooManySwaps = often(10, DAY / 24);
  /** what they just swapped: one of the two servers may still show it for a moment */
  const gone = new Map<string, { own: number; until: number }>();
  const toSwap = (s: Member) => { const l = lying.get(s.id); return l && l.cents >= LEAST_SWAP ? l : undefined; };
  async function price(s: Member, own: number) {
    const was = lying.get(s.id), now = Date.now();
    if (!own) { lying.delete(s.id); if (s.me.heardOf) { delete s.me.heardOf; accounts.touch(s); } return; }
    if (gone.get(s.id)?.own === own && now < gone.get(s.id)!.until) return;
    if (was?.own === own && now - was.at < PRICE_FOR) return;
    lying.set(s.id, { own, cents: await house.worth(own), at: now });
    if (!toSwap(s) || own <= (s.me.heardOf ?? 0)) return;
    s.me.heardOf = own;
    accounts.touch(s);
    accounts.news(s, { title: `${coins(own)} XLM came in`, body: "Swap it to dollars and it's yours to spend.", to: "/app#swap", letter: true });
  }
  /** They saw what they would get, and said yes. It lands at their door as dollars, and comes in from there like any other. */
  async function swap(s: Member, seen: Cents) {
    accounts.hear(s);
    const told = toSwap(s);
    if (!s.wallet || !told) throw new No("There's nothing left to swap.");
    if (swapping.has(s.id)) throw new Busy();
    if (tooManySwaps(s.id)) throw new No("That's a lot of swaps. Try again in an hour.");
    swapping.add(s.id);
    try {
      // the page may ask for more than we last told it, never for less: whoever only has a login could name any price
      const got = await house.swapAt(s.wallet, told.own, Math.max(seen, told.cents)).catch((e) => { console.warn(`pocketpenny: swapping: ${(e as Error).message}`); throw new No("It didn't swap. Your XLM is still there, so try again."); });
      if (got == null) {
        const l = lying.get(s.id)!;
        lying.set(s.id, { ...l, cents: await house.worth(l.own), at: Date.now() });
        throw new No("The price just moved. Look again.");
      }
      gone.set(s.id, { own: lying.get(s.id)!.own, until: Date.now() + 60_000 });
      lying.delete(s.id);
      accounts.touch(s);
    } finally { swapping.delete(s.id); }
    await fetch(s, 0).catch((e) => console.warn(`pocketpenny: looking for money: ${(e as Error).message}`));
  }
  /** Whether they want to hear when another way to add money is there. */
  function want(s: Member, way: Way, on: boolean) {
    accounts.hear(s);
    s.me.wants = WAYS.filter((w) => (w === way ? on : s.me.wants?.includes(w)));
    accounts.touch(s);
  }

  /** The address money comes in by. */
  async function add(s: Member): Promise<{ address: string }> {
    accounts.hear(s);
    await accounts.walletOf(s);
    if (!s.me.door) {
      if (!house.room().doors) throw new No("I can't make you an address just now. Try again in a while. Friends can still pay you.");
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
      accounts.sweep();
      asks.sweep();
      repeats.run();
      savings.run();
      fewLeft();
      void savings.fresh();
      const all = members(), s = all[turn++ % all.length];
      if (s) void (async () => {
        await fetch(s, 0);
        if (!seen.has(s.id)) return;
        await new Promise((r) => setTimeout(r, 4_000));
        await look(s, 0);
      })().catch((e) => console.warn(`pocketpenny: looking for money: ${(e as Error).message}`));
    }, every);
    t.unref();
    return () => clearInterval(t);
  }

  /** The username a friend was found by, while it is still theirs. Which others they have is theirs to tell. */
  const foundBy = (them: Member, h?: Handle) => (h && handlesOf(them).some((x) => sameHandle(x, h)) ? { handle: bare(h) } : {});
  const view = (s: Member, claim?: string, ask?: string) => ({
    ...accounts.view(s), ...(seats() ? {} : { full: true as const }), ...(s.me.first ? { seats: { left: seats(), missed: missed(), fill: house.fill() } } : {}), apps: names.apps(), doors: names.doors(), claim: names.claim(claim, handlesOf(s)),
    asks: asks.forThem(s), asking: asks.byThem(s), ...(ask ? { asked: asks.shown(ask, s) } : {}),
    savings: savings.view(s), repeats: repeats.view(s), ...(toSwap(s) ? { swap: { much: coins(toSwap(s)!.own), cents: toSwap(s)!.cents } } : {}),
    me: {
      name: s.me.name, coin: s.me.coin, ready: !!s.wallet, euros: s.account.euros, look: lookFor(s.me), handles: handlesOf(s).map(bare), logins: (s.me.logins ?? []).map(bare), keys: keysOf(s).map((k) => ({ id: k.credentialId, at: k.at ?? 0 })), ...(pinOf(s) ? { pin: pinOf(s) } : {}), ...(s.me.lost ? { lost: s.me.lost.until } : {}), practised: !!s.me.practised, wants: s.me.wants ?? [],
      posts: postsFrom(s)?.name, canPost: canPost(s)?.name, postsUpTo: postsUpTo(s), usual: usual(s.account), ...(postsFrom(s) && s.me.newPosts ? { newPosts: true as const } : {}), ...(s.me.unpaid && Date.now() - s.me.unpaid.at < 86_400_000 ? { unpaid: s.me.unpaid.why } : {}),
      people: s.me.friends.flatMap((f) => { const them = accounts.find(f.chat); return them ? [{ id: f.chat, name: f.name, look: lookFor(them.me), ...(f.given ? { given: f.given } : {}), ...foundBy(them, f.handle) }] : []; }),
    },
  });

  return {
    first, from, seats, fewLeft, guest, comeIn, signIn, signOut, byKey, letIn, heard, unlocked, mayPay, trusted, pinOf, tryPin, setPin, unlock, looks, keysOf, keyIn, addKey, lose, found, ask: () => questions.ask(), begin, invite, accept, call, remove, setName, setLook, setCoin, setLimit,
    pay, meetAsker, callBack, posts, postsMost, setUsual, sawWhy, sawPosts, practice, add, swap, want, out, look, fetch, rounds, view, names, asks, repeats, savings,
  };
}
export type Members = ReturnType<typeof createMembers>;
export type MemberView = ReturnType<Members["view"]>;
export type Guest = { guest: ReturnType<Members["guest"]> & { telegram?: string; email?: { google: boolean; code: boolean } } };
export type { From, Look };
