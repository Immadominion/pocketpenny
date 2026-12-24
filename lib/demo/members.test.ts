// Real people, on a pretend network.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { test } from "node:test";
import { inMemory, type Keep } from "../keep.ts";
import type { FaceAnswer, Order } from "../pay/send.ts";
import { createDemo, type Line, type Money, type Session } from "./demo.ts";
import { nameTrouble, tidyName } from "../brain/names.ts";
import { createMembers, isNo, type House } from "./members.ts";

const HERE = "https://penny.test";
const tick = (ms = 1) => new Promise((r) => setTimeout(r, ms));
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest();

/** A phone with a passkey on it. */
function phone(id: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spki = publicKey.export({ format: "der", type: "spki" });
  return { credentialId: id, publicKey: b64(spki), raw: new Uint8Array(spki.subarray(-65)), signs: (q: string, how: Parameters<typeof answer>[2] = {}) => answer(privateKey, q, how) };
}
function answer(key: KeyObject, question: string, { origin = HERE, type = "webauthn.get", flags = 5, host = "penny.test" } = {}): FaceAnswer {
  const client = Buffer.from(JSON.stringify({ type, challenge: question, origin })), about = Buffer.concat([sha(host), Buffer.from([flags]), Buffer.alloc(4)]);
  return { clientDataJSON: b64(client), authenticatorData: b64(about), signature: b64(sign("sha256", Buffer.concat([about, sha(client)]), key)) };
}

function pretend({ keep = inMemory(), money: more = {}, house: over = {}, most = 4 }: { keep?: Keep; money?: Partial<Money>; house?: Partial<House>; most?: number } = {}) {
  const orders: Order[] = [];
  /** what the network says each account holds */
  const net: Record<string, { dollars: number; euros: number }> = {};
  const held = (a: string) => (net[a] ??= { dollars: 0, euros: 0 });
  const move = (from: string, o: Order) => {
    orders.push(o);
    if (o.coin) held(from).euros -= o.eurCents!; else held(from).dollars -= o.cents;
    if (o.eurCents != null) held(o.to!).euros += o.eurCents; else held(o.to!).dollars += o.cents;
    return { status: "landed" as const, receipt: "r", ...(o.eurCents != null && !o.coin ? { eurCents: o.eurCents } : {}) };
  };
  const demo = createDemo({
    warmUp() {}, roomForOneMore: () => false, takeAccount: async () => { throw new Error("no"); }, learnFace: async () => { throw new Error("no"); },
    market: async () => ({ rateMicros: 934_632, fresh: true }), visitorFrom: (o) => o,
    openFor: async (_owner, salt) => ({ account: `C ${salt}`, salt }),
    begun: () => false, carryOn: async () => { throw new Error("nothing to carry on"); },
    sendOnYes: async (v, o) => move(v.account, o),
    challengeFor: async (v, o) => ({ challenge: `sign ${o.to} ${o.cents}`, send: async () => move(v.account, o) }),
    passkeyFrom: () => ({ verifier: "V", publicKey: new Uint8Array(65) }), ...more,
  }, keep);
  const m = createMembers(demo, {
    room: () => true, holds: async (a) => ({ ...held(a) }), saltFor: (id) => `salt ${id}`, addressFor: (salt) => `C ${salt}`, ownerOf: async () => null,
    openDoor: async (salt) => `G ${salt}`, carryIn: async () => 0, mayGo: async (_a, to) => (to === "GEXCHANGE" ? "memo" : to.startsWith("G") ? "yes" : "never"), nameless: (w) => b64(sha(w)), ...over,
  }, keep, { most, account: { most: 20_000 } });
  return { demo, m, orders, net, held, keep };
}
type P = ReturnType<typeof pretend>;
const join = (p: P, code: string, name: string, coin: "USD" | "EUR" = "USD", ph = phone(`key ${name}`)) => p.m.comeIn({ code, name, coin, credentialId: ph.credentialId, publicKey: ph.publicKey, origin: HERE, answer: ph.signs(p.m.ask()) });
const says = (p: P, s: Session, words: string) => { const on = p.demo.view(s).waiting?.id; return p.demo.text(s, "leo", words, (id) => id === on); };
const last = (s: Session) => (s.leo.findLast((l) => l.kind === "text") as Extract<Line, { kind: "text" }>)?.text;
const done = async (p: P, ...all: Session[]) => { while (all.some((s) => p.demo.moving(s))) await tick(); };
const refused = (words: RegExp) => (e: unknown) => isNo(e) && words.test(e.message);
/** Two people who know each other, and what the first one has. */
async function two(p: P, coin: "USD" | "EUR" = "USD", dollars = 10_000) {
  const ada = join(p, p.m.first(), "Ada"), code = p.m.invite(ada, "Benji").code, ben = join(p, code, "Ben", coin);
  await tick();
  p.held(ada.visitor!.account).dollars = dollars;
  ada.account = { ...ada.account, balance: dollars };
  return { ada, ben, code };
}

