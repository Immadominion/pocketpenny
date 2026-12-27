import assert from "node:assert/strict";
import { test } from "node:test";
import { often } from "./often.ts";

test("looking whether there is room takes no room, and it comes back after a while", () => {
  const day = 1_000, opened = often(2, day);
  for (let i = 0; i < 5; i++) assert.equal(opened.full("ada", i), false);
  assert.equal(opened("ada", 10), false);
  assert.equal(opened("ada", 20), false);
  assert.equal(opened.full("ada", 30), true);
  assert.equal(opened("ada", 30), true, "and one more is turned away");
  assert.equal(opened.full("leo", 30), false, "nobody else is");
  assert.equal(opened.full("ada", 10 + day), false);
});
