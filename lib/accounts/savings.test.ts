/* Goals, what goes there by itself, and lending it out. */

import assert from "node:assert/strict";
import { test } from "node:test";
import type { FaceAnswer } from "../pay/send.ts";
import type { Member } from "./accounts.ts";
import { done, last, moneyOf, pretend as closed, refused, rich, says, two, yes, type P } from "./pretend.ts";
import { MOST_EARNING } from "./savings.ts";

const DAY = 86_400_000;
const pretend = (over: Parameters<typeof closed>[0] = {}) => closed({ open: true, ...over });
/** What only this person's passkey can give, to the pretend network. */
const face = (s: Member): FaceAnswer => ({ authenticatorData: "", clientDataJSON: "", signature: s.passkey.publicKey });
const saves = (p: P, s: Member) => p.m.view(s).savings;
const earn = async (p: P, s: Member) => { const asked = await p.m.savings.earn(s, undefined, s.passkey); await p.m.savings.earn(s, face(s), s.passkey); return asked; };
const take = async (p: P, s: Member, cents: number, goal?: string) => { if (await p.m.savings.take(s, cents, goal, undefined, s.passkey)) await p.m.savings.take(s, cents, goal, face(s), s.passkey); };
const sums = (p: P, s: Member) => { const v = saves(p, s); return [p.m.view(s).balance, v.cents, v.waiting, v.earning]; };
const clock = (t: { mock: { method: typeof import("node:test").mock.method } }) => { let now = Date.UTC(2026, 11, 27, 12); t.mock.method(Date, "now", () => now); return (ms: number) => { now += ms; }; };

test("what is put by earns once their passkey says so, and comes back with what it made", async () => {
  const p = pretend(), ada = await rich(p, "Ada");
  p.m.savings.save(ada, 5_000);
  assert.deepEqual(sums(p, ada), [5_000, 5_000, 5_000, 0]);
  assert.equal((await earn(p, ada))!.prove, "lend 5000");
  assert.deepEqual(sums(p, ada), [5_000, 5_000, 0, 5_000]);
  assert.equal(saves(p, ada).rate, 550);
  // a tenth more, which nobody pays, but it counts easily
  p.pool.per = 1_100_000_000_000n;
  ada.me.saves!.lent!.per = `${p.pool.per}`;
  p.accounts.save(ada);
  const q = pretend({ keep: p.keep, net: p.net }), again = q.accounts.find(ada.id)!;
  assert.equal(saves(q, again).cents, 5_500, "after a restart, before the pool answers");
  assert.ok(Math.abs(saves(q, again).made - 5) < 1e-6);
  Object.assign(q.pool, { per: p.pool.per, shares: p.pool.shares });
  await take(q, again, 5_500);
  assert.deepEqual(sums(q, again), [10_500, 0, 0, 0]);
  assert.ok(Math.abs(saves(q, again).made - 5) < 1e-6, "what it made stays said");
});

test("what was put in is all there at once, though a share is worth more than when we last asked", async () => {
  for (const cents of [1, 5, 540, 50_000]) {
    const p = pretend(), ada = await rich(p, "Ada", 60_000);
    p.pool.per = 1_037_912_345_671n;
    await p.m.savings.fresh();
    p.m.savings.save(ada, cents);
    const { prove } = (await p.m.savings.earn(ada, undefined, ada.passkey))!;
    p.pool.per += 9_000_000n;
    await p.m.savings.earn(ada, face(ada), ada.passkey);
    assert.equal(prove, `lend ${cents}`);
    assert.deepEqual(sums(p, ada), [60_000 - cents, cents, 0, cents]);
    assert.ok(saves(p, ada).made < 1e-6);
  }
});

test("the pool rounds down, so everything back at once may be a penny less. It is put right without a word", async (t) => {
  const go = clock(t), p = pretend(), ada = await rich(p, "Ada", 1_000);
  p.pool.per = 1_037_912_345_671n;
  p.m.savings.save(ada, 540);
  await earn(p, ada);
  await take(p, ada, 540);
  const lines = ada.lines.length, there = p.held(ada.wallet!.account).dollars;
  assert.equal(there, 999);
  for (let i = 0; i < 3; i++) { go(20_000); await p.m.look(ada, 0); }
  assert.deepEqual(sums(p, ada), [999, 0, 0, 0]);
  assert.equal(ada.lines.length, lines);
});