test("a passkey nobody can have is turned down at the door, and leaves nothing behind", () => {
  const p = pretend(), good = phone("k"), spki = Buffer.from(good.publicKey, "base64url"), off = Buffer.from(spki);
  off[90] ^= 1; // a point beside the curve
  for (const publicKey of ["x", "", b64(Buffer.alloc(91)), b64(off), b64(Buffer.concat([spki, Buffer.from([0])]))])
    assert.throws(() => join(p, p.m.first(), "Ada", "USD", { ...good, publicKey }), refused(/passkey/));
  assert.equal(p.demo.members().length, 0);
  join(p, p.m.first(), "Ada", "USD", good);
});

test("one account that cannot be opened does not keep Penny from starting", async () => {
  const keep = inMemory(), broken = { passkeyFrom: () => { throw new Error("not a passkey we can use"); } };
  join(pretend({ keep, money: broken }), pretend().m.first(), "Ada");
  assert.equal(pretend({ keep, money: broken }).demo.members().length, 1);
  await tick();
});

test("signing out everywhere ends other browsers, linked chats and codes that are out", async () => {
  const p = pretend(), { ada } = await two(p), [here, there] = [p.m.letIn(ada), p.m.letIn(ada)];
  assert.ok(p.demo.link(p.demo.linkCode(ada, "leo").code, 7, "somebody's Telegram"));
  const { code } = p.demo.linkCode(ada, "leo");
  p.m.signOut(ada, here, false);
  assert.deepEqual([p.m.byKey(here), p.m.byKey(there), p.demo.linkedTo(7)?.s], [undefined, ada, ada], "only this one");
  p.m.signOut(ada, there, true);
  assert.deepEqual([p.m.byKey(there), p.demo.linkedTo(7), p.demo.link(code, 8, "again")], [undefined, undefined, null]);
});

test("two names that look the same are one name", () => {
  const cyrillic = "\u0410\u043D\u0430", mixed = "\u0410da", ligature = "\uFB01na";
  assert.match(nameTrouble(cyrillic, ["Aha"]) ?? "", /too close/);
  assert.match(nameTrouble("Alma", ["AIma"]) ?? "", /too close/);
  assert.match(nameTrouble("Jos\u00E9", ["Jose"]) ?? "", /too close/);
  assert.match(nameTrouble("Ernrna", ["Emma"]) ?? "", /too close/);
  assert.match(nameTrouble("T\u0131na", ["Tina"]) ?? "", /too close/);
  for (const name of [mixed, "M\u0251y\u0251", "O\u01C0ga", "Z\u0585e", "\u13AAnna"]) assert.match(nameTrouble(name) ?? "", /one alphabet/, name);
  for (const unseen of ["\u115F", "\u1160", "\u3164", "\uFFA0"]) assert.match(nameTrouble(`Maya${unseen}${unseen}`) ?? "", /just letters/);
  for (const name of ["Ọlá", "Ɗanjuma", "Işıl", "Łukasz", "Þóra", "Нико", "Ελένη", "محمد", "অনিক", "さくら", "민준"]) assert.equal(nameTrouble(name.normalize("NFC")), undefined, name);
  assert.equal(tidyName(ligature), "Fina");
  assert.equal(nameTrouble(cyrillic, ["Ben"]), undefined, "a name in another alphabet is fine");
});

