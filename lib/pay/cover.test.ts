import assert from "node:assert/strict";
import { test } from "node:test";
import { MOST_AT_ONCE, MOST_IN_A_DAY, createCover } from "./cover.ts";

const DAY = 86_400_000;

test("an account that was made dear to use costs us nothing", () => {
  const cover = createCover();
  assert.equal(cover("a", MOST_AT_ONCE + 1n), false);
  assert.equal(cover("a", 50_000n), true, "and an ordinary payment still goes");
});

test("many small ones add up, for that account only, until a day has passed", () => {
  let now = 0;
  const cover = createCover(() => now), times = Number(MOST_IN_A_DAY / MOST_AT_ONCE);
  for (let i = 0; i < times; i++) assert.equal(cover("a", MOST_AT_ONCE), true);
  assert.equal(cover("a", 1n), false);
  assert.equal(cover("b", MOST_AT_ONCE), true);
  now = DAY - 1;
  assert.equal(cover("a", 1n), false);
  now = DAY;
  assert.equal(cover("a", 1n), true);
});

test("the most payments a day fit, with ten of them somebody's first dollars", () => {
  const cover = createCover();
  for (let i = 0; i < 40; i++) assert.equal(cover("a", 50_000n), true);
  for (let i = 0; i < 10; i++) assert.equal(cover("a", 550_000n), true);
});
