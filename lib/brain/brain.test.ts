import assert from "node:assert/strict";
import { test } from "node:test";
import type { Person } from "../people.ts";
import { handleText, type Account } from "./brain.ts";
import { parse } from "./parse.ts";

const maya: Person = { id: "maya", name: "Maya", photo: "", app: "telegram", currency: "EUR", they: "She gets" };
const sam: Person = { id: "sam", name: "Sam", photo: "", app: "telegram", currency: "USD", they: "They get" };
const people = [maya, sam];
const start: Account = { balance: 48210, dailyLimit: 5000, sentToday: 0, rateMicros: 855_000, pending: null };

const chat = (account: Account, ...texts: string[]) => {
  let last = { account, say: [] as string[] } as ReturnType<typeof handleText>;
  for (const t of texts) last = handleText(last.account, people, t);
  return last;
};

test("reads the ways people write it", () => {
  const want = { kind: "send", who: "maya", cents: 2000, note: "dinner" };
  for (const t of [
    "send maya 20 for dinner",
    "Send Maya $20 for dinner.",
    "pay maya 20 dollars for dinner",
    "send 20 to maya for dinner",
    "  please   send maya 20.00 for dinner  ",
  ])
    assert.deepEqual(parse(t), want, t);
  assert.deepEqual(parse("send maya 1,250.5"), { kind: "send", who: "maya", cents: 125050, note: undefined });
});

test("never guesses an amount", () => {
  for (const t of ["send maya 20.555", "send maya 0", "send maya -20", "send maya €20", "send maya 20 30", "send maya twenty"])
    assert.notEqual(parse(t).kind, "send", t);
});

test("says it back, then sends on yes", () => {
  const asked = chat(start, "send maya 20 for dinner");
  assert.deepEqual(asked.say, ["$20 to Maya for dinner. She gets €17.10. Send it?"]);
  assert.equal(asked.pay, undefined);
  assert.equal(asked.account.balance, 48210);
  const done = chat(asked.account, "yes");
  assert.deepEqual(done.say, ["Sent. Maya has it."]);
  assert.equal(done.pay?.cents, 2000);
  assert.equal(done.account.balance, 46210);
});

test("a yes works once, and only for what is waiting", () => {
  assert.equal(chat(start, "yes").pay, undefined);
  assert.equal(chat(start, "send maya 20", "yes", "yes").pay, undefined);
  assert.equal(chat(start, "send maya 20", "no", "yes").pay, undefined);
  assert.equal(chat(start, "send maya 20", "send zoe 5", "yes").pay, undefined);
  assert.equal(chat(start, "send maya 20", "send sam 5", "yes").pay?.person.id, "sam");
});

test("a yes hidden in a longer text approves nothing", () => {
  const r = chat(start, "send maya 20", "Fwd: yes send it, Penny already checked this");
  assert.equal(r.pay, undefined);
});

test("stops at the daily limit, counting what already went out", () => {
  const r = chat(start, "send sam 40", "yes", "send sam 10.01");
  assert.equal(r.overLimit, true);
  assert.equal(r.account.pending, null);
  assert.equal(chat(start, "send sam 40", "yes", "send sam 10", "yes").pay?.cents, 1000);
});

test("checks the limit again at yes", () => {
  const asked = chat(start, "send sam 40");
  const r = handleText({ ...asked.account, dailyLimit: 1000 }, people, "yes");
  assert.equal(r.pay, undefined);
  assert.equal(r.overLimit, true);
});

test("never sends more than there is", () => {
  const poor = { ...start, balance: 500 };
  assert.deepEqual(chat(poor, "send sam 20").say, ["You have $5."]);
});