test("the first person gets in once, and everybody after that needs an invitation", async () => {
  const p = pretend();
  assert.throws(() => join(p, "made up", "Eve"), refused(/invitation/));
  const ada = join(p, p.m.first(), "ada");
  assert.equal(ada.me!.name, "Ada");
  assert.throws(() => join(p, p.m.first(), "Eve"), refused(/invitation/));
  const { code } = p.m.invite(ada, "Ben");
  assert.deepEqual(p.m.from(code), { from: "Ada" });
  join(p, code, "Ben");
  assert.throws(() => join(p, code, "Eve"), refused(/invitation/), "used once");
  assert.equal(p.m.from(code), undefined);
});

test("nothing in the file lets anybody in: not a cookie, not an invitation", async () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada"), word = p.m.letIn(ada), { code } = p.m.invite(ada, "Ben");
  const file = JSON.stringify([p.keep.all("key"), p.keep.all("invite"), p.keep.all("chat")]);
  assert.ok(!file.includes(word) && !file.includes(code));
  assert.equal(p.m.byKey(word), ada);
  assert.equal(p.m.byKey(ada.id), undefined, "the name of a chat is not a key to it");
  assert.equal(p.m.byKey("nonsense"), undefined);
  const other = p.m.letIn(ada);
  p.m.signOut(ada, word, false);
  assert.deepEqual([p.m.byKey(word), p.m.byKey(other)], [undefined, ada]);
  p.m.signOut(ada, other, true);
  assert.equal(p.m.byKey(other), undefined);
});

test("a friend is paid by the name the sender picked, and hears it from the name they picked", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  assert.deepEqual([p.m.view(ada).me.people[0].name, p.m.view(ben).me.people[0].name], ["Benji", "Ada"]);
  assert.match(last(ada), /^Benji is here, and goes by Ben\./);
  await says(p, ada, "send benji 20 for lunch");
  assert.equal(last(ada), "$20 to Benji for lunch. Send it?");
  await says(p, ada, "yes");
  await done(p, ada, ben);
  assert.deepEqual(p.orders.map((o) => [o.to, o.cents, o.eurCents]), [["C salt key Ben", 2_000, undefined]]);
  assert.deepEqual([ada.account.balance, ben.account.balance], [8_000, 2_000]);
  const got = ben.leo.at(-1)!;
  assert.ok(got.kind === "money" && got.dir === "in" && got.name === "Ada" && got.receipt === undefined);
});

test("euros land as euros for whoever wants them, and are theirs to take out", async () => {
  const p = pretend(), { ada, ben } = await two(p, "EUR");
  await says(p, ada, "send benji 20");
  assert.match(last(ada), /^\$20 to Benji\. They get €18\.69\. Send it\?$/);
  await says(p, ada, "yes");
  await done(p, ada, ben);
  assert.deepEqual([ben.account.balance, ben.account.euros], [0, 1_869]);
  await says(p, ben, "how much do i have");
  assert.equal(last(ben), "You have $0 and €18.69.");
  await says(p, ben, "send ada 5");
  assert.match(last(ben), /^You have \$0 and €18\.69\. I can only send friends dollars/);
  await p.m.out(ben, 1_869, "EUR", "GSOMEWHERE0000ELSE");
  assert.equal(last(ben), "€18.69 to GSOM…ELSE. It can't come back. Use Face ID.");
  const draft = p.demo.view(ben).waiting!;
  assert.equal(draft.needs, "face");
  await says(p, ben, "yes");
  p.demo.button(ben, "yes", draft.id);
  await tick();
  assert.equal(p.orders.length, 1, "no yes ever does it");
  const now = p.demo.view(ben).waiting!;
  await p.demo.faceAsk(ben, now.id);
  p.demo.faceSend(ben, now.id, [{ authenticatorData: "", clientDataJSON: "", signature: "" }]);
  await done(p, ben);
  assert.deepEqual([p.orders[1].to, p.orders[1].coin, p.orders[1].eurCents, p.orders[1].cents], ["GSOMEWHERE0000ELSE", "EUR", 1_869, 0]);
  assert.deepEqual([ben.account.euros, p.held(ben.visitor!.account).euros], [0, 0]);
});

