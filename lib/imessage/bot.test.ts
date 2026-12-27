import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { Money } from "../accounts/accounts.ts";
import { inMemory, type Keep } from "../keep.ts";
import type { Order, Result } from "../pay/send.ts";
import { lands, pretend, types } from "../pretend.ts";
import type { Api as TelegramApi } from "../telegram/api.ts";
import { createBot as createTelegram } from "../telegram/bot.ts";
import { SendblueSaid, type Api, type Fate } from "./api.ts";
import { createBot, parse } from "./bot.ts";
import { nameFor } from "./sender.ts";

// numbers nobody has: the ones between 555-0100 and 555-0199 are kept for films
const OURS = "+12025550100", ADA = "+12025550101", BEN = "+12025550102";
const TX = "ab".repeat(32);

// people take a moment between two texts, and tests do not
const real = Date.now;
let ahead = 0;
Date.now = () => real() + ahead;
const wait = (ms: number) => { ahead += ms; };
const soon = (ms = 1) => new Promise((r) => setTimeout(r, ms));

type Said = { to: string; text: string; handle: string; fate: Fate };
type Phone = { said: Said[]; next: number };
type How = [over?: Partial<Money>, api?: Partial<Api>, keep?: Keep, phone?: Phone, set?: { app?: string; site?: string; waits?: number[] }];
/** Sendblue, pretended. `inbox` is what its list of texts holds. */
function strange(...[over = {}, api_ = {}, keep = inMemory(), phone = { said: [], next: 1 }, set = {}]: How) {
  const paid: string[] = [], { said } = phone, inbox: Record<string, unknown>[] = [];
  const api: Api = {
    send: async (to, text) => { const handle = `out-${phone.next++}`; said.push({ to, text, handle, fate: "sent" }); return handle; },
    typing: async () => {}, fate: async (handle) => said.find((m) => m.handle === handle)?.fate ?? "lost", since: async () => inbox, ...api_,
  };
  const p = pretend({
    sendOnYes: async (_from, o: Order): Promise<Result> => { paid.push(`${o.to.slice(2)} ${o.cents}`); return { status: "landed", receipt: `https://example.test/tx/${TX}`, ...(o.eurCents != null ? { eurCents: o.eurCents } : {}) }; },
    ...over,
  }, keep);
  const { accounts } = p, bot = createBot(accounts, api, keep, { ours: OURS, look: 1, waits: [600_000], ...set });
  /** a text as Sendblue tells it */
  const row = (content: string, more: Record<string, unknown> = {}) => ({
    accountEmail: "x", content, is_outbound: false, status: "RECEIVED", message_handle: `in-${phone.next++}`, date_sent: new Date(Date.now()).toISOString(),
    from_number: ADA, number: ADA, to_number: OURS, sendblue_number: OURS, media_url: "", message_type: "message", group_id: "", participants: [ADA, OURS], service: "iMessage", ...more,
  });
  return {
    ...p, bot, phone, paid, said, inbox, row,
    drop: (content: string, more?: Record<string, unknown>) => bot.receive(row(content, more)),
    async text(content: string, more?: Record<string, unknown>) { wait(5_000); await bot.receive(row(content, more)); await bot.quiet(); },
    last: () => said.at(-1)!.text,
    words: () => said.map((m) => m.text),
    linkedTo: (number: string) => accounts.linkedTo(nameFor(number)),
  };
}
/** The same, where that number is on Ada's account already. */
function linked(...how: How) {
  const t = strange(...how);
  t.accounts.link(t.accounts.linkCode(t.ada).code, nameFor(ADA), "iMessage", "iMessage");
  return t;
}
const quietly = (t: TestContext) => { const lines: string[] = []; for (const how of ["error", "warn", "log"] as const) t.mock.method(console, how, (...a: unknown[]) => void lines.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(" "))); return lines; };

test("the first text, a read-back, a typed yes, and a receipt", async () => {
  const t = linked({}, {}, undefined, undefined, { site: "https://pennywise.test" });
  await t.text("hi");
  assert.deepEqual(t.said.map(({ to, text }) => [to, text]), [[ADA, "Hi. Who are we paying?"]]);
  await t.text("send maya $20 for dinner");
  assert.equal(t.last(), "2,000 pennies ($20) to Maya for dinner. Send it?");
  await t.text("Yes");
  assert.deepEqual(t.paid, ["maya 2000"]);
  // nothing here can be rewritten, so the payment is told once it has landed, and never as on its way
  assert.deepEqual(t.words().slice(2), ["Sent. Maya has it.", `You sent Maya 2,000 pennies ($20) for dinner.\nhttps://pennywise.test/receipt/${TX}`]);
});

test("somebody who starts with what they want gets that", async () => {
  const t = linked();
  await t.text("send dad $5");
  assert.deepEqual(t.words(), ["500 pennies ($5) to Dad. Send it?"]);
  await t.text("not now");
  await t.text("hi");
  assert.equal(t.last(), "Hi. Who are we paying?");
  for (const word of ["Start", "help"]) { await t.text(word); assert.equal(t.last(), "Tell me who and how much. Like: send maya 20 pennies, or $20 for dinner."); }
});

