import assert from "node:assert/strict";
import { test } from "node:test";
import { inMemory, type Keep } from "../keep.ts";
import type { Result } from "../pay/send.ts";
import { lands, last, meet, moneyOf, pretend, RATE, RECEIPT, saidTo, tick, types } from "../pretend.ts";
import type { Money } from "./accounts.ts";
import { household } from "./address.ts";
import { codeIn, createCodes, GOOD_FOR } from "./link.ts";

const NOTHING = { authenticatorData: "", clientDataJSON: "", signature: "" };

test("Ada says yes and it lands with Maya, and only Ada has a receipt", async () => {
  const { accounts, ada, maya, paid } = pretend();
  await types(accounts, ada, "send maya $20 for dinner");
  const { waiting, lines } = accounts.view(ada), asked = lines.at(-1)!;
  assert.equal(asked.kind === "text" && asked.asks, waiting!.id);
  await types(accounts, ada, "yh");
  assert.equal(accounts.view(ada).moving, true);
  await lands(accounts, ada);
  assert.equal(last(ada), "Sent. Maya has it.");
  assert.deepEqual(paid, ["maya 2000"]);
  const [out, got] = [moneyOf(ada)[0], moneyOf(maya)[0]];
  assert.deepEqual([out.receipt, out.eurCents, got.dir, got.name, got.eurCents, got.receipt], [RECEIPT, undefined, "in", "Ada", undefined, undefined]);
  assert.deepEqual([accounts.view(ada).balance, maya.account.balance, maya.account.euros], [8_000, 2_000, 0]);
});

test("two people at once keep their own money and chats", async () => {
  const { accounts, ada, dad, sam } = pretend();
  meet(dad, sam);
  dad.account.balance = 5_000;
  await Promise.all([types(accounts, ada, "send sam $20"), types(accounts, dad, "send sam $5 for coffee")]);
  await Promise.all([types(accounts, ada, "yes"), types(accounts, dad, "yes")]);
  await lands(accounts, ada, dad, sam);
  assert.deepEqual([ada, dad, sam].map((s) => s.account.balance), [8_000, 4_500, 2_500]);
  assert.deepEqual(moneyOf(sam).map((l) => l.name).sort(), ["Ada", "Dad"]);
});

test("a yes cannot approve a payment that was offered while it was on its way", async () => {
  let rate = async () => RATE;
  const { accounts, ada, paid } = pretend({ market: () => rate(), sendOnYes: async () => ({ status: "failed", why: "rate moved" }) });
  await types(accounts, ada, "send maya $20");
  await types(accounts, ada, "yes");
  // typed while nothing was waiting on the screen, and still waiting for the rate when the payment comes back
  assert.equal(accounts.view(ada).waiting, null);
  let go = () => {};
  const slow = new Promise<void>((r) => { go = r; }), now = rate;
  rate = async () => { await slow; return now(); };
  const yes = types(accounts, ada, "yes");
  rate = now;
  await lands(accounts, ada);
  const offered = accounts.view(ada).waiting;
  assert.ok(offered);
  go();
  await yes;
  assert.deepEqual([accounts.view(ada).waiting?.id, paid.length], [offered.id, 0]);
  assert.match(last(ada)!, /^Still waiting: 2,000 pennies \(\$20\) to Maya\./);
});

test("an old button does nothing, and a double tap pays once", async () => {
  const { accounts, ada, paid } = pretend();
  await types(accounts, ada, "send maya $20");
  const old = accounts.view(ada).waiting!.id;
  await types(accounts, ada, "make it 15");
  accounts.button(ada, "yes", old);
  assert.deepEqual(paid, []);
  const { id } = accounts.view(ada).waiting!;
  accounts.button(ada, "yes", id);
  accounts.button(ada, "yes", id);
  await lands(accounts, ada);
  assert.deepEqual(paid, ["maya 1500"]);
});