test("what does not earn comes out first, and for that nothing is signed", async () => {
  const p = pretend(), ada = await rich(p, "Ada"), ask = (cents: number) => p.m.savings.take(ada, cents, undefined, undefined, ada.passkey);
  p.m.savings.save(ada, 4_000);
  await earn(p, ada);
  p.m.savings.save(ada, 1_000);
  assert.equal(await ask(600), undefined);
  assert.deepEqual(sums(p, ada), [5_600, 4_400, 400, 4_000]);
  assert.equal((await ask(1_400))!.prove, "take 1000");
  await p.m.savings.take(ada, 1_400, undefined, face(ada), ada.passkey);
  assert.deepEqual(sums(p, ada), [7_000, 3_000, 0, 3_000]);
  assert.equal((await ask(3_000))!.prove, "take all", "so that no crumbs stay behind");
  await assert.rejects(ask(3_001), refused(/3,000 pennies \(\$30\) in your savings/));
});

test("what goes in and comes back is in their list, once, and not among their payments", async () => {
  const p = pretend(), ada = await rich(p, "Ada"), list = () => ada.lines.flatMap((l) => (l.kind === "saved" ? [[l.cents, l.goal, l.itself]] : []));
  p.m.savings.setGoal(ada, undefined, { name: "Shoes", thing: "gift", target: 0 });
  const { id } = ada.me.saves!.goals[0], paid = moneyOf(ada).length;
  p.m.savings.save(ada, 4_000, id);
  await earn(p, ada);
  p.m.savings.save(ada, 1_000);
  assert.deepEqual(list(), [[4_000, "Shoes", undefined], [1_000, undefined, undefined]], "earning is not a move of its own");
  await p.m.savings.take(ada, 500, undefined, undefined, ada.passkey);
  await p.m.savings.take(ada, 2_000, id, undefined, ada.passkey);
  assert.equal(list().length, 3, "not before it is back");
  await p.m.savings.take(ada, 2_000, id, face(ada), ada.passkey);
  p.m.savings.regular(ada, 300, "week");
  p.m.savings.run(ada.me.saves!.every!.next);
  assert.deepEqual(list().slice(2), [[-500, undefined, undefined], [-2_000, "Shoes", undefined], [300, undefined, true], [300, undefined, true]]);
  assert.equal(moneyOf(ada).length, paid);
  assert.equal(p.m.view(ada).lines.filter((l) => l.kind === "saved").length, 6);
});

test("somebody else's passkey moves nothing", async () => {
  const p = pretend(), ada = await rich(p, "Ada"), eve = await rich(p, "Eve");
  p.m.savings.save(ada, 5_000);
  await p.m.savings.earn(ada, undefined, ada.passkey);
  await assert.rejects(p.m.savings.earn(ada, face(eve), ada.passkey), refused(/Nothing moved/));
  assert.deepEqual([...sums(p, ada), p.held(ada.wallet!.account).dollars], [5_000, 5_000, 5_000, 0, 10_000]);
  // and an answer counts for one question only
  await assert.rejects(p.m.savings.earn(ada, face(ada), ada.passkey), refused(/Try once more/));
  await p.m.savings.earn(ada, undefined, ada.passkey);
  await assert.rejects(p.m.savings.take(ada, 5_000, undefined, face(ada), ada.passkey), refused(/Try once more/));
});

test("when nobody hears how it went, the network says so, and until then it is not spent twice", async (t) => {
  const on = clock(t), p = pretend(), ada = await rich(p, "Ada"), account = ada.wallet!.account;
  p.m.savings.save(ada, 5_000);
  const lost = async (lands: boolean) => {
    const house = { shares: { ...p.pool.shares }, dollars: p.held(account).dollars };
    // it was sent, and then the line went
    ada.me.saves!.pending = { way: "in", cents: 5_000, shares: `${p.pool.shares[account] ?? 0n}`, until: Date.now() + 180_000 };
    ada.account = { ...ada.account, jar: 0 };
    if (lands) { p.pool.shares[account] = 500_000_000n; p.held(account).dollars -= 5_000; }
    return house;
  };
  await lost(false);
  assert.deepEqual([saves(p, ada).cents, saves(p, ada).moving], [5_000, "in"]);
  await p.m.savings.mind(ada);
  for (let i = 0; i < 3; i++) { on(20_000); await p.m.look(ada, 0); }
  assert.deepEqual([p.m.view(ada).balance, moneyOf(ada).length], [5_000, 0], "what is on its way is not news");
  await assert.rejects(p.m.savings.earn(ada, undefined, ada.passkey), refused(/still on its way/));
  on(200_000);
  await p.m.savings.mind(ada);
  assert.deepEqual([...sums(p, ada), saves(p, ada).moving], [5_000, 5_000, 5_000, 0, undefined], "the approval ran out, so it never went");
  await lost(true);
  await p.m.savings.mind(ada);
  assert.deepEqual([...sums(p, ada), saves(p, ada).moving], [5_000, 5_000, 0, 5_000, undefined]);
  for (let i = 0; i < 3; i++) { on(20_000); await p.m.look(ada, 0); }
  assert.deepEqual([p.m.view(ada).balance, moneyOf(ada).length], [5_000, 0]);
});