test("a yes counts for the last read-back only, by both clocks", async () => {
  const t = linked();
  // sent together: the yes was there before the question
  wait(5_000);
  t.drop("send maya $20");
  t.drop("yes");
  await t.bot.quiet();
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 2,000 pennies ($20) to Maya. Send it?"]);
  // it got here after the read-back, but was sent before it
  const before = Date.now();
  await t.text("make it 10");
  await t.text("yes", { date_sent: new Date(before + 4_000).toISOString() });
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 1,000 pennies ($10) to Maya. Send it?"]);
  // a phone whose clock is wrong cannot say it was later than it was
  t.drop("make it 15");
  t.drop("yes", { date_sent: new Date(Date.now() + 60_000).toISOString() });
  await t.bot.quiet();
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 1,500 pennies ($15) to Maya. Send it?"]);
  await t.text("yh");
  assert.deepEqual(t.paid, ["maya 1500"]);
});

test("a yes that got here while the read-back was going out was not to it, whatever the phone's clock says", async () => {
  let slow = 0;
  const said: string[] = [], t = linked({}, { send: async (_to, text) => { await soon(slow); said.push(text); return `h${said.length}`; }, fate: async () => "sent" });
  await t.text("send dad $5");
  slow = 30;
  wait(5_000);
  t.drop("make it 15");
  await soon(10);
  t.drop("yes", { date_sent: new Date(Date.now() + 60_000).toISOString() });
  await t.bot.quiet();
  assert.deepEqual([t.paid, said.at(-1)], [[], "Still waiting: 1,500 pennies ($15) to Dad. Send it?"]);
});

test("nobody reads and answers in half a second", async () => {
  const t = linked();
  await t.text("send dad $5");
  wait(500);
  t.drop("yes");
  await t.bot.quiet();
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 500 pennies ($5) to Dad. Send it?"]);
});

test("a reply to an older text is not a yes to the newest", async () => {
  const t = linked();
  await t.text("send maya $20");
  const old = t.said.at(-1)!.handle;
  await t.text("make it 10");
  await t.text("yes", { reply_to: { message_handle: old } });
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 1,000 pennies ($10) to Maya. Send it?"]);
  await t.text("yes", { reply_to: { message_handle: t.said.at(-1)!.handle } });
  assert.deepEqual(t.paid, ["maya 1000"]);
});

test("the same text told twice, and two yeses, pay once", async () => {
  const t = linked();
  await t.text("send dad $5");
  wait(5_000);
  const yes = t.row("yes"), said = t.said.length;
  await Promise.all([t.bot.receive(yes), t.bot.receive(yes), t.drop("yes")]);
  await t.bot.quiet();
  await t.bot.receive(yes);
  await t.bot.quiet();
  assert.deepEqual(t.paid, ["dad 500"]);
  assert.equal(t.words().slice(said).filter((x) => x === "Sent. Dad has it.").length, 1);
  // and told again to the next server
  const back = strange({}, {}, t.keep, t.phone), n = t.said.length;
  await back.bot.receive(yes);
  await back.bot.quiet();
  assert.deepEqual([back.paid, t.said.length], [[], n]);
});

test("groups, our own texts, other numbers and hearts are passed over, and nobody's number is kept", async () => {
  const t = linked();
  await t.text("send dad $5");
  const n = t.said.length;
  for (const more of [
    { group_id: "g1" }, { message_type: "group" }, { participants: [ADA, BEN, OURS] }, { is_outbound: true }, { status: "SENT" }, { from_number: OURS },
    { sendblue_number: "+12025550199" }, { message_handle: "" }, { is_reaction: true }, { from_number: "72975" }, { from_number: undefined },
  ]) await t.text("yes", more);
  for (const heart of ["Loved “$5 to Dad. Send it?”", "Liked \"$5 to Dad. Send it?\"", "Reacted 🔥 to “$5 to Dad. Send it?”"]) await t.text(heart);
  await t.text("yes", { from_number: BEN, group_id: "g1" });
  for (const junk of [null, "yes", 7, [], {}]) await t.bot.receive(junk);
  assert.deepEqual([t.paid, t.said.length], [[], n]);
  assert.equal(t.keep.all("imessage number").length, 1);
  await t.text("yes");
  assert.deepEqual(t.paid, ["dad 500"]);
});