test("no connection: says so, gives the money back, and one yes tries again", async () => {
  let down = true;
  const { accounts, ada, maya } = pretend({ sendOnYes: async () => (down ? { status: "failed", why: "no line" } : { status: "landed", receipt: "r" }) });
  await types(accounts, ada, "send maya $20 for dinner");
  await types(accounts, ada, "yes");
  await lands(accounts, ada);
  assert.deepEqual(saidTo(ada).slice(-2), ["I can't get through right now. Your 2,000 pennies ($20) never left.", "2,000 pennies ($20) to Maya for dinner. Send it?"]);
  assert.deepEqual([ada.account.balance, moneyOf(maya).length], [10_000, 0]);
  down = false;
  await types(accounts, ada, "yes");
  await lands(accounts, ada);
  assert.equal(last(ada), "Sent. Maya has it.");
});

test("slow: says it does not know, refuses a repeat, and tells the truth in the end", async () => {
  let finish: (r: Result) => void = () => {};
  const { accounts, ada, maya } = pretend({ sendOnYes: (_from, _o, tell) => { tell.leaving(); tell.slow(); return new Promise((r) => { finish = r; }); } });
  await types(accounts, ada, "send maya $20");
  await types(accounts, ada, "yes");
  await tick();
  assert.equal(last(ada), "The network is slow. I don't know yet if Maya has it. I'll text you when I do.");
  await types(accounts, ada, "send maya $20");
  assert.equal(last(ada), "2,000 pennies ($20) to Maya are still on the way. I won't send it twice.");
  await types(accounts, ada, "did maya get it");
  assert.match(last(ada)!, /^I can't tell yet/);
  assert.equal(moneyOf(maya).length, 0);
  finish({ status: "landed", receipt: "r", eurCents: 1_869 });
  await lands(accounts, ada);
  assert.equal(last(ada), "Sent. Maya has it.");
});

test("the rate moved: nothing goes until a new yes to the new euros", async () => {
  let rateMicros = RATE.rateMicros;
  const { accounts, ada, maya } = pretend({ market: async () => ({ rateMicros, fresh: true }), challengeFor: async () => ({ challenge: "x", send: async () => { rateMicros = 930_000; return { status: "failed", why: "rate moved" }; } }) });
  maya.me.coin = "EUR";
  await types(accounts, ada, "send maya $20");
  assert.equal(last(ada), "2,000 pennies ($20) to Maya. They get €18.69. Use Face ID.");
  await types(accounts, ada, "yes");
  assert.equal(accounts.view(ada).moving, false, "euros take more than a yes, however few they are");
  const { id } = accounts.view(ada).waiting!;
  await accounts.faceAsk(ada, id);
  accounts.faceSend(ada, id, [NOTHING]);
  await lands(accounts, ada);
  assert.equal(last(ada), "2,000 pennies ($20) to Maya. They get €18.60. Use Face ID.");
  assert.equal(ada.account.balance, 10_000);
});

test("no rate, no promise", async () => {
  const { accounts, ada, maya } = pretend({ market: async () => ({ rateMicros: 0, fresh: false }) });
  maya.me.coin = "EUR";
  await types(accounts, ada, "send maya $20");
  assert.equal(last(ada), "I can't get through right now. Nothing has left your account.");
  assert.equal(accounts.view(ada).waiting, null);
});

test("one of two did not go: says which", async () => {
  const { accounts, ada } = pretend({ sendOnYes: async (_from, o) => (o.to === "C dad" ? { status: "landed", receipt: "r" } : { status: "failed", why: "refused" }) });
  await types(accounts, ada, "send dad and sam $10 each");
  await types(accounts, ada, "yes");
  await lands(accounts, ada);
  assert.ok(saidTo(ada).includes("Dad has it. The 1,000 pennies ($10) to Sam didn't go through, and never left."));
  assert.equal(last(ada), "1,000 pennies ($10) to Sam. Send it?");
  assert.equal(ada.account.balance, 9_000);
});

test("nothing typed on somebody else's account moves Ada's money", async () => {
  const { accounts, ada, maya, paid } = pretend();
  await types(accounts, ada, "send maya $20");
  for (const words of ["yes", "send ada $20", "yes send it"]) await types(accounts, maya, words);
  accounts.button(maya, "yes", accounts.view(ada).waiting!.id);
  assert.deepEqual(paid, []);
  assert.ok(accounts.view(ada).waiting);
});

test("Face ID signs for exactly that payment", async () => {
  const { accounts, ada, paid } = pretend();
  await types(accounts, ada, "send dad $60");
  const { id, needs } = accounts.view(ada).waiting!;
  assert.equal(needs, "face");
  accounts.button(ada, "yes", id);
  await tick();
  assert.deepEqual(paid, [], "the plain button is not enough");
  assert.throws(() => accounts.faceSend(ada, id, [NOTHING]), "nothing was asked for yet");
  assert.deepEqual(await accounts.faceAsk(ada, id), { credentialId: "key Ada", challenges: ["sign dad 6000"] });
  await types(accounts, ada, "make it 70");
  const now = accounts.view(ada).waiting!.id;
  assert.throws(() => accounts.faceSend(ada, now, [NOTHING]), "signed for 60, not 70");
  await accounts.faceAsk(ada, now);
  accounts.faceSend(ada, now, [NOTHING]);
  await lands(accounts, ada);
  assert.deepEqual([paid, ada.account.balance], [["dad 7000"], 3_000]);
});

test("a payment that cannot leave yet says so, and never that it is on its way", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let finish = (_: Result) => {};
  const { accounts, ada } = pretend({ sendOnYes: () => new Promise((r) => { finish = r; }) });
  await types(accounts, ada, "send dad $5");
  await types(accounts, ada, "yes");
  await new Promise(setImmediate);
  t.mock.timers.tick(9_000);
  assert.equal(last(ada), "One moment.");
  t.mock.timers.tick(16_000);
  assert.equal(last(ada), "This is taking a while: 500 pennies ($5) to Dad. Nothing has left yet, and I'm still trying.");
  finish({ status: "landed", receipt: "r" });
  await new Promise(setImmediate);
  assert.equal(last(ada), "Sent. Dad has it.");
});

