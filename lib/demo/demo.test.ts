import assert from "node:assert/strict";
import { test } from "node:test";
import { inMemory, type Keep } from "../keep.ts";
import type { Result } from "../pay/send.ts";
import { household } from "./address.ts";
import { createDemo, type Demo, type Line, type Money } from "./demo.ts";
import { codeIn, createCodes, GOOD_FOR } from "./link.ts";

const tick = () => new Promise((r) => setTimeout(r, 1));
const LANDED: Result = { status: "landed", receipt: "https://example.test/tx/1", eurCents: 1_870 };

function pretend(over: Partial<Money> = {}, keep: Keep = inMemory()) {
  const orders: string[] = [];
  let accounts = 0;
  const money: Money = {
    warmUp() {}, roomForOneMore: () => true,
    market: async () => ({ rateMicros: 934_632, euroRoom: 2_300, fresh: true }),
    takeAccount: async () => ({ account: `C${++accounts}`, salt: "salt", owner: {} as never }),
    visitorFrom: (o) => ({ ...o, owner: {} as never }), begun: () => false, carryOn: async () => { throw new Error("nothing to carry on"); },
    sendOnYes: async (_v, o) => { orders.push(`${o.id.split(".").slice(1).join(".")} ${o.person.id} ${o.cents}`); return o.eurCents != null ? LANDED : { status: "landed", receipt: "r" }; },
    challengeFor: async (_v, o) => ({ challenge: `sign ${o.person.id} ${o.cents}`, send: async () => { orders.push(`face ${o.person.id} ${o.cents}`); return { status: "landed", receipt: "r" }; } }),
    learnFace: async () => {}, passkeyFrom: () => ({ verifier: "V", publicKey: new Uint8Array(65) }),
    ...over,
  };
  return { demo: createDemo(money, keep), orders, keep };
}
type S = ReturnType<Demo["open"]>;
/** Someone typing with Penny's newest read-back in front of them. */
const texts = (demo: Demo, s: S, from: "leo" | "maya", words: string) => { const on = demo.view(s).waiting?.id; return demo.text(s, from, words, (id) => id === on); };
const last = (lines: Line[]) => lines.findLast((l) => l.kind === "text")?.text;
const money = (lines: Line[]) => lines.filter((l) => l.kind === "money");
async function settledDown(demo: Demo, s: S) { while (demo.view(s).moving) await tick(); }

test("Leo says yes and it lands in Maya's chat with a receipt", async () => {
  const { demo, orders } = pretend();
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20 for dinner");
  const { waiting, leo } = demo.view(s);
  assert.equal(leo.at(-1)!.kind === "text" && (leo.at(-1) as { asks?: string }).asks, waiting!.id);
  await texts(demo, s, "leo", "yh");
  assert.equal(demo.view(s).moving, true);
  await settledDown(demo, s);
  assert.equal(last(s.leo), "Sent. Maya has it.");
  assert.deepEqual(orders, ["1.0 maya 2000"]);
  const got = money(s.maya)[0];
  assert.ok(got.kind === "money" && got.eurCents === 1_870 && got.receipt === "https://example.test/tx/1");
  assert.equal(demo.view(s).balance, 8_000);
});

test("two visitors at once keep their own money and chats", async () => {
  const { demo } = pretend();
  const [a, b] = [demo.open(), demo.open()];
  await Promise.all([texts(demo, a, "leo", "send maya 20"), texts(demo, b, "leo", "send maya 5 for coffee")]);
  await Promise.all([texts(demo, a, "leo", "yes"), texts(demo, b, "leo", "yes")]);
  await Promise.all([settledDown(demo, a), settledDown(demo, b)]);
  assert.deepEqual([demo.view(a).balance, demo.view(b).balance], [8_000, 9_500]);
  assert.equal(money(b.maya).length, 1);
});

test("started over while Penny was looking up the rate: the yes from before pays nothing", async () => {
  let rate = () => {}, slow = false;
  const market = { rateMicros: 934_632, euroRoom: 2_300, fresh: true };
  const { demo, orders, keep } = pretend({ market: () => (slow ? new Promise((r) => { rate = () => r(market); }) : Promise.resolve(market)) });
  const s = demo.open();
  await texts(demo, s, "leo", "send dad 5");
  slow = true;
  const yes = texts(demo, s, "leo", "yes");
  demo.open(undefined, s);
  rate();
  await yes;
  await tick();
  assert.deepEqual([orders, demo.moving(s)], [[], false]);
  assert.equal(keep.get("chat", s.id), undefined);
});