test("if our own list is lost, what is lent out is found on the network", async () => {
  const p = pretend(), ada = await rich(p, "Ada");
  p.pool.shares[ada.wallet!.account] = 300_000_000n;
  p.pool.per = 1_010_000_000_000n;
  await p.m.savings.mind(ada);
  assert.deepEqual([saves(p, ada).cents, saves(p, ada).earning, Math.round(saves(p, ada).made)], [3_030, 3_030, 0]);
});

test("only so much earns, only while the pool takes more, and only what is there comes back", async () => {
  const p = pretend(), ada = await rich(p, "Ada", 90_000), ask = () => p.m.savings.earn(ada, undefined, ada.passkey);
  await assert.rejects(ask(), refused(/Nothing is waiting/));
  p.m.savings.save(ada, 80_000);
  await earn(p, ada);
  assert.deepEqual(sums(p, ada), [10_000, 80_000, 30_000, MOST_EARNING]);
  await assert.rejects(ask(), refused(/\$500 is the most/));
  p.pool.free = 1_000;
  const q = pretend({ keep: p.keep, net: p.net }), again = q.accounts.find(ada.id)!;
  Object.assign(q.pool, { shares: p.pool.shares, free: 1_000, open: false });
  await assert.rejects(q.m.savings.take(again, 40_000, undefined, undefined, again.passkey), refused(/1,000 pennies \(\$10\) can come back today/));
  await assert.rejects(q.m.savings.earn(again, undefined, again.passkey), refused(/Nothing new can earn/));
  await take(q, again, 30_500);
  assert.deepEqual(sums(q, again), [40_500, 49_500, 0, 49_500]);
});

test("ten moves a day are the most, because each one costs us", async (t) => {
  const on = clock(t), p = pretend(), ada = await rich(p, "Ada");
  for (let i = 0; i < 10; i++) { p.m.savings.save(ada, 100); await earn(p, ada); }
  p.m.savings.save(ada, 100);
  await assert.rejects(p.m.savings.earn(ada, undefined, ada.passkey), refused(/Try again tomorrow/));
  on(DAY + 1);
  await earn(p, ada);
  assert.equal(saves(p, ada).earning, 1_100);
});

