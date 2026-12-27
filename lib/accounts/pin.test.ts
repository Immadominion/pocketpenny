// Paying with a PIN, and what somebody can do who has only the login, or only a guess.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { Member, Proved } from "./accounts.ts";
import { gate } from "./gate.ts";
import { LOST_DAYS, PIN_LASTS } from "./members.ts";
import { samePin, writtenPin } from "./pin.ts";
import { comes, done, HERE, last, phone, pretend, refused, rich, says, tick, yes, type P } from "./pretend.ts";

const ADA: Proved = { app: "x", name: "ada_test", uid: "700" }, PIN = "480215", NOT = "480216", DAY = 86_400_000;
const open = (more: Parameters<typeof pretend>[0] = {}) => pretend({ open: true, apps: ["x"], most: 20, ...more });
const later = (t: TestContext, ms: number) => t.mock.timers.setTime(Date.now() + ms);
const takes = (p: P, s: Member, word: string, body: { [more: string]: unknown }) => gate(p.accounts, p.m, s, word, body).takes;
/** Ada with $100 and Ben for a friend. `home` is where she made her card, `away` a browser that only logged in. */
async function ada(p: P, { pin = PIN }: { pin?: string } = {}) {
  const mine = phone("ada's own"), ben = comes(p, "Ben"), s = comes(p, "Ada", { ticket: p.m.names.ticket(ADA), ph: mine }), home = p.m.letIn(s, mine.credentialId), away = p.m.letIn(p.m.names.logIn(ADA)!);
  await tick();
  p.held(s.wallet!.account).dollars = 10_000;
  s.account = { ...s.account, balance: 10_000 };
  p.accounts.befriend(s, ben);
  p.m.call(s, ben.id, "Ben");
  if (pin) await p.m.setPin(s, home, pin);
  return { s, ben, mine, home, away };
}
const unlocks = (p: P, s: Member, word: string, ph: ReturnType<typeof phone>) => p.m.unlock(s, word, ph.credentialId, HERE, ph.signs(p.m.ask()));

test("what we keep of a PIN says nothing without our secret, and is never the same twice", async () => {
  const pepper = (w: string) => Buffer.from(`ours ${w}`), a = await writtenPin(pepper, PIN), b = await writtenPin(pepper, PIN), at = 0;
  assert.notEqual(a.hash, b.hash);
  assert.notEqual(a.salt, b.salt);
  assert.equal(JSON.stringify([a, b]).includes(PIN), false);
  assert.deepEqual([await samePin(pepper, { ...a, at }, PIN), await samePin(pepper, { ...a, at }, NOT)], [true, false]);
  assert.equal(await samePin((w) => Buffer.from(`theirs ${w}`), { ...a, at }, PIN), false, "a stolen file cannot be tried out somewhere else");
  assert.equal(await samePin(pepper, { ...a, salt: b.salt, at }, PIN), false);
});

test("a payment takes a login and the PIN from the last ten minutes, on every device", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = open(), { s, ben, home, away } = await ada(p);
  await says(p, s, "send ben $5");
  const { id } = p.accounts.view(s).waiting!, press = { do: "yes", id };
  assert.equal(takes(p, s, home, press), undefined, "they picked it here just now");
  assert.equal(takes(p, s, away, press), "type", "the new phone");
  assert.equal(await p.m.tryPin(s, away, PIN), undefined);
  assert.equal(takes(p, s, away, press), undefined, "no key was ever shown there");
  later(t, PIN_LASTS);
  assert.deepEqual([takes(p, s, away, press), takes(p, s, home, press)], [undefined, undefined]);
  later(t, 1);
  assert.deepEqual([takes(p, s, away, press), takes(p, s, home, press)], ["type", "type"], "after that it is asked again, where the key was shown too");
  assert.equal(takes(p, s, away, { do: "text", text: " Yes. " }), "type", "a yes that is typed is one too");
  assert.equal(takes(p, s, away, { do: "text", text: "actually make it 6" }), undefined, "getting it ready goes on, where the PIN was right once");
  assert.equal(takes(p, s, away, { do: "no", id }), undefined);
  assert.equal(await p.m.tryPin(s, away, PIN), undefined);
  yes(p, s);
  await done(p, s, ben);
  assert.equal(ben.account.balance, 500);
});