test("starting over is a new chat, and one address cannot use up all the accounts", async () => {
  const { demo } = pretend();
  let s = demo.open("1.2.3.4");
  const first = s.id;
  for (let i = 0; i < 11; i++) { if (i) s = demo.open("1.2.3.4", s); s.texts = []; await texts(demo, s, "leo", "send dad 5"); }
  assert.equal(last(s.leo), "A lot of people are trying me right now. Come back in a few minutes.");
  assert.equal(demo.find(first), undefined);
  const other = demo.open("5.6.7.8");
  await texts(demo, other, "leo", "send dad 5");
  assert.equal(last(other.leo), "$5 to Dad. Send it?");
});

test("a yes cannot approve a payment that was offered while it was on its way", async () => {
  let rate = async () => ({ rateMicros: 934_632, euroRoom: 2_300, fresh: true });
  const { demo, orders } = pretend({ market: () => rate(), sendOnYes: async () => ({ status: "failed", why: "rate moved" }) });
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20");
  await texts(demo, s, "leo", "yes");
  // typed while nothing was waiting on the screen, and still waiting for the rate when the payment comes back
  assert.equal(demo.view(s).waiting, null);
  let go = () => {};
  const slow = new Promise<void>((r) => { go = r; });
  const now = rate;
  rate = async () => { await slow; return now(); };
  const yes = texts(demo, s, "leo", "yes");
  rate = now;
  await settledDown(demo, s);
  const offered = demo.view(s).waiting;
  assert.ok(offered);
  go();
  await yes;
  assert.deepEqual([demo.view(s).waiting?.id, orders.length], [offered.id, 0]);
  assert.match(last(s.leo)!, /^Still waiting: \$20 to Maya\./);
});

test("an old button does nothing, and a double tap pays once", async () => {
  const { demo, orders } = pretend();
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20");
  const old = demo.view(s).waiting!.id;
  await texts(demo, s, "leo", "make it 15");
  await demo.button(s, "yes", old);
  assert.deepEqual(orders, []);
  const id = demo.view(s).waiting!.id;
  await Promise.all([demo.button(s, "yes", id), demo.button(s, "yes", id)]);
  await settledDown(demo, s);
  assert.deepEqual(orders, ["2.0 maya 1500"]);
});

test("no connection: says so, gives the money back, and one yes tries again", async () => {
  let down = true;
  const { demo } = pretend({ sendOnYes: async () => (down ? { status: "failed", why: "no line" } : LANDED) });
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20 for dinner");
  await texts(demo, s, "leo", "yes");
  await settledDown(demo, s);
  const said = s.leo.filter((l) => l.kind === "text").map((l) => l.text);
  assert.deepEqual(said.slice(-2), ["I can't get through right now. Your $20 never left.", "$20 to Maya for dinner. She gets €18.69. Send it?"]);
  assert.equal(demo.view(s).balance, 10_000);
  assert.equal(money(s.maya).length, 0);
  down = false;
  await texts(demo, s, "leo", "yes");
  await settledDown(demo, s);
  assert.equal(last(s.leo), "Sent. Maya has it.");
});

