/* Asking, putting by, and payments that go again by themselves. */

import assert from "node:assert/strict";
import { test } from "node:test";
import type { News } from "./accounts.ts";
import { comes, done, HERE, last, login, moneyOf, phone, shows, pretend, refused, rich, says, tick, two, yes, type P } from "./pretend.ts";
import { after } from "./repeats.ts";

const DAY = 86_400_000;
const heard = (p: P) => { const all: [string, News][] = []; p.accounts.whenNews((s, n) => all.push([s.me.name, n])); return all; };
/** Ada and Ben, who each have a name for the other. */
const friends = async (p: P) => two(p);
const paid = async (p: P, ...who: Parameters<typeof done>[1][]) => done(p, ...who);

test("a friend is asked, pays, and it is not asked for anymore", async () => {
  const p = pretend(), news = heard(p), { ada, ben } = await friends(p);
  p.m.asks.askThem(ben, [{ person: ada.id, cents: 1_200 }], "lunch");
  const [ask] = p.m.view(ada).asks;
  assert.deepEqual([ask.name, ask.cents, ask.note, ask.person], ["Benji", 1_200, "lunch", ben.id]);
  assert.equal(p.m.view(ben).asking[0].name, "Ada");
  assert.deepEqual(news[0], ["Ada", { title: "Benji asks for 1,200 pennies ($12)", body: "For lunch" }]);
  await p.m.pay(ada, { person: ben.id }, 1_200, "lunch", { ask: ask.id });
  assert.equal(p.m.view(ada).asks.length, 1, "reading it back is not paying it");
  yes(p, ada);
  assert.equal(p.m.view(ada).asks.length, 0, "on its way, so it cannot be paid twice");
  await paid(p, ada);
  assert.equal(p.m.view(ben).asking.length, 0);
  assert.deepEqual(news.at(-1), ["Ben", { title: "Ada sent you 1,200 pennies ($12)", body: "For lunch" }]);
});

test("paying less leaves it open, and a payment that failed does too", async () => {
  const p = pretend({ money: { sendOnYes: async () => ({ status: "failed", why: "refused" }) } }), { ada, ben } = await friends(p);
  p.m.asks.askThem(ben, [{ person: ada.id, cents: 1_200 }]);
  const { id } = p.m.view(ada).asks[0];
  await p.m.pay(ada, { person: ben.id }, 500, undefined, { ask: id });
  yes(p, ada);
  await paid(p, ada);
  assert.equal(p.m.view(ada).asks.length, 1);
  await p.m.pay(ada, { person: ben.id }, 1_200, undefined, { ask: id });
  yes(p, ada);
  await paid(p, ada);
  assert.equal(p.m.view(ada).asks.length, 1);
});

