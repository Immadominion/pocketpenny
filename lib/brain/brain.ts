/* What is done with a text. Pure: state in, state and replies out.
   Every rule about money lives here, in plain code.

   Four promises hold whatever is typed:
   - only one payment is ever waiting, and any change to it makes a new one;
   - it goes out only on a whole yes, or a button that carries its id;
   - the same payment cannot go twice while the first may still land;
   - what is set aside for somebody can be neither spent nor crowded out of the day's limit. */

import { inWords, type Handle } from "../handles.ts";
import { are, both, toEurCents, usd, eur, type Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { read, type Amount, type Reading } from "./read.ts";
import { whoPaid, type Received } from "./receive.ts";
import { ago, ask, example, list, much, settled, stillWaiting, total } from "./say.ts";
import type { Account, Draft, Held, Leg, Open, Outcome, Sent } from "./types.ts";
import { mightBe } from "./words.ts";

export * from "./types.ts";

type Want = { person: Person; cents?: Cents; note?: string } & Pick<Leg, "ask" | "every">;
const REPEAT_WINDOW = 10 * 60_000;

/** `early`: typed before the read-back was on their screen, so it cannot be a yes to it. */
export function handleText(account: Account, people: Person[], text: string, now = Date.now(), early = false): Outcome {
  let r = read(text, people);
  // "make it 15" about $20 is $15
  const same = account.open ? !!account.open.dollars && !(r.verb && r.groups.some((g) => g.who.length && g.amount)) : !!account.draft?.dollars && !startsFresh(r, account.draft);
  if (same) r = read(text, people, true);
  const o = answer(account, people, text, r, now, early), { draft, open } = o.account;
  if (!r.dollars && !same) return o;
  return { ...o, account: { ...o.account, draft: draft && draft !== account.draft ? { ...draft, dollars: true } : draft, open: open && open !== account.open ? { ...open, dollars: true } : open } };
}
function answer(account: Account, people: Person[], text: string, r: Reading, now: number, early: boolean): Outcome {
  const { draft, open } = account;

  if (r.forwarded) return handleOther(account, FORWARDED);
  if (r.answer === "yes" && early && draft) return say(account, stillWaiting(draft));
  if (r.answer === "yes") return onYes(account, now, /^\W*(?:send|pay)\W*$/i.test(text));
  if (r.answer === "no") return onNo(account, now);
  if (r.answer === "hold") return draft ? say(account, `No rush. ${stillWaiting(draft)}`) : say(account, "Okay.");
  if (r.asks) return onQuestion(account, r, people, now);

  // an address or a username was typed for that one, so words cannot turn it into something else
  const change = draft && !draft.legs[0].out && !draft.legs[0].to && !startsFresh(r, draft) ? changeDraft(account, draft, r, now) : null;
  if (change) return change;
  const filled = open && answerOpen(account, open, r, people, now);
  if (filled) return filled;
  return newPayment(account, r, people, now);
}

/** Whether these words let a payment go that is waiting. */
export const isYes = (text: string, people: Person[]) => read(text, people).answer === "yes";
export const FORWARDED = "I don't act on forwarded texts. Tell me yourself.";
/** Something that is not a text of their own, like a forward or a picture. It never touches a payment. */
export const handleOther = (account: Account, line: string): Outcome => aside(account, line);

/** The buttons under a read-back. They approve or drop that read-back and nothing else. */
export function handleButton(account: Account, button: { does: "yes" | "no" | "face"; id: string }, now = Date.now()): Outcome {
  const { draft } = account;
  // a second tap on a payment that is already going changes nothing
  if (account.sent.some((s) => s.id.startsWith(`${button.id}.`) || s.held?.id === asideId(button.id)) || account.held.some((h) => h.id === asideId(button.id))) return say(account);
  if (!draft || draft.id !== button.id) return aside(account, "That one's old, so I left it.");
  if (button.does === "no") return onNo(account, now);
  if (button.does === "yes") return onYes(account, now);
  return draft.needs === "face" ? release(account, draft, now, true) : onYes(account, now);
}

/** The daily limit rolls: what went out on a plain yes counts for a day. A little longer than the network counts it, so nothing is promised that it refuses.
    What is set aside counts for as long as it is, so there is always room for it to go. */
const A_DAY = 24 * 3_600_000 + 15 * 60_000;
export const today = (account: Account, now = Date.now()): Account => ({
  ...account, sentToday: total(account.held) + total(account.sent.filter((s) => !s.face && s.status !== "failed" && now - s.at < A_DAY)),
});

/** What came of a payment once the network answered. */
export function settle(account: Account, results: { id: string; status: Sent["status"]; eurCents?: Cents; receipt?: string }[], now = Date.now()): Account {
  let { balance, sentToday, euros, held } = account;
  const sent = account.sent.map((s) => {
    const r = results.find((x) => x.id === s.id);
    if (!r || s.status === "landed" || s.status === "failed") return s;
    // whoever it was set aside for still gets it, so it goes back to where it was and to nobody's balance
    if (r.status === "failed" && s.held) held = [...held, again(s.held, s.into!.chat, now)];
    else if (r.status === "failed") {
      if (s.coin) euros += s.eurCents!;
      balance += s.cents;
      if (!s.face) sentToday -= s.cents;
    }
    return { ...s, status: r.status, eurCents: r.eurCents ?? s.eurCents, receipt: r.receipt ?? s.receipt };
  });
  return { ...account, balance, euros, sentToday, sent, held };
}
export { settled };

/** Reads a payment back again after it could not go, so one yes tries it once more. */
export function readBack(account: Account, legs: Leg[], now = Date.now()): Outcome {
  if (account.draft || account.open) return say(account);
  return review(account, legs, now);
}

/** A payment with nothing missing, because its parts were filled in and not typed as words. It takes the place of whatever was waiting.
    `why` is what stops it, for its owner to read. */
export function fillIn(account: Account, leg: Pick<Leg, "person" | "cents" | "note" | "ask" | "every">, now = Date.now()): Outcome | { why: string } {
  if (leg.every && !account.dailyLimit) return { why: "You approve every payment yourself, so none can go by itself. You can change that on your own page." };
  if (leg.every && leg.person.currency === "EUR") return { why: `${leg.person.name} gets euros, and you approve each of those yourself. So it can't go by itself.` };
  if (leg.every && leg.cents > account.dailyLimit) return { why: `To go by itself, it has to fit in your ${usd(account.dailyLimit)} a day.` };
  const cleared = { ...account, draft: null, open: null }, no = stops(cleared, [leg], now);
  return no ? { why: no.why } : review(cleared, [leg], now);
}

const say = (account: Account, ...lines: string[]): Outcome => ({ account, say: lines });
/** Answers something else, then says what is still waiting so the buttons sit under the right words. */
const aside = (account: Account, line: string): Outcome =>
  say(account, line, ...(account.draft ? [stillWaiting(account.draft)] : []));

// ---------- between two people who both have an account here ----------

/** A payment that was read back and approved in a group. Whatever is waiting in this chat goes on waiting.
    `why` is for the owner's eyes only, because it says what they have. */
export function sendApart(account: Account, leg: Leg, id: string, into: NonNullable<Sent["into"]>, now = Date.now()): { account: Account; pay: Sent } | { why: string } {
  const why = tooMuch(account, leg.cents) ?? tooOften(account, [leg], now);
  if (why) return { why };
  const pay: Sent = { ...leg, id, at: now, status: "going", face: false, into };
  return { pay, account: { ...account, sent: [...account.sent, pay], balance: account.balance - leg.cents, sentToday: account.sentToday + leg.cents } };
}

/** Their own money, to an address they typed. It is read back like any payment, and only a face lets it go. */
export function takeOut(account: Account, leg: Leg & { out: string }): Outcome {
  const cleared = { ...account, draft: null, open: null }, stopped = check(cleared, [leg]);
  if (stopped) return stopped;
  const seq = account.seq + 1, draft: Draft = { id: String(seq), legs: [leg], needs: "face" };
  return { account: { ...cleared, draft, seq }, say: [ask(draft, account)] };
}

/** Money from somebody else. The same payment counts once, however often it is reported. */
export function receive(account: Account, r: Received & { id: string }): Account {
  if (account.got.some((g) => g.id === r.id)) return account;
  const paid = r.eurCents != null ? { euros: account.euros + r.eurCents } : { balance: account.balance + r.cents };
  return { ...account, ...paid, got: [...account.got, r].slice(-200) };
}

// ---------- tips ----------

/** What "tip" sends without an amount: what they picked, or else the small amount they send the most. That is never more than a dollar. */
export const FIRST_USUAL = 10, MOST_USUAL = 500;
export function usual(a: Account): Cents {
  if (a.usual) return a.usual;
  const times = new Map<Cents, number>();
  for (const p of [...a.sent.filter((s) => s.status !== "failed" && !s.out && !s.coin && !s.held && !s.every), ...a.held].filter((s) => s.cents <= 100).slice(-30)) times.set(p.cents, (times.get(p.cents) ?? 0) + 1);
  const [most, n] = [...times].reduce((x, y) => (y[1] >= x[1] ? y : x), [0, 0]);
  return n >= 3 ? most : FIRST_USUAL;
}

// ---------- savings ----------

/** Put by, or back with less than nothing. Nothing leaves their account. `why` is what stops it. */
export function putBy(account: Account, cents: Cents): { account: Account } | { why: string } {
  if (cents > account.balance) return { why: `You have ${both(account.balance)} to put in.` };
  if (-cents > account.jar) return { why: `You have ${both(account.jar)} in savings.` };
  return { account: { ...account, balance: account.balance - cents, jar: account.jar + cents } };
}
const putAway = (a: Account) => a.jar + (a.earning ?? 0);
/** What is put by after a payment. Not after pennies: that would put by more than was sent. */
export const change = (a: Account, p: Sent): Cents => {
  const up = a.roundUp && !p.out && !p.coin && !p.held && p.cents > 100 ? (100 - (p.cents % 100)) % 100 : 0;
  return up <= a.balance ? up : 0;
};

// ---------- set aside for somebody who is not here yet ----------

/** how long they have to claim it, and how much of this one person can have waiting at once */
export const HELD_DAYS = 7, MOST_HELD = 10;
const WEEK = HELD_DAYS * 86_400_000;
/** The one a read-back turned into. */
const asideId = (draftId: string) => `h${draftId}`;

/** Why this cannot be set aside. All of it has to fit in what a plain yes may still send today, because nobody's face will be there when it goes. */
function cannotWait(account: Account, leg: Leg, now: number): string | undefined {
  if (account.held.length >= MOST_HELD) return "You have ten payments waiting for people already. Call one back first.";
  return tooOften(account, [leg], now) ?? (over(account, leg.cents) && leg.cents <= account.balance
    ? `They aren't here yet, so it has to fit in your ${usd(account.dailyLimit)} a day. ${roomLeft(account)}` : tooMuch(account, leg.cents));
}
const roomLeft = (a: Account) => {
  const room = a.dailyLimit - a.sentToday;
  return room > 0 ? `You can send ${both(room)} more.` : a.held.length ? `${both(total(a.held))} of it ${are(total(a.held))} set aside already.` : "Try me tomorrow.";
};

/** Reads back a payment to a username nobody here has. */
export function forSomebody(account: Account, { to, code, cents, note }: { to: Handle; code: string; cents: Cents; note?: string }, now = Date.now()): Outcome | { why: string } {
  const cleared = { ...account, draft: null, open: null };
  const leg: Leg = { person: { id: `to ${to.app} ${to.name}`, name: inWords(to), currency: "USD" }, cents, note, to, code };
  const why = cannotWait(cleared, leg, now);
  if (why) return { why };
  const seq = account.seq + 1, draft: Draft = { id: String(seq), legs: [leg], needs: "yes" };
  return { account: { ...cleared, draft, seq }, say: [ask(draft, account)] };
}

/** Nothing moves: it only stops being theirs to spend. Whatever is waiting in the chat goes on waiting. `why` is for the owner's eyes only. */
export function holdFor(account: Account, { id, to, uid, code, cents, note }: Pick<Held, "id" | "to" | "uid" | "code" | "cents" | "note">, now = Date.now()): { account: Account; held: Held } | { why: string } {
  const why = cannotWait(account, { person: { id: `to ${to.app} ${to.name}`, name: inWords(to), currency: "USD" }, cents, note, to, code }, now);
  if (why) return { why };
  const held: Held = { id, to, ...(uid ? { uid } : {}), cents, note, at: now, until: now + WEEK, code };
  return { held, account: { ...account, held: [...account.held, held], balance: account.balance - cents, sentToday: account.sentToday + cents } };
}
/** On a yes. */
function setAside(account: Account, draft: Draft, now: number): Outcome {
  const [{ to, code, cents, note, person }] = draft.legs, cleared = { ...account, draft: null, open: null };
  const o = holdFor(cleared, { id: asideId(draft.id), to: to!, code: code!, cents, note }, now);
  return "why" in o ? say(cleared, o.why) : { ...o, say: [`${both(cents)} ${are(cents)} set aside for ${person.name}. You can call it back until they claim it.`] };
}

/** Somebody claimed it, so now it is a payment like any other. Its name comes from the one it was set aside under, and from which try this is:
    the network takes each name once. Null when it is not there anymore, because it can only ever leave here once. */
export function letGo(account: Account, id: string, person: Person, into: NonNullable<Sent["into"]>, now = Date.now()): { account: Account; pay: Sent } | null {
  const held = account.held.find((h) => h.id === id);
  if (!held) return null;
  const pay: Sent = { person, cents: held.cents, note: held.note, id: `${id}.${held.claimed?.tries ?? 0}`, at: now, status: "going", face: false, into, held };
  // earlier tries of the same one are of no more use to anybody
  const sent = account.sent.filter((s) => s.status !== "failed" || s.held?.id !== id);
  return { pay, account: { ...account, held: account.held.filter((h) => h !== held), sent: [...sent, pay] } };
}
/** That did not get through. They claimed it in time, so it stays theirs for another week, counted once. Each try waits longer than the one before. */
const again = (h: Held, chat: string, now: number): Held => {
  const tries = (h.claimed?.tries ?? 0) + 1;
  return { ...h, until: h.claimed ? h.until : Math.max(h.until, now + WEEK), claimed: { chat, tries, next: now + Math.min(15_000 * 2 ** (tries - 1), 600_000) } };
};

/** Called back, or nobody came for it. Null when it is not there anymore. */
export function takeBack(account: Account, id: string): { account: Account; held: Held } | null {
  const held = account.held.find((h) => h.id === id);
  return held ? { held, account: { ...account, held: account.held.filter((h) => h !== held), balance: account.balance + held.cents, sentToday: account.sentToday - held.cents } } : null;
}

// ---------- yes and no ----------

/** `bare` is a lone "send", which means yes only when something is waiting. */
function onYes(account: Account, now: number, bare = false): Outcome {
  const { draft, open } = account;
  if (draft) return draft.needs === "face" ? say(account, stillWaiting(draft)) : release(account, draft, now, false);
  if (open?.guess) return review({ ...account, open: null }, [{ person: open.guess, cents: open.cents, note: open.note }], now);
  if (open) return say(account, question(open));
  const last = account.sent.at(-1), aside = justAside(account, now);
  if (aside) return say(account, `It's set aside for ${inWords(aside.to)} already.`);
  if (last && isMoving(last)) return say(account, "It's on its way.");
  if (last?.status === "landed" && now - last.at < REPEAT_WINDOW) return say(account, `Already sent. ${last.person.name} has it.`);
  return say(account, bare ? "Who, and how much?" : "Yes to what? Tell me who and how much.");
}

function onNo(account: Account, now: number): Outcome {
  if (account.draft) return { account: { ...account, draft: null }, say: ["Okay, not sent."] };
  if (account.open) return { account: { ...account, open: null }, say: ["Okay."] };
  const last = account.sent.at(-1), aside = justAside(account, now);
  if (aside) return say(account, canCallBack(aside));
  if (last && isMoving(last)) return say(account, "Too late to stop it. It's on its way.");
  if (last?.status === "landed" && now - last.at < REPEAT_WINDOW) return say(account, `${last.person.name} already has it. I can't pull it back.`);
  return say(account, "Nothing is waiting to go out.");
}

/** The only way money leaves. Everything is checked again, because time has passed since the read-back. */
function release(account: Account, draft: Draft, now: number, face: boolean): Outcome {
  if (draft.legs[0].to) return setAside(account, draft, now);
  const again = check({ ...account, draft: null }, draft.legs, now);
  if (again) return again;
  if (!face && takesFace(account, draft.legs)) return review({ ...account, draft: null }, draft.legs, now);
  const pay: Sent[] = draft.legs.map((leg, i) => ({ ...leg, id: `${draft.id}.${i}`, at: now, status: "going", face }));
  const cents = total(pay);
  return {
    account: {
      ...account, draft: null, open: null, sent: [...account.sent, ...pay],
      balance: account.balance - cents,
      ...(pay[0].coin ? { euros: account.euros - pay[0].eurCents! } : {}),
      sentToday: account.sentToday + (face ? 0 : cents),
    },
    say: [],
    pay,
  };
}

// ---------- a payment, from first words to read-back ----------

function newPayment(account: Account, r: Reading, people: Person[], now: number): Outcome {
  const groups = r.groups.filter((g) => g.who.length || g.amount);
  const cleared = { ...account, draft: null, open: null };
  // a lone odd word is a name only if it is close to one
  if (r.stranger && (r.verb || groups.length || (!account.draft && mightBe(r.stranger.toLowerCase(), people)))) return unknownPerson(cleared, r, people);
  if (!groups.length) {
    if (r.tip) return needs(cleared, { missing: "who", legs: [], cents: usual(account) });
    if (r.verb && !account.draft && !account.open) return say(cleared, "Who, and how much?");
    if (account.open) return say(account, question(account.open));
    return account.draft ? say(account, `I didn't get that. ${stillWaiting(account.draft)}`) : say(account, example(people));
  }
  const who = groups.flatMap((g) => g.who);
  if (!who.length) {
    const cents = dollars(account, groups[0].amount);
    return needs(cleared, { missing: "who", legs: [], cents, note: groups[0].note });
  }
  return fromGroups(cleared, r, now);
}

function fromGroups(account: Account, r: Reading, now: number): Outcome {
  const groups = r.groups.filter((g) => g.who.length);
  const [first] = groups;
  const shared = groups.length === 1 && first.who.length > 1 && first.amount;
  if (shared && !r.share) {
    const cents = dollars(account, first.amount);
    return needs(account, { missing: "split", legs: first.who.map((person) => ({ person, note: first.note })), cents, note: first.note });
  }
  const wants = groups.flatMap((g): Want[] => {
    const cents = dollars(account, g.amount, g.who);
    const parts = cents && r.share === "total" && g.who.length > 1 ? portions(cents, g.who.length) : g.who.map(() => cents);
    return g.who.map((person, i) => ({ person, cents: parts[i], note: g.note }));
  });
  if (!r.tip || r.unclear || groups.some((g) => g.amount)) return review(account, wants, now, r.later, whyNoAmount(r));
  const o = review(account, wants.map((w) => ({ ...w, cents: usual(account) })), now, r.later);
  return o.account.draft ? { ...o, say: [`Your usual. ${o.say[0]}`] } : o;
}

/** Why a number was there and still cannot be used. */
function whyNoAmount(r: Reading): string {
  if (r.groups.some((g) => g.amount && g.amount.currency !== "USD")) return "I send pennies, or dollars.";
  return r.unclear ? "I couldn't read that amount." : "";
}

/** Asks for whatever is missing, or reads the payment back and waits. */
function review(account: Account, wants: Want[], now: number, later = false, why = ""): Outcome {
  const cleared = { ...account, draft: null, open: null };
  if (!wants.length) return say(cleared, "Okay, not sent.");
  if (wants.some((w) => !w.cents)) return needs(cleared, { missing: "amount", legs: wants }, why);

  const legs: Leg[] = wants.map(({ person, cents, note, ask, every }) => ({
    person, cents: cents!, note, ...(ask ? { ask } : {}), ...(every ? { every } : {}),
    ...(person.currency === "EUR" ? { eurCents: toEurCents(cents!, account.rateMicros) } : {}),
  }));
  const stopped = check(cleared, legs, now);
  if (stopped) return stopped;

  const seq = account.seq + 1;
  const draft: Draft = { id: String(seq), legs, needs: takesFace(account, legs) ? "face" : "yes" };
  const next = { ...cleared, draft, seq };
  const before = lately(account, legs, now);
  const lead = later ? "I can only send right now, not later. " : before ? `You sent ${before.person.name} ${both(before.cents)} ${ago(before.at, now)}. Again? ` : "";
  return { account: next, say: [lead + ask(draft, next)] };
}

/** Why a payment cannot go out at all. With `amount`, another one might. */
function stops(account: Account, legs: Leg[], now: number): { why: string; amount?: true } | undefined {
  const given = legs.find((l) => l.person.given);
  if (given) return { why: `${given.person.name} picked that name themselves. Tap them in the app and say what you call them first.` };
  const often = tooOften(account, legs, now);
  if (often) return { why: often };
  if (legs[0].out) {
    const [{ coin, cents, eurCents }] = legs;
    return (coin ? eurCents! > account.euros : cents > account.balance) ? { why: `You have ${coin ? eur(account.euros) : both(account.balance)}.` } : undefined;
  }
  const cents = total(legs), crumbs = account.rateMicros ? legs.find((l) => l.eurCents === 0) : undefined;
  if (crumbs) return { why: `${both(crumbs.cents)} ${are(crumbs.cents)} less than one euro cent. ${crumbs.person.name} gets euros.`, amount: true };
  const moving = legs.map((l) => account.sent.find((s) => isMoving(s) && s.person.id === l.person.id && s.cents === l.cents)).find(Boolean);
  if (moving) return { why: `${both(moving.cents)} to ${moving.person.name} ${are(moving.cents)} still on the way. I won't send it twice.` };
  if (cents > account.balance) return { why: tooMuch(account, cents)!, amount: true };
  if (account.most && legs.some((l) => l.cents > account.most!)) return { why: `I can send up to ${usd(account.most)} at a time.`, amount: true };
}
/** The same, as an answer in the chat. When it is about the amount of one payment, they are asked for another. */
function check(account: Account, legs: Leg[], now = Date.now()): Outcome | null {
  const no = stops(account, legs, now);
  if (!no) return null;
  return no.amount && legs.length === 1 ? needs(account, { missing: "amount", legs: [{ person: legs[0].person, note: legs[0].note }] }, no.why) : say(account, no.why);
}

/** We pay a fee for every payment, so somebody sending cents all day would use up what everybody needs. */
function tooOften(account: Account, legs: Leg[], now: number): string | undefined {
  if (account.aDay && [...account.sent.filter((s) => !s.held || s.status !== "failed"), ...account.held].filter((s) => now - s.at < 86_400_000).length + legs.length > account.aDay) return `I can send ${account.aDay} payments a day. Try me tomorrow.`;
}

/** Why this much cannot go on a plain yes. */
export function tooMuch(account: Account, cents: Cents): string | undefined {
  if (cents > account.balance) {
    // the euros are theirs, so not a word that sounds as if they were gone
    if (account.euros) return `You have ${both(account.balance)} and ${eur(account.euros)}. I can only send friends pennies.`;
    return !account.balance ? "You have no pennies yet. Add money in the app first." : `You have ${both(account.balance)}.`;
  }
  if (account.most && cents > account.most) return `I can send up to ${usd(account.most)} at a time.`;
  if (!over(account, cents)) return undefined;
  const room = account.dailyLimit - account.sentToday;
  if (room <= 0 && account.held.length) return `That's your ${usd(account.dailyLimit)} for today, with the ${usd(total(account.held))} you set aside.`;
  if (room <= 0) return `That's your ${usd(account.dailyLimit)} for today. Try me tomorrow.`;
  return `That's over your ${usd(account.dailyLimit)} a day. You can send ${both(room)}${account.sentToday ? " more" : ""} today.`;
}

const over = (a: Account, cents: Cents) => a.sentToday + cents > a.dailyLimit;
/** Our own key may send dollars, up to a limit a day. Anything else is for its owner to approve. */
const takesFace = (a: Account, legs: Leg[]) => over(a, total(legs)) || legs.some((l) => l.eurCents != null);
const isMoving = (s: Sent) => s.status === "going" || s.status === "unsure";
/** What they just sent to somebody who is not here, if that was the last thing they sent. */
const justAside = (a: Account, now: number) => { const h = a.held.at(-1); return h && now - h.at < REPEAT_WINDOW && h.at >= (a.sent.at(-1)?.at ?? 0) ? h : undefined; };
const canCallBack = (h: Held) => `${inWords(h.to)} hasn't claimed the ${both(h.cents)} yet. You can call it back in the app.`;
const lately = (a: Account, legs: Leg[], now: number) =>
  a.sent.findLast((s) => s.status === "landed" && now - s.at < REPEAT_WINDOW && legs.some((l) => l.person.id === s.person.id && l.cents === s.cents));

/** $10 between three is 3.34, 3.33 and 3.33, and always adds up to $10 */
const portions = (cents: Cents, n: number) => Array.from({ length: n }, (_, i) => Math.floor(cents / n) + (i < cents % n ? 1 : 0));

/** What it costs in dollars. "20 euros" to someone paid in euros is worked out backwards. */
function dollars(account: Account, amount?: Amount, who: Person[] = []): Cents | undefined {
  if (!amount) return undefined;
  if (amount.currency === "USD") return amount.cents;
  if (amount.currency === "EUR" && who.length && who.every((p) => p.currency === "EUR"))
    return Math.ceil((amount.cents * 1_000_000) / account.rateMicros);
  return undefined;
}

// ---------- one missing thing at a time ----------

function needs(account: Account, open: Open, lead = ""): Outcome {
  return { account: { ...account, draft: null, open }, say: [`${lead} ${question(open)}`.trim()] };
}

function question(o: Open): string {
  if (o.missing === "which") return `Did you mean ${o.guess!.name}?`;
  if (o.missing === "who") return o.cents ? `Who gets the ${both(o.cents)}?` : "Who is it for?";
  if (o.missing === "split") return o.cents ? `${both(o.cents)} each, or ${both(o.cents)} between them?` : `How much each for ${list(o.legs.map((l) => l.person.name))}?`;
  const without = o.legs.filter((l) => !l.cents).map((l) => l.person.name);
  return without.length === 1 ? `How much for ${without[0]}?` : `How much each for ${list(without)}?`;
}

/** Takes the next text as the answer. Returns null when it is about something else. */
function answerOpen(account: Account, open: Open, r: Reading, people: Person[], now: number): Outcome | null {
  const clear = { ...account, open: null };
  const who = r.groups.flatMap((g) => g.who);
  const group = r.groups.find((g) => g.amount);
  const note = r.groups.find((g) => g.note)?.note;

  if (open.missing === "split" && r.share && !group && !who.length) {
    const parts = r.share === "each" ? open.legs.map(() => open.cents!) : portions(open.cents!, open.legs.length);
    return review(clear, open.legs.map((l, i) => ({ ...l, cents: parts[i] })), now);
  }
  if ((open.missing === "who" || open.missing === "which") && who.length && !group) {
    const wants = who.map((person) => ({ person, cents: open.cents, note: note ?? open.note }));
    if (who.length > 1 && open.cents && !r.share) return needs(clear, { missing: "split", legs: wants.map((w) => ({ ...w, cents: undefined })), cents: open.cents, note: open.note });
    const parts = r.share === "total" && open.cents ? portions(open.cents, who.length) : null;
    return review(clear, wants.map((w, i) => ({ ...w, cents: parts?.[i] ?? w.cents })), now);
  }
  if ((open.missing === "who" || open.missing === "which") && r.stranger && !group) return unknownPerson({ ...clear, open }, r, people, open);
  if (open.missing === "amount" || open.missing === "split") {
    if (group && !who.length) {
      const blank = open.legs.filter((l) => !l.cents);
      const cents = dollars(account, group.amount, blank.map((l) => l.person));
      if (!cents) return say(account, `I send pennies, or dollars. ${question(open)}`);
      const parts = r.share === "total" ? portions(cents, blank.length) : blank.map(() => cents);
      return review(clear, open.legs.map((l) => ({ ...l, cents: l.cents ?? parts[blank.indexOf(l)], note: note ?? l.note })), now);
    }
    if (r.unclear) return say(account, `${whyNoAmount(r)} ${question(open)}`);
    // "maya 10, sam 5" when both were asked for
    if (group && who.length && !r.verb && who.every((p) => open.legs.some((l) => l.person.id === p.id))) {
      const given = new Map(r.groups.flatMap((g) => g.who.map((p) => [p.id, dollars(account, g.amount, [p])] as const)));
      return review(clear, open.legs.map((l) => ({ ...l, cents: given.get(l.person.id) ?? l.cents })), now);
    }
  }
  return null;
}

function unknownPerson(account: Account, r: Reading, people: Person[], open?: Open): Outcome {
  const name = r.stranger!.charAt(0).toUpperCase() + r.stranger!.slice(1);
  const guess = mightBe(r.stranger!.toLowerCase(), people);
  const others = r.groups.flatMap((g) => g.who);
  const group = r.groups.find((g) => g.amount);
  const cents = open?.cents ?? dollars(account, group?.amount);
  const note = open?.note ?? r.groups.find((g) => g.note)?.note;
  if (guess && !others.length) return needs(account, { missing: "which", legs: [], cents, note, guess }, `I don't know ${name}.`);
  if (others.length) return say({ ...account, draft: null, open: null }, `I don't know ${name} yet. Nothing sent.`);
  return say(account, `I don't know ${name} yet. Add them in the app and I will.`);
}

// ---------- changing what is waiting ----------

/** "send sam 5" while something else waits is a new payment. "make it 5" is a change. */
function startsFresh(r: Reading, draft: Draft): boolean {
  const who = r.groups.flatMap((g) => g.who);
  if (r.stranger || r.tip) return true;
  if (r.adds || r.drops.length || r.keeps) return false;
  return r.verb && who.length > 0 && (r.groups.some((g) => g.amount) || !who.every((p) => draft.legs.some((l) => l.person.id === p.id)) ) && !(r.groups.every((g) => !g.amount) && draft.legs.length === 1);
}

function changeDraft(account: Account, draft: Draft, r: Reading, now: number): Outcome | null {
  const who = r.groups.flatMap((g) => g.who);
  const amounts = r.groups.filter((g) => g.amount);
  const note = r.groups.find((g) => g.note)?.note;
  const redo = (wants: Want[]) => review({ ...account, draft: null }, wants, now, r.later, whyNoAmount(r));
  const has = (p: Person) => draft.legs.some((l) => l.person.id === p.id);
  if (r.unclear) return needs(account, { missing: "amount", legs: draft.legs.map((l) => ({ person: l.person, note: note ?? l.note })) }, whyNoAmount(r));

  let legs: Want[] = draft.legs.map((l) => ({ person: l.person, cents: l.cents, note: note ?? l.note }));

  // "not maya, sam" and "drop sam"
  if (r.drops.length && legs.some((l) => r.drops.some((p) => p.id === l.person.id))) {
    const gone = legs.filter((l) => r.drops.some((p) => p.id === l.person.id));
    legs = legs.filter((l) => !gone.includes(l));
    const instead = who.filter((p) => !has(p));
    if (instead.length) legs.push(...instead.map((person) => ({ person, cents: gone[0].cents, note: gone[0].note })));
    return redo(applyAmounts(account, legs, r, amounts, []) ?? legs);
  }
  if (r.keeps && who.length) return redo(applyAmounts(account, legs.filter((l) => who.includes(l.person)), r, amounts, who) ?? legs.filter((l) => who.includes(l.person)));

  if (r.scale) {
    const by = dollars(account, amounts[0]?.amount);
    const scaled = (c: Cents) => (r.scale === "double" ? c * 2 : r.scale === "half" ? Math.floor(c / 2) : by ? c + (r.scale === "more" ? by : -by) : c);
    return redo(legs.map((l) => ({ ...l, cents: Math.max(0, scaled(l.cents!)) || undefined })));
  }

  if (who.length) {
    const fresh = who.filter((p) => !has(p));
    if (!fresh.length) return redo(applyAmounts(account, legs, r, amounts, who) ?? legs);
    if (r.adds) {
      const more = r.groups.flatMap((g) => g.who.filter((p) => !has(p)).map((person): Want => ({ person, cents: dollars(account, g.amount, [person]), note: g.note })));
      return redo([...draft.legs, ...more]);
    }
    // "no i meant sam", "send it to sam"
    if (!amounts.length || draft.legs.length === 1) {
      if (draft.legs.length > 1 || fresh.length > 1) return null;
      return redo([{ person: fresh[0], cents: dollars(account, amounts[0]?.amount, fresh) ?? legs[0].cents, note: amounts.length ? note : legs[0].note }]);
    }
    return null;
  }
  if (amounts.length) return redo(applyAmounts(account, legs, r, amounts, []) ?? legs);
  if (note) return redo(legs);
  return null;
}

/** Puts new amounts on the people they were said about, or on everyone. */
function applyAmounts(account: Account, legs: Want[], r: Reading, amounts: Reading["groups"], who: Person[]): Want[] | null {
  if (!amounts.length) return null;
  if (who.length)
    return legs.map((l) => {
      const g = amounts.find((x) => x.who.some((p) => p.id === l.person.id));
      return g ? { ...l, cents: dollars(account, g.amount, [l.person]) } : l;
    });
  const cents = dollars(account, amounts[0].amount, legs.map((l) => l.person));
  const parts = cents && r.share === "total" ? portions(cents, legs.length) : legs.map(() => cents);
  return legs.map((l, i) => ({ ...l, cents: parts[i] }));
}

// ---------- questions ----------

function onQuestion(account: Account, r: Reading, people: Person[], now: number): Outcome {
  const { draft, sent } = account;
  const about = r.groups.flatMap((g) => g.who)[0];
  const moving = sent.filter(isMoving);
  const last = sent.findLast((s) => !about || s.person.id === about.id);
  const going = moving.length ? ` Still on the way to ${list([...new Set(moving.map((s) => s.person.name))])}: ${much(moving)}.` : "";
  const room = Math.max(0, account.dailyLimit - account.sentToday), waits = total(account.held);

  switch (r.asks) {
    case "balance":
      return aside(account, `You have ${both(account.balance)}${account.euros ? ` and ${eur(account.euros)}` : ""}.${putAway(account) ? ` ${both(putAway(account))} ${are(putAway(account))} in savings.` : ""}${waits ? ` Another ${both(waits)} ${are(waits)} set aside for people who aren't here yet.` : ""}${going}`);
    case "limit":
      return aside(account, room ? `${both(room)} more today on just a yes. Above that, Face ID.` : `You've used your ${usd(account.dailyLimit)} for today. Face ID sends more.`);
    case "landed": {
      if (draft && (!about || draft.legs.some((l) => l.person.id === about.id)) && !(last && isMoving(last))) return say(account, `Not yet. It needs your ${draft.needs === "face" ? "Face ID" : "yes"}. ${stillWaiting(draft)}`);
      if (!last) return aside(account, about ? `I haven't sent ${about.name} anything yet.` : "Nothing has gone out yet.");
      return aside(account, whereIs(last, now));
    }
    case "history": {
      const landed = sent.filter((s) => s.status === "landed" && (!about || s.person.id === about.id));
      if (!landed.length) return aside(account, moving.length ? `Nobody yet.${going}` : about ? `You haven't paid ${about.name} yet.` : "You haven't paid anyone yet.");
      const lines = landed.slice(-4).reverse().map((s) => `${much([s])} to ${s.person.name}${s.note ? ` for ${s.note}` : ""}`);
      return aside(account, `${list(lines)}${landed.length > 4 ? ", and more before that" : ""}.${going}`);
    }
    case "waiting":
      if (draft) return say(account, stillWaiting(draft));
      return say(account, account.open ? question(account.open) : last ? whereIs(last, now) : "Nothing is waiting.");
    case "rate": {
      const cents = dollars(account, r.groups.find((g) => g.amount)?.amount) ?? (draft ? total(draft.legs) : 2_000);
      return aside(account, `${eur(toEurCents(cents, account.rateMicros))} right now, for ${both(cents)}.`);
    }
    case "undo":
      if (draft) return say(account, `Nothing has gone yet. ${stillWaiting(draft)}`);
      if (justAside(account, now)) return say(account, canCallBack(account.held.at(-1)!));
      return say(account, last && isMoving(last) ? "Too late to stop it. It's on its way." : last?.status === "landed" ? `${last.person.name} already has it. I can't pull it back.` : "Nothing has gone out.");
    case "received":
      return aside(account, account.got.length ? whoPaid(account.got, now) : "Nobody has paid you here yet.");
    case "request":
      return aside(account, "I do that in the app. Tap Ask, and pick who.");
    case "thanks":
      return aside(account, "Anytime.");
    case "hello":
      return aside(account, "Hi. Who are we paying?");
    default:
      return aside(account, example(people));
  }
}

function whereIs(s: Sent, now: number): string {
  const what = `${s.eurCents != null ? eur(s.eurCents) : both(s.cents)}${s.note ? ` for ${s.note}` : ""}`;
  if (s.status === "landed") return `Yes. ${s.person.name} got ${what} ${ago(s.at, now)}.`;
  if (s.status === "going") return `Not yet. It's on its way to ${s.person.name}.`;
  if (s.status === "unsure") return "I can't tell yet. The network is slow, and I'll say as soon as I know.";
  return `No. It didn't go through, and your ${much([s])} never left.`;
}