test("slow: says it does not know, refuses a repeat, and tells the truth in the end", async () => {
  let finish: (r: Result) => void = () => {};
  const { demo } = pretend({ sendOnYes: (_v, _o, tell) => { tell.leaving(); tell.slow(); return new Promise((r) => { finish = r; }); } });
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20");
  await texts(demo, s, "leo", "yes");
  await tick();
  assert.equal(last(s.leo), "The network is slow. I don't know yet if Maya has it. I'll text you when I do.");
  await texts(demo, s, "leo", "send maya 20");
  assert.equal(last(s.leo), "$20 to Maya is still on its way. I won't send it twice.");
  await texts(demo, s, "leo", "did maya get it");
  assert.match(last(s.leo)!, /^I can't tell yet/);
  assert.equal(money(s.maya).length, 0);
  finish(LANDED);
  await settledDown(demo, s);
  assert.equal(last(s.leo), "Sent. Maya has it.");
});

test("the rate moved: nothing goes until a new yes to the new euros", async () => {
  let rateMicros = 934_632;
  const { demo } = pretend({
    market: async () => ({ rateMicros, euroRoom: 2_300, fresh: true }),
    sendOnYes: async () => { rateMicros = 930_000; return { status: "failed", why: "rate moved" }; },
  });
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20");
  await texts(demo, s, "leo", "yes");
  await settledDown(demo, s);
  assert.equal(last(s.leo), "$20 to Maya. She gets €18.60. Send it?");
  assert.equal(demo.view(s).balance, 10_000);
});

test("no rate, no promise", async () => {
  const { demo } = pretend({ market: async () => ({ rateMicros: 0, euroRoom: 0, fresh: false }) });
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20");
  assert.equal(last(s.leo), "I can't get through right now. Nothing has left your account.");
  assert.equal(demo.view(s).waiting, null);
});

test("one of two did not go: says which", async () => {
  const { demo } = pretend({ sendOnYes: async (_v, o) => (o.person.id === "dad" ? { status: "landed", receipt: "r" } : { status: "failed", why: "refused" }) });
  const s = demo.open();
  await texts(demo, s, "leo", "send dad and sam 10 each");
  await texts(demo, s, "leo", "yes");
  await settledDown(demo, s);
  assert.ok(s.leo.some((l) => l.kind === "text" && l.text === "Dad has it. The $10 to Sam didn't go through, and it never left."));
  assert.equal(last(s.leo), "$10 to Sam. Send it?");
  assert.equal(demo.view(s).balance, 9_000);
});

test("nothing typed in Maya's chat moves Leo's money", async () => {
  const { demo, orders } = pretend();
  const s = demo.open();
  await texts(demo, s, "leo", "send maya 20");
  for (const t of ["yes", "send dad 20", "yes send it"]) await texts(demo, s, "maya", t);
  assert.deepEqual(orders, []);
  assert.ok(demo.view(s).waiting);
});

test("Face ID: a passkey first, then one signature for exactly that payment", async () => {
  const { demo, orders } = pretend();
  const s = demo.open();
  const answer = { authenticatorData: "", clientDataJSON: "", signature: "" };
  await texts(demo, s, "leo", "send dad 60");
  const id = demo.view(s).waiting!.id;
  assert.equal(demo.view(s).waiting!.needs, "face");
  await demo.button(s, "yes", id);
  assert.deepEqual(orders, [], "the plain button is not enough");
  assert.throws(() => demo.faceSend(s, id, [answer]));
  assert.ok("make" in (await demo.faceAsk(s, id)));
  await demo.faceLearn(s, "cred", "key");
  assert.deepEqual(await demo.faceAsk(s, id), { credentialId: "cred", challenges: ["sign dad 6000"] });
  await texts(demo, s, "leo", "make it 70");
  assert.throws(() => { demo.faceSend(s, demo.view(s).waiting!.id, [answer]); }, "signed for 60, not 70");
  const now = demo.view(s).waiting!.id;
  await demo.faceAsk(s, now);
  demo.faceSend(s, now, [answer]);
  await settledDown(demo, s);
  assert.deepEqual(orders, ["face dad 7000"]);
  assert.equal(demo.view(s).balance, 3_000);
});

test("a payment that cannot leave yet says so, and never that it is on its way", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let finish = (_: Result) => {};
  const { demo } = pretend({ sendOnYes: () => new Promise((r) => { finish = r; }) });
  const s = demo.open();
  await texts(demo, s, "leo", "send dad 5");
  await texts(demo, s, "leo", "yes");
  await new Promise(setImmediate);
  t.mock.timers.tick(9_000);
  assert.equal(last(s.leo), "One moment.");
  t.mock.timers.tick(16_000);
  assert.equal(last(s.leo), "This is taking a while. The $5 to Dad hasn't left yet. I'm still trying.");
  finish({ status: "landed", receipt: "r" });
  await new Promise(setImmediate);
  assert.equal(last(s.leo), "Sent. Dad has it.");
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
  const { demo, keep } = pretend();
  const s = demo.open("home");
  await texts(demo, s, "leo", "send dad 5");
  await texts(demo, s, "leo", "yes");
  await settledDown(demo, s);
  demo.limit(s, 3_000);
  await texts(demo, s, "leo", "send maya 20 for dinner");
  await tick();
  const before = demo.view(s);

  const back = pretend({ takeAccount: async () => { throw new Error("it has one"); } }, keep);
  const again = back.demo.find(s.id)!;
  assert.equal(JSON.stringify(back.demo.view(again)), JSON.stringify(before));
  assert.equal(again.visitor!.account, "C1");
  await texts(back.demo, again, "leo", "yh");
  await settledDown(back.demo, again);
  assert.deepEqual([back.orders, back.demo.view(again).balance], [["2.0 maya 2000"], 7_500]);
});

