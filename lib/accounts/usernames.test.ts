// Whose username is whose, how somebody gets in with one, and what a stranger can do with it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Handle } from "../handles.ts";
import { inMemory } from "../keep.ts";
import { FACES, lookOf } from "../looks.ts";
import { sealedBytes, unsealedBytes } from "../pay/keys.ts";
import { NO_SEATS, seatsFor } from "../pay/seats.ts";
import { handlesOf, type MoneyLine } from "./accounts.ts";
import { SHOWN_FOR } from "./usernames.ts";
import { comes, done, join, last, moneyOf, phone, pretend, refused, rich, says, tick, yes, type P } from "./pretend.ts";
import { createVoices, soundOf } from "./voice.ts";

const leo: Handle = { app: "x", name: "leo_test" }, LEO = { ...leo, uid: "900" };
const open = (how: NonNullable<Parameters<typeof pretend>[0]> = {}) => pretend({ open: true, apps: ["x", "email"], most: 60, ...how });
const names = (p: P, s: Parameters<typeof handlesOf>[0]) => handlesOf(s).map((h) => `${h.app} ${h.name}`);

test("where it is open, anybody comes in with a name and a passkey, for as long as there is room", async () => {
  const p = open({ most: 2 }), ada = comes(p, "Ada", { look: { face: FACES[1], metal: "gold", sky: "nonsense" } });
  assert.deepEqual([ada.me.look!.face, ada.me.look!.metal, ada.me.look!.sky], [FACES[1], "gold", lookOf("Ada").sky]);
  assert.deepEqual([p.m.guest().open, p.m.guest().closed, p.m.guest().invited], [true, false, false]);
  assert.equal(ada.me.first, undefined);
  comes(p, "Ben");
  assert.equal(p.m.guest().closed, true);
  assert.throws(() => comes(p, "Eve"), refused(/seat is taken/));
});

test("where it is not open, a username gets nobody in unless money waits for it", async () => {
  const p = open({ open: false }), maya = join(p, p.m.first(), "Maya");
  await tick();
  maya.account = { ...maya.account, balance: 10_000 };
  assert.throws(() => comes(p, "Eve"), refused(/Ask a friend for an invitation/));
  assert.throws(() => comes(p, "Eve", { ticket: "made up" }), refused(/Log in first/));
  assert.throws(() => comes(p, "Leo", { ticket: p.m.names.ticket(LEO) }), refused(/Nothing is waiting/));
  await p.m.pay(maya, leo, 1_000);
  assert.throws(() => comes(p, "Leo", { ticket: p.m.names.ticket(LEO) }), refused(/Nothing is waiting/), "read back is not sent");
  yes(p, maya);
  assert.throws(() => comes(p, "Eve", { ticket: p.m.names.ticket({ app: "x", name: "eve_test", uid: "1" }) }), refused(/Nothing is waiting/));
  const mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await done(p, maya, mine);
  assert.equal(mine.account.balance, 1_000);
  assert.equal(p.m.invite(mine, "Zoe").name, "Zoe", "an invitation works as before");
});

test("a ticket is good for half an hour, until an account is made with it, and is never in the file", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const p = open(), ticket = p.m.names.ticket(LEO), file = JSON.stringify(p.keep.all("ticket"));
  assert.ok(!file.includes(ticket));
  assert.deepEqual([p.m.guest({ ticket }).proved, p.m.guest({ ticket }).proved], [[leo], [leo]], "looking does not use it up");
  assert.deepEqual(p.m.guest({ ticket: p.keep.all("ticket")[0][0] }).proved, [], "what is in the file is no ticket");
  t.mock.timers.setTime(start + 30 * 60_000 + 1);
  assert.deepEqual(p.m.guest({ ticket }).proved, []);
  const again = p.m.names.ticket(LEO), mine = comes(p, "Leo", { ticket: again });
  assert.deepEqual([names(p, mine), p.m.guest({ ticket: again }).proved], [["x leo_test"], []]);
});

test("a ticket for somebody who is here says which passkey, and never lets anybody in", async () => {
  const p = open(), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO), ph: phone("leo's own") }), ticket = p.m.names.ticket(LEO);
  assert.equal(p.m.guest({ ticket }).here, "leo's own");
  assert.throws(() => comes(p, "Eve", { ticket }), refused(/has an account already/));
  assert.equal(p.m.byKey(ticket), undefined);
  assert.deepEqual([p.accounts.all().length, names(p, mine)], [1, ["x leo_test"]]);
});