test("an SMS does nothing, and says why at most once a minute", async () => {
  const t = linked();
  await t.text("send dad $5");
  // what somebody could send in Ada's name
  for (const service of ["SMS", "sms", "RCS", "", undefined]) await t.text("yes", { service });
  await t.text("send maya $20", { service: "SMS" });
  assert.deepEqual([t.paid, t.words().slice(1)], [[], ["SMS can be faked, so I only act on iMessage. Turn it on and send that again."]]);
  // nor can they wear out her chat with it, or hush what else we have to say there
  for (let i = 0; i < 200; i++) t.drop("yes", { service: "SMS" });
  await t.text("hello", { date_sent: new Date(Date.now() - 6 * 60_000).toISOString() });
  assert.equal(t.last(), "I was away for a bit. Say that again?");
  await t.text("yes");
  assert.deepEqual(t.paid, ["dad 500"]);
  // and no code works that way
  await t.text(t.accounts.linkCode(t.dad).code, { service: "SMS", from_number: BEN });
  assert.deepEqual([t.said.at(-1)!.to, t.last(), t.linkedTo(BEN)], [BEN, "SMS can be faked, so I only act on iMessage. Turn it on and send that again.", undefined]);
});

test("SMS in many names: twenty answers a minute, and nothing is kept of any", async () => {
  const t = strange(), name = (n: number) => `+120255501${`${n}`.padStart(2, "0")}`;
  for (let i = 1; i < 99; i++) await t.bot.receive(t.row("hi", { service: "SMS", from_number: name(i) }));
  assert.equal(t.said.length, 20);
  assert.deepEqual(["imessage number", "imessage text", "imessage chat", "imessage sent"].map((kind) => t.keep.all(kind).length), [0, 0, 0, 0]);
  wait(60_000);
  await t.bot.receive(t.row("hi", { service: "SMS", from_number: name(99) }));
  assert.equal(t.said.length, 21);
});

test("old texts, texts without a date, pictures and long ones never approve", async () => {
  const t = linked();
  await t.text("send dad $5");
  await t.text("yes", { date_sent: new Date(Date.now() - 6 * 60_000).toISOString() });
  assert.equal(t.last(), "I was away for a bit. Say that again?");
  wait(60_000);
  await t.text("yes", { date_sent: undefined });
  assert.equal(t.last(), "I was away for a bit. Say that again?");
  await t.text("yes", { media_url: "https://example.test/bill.jpg" });
  assert.deepEqual(t.words().slice(-2), ["I only read texts.", "Still waiting: 500 pennies ($5) to Dad. Send it?"]);
  await t.text("yes ".repeat(4_000));
  assert.equal(t.words().at(-2), "That's a lot. Just tell me who and how much.");
  // and the rest of a long one is not even written down
  void t.drop("yes ".repeat(4_000));
  assert.deepEqual(t.keep.all<{ text?: string }>("imessage text").map(([, x]) => x.text?.length).filter(Boolean), [301]);
  await t.bot.quiet();
  assert.deepEqual(t.paid, []);
});

test("make it 10, then yes, and only the yes got here: nothing goes", async () => {
  const t = linked();
  await t.text("send maya $20");
  wait(5_000);
  const change = t.row("make it 10");
  t.inbox.push(change);
  await t.text("yes");
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 2,000 pennies ($20) to Maya. Send it?"]);
  await t.bot.receive(change);
  await t.bot.quiet();
  assert.equal(t.last(), "1,000 pennies ($10) to Maya. Send it?");
  // a text we have, listed under another handle, is not one we miss
  t.inbox.splice(0, 1, { ...change, message_handle: "another" });
  // nor is somebody else's, an SMS, or one sent after the yes
  t.inbox.push(t.row("hi", { from_number: BEN }), t.row("no", { service: "SMS" }), t.row("no", { date_sent: new Date(Date.now() + 60_000).toISOString() }));
  await t.text("yes");
  assert.deepEqual(t.paid, ["maya 1000"]);
});

test("a yes to a read-back that never went out is not a yes", async () => {
  const t = linked();
  await t.text("send dad $20");
  await t.text("make it 30");
  for (const fate of ["lost", "going"] as const) {
    t.said.at(-1)!.fate = fate;
    await t.text("yes");
    assert.deepEqual(t.paid, []);
    assert.match(t.last(), /^Still waiting: /);
  }
  // the one before this is still on its way, and would land under it
  await t.text("yes");
  assert.deepEqual(t.paid, []);
  for (const m of t.said) if (m.fate === "going") m.fate = "sent";
  await t.text("yes");
  assert.equal(t.paid.length, 1);
});

test("a reply to the read-back itself says that it got there", async () => {
  const t = linked({}, { fate: async () => "going" });
  await t.text("send dad $5");
  await t.text("yes");
  assert.deepEqual([t.paid, t.last()], [[], "Still waiting: 500 pennies ($5) to Dad. Send it?"]);
  const two = linked({}, { fate: async () => "going" });
  await two.text("send dad $5");
  await two.text("yes", { reply_to: { message_handle: two.said.at(-1)!.handle } });
  assert.deepEqual(two.paid, ["dad 500"]);
});

