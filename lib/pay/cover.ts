/* We pay the network for what people approve. An account is its owner's, so they can give it
   rules or code of their own that make it dear to use. So one thing may cost us only so much,
   and one account only so much a day. */

import { EUROS } from "../mode.ts";

const COIN = 10_000_000n, DAY = 86_400_000;
/** A payment in dollars takes about 0.005, somebody's first dollars 0.055, and one in euros up to 0.05. */
export const MOST_AT_ONCE = COIN / 2n;
/** Room for the most payments anybody may make in a day, and on the first one for a limit (0.3) that takes a few tries. */
export const MOST_IN_A_DAY = (EUROS ? 3n : 2n) * COIN;

/** Whether we pay this fee for this account. What we agreed to counts, sent or not. */
export function createCover(now: () => number = Date.now) {
  const agreed = new Map<string, { since: number; fees: bigint }>();
  return (account: string, fee: bigint): boolean => {
    const at = now(), was = agreed.get(account), { since, fees } = was && at - was.since < DAY ? was : { since: at, fees: 0n };
    if (fee > MOST_AT_ONCE || fees + fee > MOST_IN_A_DAY) return false;
    agreed.set(account, { since, fees: fees + fee });
    return true;
  };
}