test("everyone in one home counts as one address", () => {
  for (const [ip, home] of [
    ["1.2.3.4", "1.2.3.4"], ["::ffff:1.2.3.4", "1.2.3.4"], ["2001:db8:0:1:aaaa::5", "2001:db8:0:1"],
    ["2001:0db8:0000:0001:bbbb:1:2:3", "2001:db8:0:1"], ["2001:db8::1", "2001:db8:0:0"], ["::1", "0:0:0:0"],
  ]) assert.equal(household(ip), home);
});

// ---------- the server stops and starts again ----------

/** The old server is gone: it never hears back about anything. */
const HANGS: Partial<Money> = { sendOnYes: () => new Promise(() => {}) };

test("after a restart the chat, the money and the waiting payment are still there", async () => {
  const { accounts, ada, keep } = pretend();
  await types(accounts, ada, "send dad $5");
  await types(accounts, ada, "yes");
  await lands(accounts, ada);
  accounts.limit(ada, 3_000);
  await types(accounts, ada, "send maya $20 for dinner");
  await tick();
  const before = accounts.view(ada);

  const back = pretend({ openFor: async () => { throw new Error("it has one"); } }, keep);
  assert.equal(JSON.stringify(back.accounts.view(back.ada)), JSON.stringify(before));
  assert.equal(back.ada.wallet!.account, "C ada");
  await types(back.accounts, back.ada, "yh");
  await lands(back.accounts, back.ada);
  assert.deepEqual([back.paid, back.ada.account.balance], [["maya 2000"], 7_500]);
});

test("stopped before anything was signed: a fresh yes still goes, an old one does not", async (t) => {
  for (const [minutes, says] of [[1, "Sent. Dad has it."], [20, "500 pennies ($5) to Dad. Send it?"]] as const) {
    const { accounts, ada, keep } = pretend(HANGS);
    await types(accounts, ada, "send dad $5");
    await types(accounts, ada, "yes");
    await tick();
    const now = Date.now() + minutes * 60_000;
    t.mock.method(Date, "now", () => now);
    const back = pretend({}, keep);
    assert.equal(back.accounts.view(back.ada).moving, true);
    await lands(back.accounts, back.ada);
    assert.equal(last(back.ada), says);
    assert.equal(back.paid.length, minutes === 1 ? 1 : 0);
    if (minutes > 1) assert.ok(saidTo(back.ada).includes("I was away for a bit. Your 500 pennies ($5) never left."));
    assert.equal(back.ada.account.balance, minutes === 1 ? 9_500 : 10_000);
    t.mock.restoreAll();
  }
});