test("one username, one account: the same person showing it again moves nothing", async () => {
  const p = open(), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) }), eve = comes(p, "Eve");
  p.m.names.redeem(eve, p.m.names.ticket(LEO));
  assert.deepEqual([names(p, mine), names(p, eve), last(eve)], [["x leo_test"], [], "@leo_test on X is on another account already."]);
  p.m.names.take(mine, { app: "email", name: "leo@example.com" });
  assert.match(p.m.names.take(eve, { app: "email", name: "leo@example.com" })!, /another account already/, "an address has nothing but itself");
  p.m.names.redeem(eve, p.m.names.ticket({ app: "x", name: "eve_test", uid: "5" }));
  assert.equal(last(eve), "@eve_test on X is yours here now. Anyone can pay you by it.");
});

test("the app gave the username to somebody else: whoever has it now gets it, and the one before does not", async () => {
  const p = open(), before = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) }), ticket = p.m.names.ticket({ ...leo, uid: "901" });
  assert.equal(p.m.guest({ ticket }).here, undefined);
  const now = comes(p, "Zoe", { ticket });
  assert.deepEqual([names(p, before), names(p, now)], [[], ["x leo_test"]]);
});

test("paying somebody here by username: they become friends both ways, once it landed", async () => {
  const p = open(), maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await tick();
  await p.m.pay(maya, leo, 2_000, "lunch http://bad.example/x now");
  const { waiting } = p.accounts.view(maya);
  assert.deepEqual([waiting!.legs[0].name, waiting!.legs[0].person, waiting!.legs[0].note, waiting!.legs[0].look], ["@leo_test on X", mine.id, "lunch", lookOf("Leo")], "by the username she typed, not by a name he picked");
  assert.deepEqual([p.orders.length, mine.me.friends.length], [0, 0], "nothing has happened yet for them");
  assert.deepEqual(p.m.view(maya).me.people, [{ id: mine.id, name: "Leo", look: lookOf("Leo"), given: true, handle: leo }]);
  yes(p, maya);
  await done(p, maya, mine);
  assert.deepEqual([mine.account.balance, mine.me.friends.map((f) => f.name), moneyOf(mine)[0].name, moneyOf(mine)[0].person], [2_000, ["Maya"], "Maya", maya.id]);
  // more than a day's limit takes a face, and works, because they are here
  await p.m.pay(maya, leo, 6_000);
  assert.equal(maya.account.draft!.needs, "face");
  await assert.rejects(p.m.pay(maya, { person: "nobody" }, 100), refused(/don't know them/));
});

test("a name they picked that is like a friend's gets a word more", async () => {
  const p = open(), maya = await rich(p, "Maya"), other = comes(p, "Leo", { ph: phone("k1") });
  p.accounts.befriend(maya, other);
  comes(p, "Leo", { ticket: p.m.names.ticket(LEO), ph: phone("k2") });
  await p.m.pay(maya, leo, 100);
  assert.deepEqual(maya.me.friends.map((f) => f.name), ["Leo", "Leofriend"]);
});

test("somebody who sends a dollar and calls themselves Maya is not who gets paid as Maya", async () => {
  const p = open(), fake = await rich(p, "Maya"), ph = phone("the real one"), real = comes(p, "Maya", { ph }), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await tick();
  await p.m.pay(fake, leo, 100);
  yes(p, fake);
  await done(p, fake, mine);
  p.held(mine.wallet!.account).dollars = 10_000;
  mine.account = { ...mine.account, balance: 10_000 };
  await says(p, mine, "send maya 20");
  assert.match(last(mine), /^Maya picked that name themselves/);
  await says(p, mine, "20");
  await says(p, mine, "yes");
  await assert.rejects(p.m.pay(mine, { person: fake.id }, 2_000), refused(/picked that name themselves/));
  assert.deepEqual([mine.account.draft, p.orders.length], [null, 1]);
  // and having the name first keeps the real one from nothing
  const { code } = p.m.invite(real, "Leo");
  p.m.accept(mine, code, "Maya");
  assert.deepEqual(mine.me.friends.map((f) => [f.chat, f.name, !!f.given]), [[fake.id, "Mayafriend", true], [real.id, "Maya", false]]);
  await says(p, mine, "send maya 20");
  assert.equal(mine.account.draft!.legs[0].person.id, `m ${real.id}`);
});
test("what they call somebody is theirs to say, and then it takes payments", async () => {
  const p = open(), maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) }), kim = comes(p, "Kim");
  p.accounts.befriend(maya, mine);
  p.accounts.befriend(maya, kim);
  p.m.call(maya, kim.id, "Kim");
  assert.throws(() => p.m.call(maya, mine.id, "Kim"), refused(/too close to Kim/));
  assert.throws(() => p.m.call(maya, mine.id, "yes"), refused(/word I use/));
  assert.throws(() => p.m.call(maya, "nobody", "Zed"), refused(/don't know them/));
  assert.equal(maya.me.friends[0].given, true, "none of that counted");
  p.m.call(maya, mine.id, "lee");
  assert.deepEqual([maya.me.friends[0].name, mine.me.name], ["Lee", "Leo"]);
  await says(p, maya, "send lee 5");
  assert.equal(maya.account.draft!.legs[0].person.id, `m ${mine.id}`);
});

test("a month after it was shown a username takes showing again, and until then the money waits", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const p = open(), maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await tick();
  t.mock.timers.setTime(start + SHOWN_FOR);
  await p.m.pay(maya, leo, 1_000);
  assert.equal(maya.account.draft!.legs[0].to, undefined, "still his");
  t.mock.timers.setTime(start + SHOWN_FOR + 1);
  await p.m.pay(maya, leo, 1_000);
  assert.deepEqual([maya.account.draft!.legs[0].to, names(p, mine)], [leo, []]);
  assert.match(last(mine), /a month since you showed me @leo_test on X/);
  yes(p, maya);
  await tick();
  assert.deepEqual([maya.account.held.length, p.orders.length], [1, 0]);
  p.m.names.redeem(mine, p.m.names.ticket(LEO));
  await done(p, maya, mine);
  assert.deepEqual([names(p, mine), mine.account.balance], [["x leo_test"], 1_000]);
});
test("an old ticket takes a username from nobody who showed it later", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const p = open(), old = p.m.names.ticket(LEO), before = comes(p, "Ben");
  t.mock.timers.setTime(start + 60_000);
  const now = comes(p, "Leo", { ticket: p.m.names.ticket({ ...leo, uid: "901" }) });
  p.m.names.redeem(before, old);
  assert.deepEqual([names(p, before), names(p, now)], [[], ["x leo_test"]]);
  assert.match(last(before), /on another account already/);
});
test("a friend sees the username they paid, and never another one", async () => {
  const mail = (name: string): Handle => ({ app: "email", name }), p = open(), maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ticket: p.m.names.ticket(mail("leo@example.com")) });
  await tick();
  await p.m.pay(maya, mail("leo@example.com"), 100);
  assert.deepEqual(p.m.view(maya).me.people[0].handle, mail("leo@example.com"));
  assert.throws(() => p.m.names.leave(mine, mail("leo@example.com")), refused(/That's how you log in/));
  p.m.names.redeem(mine, p.m.names.ticket(mail("private@example.com")), true);
  p.m.names.leave(mine, mail("leo@example.com"));
  assert.deepEqual([names(p, mine), p.m.view(maya).me.people[0].handle], [["email private@example.com"], undefined]);
  assert.ok(!JSON.stringify(p.m.view(maya)).includes("private"));
});
test("a link that says a username is theirs is asked about first", () => {
  const p = open(), mine = comes(p, "Leo"), word = p.m.names.links.make(LEO);
  assert.deepEqual([p.m.names.offered(mine, word), p.m.names.offered(mine, "made up"), p.m.names.offered(mine), names(p, mine)], [leo, undefined, undefined, []]);
  p.m.names.redeemLink(mine, word);
  assert.deepEqual([names(p, mine), p.m.names.offered(mine, p.m.names.links.make(LEO))], [["x leo_test"], undefined], "nothing to ask about one they have");
});

