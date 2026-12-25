/* The same payment every week or every month. It is approved once, when the first one goes.
   After that it goes by itself, on the key that can only move what a plain yes can, and
   never more than fits in their day. It is never sent twice for the same day, and days
   that were missed are not made up for. */

import type { Every, Sent } from "../brain/types.ts";
import type { Keep } from "../keep.ts";
import { lookFor, type Accounts, type Member } from "./accounts.ts";
import { usd, type Cents } from "../money.ts";
import { No } from "./no.ts";

type Repeat = {
  by: string; to: string; cents: Cents; note?: string; every: Every;
  /** the day of the month it began on, so that the 31st comes back after a short month */
  day: number;
  /** what the next one is for, and when it is tried. Those differ once a try did not work. */
  due: number; next: number; tries: number;
  /** what stopped the last try */
  why?: string;
};
const KIND = "repeat", DAY = 86_400_000, TRIES = 3;
export const MOST_REPEATS = 10;

/** The same time a week later, or on the same day a month later. A month without that day has its last one. */
export function after(at: number, every: Every, day: number): number {
  if (every === "week") return at + 7 * DAY;
  const d = new Date(at), year = d.getUTCFullYear(), month = d.getUTCMonth() + 1, last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(day, last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

export function createRepeats(accounts: Accounts, keep: Keep) {
  const all = new Map(keep.all<Repeat>(KIND)), busy = new Set<string>();
  const put = (id: string, r: Repeat) => { all.set(id, r); keep.put(KIND, id, r); };
  const drop = (id: string) => { all.delete(id); keep.drop(KIND, id); };
  const of = (s: Member) => [...all].filter(([, r]) => r.by === s.id);

  /** Before the first one is read back. */
  function room(s: Member) { if (of(s).length >= MOST_REPEATS) throw new No("You have ten of those going already. Stop one first."); }
  /** The first one has landed, so there will be more. */
  function begin(s: Member, p: Sent) {
    if (!p.every || !p.into || all.has(`${s.ref} ${p.id}`)) return;
    const day = new Date(p.at).getUTCDate(), due = after(p.at, p.every, day);
    put(`${s.ref} ${p.id}`, { by: s.id, to: p.into.chat, cents: p.cents, note: p.note, every: p.every, day, due, next: due, tries: 0 });
    accounts.touch(s);
  }
  function stop(s: Member, id: string) {
    accounts.hear(s);
    const r = [...all].find(([k, x]) => x.by === s.id && nameOf(k) === id);
    if (!r) throw new No("That one has stopped already.");
    drop(r[0]);
    accounts.touch(s);
  }
  function part(a: string, b: string) { for (const [id, r] of all) if ((r.by === a && r.to === b) || (r.by === b && r.to === a)) drop(id); }

  async function go(id: string, r: Repeat, now: number) {
    const s = accounts.find(r.by), friend = s?.me.friends.find((f) => f.chat === r.to);
    if (!s || !friend) return drop(id);
    // named after the day it is for: the same day can only go once, however often it is tried
    const o = await accounts.sendAgain(s, r.to, { cents: r.cents, note: r.note, id: `r${nameOf(id)}.${Math.floor(r.due / DAY)}`, still: () => all.get(id) === r });
    // they stopped it while we were asking
    if (all.get(id) !== r) return;
    const onward = () => { let due = r.due; while (due <= now) due = after(due, r.every, r.day); return { due, next: due, tries: 0 }; };
    if ("wait" in o) return put(id, { ...r, next: now + 3_600_000 });
    if ("ok" in o) return put(id, { ...r, ...onward(), why: undefined });
    const tries = r.tries + 1, over = tries >= TRIES, line = `The ${usd(r.cents)} for ${friend.name} didn't go. ${o.why} ${over ? `I'll leave it until next ${r.every}.` : "I'll try again tomorrow."}`;
    put(id, { ...r, ...(over ? onward() : { next: now + DAY, tries }), why: o.why });
    accounts.say(s, line);
    accounts.news(s, { title: `The ${usd(r.cents)} for ${friend.name} didn't go`, body: o.why });
  }
  async function run(now = Date.now()) {
    for (const [id, r] of [...all]) {
      if (r.next > now || busy.has(id)) continue;
      busy.add(id);
      try { await go(id, r, now); }
      catch (e) { console.warn(`pennywise: a payment that repeats: ${(e as Error).message}`); }
      finally { busy.delete(id); }
    }
  }

  /** All of theirs, and whatever would become one once it lands: somebody else may have set it up. */
  function stopAll(s: Member) {
    for (const [id] of of(s)) drop(id);
    const once = <T extends { every?: Every }>({ every: _, ...rest }: T) => rest as T, { draft, sent } = s.account;
    s.account = { ...s.account, sent: sent.map(once), draft: draft?.legs.some((l) => l.every) ? null : draft };
  }

  return {
    room, begin, stop, stopAll, part, run,
    view: (s: Member) => of(s).flatMap(([id, r]) => {
      const f = s.me.friends.find((x) => x.chat === r.to), them = accounts.find(r.to);
      return f && them ? [{ id: nameOf(id), person: r.to, name: f.name, look: lookFor(them.me), cents: r.cents, note: r.note, every: r.every, next: r.next, ...(r.why ? { why: r.why } : {}) }] : [];
    }).sort((a, b) => a.next - b.next),
  };
}
/** What the page and the network know one by: the payment it began with, without the account's own reference. */
const nameOf = (id: string) => id.split(" ")[1].replace(".", "-");
export type Repeats = ReturnType<typeof createRepeats>;