test("stopped after it was signed: the same payment is carried on, however late, and told once", async (t) => {
  const { accounts, ada, keep } = pretend({ sendOnYes: (_from, o, tell) => { tell.leaving(); if (o.to === "C dad") return Promise.resolve({ status: "landed", receipt: "d" }); tell.slow(); return new Promise(() => {}); } });
  await types(accounts, ada, "send dad and maya $10 each");
  await types(accounts, ada, "yes");
  await tick();
  assert.equal(moneyOf(ada).filter((l) => l.status === "unsure").length, 1);
  const now = Date.now() + 3 * 3_600_000;
  t.mock.method(Date, "now", () => now);
  const carried: string[] = [];
  const back = pretend({
    begun: (id) => id.endsWith(".1"), sendOnYes: async () => { throw new Error("never signed again"); },
    carryOn: async (from, o, tell) => { carried.push(`${from.account} ${o.to}`); tell.slow(); return { status: "landed", receipt: "m", eurCents: 934 }; },
  }, keep);
  await lands(back.accounts, back.ada);
  // Dad's was over before the stop, so nobody touches it
  assert.deepEqual(carried, ["C ada C maya"]);
  assert.equal(last(back.ada), "Sent. Dad and Maya have it.");
  assert.equal(saidTo(back.ada).filter((x) => /network is slow/.test(x)).length, 1);
  assert.deepEqual([moneyOf(back.maya).length, moneyOf(back.dad).length, back.ada.account.balance], [1, 1, 8_000]);
  // and once more: nothing is left to do
  await tick();
  const third = pretend({ carryOn: async () => { throw new Error("done already"); } }, keep);
  assert.equal(third.accounts.view(third.ada).moving, false);
});

test("the pay step breaks: it is done again, and the chat never gets stuck", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
  let broken = 2;
  const { accounts, ada } = pretend({ begun: () => { if (broken-- > 0) throw new Error("disk"); return false; } });
  await types(accounts, ada, "send dad $5");
  await types(accounts, ada, "yes");
  for (let i = 0; i < 4; i++) { await new Promise(setImmediate); t.mock.timers.tick(4_000); }
  await new Promise(setImmediate);
  assert.deepEqual([last(ada), accounts.view(ada).moving], ["Sent. Dad has it.", false]);
});

test("the same text sent again, because the page never heard back, is said once", async () => {
  const { accounts, ada, paid } = pretend();
  for (const [words, key] of [["send dad $5", "a"], ["send dad $5", "a"], ["yes", "b"], ["yes", "b"]]) await types(accounts, ada, words, key);
  await lands(accounts, ada);
  assert.equal(ada.lines.filter((l) => l.kind === "text" && l.from === "me").length, 2);
  assert.equal(paid.length, 1);
});

test("the daily limit is for a day", async (t) => {
  const { accounts, ada } = pretend();
  await types(accounts, ada, "send dad $40");
  await types(accounts, ada, "yes");
  await lands(accounts, ada);
  await types(accounts, ada, "send sam $20");
  assert.equal(accounts.view(ada).waiting!.needs, "face");
  const later = Date.now() + 25 * 3_600_000;
  t.mock.method(Date, "now", () => later);
  await types(accounts, ada, "send sam $20");
  assert.equal(accounts.view(ada).waiting!.needs, "yes");
});

// ---------- one account in two places ----------

test("a code works once, for ten minutes, and a new one replaces it", () => {
  const codes = createCodes(inMemory()), now = 1_000_000;
  const { code } = codes.make("a", now);
  assert.equal(codeIn(code), code);
  assert.equal(codeIn(` ${code.toLowerCase().replace("-", "")} `), code);
  assert.deepEqual(codes.use(code, now), { chat: "a", until: now + GOOD_FOR });
  assert.equal(codes.use(code, now), null);
  const old = codes.make("a", now).code, other = codes.make("b", now).code, fresh = codes.make("a", now).code;
  assert.equal(codes.use(old, now), null);
  assert.equal(codes.use(other, now)!.chat, "b");
  assert.equal(codes.use(fresh, now + GOOD_FOR), null);
});

test("nothing people really say looks like a code", () => {
  for (const words of ["send maya", "send 2999", "SEND MAYA", "pay sam 5", "yes", "thankyou", "20 to sam", "2345 6789", "sendmaya", "maya 25", "K7QM"]) assert.equal(codeIn(words), null, words);
});