test("an app nobody can show a username in today takes no money", async () => {
  const p = open(), maya = await rich(p, "Maya");
  await assert.rejects(p.m.pay(maya, { app: "instagram", name: "leo_test" }, 100), refused(/Nobody can get money by Instagram yet/));
  await assert.rejects(p.m.pay(maya, { app: "telegram", name: "leo_test" }, 100), refused(/Telegram yet/));
  assert.equal(maya.account.draft, null);
});

test("nobody can go through a list of usernames to see who is here", async () => {
  const p = open(), maya = await rich(p, "Maya");
  const tried = async (i: number) => p.m.pay(maya, { app: "x", name: `made_up_${i}` }, 100);
  // forty things a minute is the other limit, so this stays under it
  for (let i = 0; i < 30; i++) await tried(i);
  await assert.rejects(tried(30), refused(/Try again in an hour/));
  await tried(3);
});

// ---------- Telegram says what somebody is called now ----------

const TG: Handle = { app: "telegram", name: "leo_test" };
/** With a Telegram that knows who has which username. */
async function telegram() {
  const p = open(), users: Record<string, string | null | undefined> = { 7: "leo_test" };
  let asked = 0;
  p.m.names.asks("telegram", async (uid) => { asked++; return users[uid]; });
  const maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ticket: p.m.names.ticket({ ...TG, uid: "7" }) });
  await tick();
  return { p, users, maya, mine, asked: () => asked };
}

