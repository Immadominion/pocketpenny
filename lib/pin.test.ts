import assert from "node:assert/strict";
import { test } from "node:test";
import { isPin, tooEasy } from "./pin.ts";

test("six numbers, and nothing that only looks like them", () => {
  for (const ok of ["000000", "480215", "999999"]) assert.equal(isPin(ok), true, ok);
  for (const no of ["", "12345", "1234567", "12345a", " 48021", "480215 ", "480215\n", "٤٨٠٢١٥", 480215, null, undefined, ["480215"]]) assert.equal(isPin(no), false, String(no));
});

test("what everybody tries first is refused, and hardly anything else", () => {
  for (const no of ["000000", "777777", "123456", "012345", "987654", "654321", "890123", "210987", "121212", "909090", "123123", "480480"]) assert.equal(tooEasy(no), true, no);
  for (const ok of ["480215", "123457", "112233", "121213", "135790", "123321"]) assert.equal(tooEasy(ok), false, ok);
  let easy = 0;
  for (let n = 0; n < 1_000_000; n++) if (tooEasy(`${n}`.padStart(6, "0"))) easy++;
  assert.equal(easy, 20 + 1_000 + 90, "20 runs, 1000 triples and 90 pairs. All the same is among the triples");
});