test("words cannot point somebody's own money anywhere else", async () => {
  const p = pretend(), { ada } = await two(p);
  await p.m.out(ada, 5_000, "USD", "GSOMEWHERE0000ELSE");
  for (const words of ["make it 10", "send it to benji instead", "add 5 for benji", "yes"]) {
    await says(p, ada, words);
    for (const l of ada.account.draft?.legs ?? []) assert.ok(l.out || l.person.name === "Benji", words);
  }
  await done(p, ada);
  assert.ok(p.orders.every((o) => o.to !== "GSOMEWHERE0000ELSE"));
  await assert.rejects(p.m.out(ada, 99_999, "USD", "GSOMEWHERE0000ELSE"), refused(/more than you have/));
  await assert.rejects(p.m.out(ada, 100, "USD", "CNOTAPERSON"), refused(/isn't right/));
  await assert.rejects(p.m.out(ada, 100, "USD", "GEXCHANGE"), refused(/needs a memo/), "it would arrive as nobody's");
});

test("above the limit it takes a face, and nobody is sent more than the most at once", async () => {
  const p = pretend(), { ada, ben } = await two(p, "USD", 100_000);
  await says(p, ada, "send benji 60");
  assert.match(last(ada), /Use Face ID/);
  const { challenges } = (await p.demo.faceAsk(ada, p.demo.view(ada).waiting!.id)) as { challenges: string[] };
  assert.deepEqual(challenges, ["sign C salt key Ben 6000"], "the face signs for the friend's own account");
  p.demo.faceSend(ada, p.demo.view(ada).waiting!.id, [{ authenticatorData: "", clientDataJSON: "", signature: "" }]);
  await done(p, ada, ben);
  assert.equal(ben.account.balance, 6_000);
  await says(p, ada, "send benji 201");
  assert.match(last(ada), /^I can send up to \$200 at a time\./);
});

test("a name that could be mistaken for a word, or for somebody else, is not taken", () => {
  for (const name of ["Will", "Send", "Penny", "Yes", "Sam Smith", "A", "Bob2", "Euro", "Sorry", "Dollar"]) assert.ok(nameTrouble(name), name);
  for (const name of ["Ada", "Ben", "Chidi", "José", "Zoë", "Omeziri", "D'Arcy", "Søren", "Олена"]) assert.equal(nameTrouble(name), undefined, name);
  for (const [name, other] of [["Maria", "Maria"], ["maria", "Maria"], ["Mariaa", "Maria"], ["Mraia", "Maria"]]) assert.match(nameTrouble(name, [other])!, /too close to Maria/);
  assert.equal(nameTrouble("Dan", ["Dad"]), undefined);
});

test("a slip that fits two friends names neither", async () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada");
  for (const n of ["Marie", "Maria"]) join(p, p.m.invite(ada, n).code, n === "Marie" ? "Zed" : "Yan");
  await tick();
  ada.account = { ...ada.account, balance: 10_000 };
  await says(p, ada, "send mari 5");
  assert.equal(ada.account.draft, null);
  assert.doesNotMatch(last(ada), /Send it/);
});

test("somebody with an account takes an invitation, and either can end it", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  const cy = join(p, p.m.invite(ada, "Cy").code, "Cy");
  const { code } = p.m.invite(ben, "Cy");
  assert.throws(() => p.m.accept(ben, code, "Me"), refused(/your own/));
  assert.throws(() => p.m.accept(cy, code, "Adaa"), refused(/too close to Ada/));
  p.m.accept(cy, code, "Ben");
  assert.throws(() => p.m.accept(cy, code, "Ben"), refused(/invitation/));
  await says(p, ada, "send benji 5");
  p.m.remove(ben, ada.id);
  assert.equal(p.demo.view(ada).waiting, null, "what was read back for them is over");
  await says(p, ada, "yes");
  await says(p, ada, "send benji 5");
  assert.match(last(ada), /^I don't know Benji yet\. Add them in the app/);
  assert.equal(p.orders.length, 0);
});

test("there is room for only so many people", () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada");
  for (const n of ["Ben", "Cy", "Dee"]) join(p, p.m.invite(ada, n).code, n);
  assert.throws(() => join(p, p.m.invite(ada, "Eve").code, "Eve"), refused(/full/));
  const q = pretend({ house: { room: () => false } });
  assert.throws(() => join(q, q.m.first(), "Ada"), refused(/full/));
});

