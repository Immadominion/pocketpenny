import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_SEATS, seatsFor } from "./seats.ts";

test("whoever has money waiting still fits when nobody else does", () => {
  assert.deepEqual(seatsFor(105), { anybody: 50, owed: 204, doors: 68 });
  assert.deepEqual(seatsFor(7), { anybody: 1, owed: 8, doors: 2 });
  assert.deepEqual(seatsFor(5), { anybody: 0, owed: 4, doors: 1 });
  assert.deepEqual(seatsFor(0), NO_SEATS);
});

test("what payments need is never spent on somebody new", () => {
  for (let has = 0; has < 12; has += 0.01) {
    const { anybody, owed, doors } = seatsFor(has);
    if (anybody) assert.ok(has - 2 >= 5 - 1e-6, `${has}`);
    if (owed) assert.ok(has - 0.5 >= 3 - 1e-6, `${has}`);
    if (doors) assert.ok(has - 1.5 >= 3 - 1e-6, `${has}`);
  }
  // what was left on 28 December 2026, when the launch post filled it
  assert.deepEqual(seatsFor(2.8724506), NO_SEATS);
});

test("whoever came in on the last seat can still get an address to add money by", () => {
  for (let has = 7; has < 9; has += 0.01) if (seatsFor(has).anybody) assert.ok(seatsFor(has - 0.5).doors >= 1, `${has}`);
});