test("asking Sendblue: no answer is not a yes, and not being allowed to ask is no reason to stop", async (c) => {
  const lines = quietly(c);
  const deaf = linked({}, { fate: async () => { throw new SendblueSaid(503, "status: 503"); } });
  await deaf.text("send dad $5");
  await deaf.text("yes");
  assert.deepEqual([deaf.paid, deaf.last(), lines], [[], "Still waiting: 500 pennies ($5) to Dad. Send it?", ["pocketpenny on imessage: status: 503"]]);
  const plain = linked({}, { fate: async () => null, since: async () => null });
  await plain.text("send dad $5");
  await plain.text("yes");
  assert.deepEqual(plain.paid, ["dad 500"]);
  // taken, but without a handle to ask about
  const bare = linked({}, { send: async () => undefined, fate: async () => { throw new Error("asked about nothing"); } });
  await bare.text("send dad $5");
  await bare.text("yes");
  assert.deepEqual(bare.paid, ["dad 500"]);
});

test("a text that never arrived goes once more, and a yes is then to that one", async (c) => {
  const lines = quietly(c);
  const t = linked({}, {}, undefined, undefined, { waits: [5, 5] });
  const send = t.said;
  wait(5_000);
  t.drop("send dad $5");
  while (!send.length) await soon();
  send[0].fate = "lost";
  while (send.length < 2) await soon();
  assert.deepEqual(t.words(), ["500 pennies ($5) to Dad. Send it?", "500 pennies ($5) to Dad. Send it?"]);
  await t.text("yes", { reply_to: { message_handle: send[1].handle } });
  assert.deepEqual(t.paid, ["dad 500"]);
  // twice is enough
  const u = linked({}, {}, undefined, undefined, { waits: [5, 5] });
  wait(5_000);
  u.drop("hi");
  for (let i = 0; i < 12; i++) { for (const m of u.said) m.fate = "lost"; await soon(5); }
  assert.equal(u.said.length, 2);
  assert.deepEqual(lines.splice(0), ["pocketpenny on imessage: a text did not arrive.", "pocketpenny on imessage: a text did not arrive.", "pocketpenny on imessage: a text did not arrive, twice."]);
  // not known yet at the first look
  const w = linked({}, {}, undefined, undefined, { waits: [5, 40] });
  wait(5_000);
  w.drop("send dad $5");
  while (!w.said.length) await soon();
  w.said[0].fate = "going";
  await soon(20);
  assert.equal(w.said.length, 1);
  w.said[0].fate = "lost";
  await soon(60);
  assert.equal(w.said.length, 2);
  // and one that was lost while we were stopped
  const x = linked();
  await x.text("send dad $5");
  x.said[0].fate = "lost";
  const back = strange({}, {}, x.keep, x.phone, { waits: [5] });
  await soon(40);
  assert.deepEqual(back.words(), ["500 pennies ($5) to Dad. Send it?", "500 pennies ($5) to Dad. Send it?"]);
  // an old question is not asked again under a newer one
  const v = linked({}, {}, undefined, undefined, { waits: [30] });
  await v.text("send dad $5");
  v.said[0].fate = "lost";
  await v.text("make it 7");
  await soon(60);
  await v.bot.quiet();
  assert.deepEqual(v.words(), ["500 pennies ($5) to Dad. Send it?", "700 pennies ($7) to Dad. Send it?"]);
});

test("an old question does not come back on top of a newer one", async (c) => {
  quietly(c);
  const look = { waits: [30] };
  // "did you mean Maya" is lost, and they ask for something else
  const t = linked({}, {}, undefined, undefined, look);
  await t.text("send mayo $20");
  assert.match(t.last(), /Maya/);
  t.said[0].fate = "lost";
  await t.text("send dad $5");
  await soon(60);
  await t.bot.quiet();
  assert.deepEqual([t.said.length, t.last()], [2, "500 pennies ($5) to Dad. Send it?"]);
  // and a read-back they said no to
  const u = linked({}, {}, undefined, undefined, look);
  await u.text("send dad $20");
  u.said[0].fate = "lost";
  await u.text("no");
  await u.text("send dad $5");
  await soon(60);
  await u.bot.quiet();
  assert.deepEqual([u.said.length, u.last()], [3, "500 pennies ($5) to Dad. Send it?"]);
  // nor "okay, not sent" after a payment that went
  const v = linked({}, {}, undefined, undefined, look);
  await v.text("send dad $20");
  await v.text("no");
  v.said.at(-1)!.fate = "lost";
  await v.text("send dad $20");
  await v.text("yes");
  const n = v.said.length;
  await soon(60);
  await v.bot.quiet();
  assert.deepEqual([v.paid, v.said.length], [["dad 2000"], n]);
});

test("a lost read-back does not come back once the app has answered it", async (c) => {
  quietly(c);
  const t = linked({}, {}, undefined, undefined, { waits: [30] });
  await t.text("send dad $5");
  t.said.at(-1)!.fate = "lost";
  const n = t.said.length;
  await types(t.accounts, t.ada, "no");
  await soon(60);
  await t.bot.quiet();
  assert.deepEqual([t.said.length, t.paid], [n, []]);
});