test("only the passkey of an account opens it on another phone", async () => {
  const p = pretend(), mine = phone("mine"), ada = join(p, p.m.first(), "Ada", "USD", mine), thief = phone("mine");
  const back = await p.m.signIn("mine", HERE, mine.signs(p.m.ask()));
  assert.equal(back, ada);
  const q = p.m.ask();
  await assert.rejects(p.m.signIn("mine", HERE, thief.signs(q)), "another key");
  assert.equal(await p.m.signIn("mine", HERE, mine.signs(q)), ada, "and that did not use the question up");
  await assert.rejects(p.m.signIn("mine", HERE, mine.signs(q)), "the same answer twice");
  await assert.rejects(p.m.signIn("mine", HERE, mine.signs(b64(Buffer.from("a question of mine")))), "a question we never asked");
  for (const how of [{ origin: "https://evil.test" }, { host: "evil.test" }, { flags: 1 }, { flags: 4 }, { type: "webauthn.create" }])
    await assert.rejects(p.m.signIn("mine", HERE, mine.signs(p.m.ask(), how)), JSON.stringify(how));
  await assert.rejects(p.m.signIn("never seen", HERE, thief.signs(p.m.ask())), refused(/don't know that passkey/));
  assert.throws(() => join(p, p.m.invite(ada, "Eve").code, "Eve", "USD", thief), "nobody else can claim it");
});

test("a question for the door can never be a payment, which is signed as 32 bytes", () => {
  assert.ok(Buffer.from(pretend().m.ask(), "base64url").length > 32);
});

test("we lost the list: whoever has the passkey finds their account, and nobody else does", async () => {
  const mine = phone("mine"), thief = phone("mine");
  const p = pretend({ house: { ownerOf: async (a) => (a === "C salt mine" ? { verifier: "V", publicKey: mine.raw } : null) } });
  await assert.rejects(p.m.signIn("mine", HERE, thief.signs(p.m.ask())));
  assert.equal(p.demo.members().length, 0);
  const back = await p.m.signIn("mine", HERE, mine.signs(p.m.ask()));
  await tick();
  assert.deepEqual([back.visitor!.account, back.passkey!.publicKey, back.me!.name], ["C salt mine", mine.publicKey, ""]);
  assert.throws(() => p.m.invite(back, "Ben"), refused(/your own name/));
  p.m.setName(back, "Ada");
  p.m.invite(back, "Ben");
});

test("nobody has an account before their passkey has worked, so no money can go where nobody can get it", async () => {
  const p = pretend(), mine = phone("mine"), code = p.m.first(), w = { code, name: "Ada", coin: "USD" as const, credentialId: "mine", publicKey: mine.publicKey, origin: HERE };
  const q = p.m.ask();
  for (const answer of [phone("mine").signs(q), mine.signs(q, { flags: 1 }), mine.signs(b64(Buffer.from("not asked"))), { authenticatorData: "", clientDataJSON: "", signature: "" }])
    assert.throws(() => p.m.comeIn({ ...w, answer }));
  assert.equal(p.demo.members().length, 0);
  const ada = p.m.comeIn({ ...w, answer: mine.signs(q) });
  assert.deepEqual(await p.m.add(ada), { address: "G salt mine" });
  assert.equal(ada.me!.door, "G salt mine");
});

test("two friends who each pay for the first time are both heard, by name", async () => {
  const p = pretend(), { ada, ben } = await two(p), cy = join(p, p.m.invite(ben, "Cy").code, "Cy");
  await tick();
  p.held(cy.visitor!.account).dollars = 5_000;
  cy.account = { ...cy.account, balance: 5_000 };
  for (const [who, words] of [[ada, "send benji 10"], [cy, "send ben 40"]] as const) { await says(p, who, words); await says(p, who, "yes"); await done(p, who, ben); }
  assert.equal(ben.account.balance, 5_000);
  assert.deepEqual(ben.leo.flatMap((l) => (l.kind === "money" ? [[l.name, l.cents]] : [])), [["Ada", 1_000], ["Cy", 4_000]]);
});

test("a payment that failed is not offered again to somebody who is not a friend any more", async () => {
  let fail!: () => void;
  const p = pretend({ money: { sendOnYes: () => new Promise((r) => { fail = () => r({ status: "failed", why: "refused" }); }) } }), { ada, ben } = await two(p);
  await says(p, ada, "send benji 20");
  await says(p, ada, "yes");
  await tick();
  p.m.remove(ben, ada.id);
  fail();
  await done(p, ada);
  assert.equal(p.demo.view(ada).waiting, null);
  assert.match(last(ada), /never left/);
});

test("cents all day are not sent, because each payment costs a fee", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  ada.account = { ...ada.account, least: 50, aDay: 3 };
  await says(p, ada, "send benji 0.01");
  assert.match(last(ada), /^The least I can send is \$0\.50\./);
  for (const n of [1, 2, 3]) { await says(p, ada, `send benji ${n}`); await says(p, ada, "yes"); await done(p, ada, ben); }
  await says(p, ada, "send benji 4");
  assert.match(last(ada), /^I can send 3 payments a day/);
  assert.equal(p.orders.length, 3);
  assert.match(p.demo.give(ada, ben, { id: "g1", from: "Ada", cents: 500, person: { id: "tg1", name: "Ben", photo: "", app: "telegram", currency: "USD", they: "They get" } }) ?? "", /3 payments a day/);
});

test("money left at a door over and over is not carried in every time", async (t) => {
  let now = Date.now(), times = 0;
  t.mock.method(Date, "now", () => now);
  const p = pretend({ house: { carryIn: async () => { times++; return 100; } } }), { ada } = await two(p);
  await p.m.add(ada);
  for (let i = 0; i < 100; i++) { now += 5_000; await p.m.fetch(ada); }
  assert.equal(times, 20);
  now += 3_700_000;
  await p.m.fetch(ada);
  await p.m.fetch(ada);
  assert.equal(times, 21, "the rest waits for an hour, not for a day");
});

test("one person brings in five, and the one who opened Penny as many as there is room for", async () => {
  const p = pretend({ most: 20 }), ada = join(p, p.m.first(), "Ada"), names = ["Ben", "Cyril", "Deborah", "Efua", "Farouk", "Gwen"];
  const [ben] = names.map((n) => join(p, p.m.invite(ada, n).code, n));
  const { code } = p.m.invite(ben, "Musa");
  const theirs = ["Hana", "Ines", "Jorge", "Kofi", "Lena"].map((n) => join(p, p.m.invite(ben, n).code, n));
  assert.throws(() => p.m.invite(ben, "Nadia"), refused(/five people/), "told before a link goes out that would not work");
  assert.throws(() => join(p, code, "Musa"), refused(/invitation/));
  assert.equal(p.m.from(code, true), undefined);
  const gwen = p.demo.members().find((s) => s.me!.name === "Gwen")!;
  p.m.accept(gwen, code, "Ben");
  assert.equal(theirs.length, 5, "somebody who is in already takes no place");
});

test("the daily limit goes down with a tap and up with a passkey", async () => {
  const p = pretend(), mine = phone("mine"), ada = join(p, p.m.first(), "Ada", "USD", mine);
  assert.equal(p.m.setLimit(ada, 0, HERE), undefined);
  const asked = p.m.setLimit(ada, 5_000, HERE)!;
  assert.equal(ada.account.dailyLimit, 0);
  assert.throws(() => p.m.setLimit(ada, 5_000, HERE, phone("mine").signs(asked.prove)));
  assert.equal(ada.account.dailyLimit, 0);
  p.m.setLimit(ada, 5_000, HERE, mine.signs(asked.prove));
  assert.equal(ada.account.dailyLimit, 5_000);
});

test("an invitation whose name is taken says nothing about who has it", async () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada"), one = p.m.invite(ada, "Priyanka").code;
  assert.throws(() => p.m.invite(ada, "Priyankaa"), refused(/too close to Priyanka/), "found out when it is made");
  assert.ok(p.m.invite(ada, "Priyanka").code !== one, "a new link for the same person is fine");
  assert.throws(() => join(p, one, "Priya"), refused(/invitation/));
});

