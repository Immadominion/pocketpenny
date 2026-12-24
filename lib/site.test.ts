import assert from "node:assert/strict";
import { test } from "node:test";
import { whole } from "./site.ts";

test("a chat link works however it was pasted in", () => {
  assert.equal(whole("t.me/PennyBot"), "https://t.me/PennyBot");
  assert.equal(whole("  t.me/PennyBot\n"), "https://t.me/PennyBot");
  for (const fine of ["https://t.me/PennyBot", "http://localhost:5210/try", "sms:+15550100", "/try"]) assert.equal(whole(fine), fine);
  assert.equal(whole(""), "");
  assert.equal(whole(undefined), "");
});
