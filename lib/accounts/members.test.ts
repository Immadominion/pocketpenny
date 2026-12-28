// Real people, on a pretend network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inMemory } from "../keep.ts";
import { NO_SEATS, seatsFor } from "../pay/seats.ts";
import type { FaceAnswer, Order } from "../pay/send.ts";
import { nameTrouble, tidyName } from "../brain/names.ts";
import { answer, b64, comes, done, HERE, join, last, login, phone, pretend, refused, says, sha, tick, two } from "./pretend.ts";
import { createQuestions } from "./passkey.ts";

test("a passkey nobody can have is turned down at the door, and leaves nothing behind", () => {
  const p = pretend(), good = phone("k"), spki = Buffer.from(good.publicKey, "base64url"), off = Buffer.from(spki);
  off[90] ^= 1; // a point beside the curve
  for (const publicKey of ["x", "", b64(Buffer.alloc(91)), b64(off), b64(Buffer.concat([spki, Buffer.from([0])]))])
    assert.throws(() => join(p, p.m.first(), "Ada", "USD", { ...good, publicKey }), refused(/passkey/));
  assert.equal(p.accounts.all().length, 0);
  join(p, p.m.first(), "Ada", "USD", good);
});

test("one account that cannot be opened does not keep the rest from starting", async () => {
  const keep = inMemory(), broken = { passkeyFrom: () => { throw new Error("not a passkey we can use"); } };
  const p = pretend({ keep, money: broken });
  join(p, p.m.first(), "Ada");
  assert.equal(pretend({ keep, money: broken }).accounts.all().length, 1);
  await tick();
});

test("signing out everywhere else ends other browsers, linked chats and codes that are out", async () => {
  const p = pretend(), { ada } = await two(p), [here, there, far] = [p.m.letIn(ada), p.m.letIn(ada), p.m.letIn(ada)];
  assert.ok(p.accounts.link(p.accounts.linkCode(ada).code, 7, "somebody's Telegram"));
  const { code } = p.accounts.linkCode(ada);
  p.m.signOut(ada, here, false);
  assert.deepEqual([p.m.byKey(here), p.m.byKey(there), p.accounts.linkedTo(7)], [undefined, ada, ada], "only this one");
  const still = p.m.signOut(ada, there, true);
  assert.deepEqual([p.m.byKey(still), p.m.byKey(there), p.m.byKey(far), p.accounts.linkedTo(7), p.accounts.link(code, 8, "again")], [ada, undefined, undefined, undefined, null]);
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
  assert.equal(ada.me.name, "Ada");
  assert.throws(() => join(p, p.m.first(), "Eve"), refused(/invitation/));
  const { code } = p.m.invite(ada, "Ben");
  assert.deepEqual(p.m.from(code), { from: "Ada" });
  join(p, code, "Ben");
  assert.throws(() => join(p, code, "Eve"), refused(/invitation/), "used once");
  assert.equal(p.m.from(code), undefined);
});

test("nothing in the file lets anybody in: not a cookie, not an invitation", async () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada"), word = p.m.letIn(ada), { code } = p.m.invite(ada, "Ben");
  const file = JSON.stringify([p.keep.all("key"), p.keep.all("invite"), p.keep.all("account")]);
  assert.ok(!file.includes(word) && !file.includes(code));
  assert.equal(p.m.byKey(word), ada);
  assert.equal(p.m.byKey(ada.id), undefined, "the name of an account is not a key to it");
  assert.equal(p.m.byKey("nonsense"), undefined);
  const other = p.m.letIn(ada);
  p.m.signOut(ada, word, false);
  assert.deepEqual([p.m.byKey(word), p.m.byKey(other)], [undefined, ada]);
  p.m.signOut(ada, p.m.letIn(ada), true);
  assert.equal(p.m.byKey(other), undefined);
});