test("money from a group carries the name they picked for the sender", async () => {
  const p = pretend(), { ada, ben } = await two(p), cy = join(p, p.m.invite(ada, "Cyril").code, "Cyril");
  await tick();
  const person = { id: "tg1", name: "x", photo: "", app: "telegram" as const, currency: "USD" as const, they: "They get" as const };
  p.demo.give(ada, ben, { id: "g1", from: "Somebody", cents: 500, person });
  p.demo.give(ada, cy, { id: "g2", from: "Somebody", cents: 500, person });
  cy.account = { ...cy.account, balance: 1_000 };
  p.demo.give(cy, ben, { id: "g3", from: "Ada", cents: 100, person });
  await done(p, ada, ben, cy);
  assert.deepEqual(ben.leo.flatMap((l) => (l.kind === "money" ? [l.name] : [])), ["Ada", "Ada from a group"]);
});

test("money from outside is told once, and never while a payment is on its way", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const p = pretend(), { ada, ben } = await two(p, "USD", 0), at = p.held(ada.visitor!.account);
  now += 60_000;
  at.dollars = 5_000;
  await p.m.look(ada);
  assert.equal(ada.account.balance, 0, "one look is not enough: a server may be behind");
  now += 4_000;
  await p.m.look(ada);
  assert.equal(ada.account.balance, 5_000);
  for (let i = 0; i < 4; i++) { now += 12_000; await p.m.look(ada); }
  const came = () => ada.leo.filter((l) => l.kind === "money" && l.outside);
  assert.equal(came().length, 1);
  await says(p, ada, "send benji 20");
  await says(p, ada, "yes");
  await done(p, ada, ben);
  // a server that has not heard of the payment yet still says what was there before
  at.dollars = 5_000;
  for (let i = 0; i < 3; i++) { now += 4_000; await p.m.look(ada, 0); }
  assert.deepEqual([ada.account.balance, came().length], [3_000, 1]);
  at.dollars = 3_000;
  for (let i = 0; i < 3; i++) { now += 12_000; await p.m.look(ada); await p.m.look(ben); }
  assert.deepEqual([ada.account.balance, ben.account.balance, came().length], [3_000, 2_000, 1]);
});

