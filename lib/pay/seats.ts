/* How many more people fit, counted from what the house has left. Everybody shares one
   account of ours, so this says who comes first when it runs low: the payments of whoever
   is here, then whoever has money waiting for them, and then anybody else. */

/** In the network's own coin. Opening somebody's account took 0.16 each time, 26 to 28 December 2026. This leaves room for a dearer day. */
const TO_OPEN = 0.5;
/** Lent to the address somebody adds money by. It stays locked up for as long as they have it. */
const A_DOOR = 1.5;
/** Nobody new touches this, unless money is waiting for them. */
export const KEPT_BACK = 3;
/** And this nobody does. */
const LAST = 1;
export const A_PERSON = TO_OPEN + A_DOOR;

/** `anybody`: how many can come in who may want to add money. `owed`: how many, when money waits for them. `doors`: how many can get an address to add money by. */
export type Seats = { anybody: number; owed: number; doors: number };
export function seatsFor(has: number): Seats {
  // a hair is lost in counting with halves, and a whole seat must not go with it
  const left = (kept: number, each: number) => Math.max(0, Math.floor((has - kept) / each + 1e-9));
  return { anybody: left(KEPT_BACK, A_PERSON), owed: left(LAST, TO_OPEN), doors: left(LAST, A_DOOR) };
}
export const NO_SEATS: Seats = { anybody: 0, owed: 0, doors: 0 };
