/* Asking for money. A friend sees it on their own page and pays it or doesn't. Anybody else
   gets a link to it, and one link is always there: it asks for nothing, and just leads to
   whoever it belongs to.

   An ask moves nothing. Whoever pays one reads it back and approves it like any other payment. */

import { randomBytes } from "node:crypto";
import { cleanNote } from "../brain/read.ts";
import type { Sent } from "../brain/types.ts";
import type { Keep } from "../keep.ts";
import { both, pennies, usd, type Cents } from "../money.ts";
import { lookFor, type Accounts, type Member } from "./accounts.ts";
import { No } from "./no.ts";
import { often } from "./often.ts";

/** Without `to` it is a link. Without `cents` too, it is somebody's own link, and it stays. */
type Ask = { by: string; to?: string; cents?: Cents; note?: string; at: number; until?: number; /** who paid it, for a link that more than one person can pay */ paid: string[] };
export type Wanted = { person: string; cents: Cents };

const KIND = "ask", DAY = 86_400_000;
export const ASK_DAYS = 14;
const MOST_OPEN = 20, A_DAY = 40, MOST_AT_ONCE = 10;

export function createAsks(accounts: Accounts, keep: Keep) {
  const all = new Map(keep.all<Ask>(KIND));
  const tooMany = often(A_DAY, DAY);
  const put = (id: string, a: Ask) => { all.set(id, a); keep.put(KIND, id, a); };
  const drop = (id: string) => { all.delete(id); keep.drop(KIND, id); };
  const add = (a: Omit<Ask, "at" | "paid">) => { const id = randomBytes(12).toString("base64url"); put(id, { ...a, at: Date.now(), paid: [] }); return id; };

  /** What one of them calls the other. */
  const called = (s: Member, them: string) => s.me.friends.find((f) => f.chat === them);
  const alive = (a?: Ask): a is Ask => !!a && (!a.until || a.until > Date.now()) && !!accounts.find(a.by);
  const isLink = (a: Ask) => !a.to, isOwn = (a: Ask) => !a.to && !a.cents;
  /** They approved it already, and it is on its way. */
  const going = (s: Member, id: string) => s.account.sent.some((x) => x.ask === id && x.status !== "failed");

  function room(s: Member, more: number) {
    if ([...all.values()].filter((a) => a.by === s.id && !isOwn(a) && alive(a)).length + more > MOST_OPEN) throw new No("You're asking a lot of people already. Take one back first.");
    for (let i = 0; i < more; i++) if (tooMany(s.id)) throw new No("That's a lot of asking for one day. Try again tomorrow.");
  }

  /** Asks friends, each for their own part. */
  function askThem(s: Member, wanted: Wanted[], said?: string) {
    accounts.hear(s);
    const note = said && cleanNote(said), most = s.account.most ?? Infinity;
    if (!wanted.length || wanted.length > MOST_AT_ONCE) throw new No(`Pick up to ${MOST_AT_ONCE} people.`);
    const them = wanted.map(({ person, cents }) => {
      const name = called(s, person)?.name, to = name && accounts.find(person);
      if (!to) throw new No("I don't know them anymore.");
      // anybody can call themselves "Mum" and send somebody a penny. So it only comes under a name that they gave you themselves
      const you = called(to, s.id);
      if (!you || you.given) throw new No(`${name} hasn't given you a name here yet. Send them your link instead.`);
      if (cents > most) throw new No(`You can ask one person for up to ${usd(most)}.`);
      return { to, cents };
    });
    room(s, them.length);
    for (const { to, cents } of them) {
      add({ by: s.id, to: to.id, cents, note, until: Date.now() + ASK_DAYS * DAY });
      const from = called(to, s.id)!.name;
      // whoever uses a chat reads it there, and can answer there
      if (to.linked) accounts.say(to, `${from} asks for ${both(cents)}${note ? ` for ${note}` : ""}. Say "pay ${from} ${pennies(cents)}" and I'll read it back.`);
      accounts.touch(to);
      accounts.news(to, { title: `${from} asks for ${both(cents)}`, ...(note ? { body: `For ${note}` } : {}) });
    }
  }
  /** A link to pay this much. */
  function askAnyone(s: Member, cents: Cents, said?: string): string {
    accounts.hear(s);
    const most = s.account.most ?? Infinity;
    if (cents > most) throw new No(`You can ask for up to ${usd(most)} at a time.`);
    room(s, 1);
    return add({ by: s.id, cents, note: said && cleanNote(said), until: Date.now() + ASK_DAYS * DAY });
  }
  /** Somebody's own link. There is one, and it stays the same. */
  const own = (s: Member): string => [...all].find(([, a]) => a.by === s.id && isOwn(a))?.[0] ?? add({ by: s.id });

  /** Where a link leads. An ask that was meant for one friend opens for nobody else. */
  function look(code?: string): { id: string; by: Member; cents?: Cents; note?: string } | undefined {
    const a = code ? all.get(code) : undefined;
    return alive(a) && isLink(a) ? { id: code!, by: accounts.find(a.by)!, cents: a.cents, note: a.note } : undefined;
  }
  /** What a page may say about a link. The name is the one they gave themselves, or what this person calls them. */
  function shown(code?: string, s?: Member) {
    const a = look(code);
    if (!a) return code ? { spent: true as const } : undefined;
    const friend = s && called(s, a.by.id);
    return { id: a.id, from: friend?.name ?? a.by.me.name, look: lookFor(a.by.me), cents: a.cents, note: a.note, ...(friend ? { person: a.by.id } : {}), ...(s === a.by ? { mine: true as const } : {}), ...(s && a.cents && (all.get(a.id)!.paid.includes(s.id) || going(s, a.id)) ? { paid: true as const } : {}) };
  }

  /** Whether paying this person this much is what that ask was about. Less than was asked for leaves it open. */
  function fits(s: Member, person: string, cents: Cents, id?: string): string | undefined {
    const a = id ? all.get(id) : undefined;
    return alive(a) && a.by === person && (isLink(a) || a.to === s.id) && !isOwn(a) && cents >= a.cents! ? id : undefined;
  }
  function landed(s: Member, p: Sent) {
    // they typed it, or said it in a chat, and it is still what they were asked for
    const id = p.ask ?? [...all].find(([, x]) => x.to === s.id && x.by === p.into?.chat && x.cents === p.cents)?.[0], a = id ? all.get(id) : undefined;
    // looked at again, now that the money is there
    if (!a || a.by !== p.into?.chat || (a.to && a.to !== s.id) || p.cents < (a.cents ?? 0)) return;
    if (a.to) drop(id!);
    else if (!a.paid.includes(s.id)) put(id!, { ...a, paid: [...a.paid, s.id] });
    const by = accounts.find(a.by);
    if (by) accounts.touch(by);
  }

  /** Taken back by whoever asked, or turned down by whoever was asked. */
  function off(s: Member, id: string) {
    accounts.hear(s);
    const a = all.get(id), by = accounts.find(a?.by), them = accounts.find(a?.to);
    if (!a || (a.by !== s.id && a.to !== s.id)) throw new No("That one isn't open anymore.");
    drop(id);
    accounts.touch(s);
    if (them) accounts.touch(them);
    if (by && by !== s) {
      const line = `${called(by, s.id)?.name ?? "They"} said not now to the ${both(a.cents!)}${a.note ? ` for ${a.note}` : ""}.`;
      accounts.say(by, line);
      accounts.news(by, { title: line });
    }
  }
  /** Once two people do not know each other anymore, neither can ask the other. */
  function part(a: string, b: string) { for (const [id, x] of all) if ((x.by === a && x.to === b) || (x.by === b && x.to === a)) drop(id); }
  /** Their links, the lasting one too: they let people in, and somebody else may have made or seen one. */
  function dropLinks(s: Member) { for (const [id, a] of all) if (a.by === s.id && isLink(a)) drop(id); }
  function sweep(now = Date.now()) { for (const [id, a] of all) if ((a.until && a.until <= now) || !accounts.find(a.by) || (a.to && !accounts.find(a.to))) drop(id); }

  return {
    askThem, askAnyone, own, look, shown, fits, landed, off, part, dropLinks, sweep,
    /** what friends are asking them for, newest first */
    forThem: (s: Member) => [...all].flatMap(([id, a]) => {
      const f = a.to === s.id && alive(a) && !going(s, id) && called(s, a.by);
      return f ? [{ id, person: a.by, name: f.name, look: lookFor(accounts.find(a.by)!.me), cents: a.cents!, note: a.note, at: a.at }] : [];
    }).sort((x, y) => y.at - x.at),
    /** what they are asking for themselves. A link says how many paid it */
    byThem: (s: Member) => [...all].flatMap(([id, a]) => {
      if (a.by !== s.id || isOwn(a) || !alive(a)) return [];
      const to = accounts.find(a.to);
      return [{ id, cents: a.cents!, note: a.note, at: a.at, until: a.until!, paid: a.paid.length, ...(to ? { person: to.id, name: called(s, to.id)?.name ?? to.me.name, look: lookFor(to.me) } : {}) }];
    }).sort((x, y) => y.at - x.at),
  };
}
export type Asks = ReturnType<typeof createAsks>;