test("goals are drawn over one pot: each has its own, and interest is nobody's", async () => {
  const p = pretend(), ada = await rich(p, "Ada"), { savings: m } = p.m;
  m.setGoal(ada, undefined, { name: "  Lisbon   in May ", thing: "beach", target: 30_000 });
  m.setGoal(ada, undefined, { name: "Laptop", thing: "nonsense", target: 0 });
  const [lisbon, laptop] = saves(p, ada).goals;
  assert.deepEqual([lisbon.name, lisbon.target, laptop.thing, laptop.target], ["Lisbon in May", 30_000, "other", undefined]);
  assert.throws(() => m.setGoal(ada, undefined, { name: "LAPTOP", thing: "work", target: 0 }), refused(/already/));
  assert.throws(() => m.save(ada, 100, "nowhere"), refused(/isn't there anymore/));
  m.save(ada, 3_000, lisbon.id);
  m.save(ada, 1_000, laptop.id);
  m.save(ada, 500);
  await earn(p, ada);
  p.pool.per = 1_100_000_000_000n;
  ada.me.saves!.lent!.per = `${p.pool.per}`;
  p.accounts.save(ada);
  const q = pretend({ keep: p.keep, net: p.net }), again = q.accounts.find(ada.id)!;
  Object.assign(q.pool, { per: p.pool.per, shares: p.pool.shares });
  const cents = () => [saves(q, again).cents, ...saves(q, again).goals.map((g) => g.cents)];
  assert.deepEqual(cents(), [4_950, 3_000, 1_000]);
  await assert.rejects(q.m.savings.take(again, 3_001, lisbon.id, undefined, again.passkey), refused(/3,000 pennies \(\$30\) in Lisbon in May/));
  await take(q, again, 1_200, lisbon.id);
  assert.deepEqual(cents().slice(1), [1_800, 1_000]);
  const had = cents()[0];
  q.m.savings.dropGoal(again, lisbon.id);
  assert.deepEqual(cents(), [had, 1_000], "without the goal it is still savings");
});

test("goals never add up to more than there is", async (t) => {
  const on = clock(t), p = pretend(), ada = await rich(p, "Ada"), { savings: m } = p.m;
  for (const name of ["One", "Two"]) m.setGoal(ada, undefined, { name, thing: "gift", target: 0 });
  for (const g of saves(p, ada).goals) m.save(ada, 2_000, g.id);
  p.held(ada.wallet!.account).dollars = 2_500;
  for (let i = 0; i < 3; i++) { on(20_000); await p.m.look(ada, 0); }
  assert.deepEqual([saves(p, ada).cents, ...saves(p, ada).goals.map((g) => g.cents)], [2_500, 2_000, 500]);
  p.held(ada.wallet!.account).dollars = 5_000;
  for (let i = 0; i < 3; i++) { on(20_000); await p.m.look(ada, 0); }
  m.save(ada, 100);
  assert.deepEqual(saves(p, ada).goals.map((g) => g.cents), [2_000, 500], "new money does not fill them up by itself");
});

test("the change of a payment goes to the goal they picked", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  p.m.savings.setGoal(ada, undefined, { name: "Shoes", thing: "other", target: 0 });
  p.m.savings.roundUp(ada, true, saves(p, ada).goals[0].id);
  await p.m.pay(ada, { person: ben.id }, 460);
  yes(p, ada);
  await done(p, ada);
  assert.deepEqual([saves(p, ada).cents, saves(p, ada).goals[0].cents, saves(p, ada).roundUp.on], [40, 40, true]);
  assert.equal(moneyOf(ada).at(-1)!.saved, 40);
});

test("a share of what comes in is put by, from a friend and from outside", async (t) => {
  const on = clock(t), p = pretend(), { ada, ben } = await two(p);
  p.m.savings.share(ben, 20);
  await p.m.pay(ada, { person: ben.id }, 1_005);
  yes(p, ada);
  await done(p, ada);
  assert.deepEqual([ben.account.balance, ben.account.jar, moneyOf(ben).at(-1)!.saved], [804, 201, 201]);
  p.held(ben.wallet!.account).dollars += 500;
  for (let i = 0; i < 3; i++) { on(20_000); await p.m.look(ben, 0); }
  assert.deepEqual([ben.account.balance, ben.account.jar], [1_204, 301]);
  p.m.savings.share(ben, 7);
  assert.equal(saves(p, ben).share, undefined, "only what the page offers");
});

test("the same goes in every week, and a week without enough is tried again and then left", async (t) => {
  const on = clock(t), p = pretend(), ada = await rich(p, "Ada"), heard: string[] = [], { savings: m } = p.m;
  p.accounts.whenNews((_, n) => heard.push(`${n.title}. ${n.body}`));
  m.regular(ada, 1_000, "week");
  assert.deepEqual(sums(p, ada).slice(0, 2), [9_000, 1_000]);
  on(6 * DAY); m.run();
  assert.equal(saves(p, ada).cents, 1_000);
  on(DAY); m.run(); m.run();
  assert.equal(saves(p, ada).cents, 2_000);
  // changed on the way: it does not start over
  m.regular(ada, 7_500, "week");
  assert.equal(saves(p, ada).cents, 2_000);
  on(7 * DAY); m.run();
  assert.equal(saves(p, ada).cents, 9_500);
  on(7 * DAY); m.run();
  assert.match(heard[0], /Didn't save 7,500 pennies \(\$75\)\. You have 500 pennies \(\$5\)/);
  assert.match(saves(p, ada).every!.why!, /You have 500 pennies \(\$5\)/);
  for (let i = 0; i < 6; i++) { on(DAY / 2); m.run(); }
  assert.equal(heard.length, 3, "three tries for one week");
  m.regular(ada, 0, "week");
  assert.equal(saves(p, ada).every, undefined);
  assert.throws(() => m.regular(ada, 600, "month"), refused(/You have 500 pennies \(\$5\) to put in/));
  assert.equal(saves(p, ada).every, undefined, "nothing goes by itself when the first one could not");
});

test("asked what they have, all of it is said", async () => {
  const p = pretend(), ada = await rich(p, "Ada");
  p.m.savings.save(ada, 5_000);
  await earn(p, ada);
  p.m.savings.save(ada, 100);
  await says(p, ada, "what's my balance");
  assert.match(last(ada), /You have 4,900 pennies \(\$49\)\. 5,100 pennies \(\$51\) are in savings\./);
});