test("a page nobody used is not written down", async () => {
  const { demo, keep } = pretend();
  demo.open("home");
  await tick();
  assert.deepEqual(keep.all("chat"), []);
});

test("stopped before anything was signed: a fresh yes still goes, an old one does not", async (t) => {
  for (const [minutes, says] of [[1, "Sent. Dad has it."], [20, "$5 to Dad. Send it?"]] as const) {
    const { demo, keep } = pretend(HANGS);
    const s = demo.open();
    await texts(demo, s, "leo", "send dad 5");
    await texts(demo, s, "leo", "yes");
    await tick();
    const now = Date.now() + minutes * 60_000;
    t.mock.method(Date, "now", () => now);
    const back = pretend({}, keep), again = back.demo.find(s.id)!;
    assert.equal(back.demo.view(again).moving, true);
    await settledDown(back.demo, again);
    assert.equal(last(again.leo), says);
    assert.equal(back.orders.length, minutes === 1 ? 1 : 0);
    if (minutes > 1) assert.ok(again.leo.some((l) => l.kind === "text" && l.text === "I was away for a bit. Your $5 never left."));
    assert.equal(back.demo.view(again).balance, minutes === 1 ? 9_500 : 10_000);
    t.mock.restoreAll();
  }
});

test("stopped after it was signed: the same payment is carried on, however late, and told once", async (t) => {
  const { demo, keep } = pretend({ sendOnYes: (_v, o, tell) => { tell.leaving(); if (o.person.id === "dad") return Promise.resolve({ status: "landed", receipt: "d" }); tell.slow(); return new Promise(() => {}); } });
  const s = demo.open();
  await texts(demo, s, "leo", "send dad and maya 10 each");
  await texts(demo, s, "leo", "yes");
  await tick();
  assert.equal(money(s.leo).filter((l) => l.kind === "money" && l.status === "unsure").length, 1);
  const now = Date.now() + 3 * 3_600_000;
  t.mock.method(Date, "now", () => now);
  const carried: string[] = [];
  const back = pretend({
    begun: (id) => id.endsWith(".1"), sendOnYes: async () => { throw new Error("never signed again"); },
    carryOn: async (v, o, byFace, tell) => { carried.push(`${v.account} ${o.person.id} ${byFace}`); tell.slow(); return LANDED; },
  }, keep);
  const again = back.demo.find(s.id)!;
  await settledDown(back.demo, again);
  // Dad's was over before the stop, so nobody touches it
  assert.deepEqual(carried, ["C1 maya false"]);
  assert.equal(last(again.leo), "Sent. Dad and Maya have it.");
  assert.equal(again.leo.filter((l) => l.kind === "text" && /network is slow/.test(l.text)).length, 1);
  assert.deepEqual([money(again.maya).length, back.demo.view(again).balance], [1, 8_000]);
  // and once more: nothing is left to do
  await tick();
  const third = pretend({ carryOn: async () => { throw new Error("done already"); } }, keep);
  assert.equal(third.demo.view(third.demo.find(s.id)!).moving, false);
});

test("the pay step breaks: it is done again, and the chat never gets stuck", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
  let broken = 2;
  const { demo } = pretend({ begun: () => { if (broken-- > 0) throw new Error("disk"); return false; } });
  const s = demo.open();
  await texts(demo, s, "leo", "send dad 5");
  await texts(demo, s, "leo", "yes");
  for (let i = 0; i < 4; i++) { await new Promise(setImmediate); t.mock.timers.tick(4_000); }
  await new Promise(setImmediate);
  assert.deepEqual([last(s.leo), demo.view(s).moving], ["Sent. Dad has it.", false]);
});