test("not now is said to whoever asked, and nobody else can touch it", async () => {
  const p = pretend({ open: true }), { ada, ben } = await friends(p), eve = await rich(p, "Eve");
  p.m.asks.askThem(ben, [{ person: ada.id, cents: 300 }], "coffee");
  const { id } = p.m.view(ada).asks[0];
  assert.throws(() => p.m.asks.off(eve, id), refused(/isn't open/));
  assert.equal(p.m.asks.look(id), undefined, "what was meant for one friend is no link");
  p.m.asks.off(ada, id);
  assert.equal(last(ben), "Ada said not now to the 300 pennies ($3) for coffee.");
  assert.equal(p.m.view(ben).asking.length, 0);
});

test("only somebody who has met you can be asked, and not all day", async () => {
  const p = pretend({ open: true, most: 9 }), { ada, ben } = await friends(p), eve = await rich(p, "Eve");
  p.accounts.befriend(eve, ada);
  assert.throws(() => p.m.asks.askThem(eve, [{ person: ada.id, cents: 100 }]), refused(/Ada hasn't given you a name here yet/));
  // she calls herself what she likes, and that is not enough to ask under it
  p.accounts.befriend(ada, eve);
  assert.throws(() => p.m.asks.askThem(eve, [{ person: ada.id, cents: 100 }]), refused(/Ada hasn't given you a name here yet/));
  p.m.remove(ada, eve.id);
  assert.throws(() => p.m.asks.askThem(ada, [{ person: eve.id, cents: 100 }]), refused(/don't know them/));
  assert.throws(() => p.m.asks.askThem(ada, [{ person: ben.id, cents: 20_001 }]), refused(/up to \$200/));
  for (let i = 0; i < 20; i++) p.m.asks.askThem(ada, [{ person: ben.id, cents: 100 }]);
  assert.throws(() => p.m.asks.askThem(ada, [{ person: ben.id, cents: 100 }]), refused(/a lot of people already/));
  p.m.remove(ada, ben.id);
  assert.equal(p.m.view(ben).asks.length, 0, "it is over with them");
});

test("a link is paid by whoever has it, and says how many did", async () => {
  const p = pretend({ open: true, most: 9 }), ada = await rich(p, "Ada"), eve = await rich(p, "Eve"), zoe = await rich(p, "Zoe");
  const code = p.m.asks.askAnyone(ada, 2_000, "the gift. See https://bad.example");
  assert.deepEqual([p.m.asks.shown(code)], [{ id: code, from: "Ada", look: p.m.view(ada).me.look, cents: 2_000, note: "the gift" }]);
  for (const s of [eve, zoe]) {
    p.m.meetAsker(s, code);
    // they picked that name themselves, so whoever pays says who they are first
    await assert.rejects(p.m.pay(s, { person: ada.id }, 2_000, undefined, { ask: code }), refused(/picked that name themselves/));
    p.m.call(s, ada.id, "Ada");
    await p.m.pay(s, { person: ada.id }, 2_000, "the gift", { ask: code });
    yes(p, s);
    await paid(p, s);
  }
  assert.equal(p.m.view(ada).asking[0].paid, 2);
  assert.deepEqual(p.m.view(ada).me.people.map((f) => f.name).sort(), ["Eve", "Zoe"]);
  assert.throws(() => p.m.meetAsker(ada, code), refused(/your own link/));
  p.m.asks.off(ada, code);
  assert.deepEqual(p.m.asks.shown(code), { spent: true });
});

test("somebody's own link stays the same, also after a restart", async () => {
  const p = pretend({ open: true }), ada = await rich(p, "Ada"), code = p.m.asks.own(ada);
  assert.equal(p.m.asks.own(ada), code);
  assert.equal(p.m.view(ada).asking.length, 0);
  const again = pretend({ keep: p.keep, net: p.net, open: true });
  assert.equal(again.m.asks.own(again.accounts.find(ada.id)!), code);
  assert.equal(again.m.asks.look(code)!.by.me.name, "Ada");
});

test("a link for being paid lets five people in, whoever made it", async () => {
  const p = pretend({ most: 20 }), { ada } = await friends(p), ask = p.m.asks.own(ada);
  assert.throws(() => comes(p, "Nobody"), refused(/Ask a friend for an invitation/));
  const join = (name: string) => p.m.comeIn({ name, ask, ticket: p.m.names.ticket(login(name)), ...shows(p, phone(`key ${name}`)) });
  for (let i = 0; i < 5; i++) assert.equal(join(`Friend${"abcde"[i]}`).me.friends[0].chat, ada.id);
  assert.equal(p.m.guest({ ask }).invited, false);
  assert.throws(() => join("Friendsix"), refused(/Ask a friend for an invitation/));
  assert.equal(ada.me.friends.length, 1, "she hears of them once they pay");
});

test("what is put by is theirs, and cannot be spent by mistake", async () => {
  const p = pretend(), { ada, ben } = await friends(p), take = (cents: number) => p.m.savings.take(ada, cents, undefined, undefined, ada.passkey);
  p.m.savings.save(ada, 9_500);
  assert.deepEqual([p.m.view(ada).balance, p.m.view(ada).savings.cents], [500, 9_500]);
  await assert.rejects(p.m.pay(ada, { person: ben.id }, 600), refused(/You have 500 pennies \(\$5\)/));
  await assert.rejects(p.m.out(ada, 600, "USD", "GSOMEWHERE0000ELSE"), refused(/more than you have/));
  assert.throws(() => p.m.savings.save(ada, 501), refused(/You have 500 pennies \(\$5\) to put in/));
  await assert.rejects(take(9_501), refused(/9,500 pennies \(\$95\) in your savings/));
  await says(p, ada, "what's my balance");
  assert.match(last(ada), /You have 500 pennies \(\$5\)\. 9,500 pennies \(\$95\) are in savings\./);
  assert.equal(await take(9_500), undefined, "none of it was lent out, so there is nothing to sign");
  assert.equal(p.m.view(ada).balance, 10_000);
});

test("looking at the network never takes savings for new money, or the other way round", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const p = pretend(), { ada } = await friends(p), look = async () => { for (let i = 0; i < 3; i++) { now += 20_000; await p.m.look(ada, 0); } };
  p.m.savings.save(ada, 4_000);
  await look();
  assert.deepEqual([ada.account.balance, ada.account.jar, moneyOf(ada).length], [6_000, 4_000, 0]);
  p.held(ada.wallet!.account).dollars += 700;
  await look();
  assert.deepEqual([ada.account.balance, ada.account.jar, moneyOf(ada).at(-1)!.cents], [6_700, 4_000, 700]);
  p.held(ada.wallet!.account).dollars = 1_500;
  await look();
  assert.deepEqual([ada.account.balance, ada.account.jar], [0, 1_500], "there is never more in it than there is");
});

test("rounding up puts the change by, after dollars and not after pennies", async () => {
  const p = pretend(), { ada, ben } = await friends(p), send = async (cents: number) => { await p.m.pay(ada, { person: ben.id }, cents); yes(p, ada); await paid(p, ada); };
  await send(340);
  assert.equal(ada.account.jar, 0, "only once they want it");
  p.m.savings.roundUp(ada, true);
  await send(345);
  assert.deepEqual([ada.account.jar, moneyOf(ada).at(-1)!.saved, ada.account.balance], [55, 55, 10_000 - 340 - 345 - 55]);
  await send(5);
  await send(200);
  assert.equal(ada.account.jar, 55);
  p.m.savings.save(ada, ada.account.balance - 310);
  const had = ada.account.jar;
  await send(305);
  assert.equal(ada.account.jar, had, "five cents left are not ninety-five");
});

test("the next week is seven days on, and the 31st comes back after a short month", () => {
  const at = Date.UTC(2026, 11, 31, 9, 30), iso = (n: number) => new Date(n).toISOString().slice(0, 16);
  assert.equal(iso(after(at, "week", 31)), "2027-01-07T09:30");
  const months = [at]; for (let i = 0; i < 4; i++) months.push(after(months.at(-1)!, "month", 31));
  assert.deepEqual(months.map(iso), ["2026-12-31T09:30", "2027-01-31T09:30", "2027-02-28T09:30", "2027-03-31T09:30", "2027-04-30T09:30"]);
});

const weekly = async (t: { mock: { method: typeof import("node:test").mock.method } }, over = {}) => {
  let now = Date.UTC(2026, 11, 25, 12);
  t.mock.method(Date, "now", () => now);
  const p = pretend(over), { ada, ben } = await friends(p);
  await p.m.pay(ada, { person: ben.id }, 1_000, "rent", { every: "week" });
  return { p, ada, ben, on: async (days: number) => { now += days * DAY; await p.m.repeats.run(); await paid(p, ada); } };
};
test("a payment that repeats goes once a week, on the first yes", async (t) => {
  const { p, ada, on } = await weekly(t);
  assert.match(last(ada), /Then the same every week, until you stop it\. Send it\?/);
  assert.equal(p.accounts.view(ada).waiting!.legs[0].every, "week");
  assert.equal(p.m.view(ada).repeats.length, 0, "nothing repeats before the first one went");
  yes(p, ada);
  await paid(p, ada);
  assert.equal(p.m.view(ada).repeats[0].cents, 1_000);
  await on(6);
  assert.equal(p.orders.length, 1);
  await on(1);
  await on(0);
  assert.equal(p.orders.length, 2);
  // away for three weeks: it goes once, not three times
  await on(23);
  await on(0);
  assert.equal(p.orders.length, 3);
  assert.equal(new Set(p.orders.map((o) => o.id)).size, 3);
  p.m.repeats.stop(ada, p.m.view(ada).repeats[0].id);
  await on(8);
  assert.equal(p.orders.length, 3);
});
test("one that cannot go is said, tried again the next day, and never goes over what a yes may send", async (t) => {
  const { p, ada, ben, on } = await weekly(t);
  yes(p, ada);
  await paid(p, ada);
  p.m.savings.save(ada, ada.account.balance - 300);
  await on(7);
  assert.match(last(ada), /The 1,000 pennies \(\$10\) for Benji didn't go\. You have 300 pennies \(\$3\)\. I'll try again tomorrow\./);
  assert.equal(p.orders.length, 1);
  await p.m.savings.take(ada, 5_000, undefined, undefined, ada.passkey);
  await on(1);
  assert.equal(p.orders.length, 2);
  p.m.remove(ada, ben.id);
  await on(7);
  assert.equal(p.orders.length, 2);
  await assert.rejects(p.m.pay(ada, { app: "telegram", name: "leo_test" }, 100, undefined, { every: "month" }), refused(/have to be here/));
});
test("a restart goes on with what repeats, and does not send the same week twice", async (t) => {
  const { p, ada, on } = await weekly(t);
  yes(p, ada);
  await paid(p, ada);
  await on(7);
  const q = pretend({ keep: p.keep, net: p.net });
  await q.m.repeats.run();
  await tick();
  assert.equal(q.orders.length, 0);
  t.mock.method(Date, "now", () => Date.UTC(2026, 11, 25, 12) + 14 * DAY);
  await q.m.repeats.run();
  await done(q, q.accounts.find(ada.id)!);
  assert.equal(q.orders.length, 1);
});
test("more than a yes may send in a day never repeats", async () => {
  const p = pretend(), { ada, ben } = await friends(p);
  await assert.rejects(p.m.pay(ada, { person: ben.id }, 6_000, undefined, { every: "month" }), refused(/fit in your \$50 a day/));
});
test("what somebody asked for is paid, also when it was typed and not tapped", async () => {
  const p = pretend(), { ada, ben } = await friends(p);
  p.m.asks.askThem(ben, [{ person: ada.id, cents: 1_200 }]);
  await says(p, ada, "send benji $11");
  yes(p, ada);
  await paid(p, ada);
  assert.equal(p.m.view(ada).asks.length, 1);
  await says(p, ada, "send benji $12");
  yes(p, ada);
  await paid(p, ada);
  assert.equal(p.m.view(ada).asks.length, 0);
});
test("somebody who gets euros is never paid by itself in them: those take a face", async () => {
  const p = pretend(), { ada, ben } = await friends(p);
  ben.me.coin = "EUR";
  await assert.rejects(p.m.pay(ada, { person: ben.id }, 700, undefined, { every: "week" }), refused(/gets euros, and you approve each of those yourself/));
  assert.deepEqual(p.accounts.sendAgain(ada, ben.id, { cents: 700, id: "r1" }), { ok: true });
  await done(p, ada, ben);
  assert.deepEqual([ben.account.balance, ben.account.euros], [700, 0], "one that was going already lands as dollars");
});
test("signing out everywhere stops what repeats, also what was still on its way, and every link", async (t) => {
  const { p, ada, ben, on } = await weekly(t), link = p.m.asks.own(ada);
  yes(p, ada);
  await paid(p, ada);
  await p.m.pay(ada, { person: ben.id }, 700, undefined, { every: "month" });
  yes(p, ada);
  p.m.signOut(ada, "any", true);
  await paid(p, ada);
  assert.equal(p.m.asks.look(link), undefined);
  assert.notEqual(p.m.asks.own(ada), link);
  assert.equal(p.m.view(ada).repeats.length, 0);
  await on(8);
  assert.equal(p.orders.length, 2);
});