test("a text Sendblue never takes does not hold up the ones after it", async (c) => {
  quietly(c);
  const said: string[] = [];
  const t = linked({}, { send: async (_to, text) => { if (text.startsWith("500 pennies")) throw new SendblueSaid(400, "send: 400", true); said.push(text); return undefined; } });
  await t.text("send dad $5");
  await t.text("how much do i have");
  await t.text("send dad $6");
  assert.deepEqual(said, ["You have 10,000 pennies ($100).", "Still waiting: 500 pennies ($5) to Dad. Send it?", "600 pennies ($6) to Dad. Send it?"]);
});

test("a receipt that was lost comes back, also when Sendblue is away just then, or the server stops", async (c) => {
  quietly(c);
  const receipt = `You sent Dad 500 pennies ($5).\nhttps://example.test/tx/${TX}`;
  let away = false;
  const phone: Phone = { said: [], next: 1 };
  const send = async (to: string, text: string) => { if (away) throw new SendblueSaid(503, "send: 503"); const handle = `out-${phone.next++}`; phone.said.push({ to, text, handle, fate: "sent" }); return handle; };
  const t = linked({}, { send }, undefined, phone, { waits: [30] });
  await t.text("send dad $5");
  await t.text("yes");
  assert.equal(t.last(), receipt);
  t.said.at(-1)!.fate = "lost";
  // something newer does not make it old news
  await t.text("how much do i have");
  away = true;
  await soon(60);
  assert.equal(t.last(), "You have 9,500 pennies ($95).");
  // stopped before it could be tried again
  away = false;
  const back = strange({}, { send }, t.keep, phone, { waits: [5] });
  await soon(40);
  assert.deepEqual([back.last(), back.words().filter((x) => x === receipt).length], [receipt, 2]);
  await back.bot.quiet();
  // once it has been taken it is not sent a third time
  const third = strange({}, { send }, t.keep, phone, { waits: [5] });
  await soon(40);
  assert.equal(third.words().filter((x) => x === receipt).length, 2);
});

test("stop, right after a yes: they hear how it ended when they are back", async (c) => {
  quietly(c);
  const receipt = `You sent Dad 500 pennies ($5).\nhttps://example.test/tx/${TX}`;
  // turned away at once
  let hushed = false, land = () => {};
  const said: string[] = [];
  const t = linked(
    { sendOnYes: () => new Promise((r) => { land = () => r({ status: "landed", receipt: `https://example.test/tx/${TX}` }); }) },
    { send: async (_to, text) => { if (hushed) throw new SendblueSaid(400, "send: 400 OPTED_OUT", "hushed"); said.push(text); return undefined; } });
  await t.text("send dad $5");
  wait(5_000);
  t.drop("yes");
  await soon(5);
  hushed = true;
  t.drop("stop");
  await soon(5);
  land();
  await t.bot.quiet();
  assert.deepEqual(said, ["500 pennies ($5) to Dad. Send it?"]);
  hushed = false;
  await t.text("start");
  assert.ok(said.includes("Sent. Dad has it.") && said.includes(receipt), said.join("\n"));
  assert.equal(said.filter((x) => x === receipt).length, 1);

  // or taken, and turned away after that
  const u = linked({}, {}, undefined, undefined, { waits: [30] });
  await u.text("send dad $5");
  await u.text("yes");
  for (const m of u.said.slice(1)) m.fate = "hushed";
  await soon(60);
  assert.equal(u.said.length, 3);
  await u.text("start");
  assert.equal(u.words().filter((x) => x === receipt).length, 2);
  await u.text("help");
  assert.equal(u.words().filter((x) => x === receipt).length, 2);
});

test("unlinking waits for the money, and an account the app takes away while a yes is looked at pays nothing", async () => {
  let land = () => {};
  const t = linked({ sendOnYes: () => new Promise((r) => { land = () => r({ status: "landed", receipt: `https://example.test/tx/${TX}` }); }) });
  await t.text("send dad $5");
  wait(5_000);
  t.drop("yes");
  await soon(5);
  wait(5_000);
  t.drop("unlink");
  await soon(5);
  assert.equal(t.last(), "Wait for this one to land first.");
  land();
  await t.bot.quiet();
  assert.match(t.last(), /^You sent Dad 500 pennies \(\$5\)\./);
  await t.text("unlink");
  assert.equal(t.last(), "This chat isn't on that account anymore.");

  let hold = false, looking = false;
  const u = linked({}, { fate: async () => { looking = true; while (hold) await soon(); return "sent"; } });
  await u.text("send dad $5");
  hold = true;
  looking = false;
  wait(5_000);
  u.drop("yes");
  while (!looking) await soon();
  u.accounts.unlink(u.ada);
  hold = false;
  await u.bot.quiet();
  assert.deepEqual([u.paid, u.last(), u.ada.account.balance], [[], "This chat isn't on that account anymore.", 10_000]);
});