test("somebody who was away for a year is still there after a restart, with their friends", async (t) => {
  const p = pretend(), { ada, ben } = await two(p), word = p.m.letIn(ada);
  const later = Date.now() + 365 * 86_400_000;
  t.mock.method(Date, "now", () => later);
  const back = pretend({ keep: p.keep });
  assert.deepEqual(back.demo.members().map((s) => s.me!.name).sort(), ["Ada", "Ben"]);
  assert.equal(back.demo.find(ada.id)!.me!.friends[0].chat, ben.id);
  assert.equal(back.m.byKey(word), undefined, "that browser has to show the passkey again");
});

test("after a restart everybody is still there, and an account that was being opened is opened", async () => {
  const keep = inMemory(), stuck = pretend({ keep, money: { openFor: () => new Promise(() => {}) } });
  const ada = join(stuck, stuck.m.first(), "Ada"), word = stuck.m.letIn(ada);
  assert.equal(stuck.m.view(ada).me.ready, false);
  const p = pretend({ keep }), again = p.m.byKey(word)!;
  await tick();
  assert.deepEqual([again.me!.name, p.m.view(again).me.ready], ["Ada", true]);
  p.demo.sweep(Date.now() + 400 * 86_400_000);
  assert.ok(p.demo.find(again.id), "nobody with money is ever forgotten");
  assert.throws(() => p.demo.open(), /invitation/);
});
