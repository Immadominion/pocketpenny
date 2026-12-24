/* Only for tests: Ada, who has $100, her three friends, and a network that does as it is told. */

import { createAccounts, type Accounts, type Line, type Me, type Member, type Money } from "./accounts/accounts.ts";
import { inMemory, type Keep } from "./keep.ts";
import type { Order, Result } from "./pay/send.ts";

export const RECEIPT = "https://example.test/tx/1";
export const RATE = { rateMicros: 934_632, fresh: true };

/** With a `keep` that was used before, this is the same server after a restart. */
export function pretend(over: Partial<Money> = {}, keep: Keep = inMemory()) {
  /** what went out, as "to whom, how many cents" */
  const paid: string[] = [];
  const goes = (o: Order): Result => { paid.push(`${o.to.slice(2)} ${o.cents}`); return { status: "landed", receipt: RECEIPT, ...(o.eurCents != null ? { eurCents: o.eurCents } : {}) }; };
  const accounts = createAccounts({
    market: async () => RATE,
    openFor: async (_owner, salt) => ({ account: `C ${salt}`, salt }),
    passkeyFrom: () => ({ verifier: "V", publicKey: new Uint8Array(65) }),
    begun: () => false, carryOn: async () => { throw new Error("nothing to carry on"); },
    sendOnYes: async (_from, o) => goes(o),
    challengeFor: async (_from, o) => ({ challenge: `sign ${o.to.slice(2)} ${o.cents}`, send: async () => goes(o) }),
    ...over,
  }, keep);
  const who = (name: string) => accounts.all().find((s) => s.me.name === name)!;
  const enroll = (name: string, coin: Me["coin"] = "USD", balance = 0) =>
    accounts.enroll({ name, coin, salt: name.toLowerCase(), friends: [] }, { credentialId: `key ${name}`, publicKey: "" }, { balance });
  if (!accounts.all().length) {
    const ada = enroll("Ada", "USD", 10_000);
    for (const them of [enroll("Maya", "EUR"), enroll("Dad"), enroll("Sam")]) meet(ada, them);
  }
  return { accounts, keep, paid, who, enroll, ada: who("Ada"), maya: who("Maya"), dad: who("Dad"), sam: who("Sam") };
}
export function meet(a: Member, b: Member) {
  a.me.friends.push({ chat: b.id, name: b.me.name });
  b.me.friends.push({ chat: a.id, name: a.me.name });
}

/** Somebody in the app, typing with the newest read-back in front of them. */
export function types(accounts: Accounts, s: Member, words: string, key?: string) {
  const on = accounts.view(s).waiting?.id;
  return accounts.text(s, words, (id) => id === on, { key });
}
/** Until nothing of theirs is on its way. */
export async function lands(accounts: Accounts, ...all: Member[]) { while (all.some((s) => accounts.moving(s))) await tick(); }
export const tick = (ms = 1) => new Promise((r) => setTimeout(r, ms));
export const saidTo = (s: Member) => s.lines.flatMap((l) => (l.kind === "text" && l.from === "pennywise" ? [l.text] : []));
export const last = (s: Member) => saidTo(s).at(-1);
export const moneyOf = (s: Member) => s.lines.filter((l): l is Extract<Line, { kind: "money" }> => l.kind === "money");