test("the PIN is for what a yes does, and for nothing else", async () => {
  const p = open(), { s, ben, away } = await ada(p), fresh = p.m.letIn(s);
  await p.m.tryPin(s, away, PIN);
  const everyday = ["pay", "say", "call back", "stop repeating", "ask", "ask off", "accept", "call", "practice money", "swap", "save", "earn", "unsave", "goal", "no goal", "round up", "save share", "yes"].map((what) => ({ do: what })), typed = { do: "text", text: "send ben $5" };
  for (const b of [...everyday, typed]) assert.deepEqual([takes(p, s, away, b), takes(p, s, fresh, b)], [undefined, "type"], b.do);
  for (const what of ["face ask", "face send", "limit", "take out", "add key", "open", "prove", "code", "link", "unlink", "take on", "take off", "posts", "posts up to", "coin", "invite", "remove", "name", "look", "penny on", "penny off", "new pin", "something new", ""])
    assert.equal(takes(p, s, away, { do: what }), "key", what);
  assert.equal(takes(p, s, away, { do: "sign out", everywhere: true }), "key");
  assert.equal(takes(p, s, away, { do: "yes", everywhere: true }), "key");
  assert.equal(takes(p, s, away, { do: "pay", every: "month" }), "key");
  assert.equal(takes(p, s, away, { do: "save every", every: "month" }), undefined, "that one goes to themselves");
  // one that repeats waits for its yes. That takes the key and the PIN
  await p.m.pay(s, { person: ben.id }, 500, undefined, { every: "month" });
  assert.deepEqual([takes(p, s, away, { do: "yes" }), takes(p, s, away, { do: "text", text: "yes" })], ["key", "key"]);
  const other = p.m.letIn(s, s.passkey.credentialId);
  assert.equal(takes(p, s, other, { do: "yes" }), "type", "the key alone does not start it");
});

test("above the limit it is the key, and the PIN is not even asked for", async () => {
  const p = open(), { s, away } = await ada(p);
  await p.m.tryPin(s, away, PIN);
  await says(p, s, "send ben $60");
  assert.equal(p.accounts.view(s).waiting!.needs, "face");
  assert.equal(takes(p, s, away, { do: "face ask" }), "key");
  yes(p, s);
  assert.equal(p.accounts.moving(s), false, "a yes to that one sends nothing");
});

test("no PIN yet: the first payment asks for one, and picking it takes the key from the last ten minutes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = open(), { s, home, away, mine } = await ada(p, { pin: "" });
  assert.equal(p.m.pinOf(s), undefined);
  assert.equal("pin" in p.m.view(s).me, false);
  await says(p, s, "send ben $5");
  assert.equal(takes(p, s, home, { do: "yes" }), "pick", "right after the card");
  assert.equal(takes(p, s, home, { do: "new pin" }), undefined);
  assert.deepEqual(gate(p.accounts, p.m, s, away, { do: "yes" }), { takes: "key", forPin: true, goes: true });
  later(t, 10 * 60_000 + 1);
  assert.deepEqual([takes(p, s, home, { do: "yes" }), takes(p, s, home, { do: "new pin" })], ["key", "key"]);
  assert.equal(takes(p, s, home, { do: "text", text: "send ben $6" }), undefined, "only the yes waits for it");
  unlocks(p, s, away, mine);
  await p.m.setPin(s, away, PIN);
  assert.deepEqual([takes(p, s, away, { do: "yes" }), takes(p, s, home, { do: "yes" }), p.m.view(s).me.pin], [undefined, "type", "on"]);
});