test("a friend is paid by the name the sender picked, and hears it from the name they picked", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  assert.deepEqual([p.m.view(ada).me.people[0].name, p.m.view(ben).me.people[0].name], ["Benji", "Ada"]);
  assert.match(last(ada), /^Benji is here, and goes by Ben\./);
  await says(p, ada, "send benji $20 for lunch");
  assert.equal(last(ada), "2,000 pennies ($20) to Benji for lunch. Send it?");
  await says(p, ada, "yes");
  await done(p, ada, ben);
  assert.deepEqual(p.orders.map((o) => [o.to, o.cents, o.eurCents]), [["C salt key Ben", 2_000, undefined]]);
  assert.deepEqual([ada.account.balance, ben.account.balance], [8_000, 2_000]);
  const got = ben.lines.at(-1)!;
  assert.ok(got.kind === "money" && got.dir === "in" && got.name === "Ada" && got.receipt === undefined);
});

test("euros land as euros for whoever wants them, and are theirs to take out", async () => {
  const p = pretend(), { ada, ben } = await two(p, "EUR");
  await says(p, ada, "send benji $20");
  assert.match(last(ada), /^2,000 pennies \(\$20\) to Benji\. They get €18\.69\. Use Face ID\.$/);
  const { id } = p.accounts.view(ada).waiting!;
  await p.accounts.faceAsk(ada, id);
  p.accounts.faceSend(ada, id, [{ authenticatorData: "", clientDataJSON: "", signature: "" }]);
  await done(p, ada, ben);
  assert.deepEqual([ben.account.balance, ben.account.euros], [0, 1_869]);
  await says(p, ben, "how much do i have");
  assert.equal(last(ben), "You have 0 pennies and €18.69.");
  await says(p, ben, "send ada $5");
  assert.match(last(ben), /^You have 0 pennies and €18\.69\. I can only send friends pennies/);
  await p.m.out(ben, 1_869, "EUR", "GSOMEWHERE0000ELSE");
  assert.equal(last(ben), "€18.69 to GSOM…ELSE. It can't come back. Use Face ID.");
  const draft = p.accounts.view(ben).waiting!;
  assert.equal(draft.needs, "face");
  await says(p, ben, "yes");
  p.accounts.button(ben, "yes", draft.id);
  await tick();
  assert.equal(p.orders.length, 1, "no yes ever does it");
  const now = p.accounts.view(ben).waiting!;
  await p.accounts.faceAsk(ben, now.id);
  p.accounts.faceSend(ben, now.id, [{ authenticatorData: "", clientDataJSON: "", signature: "" }]);
  await done(p, ben);
  assert.deepEqual([p.orders[1].to, p.orders[1].coin, p.orders[1].eurCents, p.orders[1].cents], ["GSOMEWHERE0000ELSE", "EUR", 1_869, 0]);
  assert.deepEqual([ben.account.euros, p.held(ben.wallet!.account).euros], [0, 0]);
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
  await says(p, ada, "send benji $60");
  assert.match(last(ada), /Use Face ID/);
  const { challenges } = (await p.accounts.faceAsk(ada, p.accounts.view(ada).waiting!.id)) as { challenges: string[] };
  assert.deepEqual(challenges, ["sign C salt key Ben 6000"], "the face signs for the friend's own account");
  p.accounts.faceSend(ada, p.accounts.view(ada).waiting!.id, [{ authenticatorData: "", clientDataJSON: "", signature: "" }]);
  await done(p, ada, ben);
  assert.equal(ben.account.balance, 6_000);
  await says(p, ada, "send benji $201");
  assert.match(last(ada), /^I can send up to \$200 at a time\./);
});

test("a name that could be mistaken for a word, or for somebody else, is not taken", () => {
  for (const name of ["Send", "Pocketpenny", "Yes", "Yas", "Stopp", "Same", "Sam Smith", "A", "Bob2", "Euro", "Sorry", "Dollar"]) assert.ok(nameTrouble(name), name);
  // one letter away from a word of ours, or even a word that is a name as well
  for (const name of ["Sam", "Ann", "Sue", "May", "Hank", "Kay", "Everly", "Will", "Cash"]) assert.equal(nameTrouble(name), undefined, name);
  for (const name of ["Ada", "Ben", "Chidi", "José", "Zoë", "Omeziri", "D'Arcy", "Søren", "Олена"]) assert.equal(nameTrouble(name), undefined, name);
  for (const [name, other] of [["Maria", "Maria"], ["maria", "Maria"], ["Mariaa", "Maria"], ["Mraia", "Maria"]]) assert.match(nameTrouble(name, [other])!, /too close to Maria/);
  assert.equal(nameTrouble("Dan", ["Dad"]), undefined);
});