test("a text Sendblue did not take is still owed, and one it refuses is let go", async (t) => {
  quietly(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(setImmediate); };
  let no: SendblueSaid | undefined = new SendblueSaid(0, "send: no answer");
  const said: string[] = [], p = linked({}, { send: async (_to, text) => { if (no) throw no; said.push(text); return `h${said.length}`; }, fate: async () => "sent" });
  p.drop("send dad $5");
  await settle();
  // the read-back is not on their screen, whatever they say next
  wait(5_000);
  p.drop("yes");
  await settle();
  assert.deepEqual([said, p.paid], [[], []]);
  no = undefined;
  t.mock.timers.tick(20_000);
  await settle();
  assert.deepEqual([said, p.paid], [["500 pennies ($5) to Dad. Send it?", "Still waiting: 500 pennies ($5) to Dad. Send it?"], []]);
  wait(5_000);
  p.drop("yes");
  await settle();
  assert.deepEqual([said.slice(2), p.paid], [["Sent. Dad has it.", `You sent Dad 500 pennies ($5).\nhttps://example.test/tx/${TX}`], ["dad 500"]]);
  no = new SendblueSaid(400, "send: 400", true);
  p.drop("how much do i have");
  await settle();
  no = undefined;
  t.mock.timers.tick(120_000);
  await settle();
  assert.equal(said.length, 4);
});

test("the money landed while Sendblue was away: they still hear of it, once, and nothing is paid again", async (t) => {
  quietly(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(setImmediate); };
  let away = false;
  const said: string[] = [], p = linked({}, { send: async (_to, text) => { if (away) throw new SendblueSaid(503, "send: 503"); said.push(text); return `h${said.length}`; }, fate: async () => { away = true; return "sent"; } });
  p.drop("send dad $5");
  await settle();
  wait(5_000);
  p.drop("yes");
  await settle();
  assert.deepEqual([said, p.paid], [["500 pennies ($5) to Dad. Send it?"], ["dad 500"]]);
  away = false;
  for (let i = 0; i < 4; i++) { t.mock.timers.tick(20_000); await settle(); }
  assert.deepEqual([said.slice(1), p.paid], [["Sent. Dad has it.", `You sent Dad 500 pennies ($5).\nhttps://example.test/tx/${TX}`], ["dad 500"]]);
});

// ---------- stopped and started ----------

test("stopped before a text was dealt with: the next server reads it, and stopped after a yes it pays once", async () => {
  const t = linked();
  await t.text("send dad $5");
  wait(5_000);
  // written down, and that was all there was time for
  const yes = t.row("yes"), stuck = strange({}, { fate: () => new Promise(() => {}) }, t.keep, t.phone);
  void stuck.bot.receive(yes);
  await soon(5);
  assert.deepEqual(stuck.paid, []);
  const back = strange({}, {}, t.keep, t.phone);
  await back.bot.quiet();
  assert.deepEqual([back.paid, back.last()], [["dad 500"], `You sent Dad 500 pennies ($5).\nhttps://example.test/tx/${TX}`]);
  // the yes is read once more after it was already paid
  t.keep.put("imessage text", "in-again", { chat: t.keep.all<{ chat: string }>("imessage text")[0][1].chat, sent: Date.now(), at: Date.now(), text: "yes", imessage: true });
  const third = strange({}, {}, t.keep, t.phone);
  await third.bot.quiet();
  assert.deepEqual(third.paid, []);
});

test("stopped while the money was moving: the end is told once", async () => {
  const t = linked({ sendOnYes: (_v, _o, tell) => { tell.leaving(); return new Promise(() => {}); } });
  await t.text("send dad $5");
  wait(5_000);
  t.drop("yes");
  await soon(20);
  const back = strange({ begun: () => true, carryOn: async () => ({ status: "landed", receipt: `https://example.test/tx/${TX}` }) }, {}, t.keep, t.phone);
  await back.bot.quiet();
  assert.deepEqual(back.words(), ["500 pennies ($5) to Dad. Send it?", "Sent. Dad has it.", `You sent Dad 500 pennies ($5).\nhttps://example.test/tx/${TX}`]);
  assert.deepEqual(back.paid, []);
});

test("texts that came while nobody was here are found in the list, oldest first, and once", async () => {
  const t = linked();
  await t.text("send dad $5");
  wait(5_000);
  t.inbox.push(t.row("make it 9"), t.row("make it 8", { date_sent: new Date(Date.now() - 2_000).toISOString() }), t.row("hi", { from_number: BEN, date_sent: new Date(Date.now() - 20 * 60_000).toISOString() }));
  await t.bot.catchUp();
  await t.bot.catchUp();
  await t.bot.quiet();
  assert.deepEqual(t.said.filter((m) => m.to === ADA).map((m) => m.text), ["500 pennies ($5) to Dad. Send it?", "800 pennies ($8) to Dad. Send it?", "900 pennies ($9) to Dad. Send it?"]);
  assert.deepEqual(t.said.filter((m) => m.to === BEN).map((m) => m.text), ["I was away for a bit. Say that again?"]);
  await t.bot.receive(t.inbox[0]);
  await t.bot.quiet();
  assert.equal(t.said.length, 4);
});