test("the easy ones are refused, and so is what is no PIN", async () => {
  const p = open(), { s, home } = await ada(p, { pin: "" });
  for (const no of ["111111", "123456", "654321", "121212", "123123"]) await assert.rejects(p.m.setPin(s, home, no), refused(/easy to guess/));
  for (const no of ["", "4802", "4802156", "48021x"]) await assert.rejects(p.m.setPin(s, home, no), refused(/Six numbers/));
  assert.equal(s.me.pin, undefined);
});

test("five wrong ones and it is off, for every browser, and everybody hears it once", async () => {
  const p = open(), { s, mine, home, away } = await ada(p), told: string[] = [];
  p.accounts.whenNews((who, n) => { if (who === s) told.push(n.title); });
  await says(p, s, "send ben $5");
  const left = [];
  // from a new browser each time, because it is counted for the account
  for (let i = 0; i < 5; i++) left.push(await p.m.tryPin(s, i % 2 ? p.m.letIn(s) : away, NOT));
  assert.deepEqual(left, [4, 3, 2, 1, 0]);
  assert.equal(await p.m.tryPin(s, away, PIN), 0, "now not even the right one");
  assert.deepEqual([told, p.m.view(s).me.pin], [["Your PIN is off"], "off"]);
  assert.equal(last(s), "Your PIN is off. It was wrong five times. Show your key and pick a new one.");
  assert.deepEqual([takes(p, s, away, { do: "yes" }), takes(p, s, home, { do: "yes" })], ["key", "pick"], "where it was right a minute ago too");
  // the owner's key works all the same, and another PIN turns it on
  unlocks(p, s, away, mine);
  await p.m.setPin(s, away, "902745");
  assert.deepEqual([p.m.view(s).me.pin, takes(p, s, away, { do: "yes" }), takes(p, s, home, { do: "yes" })], ["on", undefined, "type"]);
  assert.equal(told.at(-1), "You have a new PIN");
  assert.equal(await p.m.tryPin(s, home, PIN), 4, "the old one is only a wrong one now");
});

test("a hundred guesses at once are five", async () => {
  const p = open(), { s } = await ada(p), all = await Promise.allSettled(Array.from({ length: 100 }, () => p.m.tryPin(s, p.m.letIn(s), NOT)));
  assert.ok(all.every((r) => r.status === "fulfilled" && r.value != null), "none of them was right");
  assert.equal(Object.values(s.me.pin!.wrong!).reduce((n, x) => n + x, 0), 5);
  assert.deepEqual([p.m.pinOf(s), s.lines.filter((l) => l.kind === "text" && /PIN is off/.test(l.text)).length], ["off", 1]);
});

test("the owner's right one takes off what they got wrong themselves, and nobody else's guesses", async () => {
  const p = open(), { s, home, away: thief } = await ada(p);
  assert.deepEqual([await p.m.tryPin(s, thief, NOT), await p.m.tryPin(s, thief, NOT), await p.m.tryPin(s, home, NOT)], [4, 3, 2]);
  assert.equal(await p.m.tryPin(s, home, PIN), undefined);
  assert.deepEqual([await p.m.tryPin(s, thief, NOT), await p.m.tryPin(s, thief, NOT)], [2, 1], "one more than the three they had");
  assert.equal(await p.m.tryPin(s, home, PIN), undefined);
  assert.equal(await p.m.tryPin(s, thief, NOT), 0, "five guesses in all, however often the owner pays in between");
});

test("a restart forgets no guess, and no PIN", async () => {
  const p = open(), { s, away } = await ada(p);
  for (let i = 0; i < 4; i++) await p.m.tryPin(s, away, NOT);
  // stopped in the middle of the next one: it counts before it is looked at
  const cut = p.m.tryPin(s, p.m.letIn(s), NOT), q = open({ keep: p.keep, net: p.net }), same = q.m.names.logIn(ADA)!;
  assert.equal(q.m.pinOf(same), "off");
  assert.equal(await q.m.tryPin(same, q.m.letIn(same), PIN), 0);
  await cut;
  const r = open(), them = await ada(r), again = open({ keep: r.keep, net: r.net }), ada2 = again.m.names.logIn(ADA)!;
  assert.equal(await again.m.tryPin(ada2, them.away, PIN), undefined, "the same PIN after a restart");
  assert.equal(again.m.mayPay(ada2, them.away), true);
});