test("before a payment by Telegram username, Telegram is asked who that is now", async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const { p, users, maya, mine, asked } = await telegram();
  await p.m.pay(maya, TG, 1_000);
  await p.m.pay(maya, TG, 1_000);
  assert.deepEqual([asked(), maya.account.draft!.legs[0].person.id], [1, `m ${mine.id}`], "asked once a minute at most");
  // he goes by another name now, and somebody else may take the old one
  users[7] = "leo_new";
  t.mock.timers.setTime(start + 61_000);
  await p.m.pay(maya, TG, 1_000);
  assert.deepEqual([maya.account.draft!.legs[0].to, names(p, mine)], [TG, ["telegram leo_new"]], "it waits for whoever has the name, and is not his");
  yes(p, maya);
  await tick(5);
  assert.deepEqual([maya.account.held.length, mine.account.balance], [1, 0]);
  await p.m.pay(maya, { app: "telegram", name: "leo_new" }, 500);
  assert.equal(maya.account.draft!.legs[0].person.id, `m ${mine.id}`);
  // and now none at all
  users[7] = null;
  t.mock.timers.setTime(start + 200_000);
  await p.m.pay(maya, { app: "telegram", name: "leo_new" }, 500);
  assert.deepEqual([names(p, mine), !!maya.account.draft!.legs[0].to], [[], true]);
});