test("a linked chat is the same account, and is on one account only", async () => {
  const { accounts, ada, dad, keep } = pretend();
  assert.equal(accounts.link("K7QM-4XPD", 7, "Ada"), null);
  const { code } = accounts.linkCode(ada);
  assert.equal(accounts.link(code, 7, "Ada"), ada);
  assert.equal(accounts.link(code, 8, "Eve"), null, "used once");
  assert.deepEqual([accounts.view(ada).linked, accounts.linkedTo(8)], ["Ada", undefined]);
  await tick();
  assert.equal(pretend({}, keep).accounts.linkedTo(7)!.id, ada.id);
  // nobody can send them a code that moves their chat somewhere else
  const dads = accounts.linkCode(dad).code;
  assert.equal(accounts.link(dads, 7, "Ada"), null, "somebody else's code never takes a chat off its account");
  accounts.unlink(ada);
  assert.equal(accounts.link(dads, 7, "Ada"), dad, "and it was not used up");
  assert.deepEqual([accounts.view(ada).linked, accounts.linkedTo(7)], [undefined, dad]);
  accounts.unlink(dad);
  assert.equal(accounts.linkedTo(7), undefined);
});

// ---------- asked for in a group ----------

const leg = (to: ReturnType<typeof pretend>["dad"], more = {}) => ({ id: "one", from: "Somebody", person: { id: `m ${to.id}`, name: to.me.name, currency: "USD" as const }, cents: 1_000, ...more });

test("a payment from a group goes once, whatever is said twice", async () => {
  const { accounts, ada, dad, paid } = pretend(), lunch = leg(dad, { note: "lunch" });
  assert.equal(accounts.give(ada, dad, lunch), undefined);
  assert.equal(accounts.give(ada, dad, lunch), undefined);
  assert.equal(accounts.view(dad).moving, true);
  await lands(accounts, ada);
  assert.equal(accounts.give(ada, dad, lunch), undefined);
  await lands(accounts, ada);
  assert.deepEqual([ada.account.balance, dad.account.balance, paid], [9_000, 1_000, ["dad 1000"]]);
  const [out, got] = [moneyOf(ada)[0], moneyOf(dad)[0]];
  assert.ok(out.receipt && got.name === "Ada" && got.dir === "in" && !got.receipt);
  await types(accounts, dad, "who paid me");
  assert.equal(last(dad), "Ada sent you 1,000 pennies ($10) for lunch just now.");
  assert.equal(accounts.give(ada, dad, leg(dad, { id: "two", cents: 4_500 })), "That's over your $50 a day. You can send 4,000 pennies ($40) more today.");
  assert.equal(accounts.cannotSend(ada, 4_500), "That's over your $50 a day. You can send 4,000 pennies ($40) more today.");
  assert.equal(accounts.cannotSend(ada, 4_000), undefined);
});

test("a payment from a group that does not go: the money is back, and nothing waits for a yes", async () => {
  const { accounts, ada, dad } = pretend({ sendOnYes: async () => ({ status: "failed", why: "no line" }) });
  accounts.give(ada, dad, leg(dad));
  await lands(accounts, ada);
  assert.deepEqual([ada.account.balance, dad.account.balance, ada.account.draft, moneyOf(dad).length], [10_000, 0, null, 0]);
});

test("stopped after the friend was credited and before the sender's side was written: they have it once", async () => {
  const disk = inMemory();
  let off = false;
  // the server is gone the moment the friend's side is on disk
  const keep: Keep = { ...disk, put(kind, id, v) {
    if (off) return;
    disk.put(kind, id, v);
    off = !!(v as { account?: { got?: unknown[] } }).account?.got?.length;
  } };
  const first = pretend({}, keep);
  first.accounts.give(first.ada, first.dad, leg(first.dad));
  await lands(first.accounts, first.ada);
  assert.equal(off, true);
  const back = pretend({ begun: () => true, carryOn: async () => ({ status: "landed", receipt: "r" }) }, disk);
  assert.equal(back.accounts.view(back.ada).moving, true);
  await lands(back.accounts, back.ada);
  assert.deepEqual([back.ada.account.balance, back.dad.account.balance, moneyOf(back.dad).length, back.paid.length], [9_000, 1_000, 1, 0]);
});