test("somebody with only the login turns the PIN off at most: they never pay, and never stop the key", async () => {
  const p = open(), { s, mine, away: thief } = await ada(p);
  await says(p, s, "send ben $5");
  for (let i = 0; i < 40; i++) await p.m.tryPin(s, thief, NOT).catch(() => {});
  for (const b of [{ do: "yes" }, { do: "text", text: "yes" }, { do: "pay" }, { do: "new pin" }]) assert.equal(takes(p, s, thief, b), "key", b.do);
  assert.equal(p.m.mayPay(s, thief), false);
  const next = p.m.letIn(s);
  unlocks(p, s, next, mine);
  assert.equal(p.m.unlocked(s, next), true);
  await p.m.setPin(s, next, "902745");
  assert.equal(p.m.mayPay(s, next), true);
});

test("a word that is nobody's, or somebody else's, gets nowhere with the right PIN", async () => {
  const p = open(), { s, ben } = await ada(p), theirs = p.m.letIn(ben);
  await assert.rejects(p.m.tryPin(s, "made up", PIN));
  await assert.rejects(p.m.tryPin(s, theirs, PIN));
  await assert.rejects(p.m.tryPin(ben, theirs, PIN), "Ben has none");
  assert.deepEqual([p.m.mayPay(s, theirs), p.m.mayPay(ben, theirs), s.me.pin!.wrong], [false, false, undefined]);
});

test("every key lost: the PIN pays at once, and after three days a login does", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = open(), { s, away } = await ada(p), bare = p.m.letIn(s);
  await says(p, s, "send ben $5");
  p.m.lose(s);
  assert.match(last(s), /Your PIN still works\. If that wasn't you, stop it\./);
  assert.equal(await p.m.tryPin(s, away, PIN), undefined);
  assert.deepEqual([takes(p, s, away, { do: "yes" }), takes(p, s, bare, { do: "yes" })], [undefined, "type"]);
  assert.ok(s.me.lost, "a PIN is not a key, so it does not say that one was found");
  later(t, LOST_DAYS * DAY);
  assert.equal(takes(p, s, bare, { do: "yes" }), undefined);
  assert.equal(takes(p, s, bare, { do: "limit" }), "key");
  // a PIN that is off changes nothing about that
  for (let i = 0; i < 5; i++) await p.m.tryPin(s, away, NOT);
  assert.equal(takes(p, s, bare, { do: "yes" }), undefined);
});

test("throwing the others out leaves the PIN, and what was typed here", async () => {
  const p = open(), { s, home, away } = await ada(p);
  await p.m.tryPin(s, away, PIN);
  const anew = p.m.signOut(s, home, true)!;
  assert.deepEqual([p.m.mayPay(s, anew), p.m.mayPay(s, home), p.m.mayPay(s, away), p.m.pinOf(s)], [true, false, false, "on"]);
});

test("nothing of a PIN goes to a page", async () => {
  const p = open(), { s, away } = await ada(p);
  await p.m.tryPin(s, away, NOT);
  const shown = JSON.stringify(p.m.view(s)), { salt, hash } = s.me.pin!;
  for (const secret of [PIN, NOT, salt, hash]) assert.equal(shown.includes(secret), false);
  const written = JSON.stringify(p.keep.all("account"));
  assert.equal(written.includes(PIN) || written.includes(NOT), false, "nor in our file as it was typed");
});

test("a payment that got ready while a yes was on its way is not what they said yes to", async () => {
  const p = open(), { s, ben } = await ada(p), slow = p.accounts.text(s, "yes", () => false);
  await says(p, s, "send ben $5");
  await slow;
  await tick();
  assert.equal(ben.account.balance, 0);
  assert.equal((await rich(p, "Zoe")).me.pin, undefined);
});
