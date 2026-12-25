import assert from "node:assert/strict";
import { test } from "node:test";
import { appOf, APPS, handleIn, handleOf, inWords, shown } from "../handles.ts";
import { lookOf, tagOf } from "../looks.ts";
import { draftOf } from "./draft.ts";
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
  ] as const) assert.deepEqual(said(line), want, line);
});
test("what should be answered is not guessed at", () => {
  for (const line of ["what's my balance", "yes", "send maya and maya b 10 each", "send maya and leo 10", "hello", "send sam 20", "how much did I send?"]) assert.equal(said(line), null, line);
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
