import assert from "node:assert/strict";
import { test } from "node:test";
import { whole } from "./site.ts";

test("a chat link works however it was pasted in", () => {
  assert.equal(whole("t.me/PocketpennyBot"), "https://t.me/PocketpennyBot");
  assert.equal(whole("  t.me/PocketpennyBot\n"), "https://t.me/PocketpennyBot");
  for (const fine of ["https://t.me/PocketpennyBot", "http://localhost:5210/app", "sms:+15550100", "/app"]) assert.equal(whole(fine), fine);
  assert.equal(whole(""), "");
  assert.equal(whole(undefined), "");
});
