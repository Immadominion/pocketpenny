/* Where savings earn: a lending pool. What somebody puts there is lent to people who leave
   something worth more behind, and most of what those pay for it is theirs.

   It goes from their account to the pool and back, and each way takes their own passkey: our
   key has no rule for the pool. The pool counts in shares. Nobody's shares change by
   themselves, and what one is worth grows. */

import type { Cents } from "../money.ts";
import { net } from "./network.ts";
import { retry } from "./channels.ts";
import { changed, passkeyFrom, ruleFor, type Change } from "./send.ts";
import { addr, call, i128, list, struct, u32, type Agreed, type Key } from "./signing.ts";
import { Refused, readContract, toCents, units } from "./stellar.ts";

/** A share is counted in ten-millionths, like a dollar, and its worth in millionths of a millionth. */
export const WORTH = 1_000_000_000_000n;
export type Pool = {
  /** what a share is worth */
  per: bigint;
  /** what it pays a year right now, in hundredths of a percent */
  rate: number;
  /** whether it takes more */
  open: boolean;
  /** what is not lent out, so that it can be taken back this minute */
  free: Cents;
};

type Reserve = {
  config: { index: number; enabled: boolean; supply_cap: bigint; util: number; r_base: number; r_one: number; r_two: number; r_three: number };
  data: { b_rate: bigint; d_rate: bigint; b_supply: bigint; d_supply: bigint; ir_mod: bigint };
};
const WHOLE = 1e7, TOP = 0.95;
/** The pool's own sum (blend-contracts-v2, pool/src/pool/interest.rs): it costs more to borrow the more is lent out. What savers get is that, on the part that is lent, less what the pool keeps. */
export function rateOf({ config: c, data: d }: Reserve, kept: number): number {
  const supplied = Number(d.b_supply) * Number(d.b_rate), used = supplied ? Math.min(1, (Number(d.d_supply) * Number(d.d_rate)) / supplied) : 0;
  const [aim, base, one, two, three] = [c.util, c.r_base, c.r_one, c.r_two, c.r_three].map((n) => n / WHOLE), mood = Number(d.ir_mod) / WHOLE;
  const pays = used <= aim ? ((used / aim) * one + base) * mood : used <= TOP ? (((used - aim) / (TOP - aim)) * two + one + base) * mood : ((used - TOP) / (1 - TOP)) * three + (two + one + base) * mood;
  return Math.round(pays * used * (1 - kept / WHOLE) * 10_000);
}
/** Its number for our dollars never changes, so it is asked once. */
let dollars: number | undefined;
const refused = (e: unknown) => e instanceof Refused;
export async function poolNow(): Promise<Pool> {
  const [c, r] = await Promise.all([
    readContract(call(net.pool, "get_config")) as Promise<{ bstop_rate: number; status: number }>,
    readContract(call(net.pool, "get_reserve", addr(net.dollar.contract))) as Promise<Reserve>,
  ]);
  dollars = r.config.index;
  const all = (r.data.b_supply * r.data.b_rate) / WORTH, lent = (r.data.d_supply * r.data.d_rate) / WORTH;
  // from 4 on it is frozen: what is in it can come out, and nothing goes in
  return { per: r.data.b_rate, rate: rateOf(r, c.bstop_rate), open: c.status < 4 && r.config.enabled && all < r.config.supply_cap, free: toCents(all > lent ? all - lent : 0n) };
}
/** How many shares are theirs. */
export const sharesOf = (account: string): Promise<bigint> => retry("asking for savings", 30, async () => {
  if (dollars === undefined) await poolNow();
  const { supply } = (await readContract(call(net.pool, "get_positions", addr(account)))) as { supply: Record<string, bigint> | Map<number, bigint> };
  return BigInt((supply instanceof Map ? supply.get(dollars!) : supply[dollars!]) ?? 0);
}, refused);

const PUT_IN = 0, TAKE_OUT = 1;
const ask = (account: string, kind: number, amount: bigint) =>
  call(net.pool, "submit", addr(account), addr(account), addr(account), list([struct({ address: addr(net.dollar.contract), amount: i128(amount), request_type: u32(kind) })]));
export function putIn(account: string, cents: Cents, rule: number): Agreed {
  return { account, op: ask(account, PUT_IN, units(cents)), within: [call(net.dollar.contract, "transfer", addr(account), addr(net.pool), i128(units(cents)))], rules: [rule, rule] };
}
/** Asked for more than there is, the pool gives all of it. It has grown a little by the time that happens, so for all of it that is what we ask. */
export function takeOut(account: string, amount: Cents | { all: bigint }, rule: number): Agreed {
  return { account, op: ask(account, TAKE_OUT, typeof amount === "number" ? units(amount) : amount.all + amount.all / 100n + units(1)), rules: [rule] };
}
/** What the network would not even take was never sent, and that is a plain no. */
async function plainly(agreed: Agreed, key: Key): Promise<Change> {
  const { challenge, set } = await changed(agreed, key);
  return { challenge, set: (answer) => set(answer).catch((e) => { if (e instanceof Refused) return false; throw e; }) };
}
/** Both ways it is their passkey that approves, once and for about a minute. */
export const lendFor = (account: string, cents: Cents, passkey: string, rule?: number) => { const key = passkeyFrom(passkey, rule); return plainly(putIn(account, cents, ruleFor(key)), key); };
export const takeFor = (account: string, amount: Cents | { all: bigint }, passkey: string, rule?: number) => { const key = passkeyFrom(passkey, rule); return plainly(takeOut(account, amount, ruleFor(key)), key); };
