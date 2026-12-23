import assert from "node:assert/strict";
import { test } from "node:test";
import type { Result } from "../pay/send.ts";
import { createDemo, household, type Demo, type Line, type Money } from "./demo.ts";

const tick = () => new Promise((r) => setTimeout(r, 1));
const LANDED: Result = { status: "landed", receipt: "https://example.test/tx/1", eurCents: 1_870 };

function pretend(over: Partial<Money> = {}) {
  const orders: string[] = [];
  const money: Money = {
    warmUp() {}, roomForOneMore: () => true,
    market: async () => ({ rateMicros: 934_632, euroRoom: 2_300, fresh: true }),
    takeAccount: async () => ({ account: "C", owner: {} as never }),
    sendOnYes: async (_v, o) => { orders.push(`${o.id.split(".").slice(1).join(".")} ${o.person.id} ${o.cents}`); return o.eurCents != null ? LANDED : { status: "landed", receipt: "r" }; },
    challengeFor: async (_v, o) => ({ challenge: `sign ${o.person.id} ${o.cents}`, send: async () => { orders.push(`face ${o.person.id} ${o.cents}`); return { status: "landed", receipt: "r" }; } }),
    learnFace: async () => {}, passkeyFrom: () => ({ verifier: "V", publicKey: new Uint8Array(65) }),
    ...over,
  };
  return { demo: createDemo(money), orders };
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

test("starting over is a new chat, and one address cannot use up all the accounts", async () => {
  const { demo } = pretend();
  let s = demo.open("1.2.3.4");
  const first = s.id;
  for (let i = 0; i < 31; i++) { if (i) s = demo.open("1.2.3.4", s); s.texts = []; await texts(demo, s, "leo", "send dad 5"); }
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