test("a slip that fits two friends names neither", async () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada");
  for (const n of ["Marie", "Maria"]) join(p, p.m.invite(ada, n).code, n === "Marie" ? "Zed" : "Yan");
  await tick();
  ada.account = { ...ada.account, balance: 10_000 };
  await says(p, ada, "send mari $5");
  assert.equal(ada.account.draft, null);
  assert.doesNotMatch(last(ada), /Send it/);
});

test("somebody with an account takes an invitation, and either can end it", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  const cy = join(p, p.m.invite(ada, "Cy").code, "Cy");
  const { code } = p.m.invite(ben, "Cy");
  assert.throws(() => p.m.accept(ben, code, "Me"), refused(/your own/));
  p.m.call(cy, ada.id, "Ada");
  assert.throws(() => p.m.accept(cy, code, "Adaa"), refused(/too close to Ada/));
  p.m.accept(cy, code, "Ben");
  assert.throws(() => p.m.accept(cy, code, "Ben"), refused(/invitation/));
  await says(p, ada, "send benji $5");
  p.m.remove(ben, ada.id);
  assert.equal(p.accounts.view(ada).waiting, null, "what was read back for them is over");
  await says(p, ada, "yes");
  await says(p, ada, "send benji $5");
  assert.match(last(ada), /^I don't know Benji yet\. Add them in the app/);
  assert.equal(p.orders.length, 0);
});