test("when Telegram does not answer, nobody is paid by a guess", async (t) => {
  const { p, users, maya, mine } = await telegram();
  users[7] = undefined;
  await assert.rejects(p.m.pay(maya, TG, 1_000), refused(/can't ask Telegram/));
  assert.deepEqual([maya.account.draft, names(p, mine)], [null, ["telegram leo_test"]]);
});

test("the bot sees somebody under a new name, or under one that was somebody else's", async () => {
  const { p, mine } = await telegram();
  p.m.names.nowCalled("telegram", "7", "Leo_New");
  assert.deepEqual(names(p, mine), ["telegram leo_new"]);
  p.m.names.nowCalled("telegram", "8", "leo_new");
  assert.deepEqual(names(p, mine), [], "it is 8's now");
  p.m.names.nowCalled("telegram", "9", undefined);
});

// ---------- practice money ----------

test("practice money comes once each, and only so many a day", async () => {
  const given: string[] = [], p = open({ house: { practice: async (a, cents) => { given.push(`${a} ${cents}`); } } }), maya = await rich(p, "Maya", 0);
  p.m.practice(maya);
  await tick();
  assert.throws(() => p.m.practice(maya), refused(/already/));
  assert.deepEqual(given, ["C salt key Maya 2000"]);
  for (let i = 0; i < 39; i++) { const s = comes(p, "Ben", { ph: phone(`k${i}`) }); await tick(); p.m.practice(s); }
  const late = comes(p, "Zoe");
  assert.throws(() => p.m.practice(late), refused(/for today/));
});
test("practice money that did not come can be asked for again, and with real money there is none", async () => {
  let works = false;
  const p = open({ house: { practice: async () => { if (!works) throw new Error("no answer"); } } }), maya = await rich(p, "Maya", 0);
  p.m.practice(maya);
  await tick(5);
  assert.match(last(maya), /didn't come/);
  works = true;
  p.m.practice(maya);
  const real = open(), ada = comes(real, "Ada");
  assert.throws(() => real.m.practice(ada), refused(/real money/));
});

// ---------- what a payment was for ----------

async function paid() {
  const keep = inMemory(), p = open({ keep }), maya = await rich(p, "Maya"), mine = comes(p, "Leo", { ticket: p.m.names.ticket(LEO) });
  await tick();
  await p.m.pay(maya, leo, 1_000);
  yes(p, maya);
  await done(p, maya, mine);
  const voices = createVoices(keep, { seal: sealedBytes, open: unsealedBytes }, p.accounts.touch);
  return { p, keep, maya, mine, voices, out: moneyOf(maya)[0], got: moneyOf(mine)[0] };
}
const SOUND = new Uint8Array(2_000).fill(65);

test("what it was for hangs on their own side only, and is kept to what we know", async () => {
  const { p, maya, mine, voices, out } = await paid();
  voices.say(maya, out.id, { words: "  lunch\u0000 with\nLeo ", tag: "nonsense", seconds: 900, wave: [0.5, 7, -1, "x", ...Array(100).fill(1)] });
  const said = (p.accounts.view(maya).lines.find((l) => l.id === out.id) as MoneyLine).said!;
  assert.deepEqual([said.words, said.tag, said.seconds, said.wave.length, said.wave.slice(0, 4)], ["lunch with Leo", "food", 60, 64, [0.5, 1, 0, 0]]);
  assert.ok(!JSON.stringify(p.accounts.view(mine)).includes("lunch"));
  voices.say(maya, out.id, { words: "x".repeat(300), tag: "gift", seconds: 0, wave: [] });
  assert.deepEqual([out.said!.words.length, out.said!.tag], [200, "gift"]);
  voices.say(maya, out.id, { words: " ", tag: "gift", seconds: 0, wave: [] });
  assert.equal(out.said, undefined);
  assert.throws(() => voices.say(maya, maya.lines.find((l) => l.kind === "text")!.id, { words: "a", tag: "", seconds: 0, wave: [] }), refused(/can't find/));
});

test("a sound is sealed in the file, and only the one who said it hears it", async () => {
  const { keep, maya, mine, voices, out, got } = await paid();
  voices.put(maya, out.id, "audio/webm", SOUND);
  assert.deepEqual([out.said!.voice, voices.get(maya, out.id)!.type, Buffer.compare(voices.get(maya, out.id)!.sound, SOUND)], [true, "audio/webm", 0]);
  for (const line of [out.id, got.id]) assert.equal(voices.get(mine, line), undefined);
  const [[id, kept]] = keep.all<{ box: string }>("voice");
  assert.ok(!Buffer.from(kept.box, "base64url").includes(Buffer.from("AAAA")));
  // put beside somebody else's payment in the file, it does not open
  keep.put("voice", `${mine.id} ${got.id}`, kept);
  got.said = { words: "", tag: "other", seconds: 1, wave: [], voice: true };
  assert.throws(() => voices.get(mine, got.id));
  assert.equal(id, `${maya.id} ${out.id}`);
  voices.say(maya, out.id, { words: "lunch", tag: "food", seconds: 3, wave: [1] });
  assert.ok(voices.get(maya, out.id), "words beside it leave it alone");
  voices.say(maya, out.id, { words: "", tag: "food", seconds: 0, wave: [] });
  assert.deepEqual([voices.get(maya, out.id), keep.get("voice", id)], [undefined, undefined]);
  assert.throws(() => voices.put(maya, 9_999, "audio/webm", SOUND), refused(/can't find/));
});

test("only sounds, and only so many", async () => {
  assert.deepEqual(["audio/webm;codecs=opus", "AUDIO/MP4", "audio/ogg", "text/html", "audio/webm2", "image/svg+xml", null].map(soundOf), ["audio/webm", "audio/mp4", "audio/ogg", undefined, undefined, undefined, undefined]);
  const { keep, p, maya, voices } = await paid();
  const line = (id: number): MoneyLine => ({ id, kind: "money", dir: "out", name: "Leo", cents: 1, status: "landed" });
  for (let i = 0; i < 305; i++) p.accounts.add(maya, { ...line(maya.nextLine++), said: { words: "", tag: "other", seconds: 1, wave: [], voice: true } });
  voices.put(maya, moneyOf(maya).at(-1)!.id, "audio/ogg", SOUND);
  assert.equal(moneyOf(maya).filter((l) => l.said?.voice).length, 150);
  assert.equal(keep.all("voice").length, 1);
});

test("old words go, and what happened to money stays", async () => {
  const { p, maya } = await paid(), first = moneyOf(maya)[0].id;
  for (let i = 0; i < 1_000; i++) p.accounts.say(maya, `word ${i}`);
  assert.ok(maya.lines.length <= 402);
  assert.ok(maya.lines.some((l) => l.id === first));
  const seen = p.accounts.view(maya).lines;
  assert.deepEqual([seen[0].id, seen.length], [first, 201]);
  await says(p, maya, "balance");
});

test("a username can be taken off, and then it is free for whoever shows it", async () => {
  const p = open(), a = comes(p, "Ann"), b = comes(p, "Ben");
  p.m.names.redeem(a, p.m.names.ticket(LEO));
  p.m.names.leave(b, LEO);
  assert.equal(p.m.view(a).me.handles.length, 1, "only your own");
  p.m.names.redeem(b, p.m.names.ticket(LEO));
  assert.equal(p.m.view(b).me.handles.length, 0, "not while somebody has it");
  p.m.names.leave(a, LEO);
  assert.equal(p.m.view(a).me.handles.length, 0);
  p.m.names.redeem(b, p.m.names.ticket(LEO));
  assert.deepEqual(p.m.view(b).me.handles, [{ app: LEO.app, name: LEO.name }]);
});

test("a link that is passed on does not give away somebody's address", async () => {
  const p = open(), maya = comes(p, "Maya"), to: Handle = { app: "email", name: "leo.test@example.com" };
  await tick();
  maya.account = { ...maya.account, balance: 10_000 };
  await p.m.pay(maya, to, 1_000);
  yes(p, maya);
  const code = maya.account.held[0].code, seen = (more = {}) => p.m.guest({ claim: code, ...more }).claim!.to.name;
  assert.equal(seen(), "l•••@example.com");
  assert.equal(seen({ ticket: p.m.names.ticket({ app: "email", name: "leo@example.com" }) }), "l•••@example.com", "not for another address either");
  assert.equal(seen({ ticket: p.m.names.ticket(to) }), to.name);
  assert.equal(p.m.view(comes(p, "Eve"), code).claim!.to.name, "l•••@example.com");
});

test("a server that has just started says so, and not that it is full", () => {
  let step = "starting";
  const p = open({ house: { room: () => (step === "open" ? { anybody: 9, owed: 9, doors: 9 } : NO_SEATS), soon: () => step === "starting" } });
  assert.deepEqual([p.m.guest().closed, p.m.guest().soon], [true, true]);
  assert.throws(() => comes(p, "Ada"), refused(/waking up/));
  step = "empty";
  assert.deepEqual([p.m.guest().closed, p.m.guest().soon], [true, undefined]);
  assert.throws(() => comes(p, "Ada"), refused(/seat is taken/));
  step = "open";
  comes(p, "Ada");
});

test("when it is full, whoever has money waiting still gets in, and nobody else does", async () => {
  let has = 100;
  const p = open({ house: { room: () => seatsFor(has) } }), maya = comes(p, "Maya");
  await tick();
  maya.account = { ...maya.account, balance: 10_000 };
  await p.m.pay(maya, leo, 10);
  yes(p, maya);
  // what was left on 28 December 2026
  has = 2.87;
  const eve = p.m.names.ticket({ app: "x", name: "eve_test", uid: "1" }), mine = p.m.names.ticket(LEO);
  assert.deepEqual([p.m.guest().closed, p.m.guest({ ticket: eve }).closed, p.m.guest({ ticket: mine }).closed], [true, true, false]);
  assert.throws(() => comes(p, "Eve", { ticket: eve }), refused(/seat is taken for now. Come back/));
  const him = comes(p, "Leo", { ticket: mine });
  await done(p, maya, him);
  assert.equal(him.account.balance, 10);
});

test("when nobody at all fits, whoever has money waiting hears that it waits, and until when", async () => {
  let has = 100;
  const p = open({ house: { room: () => seatsFor(has) } }), maya = comes(p, "Maya");
  await tick();
  maya.account = { ...maya.account, balance: 10_000 };
  await p.m.pay(maya, leo, 10);
  yes(p, maya);
  has = 0;
  const ticket = p.m.names.ticket(LEO), g = p.m.guest({ ticket });
  assert.equal(g.closed, true);
  assert.ok(g.waiting[0].until! > Date.now() + 6 * 86_400_000);
  assert.throws(() => comes(p, "Leo", { ticket }), refused(/Your money waits for you/));
  // it was only the seat that was missing
  has = 100;
  comes(p, "Leo", { ticket });
});