test("Face ID cut short: the same passkey is finished, never a second one", async (t) => {
  const learned: string[] = [];
  const passkeyFrom: Money["passkeyFrom"] = (spki) => ({ verifier: spki, publicKey: new Uint8Array(65) });
  const { demo, keep } = pretend({ passkeyFrom, learnFace: async () => { throw new Error("line went"); } });
  const s = demo.open();
  await texts(demo, s, "leo", "send dad 60");
  await assert.rejects(demo.faceLearn(s, "cred", "first"));
  await assert.rejects(demo.faceLearn(s, "cred 2", "second"), { name: "PennyBusy" });
  await tick();
  const back = pretend({ passkeyFrom, learnFace: async (_v, key) => { learned.push(key.verifier); } }, keep), again = back.demo.find(s.id)!;
  assert.deepEqual(await back.demo.faceAsk(again, back.demo.view(again).waiting!.id), { credentialId: "cred", challenges: ["sign dad 6000"] });
  assert.deepEqual(learned, ["first"]);
});

test("the same text sent again, because the page never heard back, is said once", async () => {
  const { demo, orders } = pretend();
  const s = demo.open();
  const say = (words: string, key: string) => { const on = demo.view(s).waiting?.id; return demo.text(s, "leo", words, (id) => id === on, { key }); };
  await say("send dad 5", "a");
  await say("send dad 5", "a");
  assert.equal(s.leo.filter((l) => l.kind === "text" && l.from === "me").length, 1);
  await say("yes", "b");
  await say("yes", "b");
  await settledDown(demo, s);
  assert.equal(orders.length, 1);
});

test("the daily limit is for a day", async (t) => {
  const { demo } = pretend();
  const s = demo.open();
  await texts(demo, s, "leo", "send dad 40");
  await texts(demo, s, "leo", "yes");
  await settledDown(demo, s);
  await texts(demo, s, "leo", "send sam 20");
  assert.equal(demo.view(s).waiting!.needs, "face");
  const later = Date.now() + 25 * 3_600_000;
  t.mock.method(Date, "now", () => later);
  await texts(demo, s, "leo", "send sam 20");
  assert.equal(demo.view(s).waiting!.needs, "yes");
});

// ---------- one account in two places ----------

test("a code works once, for ten minutes, and a new one replaces it", () => {
  const codes = createCodes(inMemory()), now = 1_000_000;
  const { code } = codes.make("a", "leo", now);
  assert.equal(codeIn(code), code);
  assert.equal(codeIn(` ${code.toLowerCase().replace("-", "")} `), code);
  assert.deepEqual(codes.use(code, now), { chat: "a", side: "leo", until: now + GOOD_FOR });
  assert.equal(codes.use(code, now), null);
  const old = codes.make("a", "leo", now).code, maya = codes.make("a", "maya", now).code, fresh = codes.make("a", "leo", now).code;
  assert.equal(codes.use(old, now), null);
  assert.equal(codes.use(maya, now)!.side, "maya");
  assert.equal(codes.use(fresh, now + GOOD_FOR), null);
});

test("nothing people really say looks like a code", () => {
  for (const words of ["send maya", "send 2999", "SEND MAYA", "pay sam 5", "yes", "thankyou", "20 to sam", "2345 6789", "sendmaya", "maya 25", "K7QM"]) assert.equal(codeIn(words), null, words);
});

test("a linked chat is the same account, and starting over keeps it", async () => {
  const { demo, keep } = pretend();
  const s = demo.open("home");
  assert.equal(demo.link("K7QM-4XPD", 7, "Ada"), null);
  const { code } = demo.linkCode(s, "leo");
  assert.deepEqual({ ...demo.link(code, 7, "Ada")!, s: 0 }, { s: 0, side: "leo" });
  assert.equal(demo.link(code, 8, "Eve"), null);
  assert.deepEqual([demo.view(s).linked.leo, demo.linkedTo(8)], ["Ada", undefined]);
  await tick();
  assert.equal(pretend({}, keep).demo.linkedTo(7)!.s.id, s.id);
  const next = demo.open("home", s);
  assert.equal(demo.linkedTo(7)!.s, next);
  // the same Telegram on another account leaves this one
  const other = demo.open("away");
  demo.link(demo.linkCode(other, "maya").code, 7, "Ada");
  assert.deepEqual([demo.view(next).linked.leo, demo.linkedTo(7)!.side], [undefined, "maya"]);
  demo.unlink(other, "maya");
  assert.equal(demo.linkedTo(7), undefined);
});

test("one address with thousands of chats only ever pushes out its own", async () => {
  const { demo } = pretend({ roomForOneMore: () => false });
  const theirs = demo.open("somebody else");
  await texts(demo, theirs, "leo", "hi");
  const mine = Array.from({ length: 2_500 }, () => { const s = demo.open("greedy"); demo.limit(s, 1_000); return s; });
  assert.ok(demo.find(theirs.id));
  assert.equal(mine.filter((s) => demo.find(s.id)).length, 20);
});