test("a payment that cannot go says so, and never that it went", async () => {
  const t = linked({ sendOnYes: async () => ({ status: "failed", why: "refused" }) });
  await t.text("send dad $5");
  await t.text("yes");
  assert.deepEqual(t.words().slice(1), ["That didn't go through. Your 500 pennies ($5) never left.", "500 pennies ($5) to Dad. Send it?"]);
});

// ---------- the same account as the app ----------

test("a code: a yes does not link, it's mine does, and only after the question", async () => {
  const t = strange({}, {}, undefined, undefined, { app: "https://pennywise.test/app" });
  await t.text("send dad $5");
  assert.match(t.last(), /^I don't know you yet\..*\nhttps:\/\/pennywise\.test\/app$/s);
  const { code } = t.accounts.linkCode(t.ada);
  // sent along with the code, so before anybody was asked
  wait(5_000);
  t.drop(code.toLowerCase());
  t.drop("it's mine");
  await t.bot.quiet();
  assert.equal(t.linkedTo(ADA), undefined);
  await t.text(code);
  assert.equal(t.last(), "This puts an account called Ada in this chat. Money for you here goes there, and that app shows what you text. If somebody sent you this, say no: anybody can use your name. Is it yours? Then text: it's mine");
  await t.text("yes");
  assert.deepEqual([t.last(), t.linkedTo(ADA)], ["For that one, text: it's mine", undefined]);
  await t.text("no");
  assert.equal(t.last(), "Okay, nothing changed.");
  await t.text("it’s mine");
  assert.equal(t.linkedTo(ADA), undefined);
  await t.text(code);
  await t.text("It’s mine.");
  assert.equal(t.last(), "Linked. You have 10,000 pennies ($100), the same money as in the app. 100 pennies make a dollar.");
  // a name is asked of nobody, and a number is never shown
  assert.equal(t.accounts.view(t.ada).linked, "iMessage");
  assert.ok(t.ada.lines.some((l) => l.kind === "text" && l.text === "You can text me from iMessage now, too."));
  // a yes to nothing
  await t.text("yes");
  assert.deepEqual(t.paid, []);
  // somebody else's code does nothing here now
  await t.text(t.accounts.linkCode(t.dad).code);
  assert.match(t.last(), /^This chat is on an account already\./);
  await t.text("it's mine");
  assert.equal(t.linkedTo(ADA), t.ada);
  // over the limit, a face is asked for in the app
  await t.text("send dad $60");
  assert.equal(t.last(), "6,000 pennies ($60) to Dad. That's over your $50 a day. Use Face ID, or make it 5,000 pennies ($50) or less.\nhttps://pennywise.test/app");
  await t.text("yes");
  assert.deepEqual([t.paid, t.last()], [[], "6,000 pennies ($60) to Dad. It needs Face ID, not just a yes.\nhttps://pennywise.test/app"]);
  await t.text("unlink");
  assert.equal(t.last(), "This chat isn't on that account anymore.");
});

test("it's mine has to be said as plainly as a yes to a payment", async () => {
  for (const words of ["mine?", "it's mine?", "It’s mine?!", "yes, it's mine ?", "it's mine ❌", "it's mine 🤔", "🚫 mine", "\"it's mine\"", "it's mine…", "(mine)"]) {
    const t = strange();
    await t.text(t.accounts.linkCode(t.ada).code);
    await t.text(words);
    assert.deepEqual([words, t.linkedTo(ADA), t.last()], [words, undefined, "For that one, text: it's mine"]);
    // the question is still there to be answered
    await t.text("it's mine");
    assert.equal(t.linkedTo(ADA), t.ada, words);
  }
  for (const words of ["mine", "It’s mine!", "yes, it is mine.", "its mine", "IT'S MINE"]) {
    const t = strange();
    await t.text(t.accounts.linkCode(t.ada).code);
    await t.text(words);
    assert.equal(t.linkedTo(ADA), t.ada, words);
  }
  // anything else is a text like every other, also with that word in it
  const t = strange();
  await t.text(t.accounts.linkCode(t.ada).code);
  await t.text("is it mine?");
  await t.text("whose is this, mine or yours");
  assert.equal(t.linkedTo(ADA), undefined);
});

test("it's mine, when the question never got there: it is asked again", async () => {
  const t = strange();
  await t.text(t.accounts.linkCode(t.ada).code);
  t.said.at(-1)!.fate = "lost";
  await t.text("it's mine");
  assert.deepEqual([t.said.length, t.words()[1] === t.words()[0], t.linkedTo(ADA)], [2, true, undefined]);
  // answering the first one is not answering this one
  await t.text("it's mine", { reply_to: { message_handle: t.said[0].handle } });
  assert.deepEqual([t.said.length, t.linkedTo(ADA)], [3, undefined]);
  await t.text("it's mine");
  assert.equal(t.linkedTo(ADA), t.ada);
});

test("a friend's money lands in their chat, without the way to the sender's account", async () => {
  const t = linked(), ben = { from_number: BEN };
  t.accounts.link(t.accounts.linkCode(t.maya).code, nameFor(BEN), "iMessage", "iMessage");
  // we can only write to somebody who wrote first
  await t.text("hi", ben);
  await t.text("send maya $20 for dinner");
  await t.text("yes", ben);
  assert.deepEqual(t.paid, []);
  await t.text("yes");
  await lands(t.accounts, t.ada, t.maya);
  await t.bot.quiet();
  assert.deepEqual(t.said.filter((m) => m.to === BEN).at(-1)!.text, "Ada sent you 2,000 pennies ($20) for dinner.");
});

test("beside Telegram: neither hears the other's chats, and an account is in one of them", async () => {
  const t = linked(), told: string[] = [];
  const api = (async (method: string, p: { text: string }) => { if (method === "sendMessage") told.push(p.text); return { message_id: told.length }; }) as unknown as TelegramApi;
  const telegram = createTelegram(t.accounts, api, t.keep);
  const tell = async (text: string) => { await telegram.receive({ update_id: 1, message: { message_id: 100 + told.length, date: Date.now() / 1_000, chat: { id: 7, type: "private" }, from: { id: 7, is_bot: false, first_name: "Ada" }, text } }); await telegram.quiet(); await t.bot.quiet(); };
  await t.text("send sam $6");
  await t.text("yes");
  assert.deepEqual([told, t.paid], [[], ["sam 600"]]);
  t.accounts.link(t.accounts.linkCode(t.ada).code, 7, "Ada");
  await tell("how much do i have");
  assert.equal(told.at(-1), "You have 9,400 pennies ($94).");
  assert.equal(t.last(), "This chat isn't on that account anymore.");
  // and back again. Money is told in the one it is on, and Telegram is not even asked
  await t.text(t.accounts.linkCode(t.ada).code);
  await t.text("mine");
  await telegram.quiet();
  assert.equal(told.at(-1), "This chat isn't on that account anymore.");
  const before = told.length;
  await t.text("send sam $2");
  await t.text("yes");
  await telegram.quiet();
  assert.match(t.last(), /^You sent Sam 200 pennies \(\$2\)\./);
  assert.equal(told.length, before);
});

// ---------- numbers are private ----------

test("a phone number is in no log, page, error or file, whatever goes wrong", async (c) => {
  const lines = quietly(c), keep = inMemory(), kept: string[] = [];
  const watched: Keep = { ...keep, put: (kind, id, value) => { kept.push(`${kind} ${id} ${JSON.stringify(value)}`); keep.put(kind, id, value); } };
  let n = 0;
  const t = linked({}, { send: async (to) => { if (n++ % 3 === 1) throw new Error(`could not reach ${to}`); return `h${n}`; }, typing: async (to) => { throw new Error(to); }, fate: async () => { throw new Error(ADA); } }, watched);
  for (const words of ["hi", "send dad $5", "yes", "unlink", t.accounts.linkCode(t.ada).code, "it's mine", "send maya $20", "yes"]) await t.text(words);
  await t.text("yes", { from_number: "Ada@Example.test", service: "SMS" });
  const seen = [...lines, ...kept, JSON.stringify(t.accounts.view(t.ada)), JSON.stringify(t.ada.lines), JSON.stringify(t.ada.linked)].join("\n");
  assert.ok(lines.length > 0 && kept.length > 10);
  // an SMS leaves nothing behind, not even a locked number
  assert.equal(keep.all("imessage number").length, 1);
  for (const secret of [ADA, ADA.slice(2), "2025550101", "ada@example.test"]) assert.ok(!seen.toLowerCase().includes(secret), `${secret} got out`);
});

test("a number goes when its chat is on no account anymore, and what was said is not kept beside it", async () => {
  const t = linked();
  await t.text("send dad $5");
  assert.ok(t.keep.all<{ text?: string }>("imessage text").every(([, x]) => x.text === undefined));
  wait(25 * 3_600_000);
  await t.bot.receive(null);
  const left = () => ["imessage number", "imessage text", "imessage chat", "imessage sent"].map((kind) => t.keep.all(kind).length);
  assert.deepEqual(left(), [1, 0, 1, 0]);
  await t.text("unlink");
  wait(25 * 3_600_000);
  await t.bot.receive(null);
  assert.deepEqual(left(), [0, 0, 0, 0]);
});

test("who a text is from", () => {
  const from = (from_number: unknown) => parse({ from_number, message_handle: "h", sendblue_number: OURS, service: "iMessage" }, OURS)?.who;
  assert.deepEqual(["+1 (202) 555-0101", " Ada@Example.Test ", "2025550101", "+0123456789", "a b@c.d", 12025550101].map(from), [ADA, "ada@example.test", undefined, undefined, undefined, undefined]);
});
