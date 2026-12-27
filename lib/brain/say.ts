/* Every line said about money. Short, the way a friend would put it. */

import { are, both, eur, usd, type Cents } from "../money.ts";
import type { Account, Draft, Leg, Sent } from "./types.ts";

/** With somebody they know in it. Without anybody, it says where people come from. */
export const example = (people: { name: string }[]) =>
  people.length ? `Tell me who and how much. Like: send ${people[0].name.toLowerCase()} 20 pennies, or $20 for dinner.` : "Add someone in the app first. Then tell me who and how much.";

export const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
export const total = (legs: { cents: Cents }[]) => legs.reduce((sum, l) => sum + l.cents, 0);
const names = (legs: Leg[]) => list(legs.map((l) => l.person.name));
const forNote = (note?: string) => (note ? ` for ${note}` : "");

/** "2,000 pennies ($20) to Maya for dinner. They get €18.69." */
export function payment(legs: Leg[]): string {
  if (legs.length === 1) {
    const [{ person, cents, eurCents, note, coin }] = legs;
    if (coin) return `${eur(eurCents!)} to ${person.name}.`;
    return `${both(cents)} to ${person.name}${forNote(note)}.${eurCents != null ? ` They get ${eur(eurCents)}.` : ""}`;
  }
  const same = legs.every((l) => l.cents === legs[0].cents && l.note === legs[0].note);
  const who = same
    ? `${both(legs[0].cents)} each to ${names(legs)}${forNote(legs[0].note)}.`
    : `${list(legs.map((l) => `${both(l.cents)} to ${l.person.name}${forNote(l.note)}`))}.`;
  const euros = legs.filter((l) => l.eurCents != null).map((l) => `${l.person.name} gets ${eur(l.eurCents!)}.`);
  return [who, `That's ${both(total(legs))}.`, ...euros].join(" ");
}

export function ask(d: Draft, a: Account): string {
  if (d.legs[0].out) return `${payment(d.legs)} It can't come back. Use Face ID.`;
  if (d.legs[0].to) return `${payment(d.legs)} They aren't here yet, so it waits for them, for a week. Send it?`;
  const { every } = d.legs[0], more = every ? ` Then the same every ${every}, until you stop it.` : "";
  if (d.needs === "yes") return `${payment(d.legs)}${more} Send it?`;
  const room = a.dailyLimit - a.sentToday;
  if (a.sentToday + total(d.legs) <= a.dailyLimit) return `${payment(d.legs)}${more} Use Face ID.`;
  return `${payment(d.legs)}${more} That's over your ${usd(a.dailyLimit)} a day. Use Face ID${room > 0 ? `, or make it ${both(room)} or less` : ""}.`;
}

/** The same payment again, after something else was answered. */
export const stillWaiting = (d: Draft) =>
  d.needs === "face" ? `${payment(d.legs)} It needs Face ID, not just a yes.` : `Still waiting: ${payment(d.legs)}${d.legs[0].every ? ` Then the same every ${d.legs[0].every}.` : ""} Send it?`;

export function landed(sent: Sent[]): string {
  return sent.length === 1 ? `Sent. ${sent[0].person.name} has it.` : `Sent. ${names(sent)} have it.`;
}

/** Dollars together, or the euros one person takes out. */
export const much = (legs: Pick<Leg, "cents" | "eurCents" | "coin">[]) => (legs[0]?.coin ? eur(legs[0].eurCents!) : both(total(legs)));

/** When not everything arrived. Says who has money and where the rest is. */
export function settled(sent: Sent[]): string {
  const ok = sent.filter((s) => s.status === "landed"), bad = sent.filter((s) => s.status === "failed");
  if (!bad.length) return landed(ok);
  if (!ok.length) return `That didn't go through. Your ${much(bad)} never left.`;
  return `${names(ok)} ${ok.length > 1 ? "have" : "has"} it. The ${both(total(bad))} to ${names(bad)} didn't go through, and never left.`;
}

export function ago(then: number, now: number): string {
  const mins = Math.floor((now - then) / 60_000);
  if (mins < 1) return "just now";
  if (mins === 1) return "a minute ago";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? (hours === 1 ? "an hour ago" : `${hours} hours ago`) : "earlier";
}