test("full: a chat with an account or a Telegram on it is not thrown out for a new page", async () => {
  const { demo } = pretend();
  const paid = demo.open("a"), linked = demo.open("b"), empty = demo.open("c");
  await texts(demo, paid, "leo", "send dad 5");
  demo.link(demo.linkCode(linked, "leo").code, 7, "Ada");
  for (let i = 0; i < 2_100; i++) demo.open(`visitor ${i}`);
  assert.deepEqual([paid, linked, empty].map((s) => !!demo.find(s.id)), [true, true, false]);
});

const ADA = { id: "tg2", name: "Ada", photo: "", app: "telegram", currency: "USD", they: "They get" } as const;

test("one person pays another: once, whatever is said twice, and only the sender has the receipt", async () => {
  const to: (string | undefined)[] = [];
  const { demo } = pretend({ sendOnYes: async (_v, o) => { to.push(o.to); return { status: "landed", receipt: "r" }; } });
  const [a, b] = [demo.open("tg1", undefined, {}), demo.open("tg2", undefined, {})];
  const lunch = { id: "one", from: "Joel", person: ADA, cents: 1_000, note: "lunch" };
  assert.equal(demo.give(a, b, lunch), undefined);
  assert.equal(demo.give(a, b, lunch), undefined);
  assert.equal(demo.view(b).moving, true, "she cannot start over under it");
  await settledDown(demo, a);
  assert.equal(demo.give(a, b, lunch), undefined);
  await settledDown(demo, a);
  assert.deepEqual([demo.view(a).balance, demo.view(b).balance], [9_000, 11_000]);
  assert.deepEqual(to, [b.visitor!.account], "to her account, not one made up from her name");
  const [out, got] = [money(a.leo)[0], money(b.leo)[0]];
  assert.ok(out.kind === "money" && out.receipt === "r" && got.kind === "money" && got.name === "Joel" && got.dir === "in" && !got.receipt);
  // what she got can be sent on, and her day's limit is hers
  await texts(demo, b, "leo", "who paid me");
  assert.equal(last(b.leo), "Joel sent you $10 for lunch just now.");
  assert.equal(demo.give(a, b, { ...lunch, id: "two", cents: 4_500 }), "That's over your $50 a day. You can send $40 more today.");
  assert.equal(demo.cannotSend(a, 4_500), "That's over your $50 a day. You can send $40 more today.");
  assert.equal(demo.cannotSend(a, 4_000), undefined);
  assert.equal(demo.cannotSend(b, 5_000), undefined);
});

test("one person pays another and it does not go: the money is back, and nothing waits for a yes", async () => {
  const { demo } = pretend({ sendOnYes: async () => ({ status: "failed", why: "no line" }) });
  const [a, b] = [demo.open("tg1", undefined, {}), demo.open("tg2", undefined, {})];
  demo.give(a, b, { id: "one", from: "Joel", person: ADA, cents: 1_000 });
  await settledDown(demo, a);
  assert.deepEqual([demo.view(a).balance, demo.view(b).balance, a.account.draft ?? null, money(b.leo).length], [10_000, 10_000, null, 0]);
});

test("stopped after the friend was credited and before the sender's side was written: she has it once", async () => {
  const disk = inMemory();
  let off = false;
  // the server is gone the moment her side is on disk
  const keep: Keep = { ...disk, put(kind, id, v) {
    if (off) return;
    disk.put(kind, id, v);
    off = !!(v as { account?: { got?: unknown[] } }).account?.got?.length;
  } };
  const first = pretend({}, keep).demo;
  const [a, b] = [first.open("tg1", undefined, {}), first.open("tg2", undefined, {})];
  first.give(a, b, { id: "one", from: "Joel", person: ADA, cents: 1_000 });
  await settledDown(first, a);
  assert.equal(off, true);
  const { demo, orders } = pretend({ begun: () => true, carryOn: async () => ({ status: "landed", receipt: "r" }) }, disk);
  const [a2, b2] = [demo.find(a.id)!, demo.find(b.id)!];
  assert.equal(demo.view(a2).moving, true);
  await settledDown(demo, a2);
  assert.deepEqual([demo.view(a2).balance, demo.view(b2).balance, money(b2.leo).length, orders.length], [9_000, 11_000, 1, 0]);
});