test("there is room for only so many people", () => {
  const p = pretend(), ada = join(p, p.m.first(), "Ada");
  for (const n of ["Ben", "Cy", "Dee"]) join(p, p.m.invite(ada, n).code, n);
  assert.throws(() => join(p, p.m.invite(ada, "Eve").code, "Eve"), refused(/seat is taken/));
  const q = pretend({ house: { room: () => NO_SEATS } });
  assert.throws(() => join(q, q.m.first(), "Ada"), refused(/seat is taken/));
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
  await assert.rejects(p.m.signIn("never seen", HERE, thief.signs(p.m.ask())), refused(/don't know that key/));
  assert.throws(() => join(p, p.m.invite(ada, "Eve").code, "Eve", "USD", thief), "nobody else can claim it");
});

test("a question for the door can never be a payment, which is signed as 32 bytes", () => {
  assert.ok(Buffer.from(pretend().m.ask(), "base64url").length > 32);
});

test("we lost the list: whoever has the passkey finds their account, and nobody else does", async () => {
  const mine = phone("mine"), thief = phone("mine");
  const p = pretend({ house: { ownerOf: async (a) => (a === "C salt mine" ? { verifier: "V", publicKey: mine.raw } : null) } });
  await assert.rejects(p.m.signIn("mine", HERE, thief.signs(p.m.ask())));
  assert.equal(p.accounts.all().length, 0);
  const back = await p.m.signIn("mine", HERE, mine.signs(p.m.ask()));
  await tick();
  assert.deepEqual([back.wallet!.account, back.passkey.publicKey, back.me.name], ["C salt mine", mine.publicKey, ""]);
  assert.throws(() => p.m.invite(back, "Ben"), refused(/your own name/));
  p.m.setName(back, "Ada");
  p.m.invite(back, "Ben");
});

test("nobody has an account before their passkey has worked, so no money can go where nobody can get it", async () => {
  const p = pretend(), mine = phone("mine"), code = p.m.first(), ticket = p.m.names.ticket(login("Ada")), who = { code, ticket, name: "Ada", credentialId: "mine", publicKey: mine.publicKey, origin: HERE };
  const asked = () => p.m.begin("mine", mine.publicKey, 1_000), other = phone("mine");
  for (const signs of [other.signs, (q: string) => mine.signs(q, { flags: 1 }), () => mine.signs(b64(Buffer.from("not asked"))), () => mine.signs(p.m.ask()), () => ({ authenticatorData: "", clientDataJSON: "", signature: "" })]) {
    const { question, slip } = asked();
    assert.throws(() => p.m.comeIn({ ...who, slip, answer: signs(question) }));
  }
  // a slip is ours, for one passkey and one moment
  const { question, slip } = asked(), answer = mine.signs(question);
  for (const not of ["", "1000", slip.replace("1000.", "9000."), p.m.begin("mine", other.publicKey, 1_000).slip, p.m.begin("yours", mine.publicKey, 1_000).slip]) assert.throws(() => p.m.comeIn({ ...who, slip: not, answer }));
  assert.equal(p.accounts.all().length, 0);
  const ada = p.m.comeIn({ ...who, slip, answer });
  assert.deepEqual(await p.m.add(ada), { address: "G salt mine" });
  assert.equal(ada.me.door, "G salt mine");
});

test("what a new passkey signs goes to the network once, and without it every payment takes a face", async () => {
  const given: unknown[] = [];
  for (const alone of [undefined, true as const]) {
    const p = pretend({ money: { openFor: async (_owner, salt, begin) => { given.push(begin); return { account: `C ${salt}`, salt, ...(alone && { alone }) }; } } }), ada = join(p, p.m.first(), "Ada");
    assert.equal(ada.begin, "begin C salt key Ada 1000");
    await tick();
    assert.deepEqual([ada.begin, ada.wallet, ada.account.dailyLimit], [undefined, { account: "C salt key Ada", salt: "salt key Ada" }, alone ? 0 : 5_000]);
  }
  assert.deepEqual(given, ["begin C salt key Ada 1000", "begin C salt key Ada 1000"]);
});

test("two friends who each pay for the first time are both heard, by name", async () => {
  const p = pretend(), { ada, ben } = await two(p), cy = join(p, p.m.invite(ben, "Cy").code, "Cy");
  await tick();
  p.held(cy.wallet!.account).dollars = 5_000;
  cy.account = { ...cy.account, balance: 5_000 };
  p.m.call(cy, ben.id, "Ben");
  for (const [who, words] of [[ada, "send benji $10"], [cy, "send ben $40"]] as const) { await says(p, who, words); await says(p, who, "yes"); await done(p, who, ben); }
  assert.equal(ben.account.balance, 5_000);
  assert.deepEqual(ben.lines.flatMap((l) => (l.kind === "money" ? [[l.name, l.cents]] : [])), [["Ada", 1_000], ["Cy", 4_000]]);
});

test("a payment that failed is not offered again to somebody who is not a friend any more", async () => {
  let fail!: () => void;
  const p = pretend({ money: { sendOnYes: () => new Promise((r) => { fail = () => r({ status: "failed", why: "refused" }); }) } }), { ada, ben } = await two(p);
  await says(p, ada, "send benji $20");
  await says(p, ada, "yes");
  await tick();
  p.m.remove(ben, ada.id);
  fail();
  await done(p, ada);
  assert.equal(p.accounts.view(ada).waiting, null);
  assert.match(last(ada), /never left/);
});

test("cents all day are not sent, because each payment costs a fee", async () => {
  const p = pretend(), { ada, ben } = await two(p);
  ada.account = { ...ada.account, aDay: 3 };
  for (const n of [1, 2, 3]) { await says(p, ada, `send benji ${n}`); await says(p, ada, "yes"); await done(p, ada, ben); }
  await says(p, ada, "send benji $4");
  assert.match(last(ada), /^I can send 3 payments a day/);
  assert.equal(p.orders.length, 3);
  assert.match(p.accounts.give(ada, ben, { id: "g1", from: "Ada", cents: 500, person: { id: `m ${ben.id}`, name: "Ben", currency: "USD" } }) ?? "", /3 payments a day/);
});

test("money left at a door over and over is not carried in every time", async (t) => {
  let now = Date.now(), times = 0;
  t.mock.method(Date, "now", () => now);
  const p = pretend({ house: { carryIn: async () => { times++; return { cents: 100, own: 0 }; } } }), { ada } = await two(p);
  await p.m.add(ada);
  for (let i = 0; i < 100; i++) { now += 5_000; await p.m.fetch(ada); }
  assert.equal(times, 20);
  now += 3_700_000;
  await p.m.fetch(ada);
  await p.m.fetch(ada);
  assert.equal(times, 21, "the rest waits for an hour, not for a day");
});

test("XLM at somebody's door waits for them to swap it, and they hear of it once", async (t) => {
  let now = Date.now(), own = 173_400_000, price = 10, dollars = 0;
  t.mock.method(Date, "now", () => now);
  const p = pretend({ house: {
    carryIn: async () => { const cents = dollars; dollars = 0; return { cents, own }; },
    worth: async (n) => Math.floor((n / 10_000_000) * price),
    swapAt: async (_, much, seen) => { const get = Math.floor((much / 10_000_000) * price); if (own < much || get < seen * 0.99) return undefined; own -= much; dollars = get; return get; },
  } }), { ada } = await two(p), heard: { title: string; letter?: true; to?: string }[] = [];
  p.accounts.whenNews((s, n) => { if (s === ada) heard.push(n); });
  await p.m.add(ada);
  const round = async (ms = 5_000) => { now += ms; await p.m.fetch(ada); };
  await round(); await round();
  assert.deepEqual(p.m.view(ada).swap, { much: "17.34", cents: 173 });
  assert.deepEqual(heard.map((n) => [n.title, n.letter, n.to]), [["17.34 XLM came in", true, "/app#swap"]]);
  // more of it is news again
  own = 200_000_000;
  await round();
  assert.equal(heard.length, 2);
  // the price fell since they looked
  price = 9;
  await assert.rejects(p.m.swap(ada, 200), (e: Error) => /price just moved/.test(e.message));
  // the price falls behind our back, and somebody asks for next to nothing
  price /= 2;
  await assert.rejects(p.m.swap(ada, 1), (e: Error) => /price just moved/.test(e.message));
  price *= 2;
  await assert.rejects(p.m.swap(ada, 200), (e: Error) => /price just moved/.test(e.message));
  assert.equal(p.m.view(ada).swap?.cents, 180);
  // what comes in at the last moment was not in what they saw
  own += 50_000_000;
  await p.m.swap(ada, 180);
  assert.equal(own, 50_000_000);
  own = 0;
  await round();
  assert.equal(p.m.view(ada).swap, undefined);
  await assert.rejects(p.m.swap(ada, 180), (e: Error) => /nothing left/.test(e.message));
  await round();
  assert.equal(ada.me.heardOf, undefined, "the next one is told again");
  // not worth a word
  own = 1_000_000;
  await round();
  assert.equal(p.m.view(ada).swap, undefined);
  assert.equal(heard.length, 2);
});
test("a server that still shows what was swapped a moment ago is not news, and no price is no reason to miss dollars", async (t) => {
  let now = Date.now(), broken = false, looks = 0;
  t.mock.method(Date, "now", () => now);
  const p = pretend({ house: {
    carryIn: async () => ({ cents: 0, own: 100_000_000 }), worth: async () => { if (broken) throw new Error("no answer"); return 100; }, swapAt: async () => 100,
    holds: async () => { looks++; return { dollars: 1_000, euros: 0 }; },
  } }), { ada } = await two(p);
  await p.m.add(ada);
  now += 60_000; await p.m.fetch(ada);
  await p.m.swap(ada, 100);
  now += 15_000; await p.m.fetch(ada);
  assert.equal(p.m.view(ada).swap, undefined);
  now += 60_000; await p.m.fetch(ada);
  assert.equal(p.m.view(ada).swap?.cents, 100, "it is there after all");
  broken = true; const was = looks;
  t.mock.method(console, "warn", () => {});
  now += 60_000; await p.m.fetch(ada);
  assert.equal(looks, was + 1);
});
test("they can ask to hear of a way to add money that is not there yet", async () => {
  const p = pretend(), { ada } = await two(p);
  p.m.want(ada, "card", true); p.m.want(ada, "bank", true); p.m.want(ada, "card", true);
  assert.deepEqual(p.m.view(ada).me.wants, ["bank", "card"]);
  p.m.want(ada, "bank", false);
  assert.deepEqual(p.m.view(ada).me.wants, ["card"]);
});

test("one person brings in five, and the one who opened Pocketpenny as many as there is room for", async () => {
  const p = pretend({ most: 20 }), ada = join(p, p.m.first(), "Ada"), names = ["Ben", "Cyril", "Deborah", "Efua", "Farouk", "Gwen"];
  const [ben] = names.map((n) => join(p, p.m.invite(ada, n).code, n));
  const { code } = p.m.invite(ben, "Musa");
  const theirs = ["Hana", "Ines", "Jorge", "Kofi", "Lena"].map((n) => join(p, p.m.invite(ben, n).code, n));
  assert.throws(() => p.m.invite(ben, "Nadia"), refused(/five people/), "told before a link goes out that would not work");
  assert.throws(() => join(p, code, "Musa"), refused(/invitation/));
  assert.equal(p.m.from(code, true), undefined);
  const gwen = p.accounts.all().find((s) => s.me.name === "Gwen")!;
  p.m.accept(gwen, code, "Ben");
  assert.equal(theirs.length, 5, "somebody who is in already takes no place");
});

test("where anybody may come in, nobody runs out of friends to bring, and a used invitation keeps nobody out", async () => {
  const p = pretend({ most: 30, open: true }), ada = join(p, p.m.first(), "Ada"), ben = join(p, p.m.invite(ada, "Ben").code, "Ben");
  const names = ["Cyril", "Deborah", "Efua", "Farouk", "Gwen", "Hana", "Ines"], codes = names.map((n) => p.m.invite(ben, n).code);
  codes.forEach((code, i) => join(p, code, names[i]));
  assert.equal(p.m.view(ben).me.people.length, 8, "seven of them, and Ada");
  const zoe = join(p, codes[0], "Zoe");
  assert.equal(p.m.view(zoe).me.people.length, 0, "in, and nobody's friend yet");
  assert.equal(p.m.guest({}).open, true);
});

test("the daily limit changes on the network first, up or down, and only by passkey", async (c) => {
  c.mock.method(console, "warn", () => {});
  let lost: "before" | "after" | undefined;
  const p = pretend(), ada = join(p, p.m.first(), "Ada"), on = () => [p.limits[ada.wallet!.account] ?? 5_000, ada.account.dailyLimit];
  const by = (signature: string): FaceAnswer => ({ authenticatorData: "", clientDataJSON: "", signature }), hers = by(ada.passkey.publicKey);
  await tick();
  assert.deepEqual(await p.m.setLimit(ada, 1_500), { prove: "limit 1500", credentialId: ada.passkey.credentialId });
  assert.deepEqual(on(), [5_000, 5_000], "asking changes nothing");
  await assert.rejects(p.m.setLimit(ada, 1_500, by("somebody else")));
  await assert.rejects(p.m.setLimit(ada, 1_500, hers), "one question, one answer");
  await p.m.setLimit(ada, 1_500);
  await assert.rejects(p.m.setLimit(ada, 4_000, hers), "an answer is for the amount that was asked");
  assert.deepEqual(on(), [5_000, 5_000]);
  await p.m.setLimit(ada, 1_500);
  await p.m.setLimit(ada, 1_500, hers);
  assert.deepEqual(on(), [1_500, 1_500]);
  assert.equal(await p.m.setLimit(ada, 1_500), undefined, "the same again is no change");
  // never above the most, whatever a page asks for
  assert.equal((await p.m.setLimit(ada, 1_000_000))!.prove, "limit 5000");
  await p.m.setLimit(ada, 0);
  await p.m.setLimit(ada, 0, hers);
  assert.deepEqual(on(), [0, 0]);

  // no answer from the network: it says itself how it ended
  const q = pretend({ house: { limitOf: async () => (lost === "after" ? 1_000 : 5_000), limitFor: async () => ({ challenge: "x", set: async () => { throw new Error("no line"); } }) } }), ben = join(q, q.m.first(), "Ben");
  for (const [when, cents] of [["before", 5_000], ["after", 1_000]] as const) {
    lost = when;
    await q.m.setLimit(ben, 1_000);
    if (when === "before") await assert.rejects(q.m.setLimit(ben, 1_000, hers), refused(/didn't go through/)); else await q.m.setLimit(ben, 1_000, hers);
    assert.equal(ben.account.dailyLimit, cents);
  }
});

test("our file is lost: signing in finds their limit and their door again, and money at it comes in", async () => {
  const mine = phone("mine"), carried: string[] = [];
  const p = pretend({ house: { ownerOf: async () => ({ verifier: "V", publicKey: mine.raw }), doorFor: async (salt) => `G ${salt}`, limitOf: async () => 1_500, carryIn: async (o) => { carried.push(o.account); return { cents: 0, own: 0 }; } } });
  const ada = await p.m.signIn(mine.credentialId, HERE, mine.signs(p.m.ask()));
  assert.deepEqual([ada.me.door, ada.account.dailyLimit], ["G salt mine", 1_500]);
  await tick();
  await p.m.fetch(ada, 0);
  assert.deepEqual(carried, ["C salt mine"]);
});

test("the first way in is new with every file, stays the same until somebody used it, and is gone after", () => {
  const p = pretend(), way = p.m.first();
  assert.equal(p.m.first(), way);
  assert.notEqual(pretend().m.first(), way);
  assert.ok(p.m.from(way));
  join(p, way, "Ada");
  assert.equal(p.m.from(way), undefined);
  assert.equal(p.keep.get("mode", "first"), undefined);
});

test("a cent of rounding is no money coming in", async () => {
  const p = pretend(), { ada } = await two(p), a = ada.wallet!.account, money = () => ada.lines.filter((l) => l.kind === "money").length;
  p.held(a).euros = 3;
  p.held(a).dollars += 4;
  for (const _ of "12") await p.m.look(ada, 0);
  assert.deepEqual([ada.account.balance, ada.account.euros, money()], [10_004, 3, 0]);
  p.held(a).euros += 100;
  for (const _ of "12") await p.m.look(ada, 0);
  assert.deepEqual([ada.account.euros, money()], [103, 1]);
});

test("questions are known by their mark, good once, for five minutes, and never pushed out by others", () => {
  const mark = (what: string) => b64(sha(`secret ${what}`)).slice(0, 22), now = 1_800_000_000_000, q = createQuestions(mark, now), one = q.ask(now);
  for (let n = 0; n < 20_000; n++) q.ask(now);
  const bytes = Buffer.from(one, "base64url");
  assert.ok(bytes.length > 32, "longer than what a payment is signed as");
  for (const at of [0, 16, 25, bytes.length - 1]) { const off = Buffer.from(bytes); off[at] ^= 1; assert.equal(q.answered(off.toString("base64url"), now), false); }
  for (const bad of ["", "x", `${one}=`, one.slice(0, -2), createQuestions(() => "a".repeat(22), now).ask(now)]) assert.equal(q.answered(bad, now), false);
  assert.equal(createQuestions(mark, now + 1).answered(one, now + 2), false, "one from before a restart");
  assert.equal(q.answered(one, now + 299_999), true);
  assert.equal(q.answered(one, now + 299_999), false);
  assert.equal(q.answered(q.ask(now), now + 300_000), false);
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
  const person = { id: "m x", name: "x", currency: "USD" as const };
  p.accounts.give(ada, ben, { id: "g1", from: "Somebody from a group", cents: 500, person });
  p.accounts.give(ada, cy, { id: "g2", from: "Somebody from a group", cents: 500, person });
  cy.account = { ...cy.account, balance: 1_000 };
  p.accounts.give(cy, ben, { id: "g3", from: "Ada from a group", cents: 100, person });
  await done(p, ada, ben, cy);
  assert.deepEqual(ben.lines.flatMap((l) => (l.kind === "money" ? [l.name] : [])), ["Ada", "Ada from a group"]);
});

test("money from outside is told once, and never while a payment is on its way", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const p = pretend(), { ada, ben } = await two(p, "USD", 0), at = p.held(ada.wallet!.account);
  now += 60_000;
  at.dollars = 5_000;
  await p.m.look(ada);
  assert.equal(ada.account.balance, 0, "one look is not enough: a server may be behind");
  now += 4_000;
  await p.m.look(ada);
  assert.equal(ada.account.balance, 5_000);
  for (let i = 0; i < 4; i++) { now += 12_000; await p.m.look(ada); }
  const came = () => ada.lines.filter((l) => l.kind === "money" && l.outside);
  assert.equal(came().length, 1);
  await says(p, ada, "send benji $20");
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
  assert.deepEqual(back.accounts.all().map((s) => s.me.name).sort(), ["Ada", "Ben"]);
  assert.equal(back.accounts.find(ada.id)!.me.friends[0].chat, ben.id);
  assert.equal(back.m.byKey(word), undefined, "that browser has to show the passkey again");
});

test("after a restart everybody is still there, and an account that was being opened is opened", async () => {
  const keep = inMemory(), stuck = pretend({ keep, money: { openFor: () => new Promise(() => {}) } });
  const ada = join(stuck, stuck.m.first(), "Ada"), word = stuck.m.letIn(ada);
  assert.equal(stuck.m.view(ada).me.ready, false);
  const p = pretend({ keep }), again = p.m.byKey(word)!;
  await tick();
  assert.deepEqual([again.me.name, p.m.view(again).me.ready], ["Ada", true]);
});

test("a seat is taken from the moment somebody comes in, before their account is paid for", async () => {
  let open!: () => void;
  const until = new Promise<void>((r) => { open = r; });
  const p = pretend({ open: true, most: 60, house: { room: () => seatsFor(7) }, money: { openFor: async (_owner, salt) => { await until; return { account: `C ${salt}`, salt }; } } });
  comes(p, "Ada");
  assert.equal(p.m.guest().closed, false);
  comes(p, "Ben");
  assert.equal(p.m.guest().closed, true);
  assert.throws(() => comes(p, "Cy"), refused(/seat is taken/));
  open();
  await tick();
  assert.equal(p.m.guest().closed, false);
});

test("whoever runs it hears when seats run out, once for each step, and sees how many found none", async () => {
  let has = 200;
  const p = pretend({ open: true, most: 1_000, house: { room: () => seatsFor(has) } }), ada = join(p, p.m.first(), "Ada"), ben = comes(p, "Ben"), told: string[] = [];
  await tick();
  p.accounts.whenNews((s, n) => { assert.equal(s, ada); told.push(n.title); });
  const at = (left: number) => { has = left; p.m.fewLeft(); p.m.fewLeft(); };
  at(200); at(23); at(21); at(5); at(3);
  assert.deepEqual(told, ["Room for 10 more people", "Room for 1 more person", "Pocketpenny is full"]);
  // more came, and it runs out again
  at(200); at(3);
  assert.deepEqual(told.slice(3), ["Pocketpenny is full"]);
  const ticket = p.m.names.ticket({ app: "x", name: "eve_test", uid: "1" });
  for (let i = 0; i < 3; i++) p.m.guest({ ticket });
  p.m.guest();
  assert.deepEqual(p.m.view(ada).seats, { left: 0, missed: 1, fill: "G house" });
  assert.deepEqual([p.m.view(ben).seats, p.m.view(ben).full], [undefined, true]);
  // she got in after all
  has = 200;
  comes(p, "Eve", { ticket });
  assert.equal(p.m.view(ada).seats!.missed, 0);
  assert.equal(p.m.view(ben).full, undefined);
});

test("no address to add money by is promised when there is nothing left to make it from", async () => {
  let has = 100;
  const p = pretend({ house: { room: () => seatsFor(has) } }), ada = join(p, p.m.first(), "Ada");
  has = 2;
  await assert.rejects(() => p.m.add(ada), refused(/can't make you an address just now/));
  has = 100;
  const { address } = await p.m.add(ada);
  // the one they have goes on working
  has = 0;
  assert.equal((await p.m.add(ada)).address, address);
});
