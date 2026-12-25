import assert from "node:assert/strict";
import { test } from "node:test";
import { appOf, APPS, handleIn, handleOf, inWords, shown } from "../handles.ts";
import { lookOf, tagOf } from "../looks.ts";
import { draftOf, exampleOf, noSuch, usualOf } from "./draft.ts";
import type { Friend } from "./types.ts";

const maya: Friend = { id: "m", name: "Maya", look: lookOf("Maya") }, maya2: Friend = { id: "m2", name: "Maya B", look: lookOf("Maya B") };
const people = [maya, maya2];
const said = (t: string) => { const d = draftOf(t, people); return d && [d.who?.handle ? `${d.who.handle.app}:${d.who.handle.name}` : d.who?.person?.id, d.cents, d.note]; };

test("the box takes a line apart the way it was meant", () => {
  for (const [line, want] of [
    ["@leo_test 20 for lunch", ["telegram:leo_test", 2_000, "lunch"]],
    ["send @leo_test on x $12.50 for the taxi", ["x:leo_test", 1_250, "the taxi"]],
    ["20 to leo@example.com", ["email:leo@example.com", 2_000, undefined]],
    ["@leo_test", ["telegram:leo_test", undefined, undefined]],
    ["@leo_test 20 lunch", ["telegram:leo_test", 2_000, "lunch"]],
    ["send maya 15 for 2 coffees", ["m", 1_500, "2 coffees"]],
    ["maya b 15", ["m2", 1_500, undefined]],
    ["pay maya for lunch 9", ["m", 900, "lunch"]],
    ["send 30", [undefined, 3_000, undefined]],
    // a hundred pennies are a dollar
    ["@leo_test 5 pennies for luck", ["telegram:leo_test", 5, "luck"]],
    ["maya 5p", ["m", 5, undefined]],
    ["send maya 50¢ for gum", ["m", 50, "gum"]],
    ["maya 25 cents", ["m", 25, undefined]],
    ["send maya a penny for luck", ["m", 1, "luck"]],
    ["maya for luck 3 pennies", ["m", 3, "luck"]],
    ["maya 0.05", ["m", 5, undefined]],
    ["maya 5 pizza", ["m", 500, "pizza"]],
  ] as const) assert.deepEqual(said(line), want, line);
});
test("what should be answered is not guessed at", () => {
  for (const line of ["what's my balance", "yes", "send maya and maya b 10 each", "send maya and leo 10", "hello", "send sam 20", "how much did I send?"]) assert.equal(said(line), null, line);
});
test("what the page suggests can always be sent", () => {
  const named = APPS.filter((a) => a.asks === "username").map((a) => a.id);
  for (const apps of [["telegram"], ["email"], ["telegram", "x", "email"], ["x"], ...named.map((id) => [id]), []] as (typeof named)[]) for (const me of ["Ada", "Jamie"]) {
    const line = `${exampleOf(apps, me)} 5 for coffee`, d = draftOf(line, [], usualOf(apps));
    assert.ok(d?.who?.handle && d.cents === 500 && d.note === "coffee", `${apps}: ${line}`);
    if (apps.length) assert.ok(apps.includes(d.who.handle.app), `${line} goes to ${d.who.handle.app}, and only ${apps} work`);
    assert.ok(!d.who.handle.name.startsWith(me.toLowerCase()), "nobody is told to pay themselves");
  }
});
test("an @ nobody can have is said to be one", () => {
  assert.match(noSuch("@leo 5 for coffee", "telegram")!, /Nobody on Telegram can be called @leo/);
  for (const line of ["@leo_test 5", "leo@example.com 5", "send maya 5", "what's my balance"]) assert.equal(noSuch(line, "telegram"), null, line);
});
test("a username is written down one way, however it was typed", () => {
  for (const [app, typed, want] of [
    ["telegram", "@Leo_Test", "leo_test"], ["telegram", "https://t.me/Leo_Test", "leo_test"], ["x", "https://x.com/leo_test?s=20", "leo_test"], ["email", " Leo@Example.com ", "leo@example.com"],
    ["tiktok", "https://www.tiktok.com/@leo.test", "leo.test"], ["whatsapp", "+1 (202) 555-0143", "+12025550143"], ["reddit", "https://reddit.com/user/leo_test/", "leo_test"],
  ]) assert.equal(handleOf(app, typed)?.name, want, typed);
  for (const [app, typed] of [["telegram", "leo test"], ["telegram", "1leo"], ["x", "waytoolongforthisone"], ["email", "leo@"], ["nowhere", "leo"], ["discord", "a..b"], ["whatsapp", "5550143"]]) assert.equal(handleOf(app, typed), null, `${app} ${typed}`);
  assert.equal(handleIn("lunch at 5"), null);
  assert.equal(inWords({ app: "telegram", name: "leo_test" }), "@leo_test on Telegram");
  assert.equal(shown({ app: "email", name: "leo@example.com" }), "leo@example.com");
  assert.ok(APPS.every((a) => appOf(a.id) === a));
});
test("words find their label", () => {
  assert.deepEqual(["dinner with Sam", "January rent", "taxi home", "the logo", "whatever"].map(tagOf), ["food", "rent", "ride", "work", "other"]);
});

test("the box hears how often", () => {
  for (const [line, want] of [
    ["maya 5 pennies every month", ["m", 5, undefined, "month"]],
    ["maya 20 for the wifi every month", ["m", 2_000, "the wifi", "month"]],
    ["maya 5 weekly for lunch", ["m", 500, "lunch", "week"]],
    ["maya 5 for lunch", ["m", 500, "lunch", undefined]],
  ] as const) {
    const d = draftOf(line, people);
    assert.deepEqual([d?.who?.person?.id, d?.cents, d?.note, d?.every], want, line);
  }
});
