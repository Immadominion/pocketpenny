import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_SEATS, seatsFor } from "./seats.ts";

test("whoever has money waiting still fits when nobody else does", () => {
  assert.deepEqual(seatsFor(103), { anybody: 50, owed: 204, doors: 68 });
  assert.deepEqual(seatsFor(5), { anybody: 1, owed: 8, doors: 2 });
  // what was left on 28 December 2026, when the launch post filled it
  assert.deepEqual(seatsFor(2.8724506), { anybody: 0, owed: 3, doors: 1 });
  assert.deepEqual(seatsFor(1.49), NO_SEATS);
  assert.deepEqual(seatsFor(0), NO_SEATS);
});

test("whoever came in on the last seat can still get an address to add money by", () => {
  for (let has = 5; has < 7; has += 0.01) if (seatsFor(has).anybody) assert.ok(seatsFor(has - 0.5).doors >= 1, `${has}`);
});
