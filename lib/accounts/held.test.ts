// Money for somebody who is not here yet: it waits in the sender's own account, and leaves it once or not at all.
import assert from "node:assert/strict";
import { test } from "node:test";
import { total } from "../brain/say.ts";
import type { Handle } from "../handles.ts";
import { inMemory } from "../keep.ts";
import type { Order, Result } from "../pay/send.ts";
import type { Member } from "./accounts.ts";
import { comes, done, last, moneyOf, phone, pretend, refused, rich, says, tick, yes, type P } from "./pretend.ts";

const leo: Handle = { app: "x", name: "leo_test" }, LEO = { ...leo, uid: "900" };
const DAY = 86_400_000;
type How = NonNullable<Parameters<typeof pretend>[0]>;
const world = (how: How = {}) => pretend({ open: true, apps: ["x", "email"], most: 60, ...how });
/** Sent to somebody who is not here, and approved. */
async function aside(p: P, s: Member, cents = 1_000, to = leo, note?: string) {
  await p.m.pay(s, to, cents, note);
  yes(p, s);
  await tick();
  return s.account.held.at(-1)!;
}
const clock = (t: { mock: { timers: { enable(o: { apis: ["Date"]; now: number }): void; setTime(n: number): void } } }) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  return (later: number) => t.mock.timers.setTime(start + later);
};

test("a yes sets it aside: nothing goes out, and it is not theirs to spend anymore", async () => {
  const p = world(), maya = await rich(p, "Maya");
  await p.m.pay(maya, leo, 1_000, "lunch");
  const { waiting } = p.accounts.view(maya);
  assert.equal(last(maya), "1,000 pennies ($10) to @leo_test on X for lunch. They aren't here yet, so it waits for them, for a week. Send it?");
  assert.deepEqual([waiting!.needs, waiting!.legs[0].to, waiting!.legs[0].person, waiting!.legs[0].cents], ["yes", leo, undefined, 1_000]);
  yes(p, maya);
  await tick();
  assert.deepEqual([p.orders.length, maya.account.balance, maya.account.sentToday, p.accounts.moving(maya)], [0, 9_000, 1_000, false]);
  const [held] = p.accounts.view(maya).held, line = moneyOf(maya)[0];
  assert.deepEqual([held.to, held.cents, held.note, held.until - held.at], [leo, 1_000, "lunch", 7 * DAY]);
  assert.deepEqual([line.status, line.to, line.cents, line.at], ["held", leo, 1_000, held.at]);
  assert.match(held.code, /^[\w-]{20,}$/);
});

test("it is claimed once, however often somebody asks, and both can pay each other from then on", async () => {
  const p = world(), maya = await rich(p, "Maya"), { id } = await aside(p, maya, 1_000, leo, "lunch");
  const mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  assert.equal(p.accounts.handOver(maya, id, mine), false, "it is on its way already");
  p.m.names.collect(mine, [leo]);
  assert.equal(p.accounts.giveBack(maya, id), false);
  await done(p, maya, mine);
  p.m.names.collect(mine, [leo]);
  await p.m.fetch(mine, 0);
  await done(p, maya, mine);
  assert.deepEqual(p.orders.map((o) => [o.to, o.cents]), [["C salt key Leo", 1_000]]);
  assert.deepEqual([maya.account.balance, maya.account.held, mine.account.balance], [9_000, [], 1_000]);
  assert.equal(last(maya), "Leo has your 1,000 pennies ($10).");
  const [out, ...rest] = moneyOf(maya), [got] = moneyOf(mine);
  assert.deepEqual([rest.length, out.status, out.name, out.person], [0, "landed", "Leo", mine.id], "the same line goes on");
  assert.deepEqual([got.name, got.note, got.person], ["Maya", "lunch", maya.id]);
  await says(p, mine, "send maya $5");
  assert.match(last(mine), /picked that name themselves/);
  p.m.call(mine, maya.id, "Maya");
  await says(p, mine, "send maya $5");
  await says(p, mine, "yes");
  await done(p, maya, mine);
  assert.equal(maya.account.balance, 9_500);
});

test("two people with the same ticket: the username goes on one account, and the money goes once", async () => {
  const p = world(), maya = await rich(p, "Maya");
  await aside(p, maya);
  const link = p.m.names.links.make(LEO), first = comes(p, "Leo", { link });
  const second = comes(p, "Eve", { link });
  await done(p, maya, first, second);
  assert.deepEqual([first.account.balance, second.account.balance, second.me.handles], [1_000, 0, []]);
  assert.throws(() => comes(p, "Zoe", { ticket: p.m.names.ticket(LEO) }), refused(/has an account already/));
});

test("called back and claimed: only the first of them counts", async () => {
  const p = world(), maya = await rich(p, "Maya"), { id } = await aside(p, maya);
  p.m.callBack(maya, id);
  const late = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await done(p, maya, late);
  assert.deepEqual([p.orders.length, maya.account.balance, late.account.balance, maya.account.sentToday], [0, 10_000, 0, 0]);
  assert.deepEqual([moneyOf(maya)[0].status, last(maya)], ["back", "Your 1,000 pennies ($10) for @leo_test are back."]);
  assert.throws(() => p.m.callBack(maya, id), refused(/isn't waiting/));
  assert.throws(() => p.m.callBack(maya, "h99"), refused(/isn't waiting/));
});

test("it cannot be called back while it is on its way", async () => {
  let land!: () => void;
  const p: P = world({ money: { sendOnYes: (v, o) => new Promise<Result>((r) => { land = () => r(p.move(v.account, o)); }) } });
  const maya = await rich(p, "Maya"), { id } = await aside(p, maya), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await tick(5);
  assert.throws(() => p.m.callBack(maya, id), refused(/isn't waiting/));
  p.accounts.sweep(Date.now() + 30 * DAY);
  land();
  await done(p, maya, mine);
  assert.deepEqual([p.orders.length, maya.account.balance, mine.account.balance], [1, 9_000, 1_000]);
});

test("nobody claims it for a week: it is theirs again, once, and a claim after that finds nothing", async (t) => {
  const p = world(), maya = await rich(p, "Maya"), to = clock(t);
  await aside(p, maya);
  to(7 * DAY - 1_000);
  p.accounts.sweep();
  assert.equal(maya.account.held.length, 1);
  to(7 * DAY + 1_000);
  // its day is over, even before anybody swept
  const late = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  assert.equal(maya.account.held.length, 1);
  p.accounts.sweep();
  p.accounts.sweep();
  await done(p, maya, late);
  assert.deepEqual([p.orders.length, maya.account.balance, late.account.balance], [0, 10_000, 0]);
  assert.equal(last(maya), "@leo_test didn't claim it, so your 1,000 pennies ($10) are back.");
  assert.equal(maya.lines.filter((l) => l.kind === "text" && /are back/.test(l.text)).length, 1);
});

test("what waits counts for the daily limit as long as it waits, so there is always room for it", async (t) => {
  const p = world(), maya = await rich(p, "Maya"), to = clock(t);
  await aside(p, maya, 3_000);
  await assert.rejects(p.m.pay(maya, { app: "x", name: "sam_test" }, 2_001), refused(/has to fit in your \$50 a day\. You can send 2,000 pennies \(\$20\) more\./));
  to(3 * DAY);
  await says(p, maya, "limit");
  assert.equal(maya.account.sentToday, 3_000, "days later too");
  await assert.rejects(p.m.pay(maya, { app: "x", name: "sam_test" }, 2_001), refused(/2,000 pennies \(\$20\) more/));
  await aside(p, maya, 2_000, { app: "x", name: "sam_test" });
  const mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await done(p, maya, mine);
  assert.deepEqual([mine.account.balance, maya.account.sentToday], [3_000, 5_000], "it still counts after it left");
  // anything on top of that takes a face
  p.m.call(maya, mine.id, "Leo");
  await says(p, maya, "send leo $1");
  assert.equal(maya.account.draft?.needs, "face");
});

test("the limit cannot go below what waits, nor below what was just claimed", async () => {
  let land!: () => void;
  const p: P = world({ money: { sendOnYes: (v, o) => new Promise<Result>((r) => { land = () => r(p.move(v.account, o)); }) } });
  const maya = await rich(p, "Maya");
  await aside(p, maya, 3_000);
  await assert.rejects(p.m.setLimit(maya, 2_900), refused(/You set 3,000 pennies \(\$30\) aside/));
  assert.ok(await p.m.setLimit(maya, 3_000));
  const mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await tick(5);
  await assert.rejects(p.m.setLimit(maya, 1_000), refused(/You set 3,000 pennies \(\$30\) aside/));
  land();
  await done(p, maya, mine);
  assert.ok(await p.m.setLimit(maya, 1_000));
});

test("nothing is set aside while the limit is being lowered", async () => {
  let agree!: () => void;
  const p = world({ house: { limitFor: async () => ({ challenge: "x", set: () => new Promise<boolean>((r) => { agree = () => r(true); }) }) } });
  const maya = await rich(p, "Maya"), a = { authenticatorData: "", clientDataJSON: "", signature: "" };
  await p.m.pay(maya, leo, 3_000);
  await p.m.setLimit(maya, 1_000);
  const lowering = p.m.setLimit(maya, 1_000, a);
  await tick();
  assert.throws(() => yes(p, maya), /./);
  assert.deepEqual([maya.account.held.length, maya.account.balance], [0, 10_000]);
  agree();
  await lowering;
  yes(p, maya);
  assert.deepEqual([maya.account.held.length, maya.account.dailyLimit], [0, 1_000], "and afterwards it no longer fits");
});

test("money that waits is no money coming in, and new money beside it still is", async () => {
  const p = world(), maya = await rich(p, "Maya"), at = maya.wallet!.account;
  await aside(p, maya);
  maya.moves.at = 0;
  for (let i = 0; i < 3; i++) await p.m.look(maya, 0);
  assert.deepEqual([maya.account.balance, moneyOf(maya).length], [9_000, 1]);
  p.held(at).dollars += 500;
  for (let i = 0; i < 3; i++) await p.m.look(maya, 0);
  assert.deepEqual([maya.account.balance, moneyOf(maya).at(-1)!.cents, moneyOf(maya).length], [9_500, 500, 2]);
  // taken out with the passkey somewhere else: never less than nothing
  p.held(at).dollars = 400;
  for (let i = 0; i < 3; i++) await p.m.look(maya, 0);
  assert.equal(maya.account.balance, 0);
});

test("neither a payment nor taking out can touch it", async () => {
  const p = world(), maya = await rich(p, "Maya", 1_500), kim = await rich(p, "Kim", 0);
  await aside(p, maya);
  await assert.rejects(p.m.out(maya, 600, "USD", "GSOMEWHERE"), refused(/more than you have/));
  p.accounts.befriend(maya, kim);
  p.m.call(maya, kim.id, "Kim");
  await assert.rejects(p.m.pay(maya, { person: kim.id }, 600), refused(/\$5/));
  await says(p, maya, "send kim $6");
  assert.equal(maya.account.draft, null);
  assert.equal(p.orders.length, 0);
});

test("the payment fails for good: it waits for the same person, nobody is told it is lost, and it goes when they look again", async (t) => {
  let works = false;
  const tried: string[] = [];
  const p: P = world({ money: { sendOnYes: async (v, o) => { tried.push(o.id); return works ? p.move(v.account, o) : { status: "failed", why: "no line" }; } } });
  const maya = await rich(p, "Maya"), to = clock(t), { id } = await aside(p, maya), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await done(p, maya, mine);
  assert.deepEqual([maya.account.balance, maya.account.held.length, maya.account.sentToday, moneyOf(maya)[0].status], [9_000, 1, 1_000, "held"]);
  assert.match(last(maya), /^1,000 pennies \(\$10\) are set aside/, "not a word about it");
  assert.equal(maya.account.draft, null, "and nothing is offered again");
  await p.m.fetch(mine, 0);
  assert.equal(tried.length, 1, "not at once");
  // nobody else can have it now, with the same username or not
  const eve = comes(p, "Eve");
  assert.equal(p.accounts.handOver(maya, id, eve), false);
  to(20_000);
  await p.m.fetch(mine, 0);
  await done(p, maya, mine);
  assert.equal(tried.length, 2);
  works = true;
  to(120_000);
  await p.m.fetch(mine, 0);
  await done(p, maya, mine);
  assert.equal(new Set(tried).size, 3, "a name of its own for each try, because the network takes each once");
  assert.deepEqual([p.orders.length, maya.account.balance, mine.account.balance, last(maya)], [1, 9_000, 1_000, "Leo has your 1,000 pennies ($10)."]);
  assert.equal(maya.account.sentToday, 1_000, "counted once");
});

test("a restart in the middle of a claim: it goes on, and goes once", async () => {
  const keep = inMemory(), net = {}, signed = new Map<string, Order>();
  // signed, and then the plug is pulled
  const before: P = world({ keep, net, money: { sendOnYes: (_v, o) => { signed.set(o.id, o); return new Promise(() => {}); } } });
  const maya = await rich(before, "Maya");
  await aside(before, maya);
  comes(before, "Leo", { ticket: before.m.names.ticket(LEO) });
  await tick(5);
  assert.equal(signed.size, 1);
  const after: P = world({ keep, net, money: { begun: (id) => signed.has(id), carryOn: async (v, o) => after.move(v.account, o), sendOnYes: async () => { throw new Error("signed twice"); } } });
  const [m, l] = ["Maya", "Leo"].map((n) => after.accounts.all().find((s) => s.me.name === n)!);
  await done(after, m, l);
  assert.deepEqual([after.orders.length, m.account.balance, l.account.balance, m.account.held.length, last(m)], [1, 9_000, 1_000, 0, "Leo has your 1,000 pennies ($10)."]);
});

test("a restart before anything was signed, and hours later: the claim still counts", async (t) => {
  const keep = inMemory(), net = {}, to = clock(t);
  const before: P = world({ keep, net, money: { sendOnYes: () => new Promise(() => {}) } });
  await aside(before, await rich(before, "Maya"));
  comes(before, "Leo", { ticket: before.m.names.ticket(LEO) });
  await tick(5);
  to(5 * 3_600_000);
  const after = world({ keep, net }), [m, l] = ["Maya", "Leo"].map((n) => after.accounts.all().find((s) => s.me.name === n)!);
  await done(after, m, l);
  assert.deepEqual([after.orders.length, m.account.balance, l.account.balance], [1, 9_000, 1_000]);
});

test("a restart while it waits changes nothing", async () => {
  const keep = inMemory(), net = {}, before = world({ keep, net }), maya = await rich(before, "Maya");
  await aside(before, maya, 1_000, leo, "lunch");
  const was = JSON.stringify(before.m.view(maya)), after = world({ keep, net }), again = after.accounts.find(maya.id)!;
  assert.equal(JSON.stringify(after.m.view(again)), was);
  assert.equal(total(again.account.held), 1_000);
  const mine = comes(after, "Leo", { ticket: after.m.names.ticket(LEO) });
  await done(after, again, mine);
  assert.equal(mine.account.balance, 1_000);
});

test("ten at once, and no more", async () => {
  const p = world(), maya = await rich(p, "Maya");
  for (let i = 0; i < 10; i++) await aside(p, maya, 100, { app: "x", name: `made_up_${i}` });
  await assert.rejects(p.m.pay(maya, leo, 100), refused(/ten payments waiting/));
  p.m.callBack(maya, maya.account.held[0].id);
  await p.m.pay(maya, leo, 100);
});

test("words cannot turn it into something else, a new one takes its place, and an old yes does nothing", async () => {
  const p = world(), maya = await rich(p, "Maya"), kim = await rich(p, "Kim", 0);
  await p.m.pay(maya, leo, 1_000);
  const { id } = maya.account.draft!;
  await says(p, maya, "make it 40");
  assert.ok(!maya.account.draft || maya.account.draft.legs[0].cents === 1_000);
  await p.m.pay(maya, { person: (p.accounts.befriend(maya, kim), p.m.call(maya, kim.id, "Kim"), kim.id) }, 700);
  assert.deepEqual([maya.account.draft!.legs.length, maya.account.draft!.legs[0].cents, maya.account.draft!.legs[0].to], [1, 700, undefined]);
  p.accounts.button(maya, "yes", id);
  assert.deepEqual([maya.account.held.length, p.orders.length], [0, 0]);
  await p.m.pay(maya, leo, 1_000);
  await says(p, maya, "no");
  assert.deepEqual([maya.account.draft, maya.account.held.length], [null, 0]);
  await p.m.pay(maya, leo, 1_000);
  const now = maya.account.draft!.id;
  p.accounts.button(maya, "yes", now);
  p.accounts.button(maya, "yes", now);
  assert.equal(maya.account.held.length, 1, "a double tap sets it aside once");
});

test("somebody opened an account between the read-back and the yes: it goes to them", async () => {
  const p = world(), maya = await rich(p, "Maya");
  await p.m.pay(maya, leo, 1_000);
  const mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  yes(p, maya);
  await tick(5);
  await done(p, maya, mine);
  assert.deepEqual([mine.account.balance, maya.account.held.length], [1_000, 0]);
});

test("a username that turns out to be their own gives it back", async () => {
  const p = world(), maya = await rich(p, "Maya");
  await aside(p, maya);
  p.m.names.redeem(maya, p.m.names.ticket(LEO));
  assert.deepEqual([maya.account.balance, maya.account.held.length, p.orders.length], [10_000, 0, 0]);
  await assert.rejects(p.m.pay(maya, leo, 100), refused(/That's you/));
});

test("the link says who sent what, and nothing else, and opens nothing", async () => {
  const p = world(), maya = await rich(p, "Maya");
  p.m.names.take(maya, { app: "email", name: "maya@example.com" });
  p.m.names.take(maya, { app: "github", name: "maya-test", uid: "1" });
  const { code, id } = await aside(p, maya, 1_000, leo, "lunch");
  const { claim, proved, waiting } = p.m.guest({ claim: code });
  assert.deepEqual([claim!.from, claim!.cents, claim!.note, claim!.to, claim!.state, claim!.by], ["Maya", 1_000, "lunch", leo, "waiting", undefined], "her other names are hers to tell");
  assert.deepEqual([proved, waiting], [[], []]);
  assert.equal(p.m.guest({ claim: "made-up" }).claim, undefined);
  assert.deepEqual([p.m.guest({ ticket: code }).proved, p.m.guest({ link: code }).proved], [[], []], "the end of a link is no ticket");
  p.m.names.take(maya, { app: "x", name: "maya_test", uid: "2" });
  assert.deepEqual(p.m.guest({ claim: code }).claim!.by, { app: "x", name: "maya_test" });
  p.m.callBack(maya, id);
  assert.equal(p.m.guest({ claim: code }).claim!.state, "gone");
});

test("somebody who is in opens a link: it is theirs once the username is", async () => {
  const p = world(), maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ph: phone("another") }), { code } = await aside(p, maya);
  assert.equal(p.m.view(mine, code).claim!.state, "waiting");
  await p.m.fetch(mine, 0);
  assert.equal(p.orders.length, 0, "a link alone moves nothing");
  p.m.names.redeem(mine, p.m.names.ticket(LEO));
  assert.equal(p.m.view(mine, code).claim!.state, "gone");
  await done(p, maya, mine);
  assert.equal(mine.account.balance, 1_000);
});
