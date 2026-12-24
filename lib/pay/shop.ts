/* Where euros come from, for one payment at a time. The test site has a small stock
   of its own to share out. With real money there is no stock: each payment is a trade
   on the open market, and all we need is the way there. */

import { xdr } from "@stellar/stellar-sdk";
import { MEMBERS, REAL } from "../mode.ts";
import { net, ROUTES } from "./network.ts";
import { REASON, Refused, quote } from "./stellar.ts";
import * as stock from "./treasury.ts";

/** What some dollars come to right now, and how to get there. */
export type Way = { euros: bigint; route?: xdr.ScVal };
export type Shop = {
  way(dollars: bigint): Promise<Way>;
  /** Holds euros back for one payment, and gives the way to let go of them. */
  hold(euros: bigint): Promise<() => void>;
  gone(euros: bigint): void;
  after(personId: string): void;
};

/** Reads what the market's own route finder says. It is only ever a suggestion: the contract counts what comes out. */
export function wayFrom(said: unknown): Way {
  const { success, swap_chain_xdr: chain, amount } = (said ?? {}) as Record<string, unknown>;
  if (success !== true || typeof chain !== "string" || !Number.isSafeInteger(amount) || (amount as number) <= 0) throw new Refused("no way to euros", [REASON.noPrice]);
  const route = xdr.ScVal.fromXdr(chain, "base64");
  if (route.type !== "scvVec" || !route.vec?.length || route.vec.length > 5) throw new Refused("a strange way to euros", [REASON.noPrice]);
  return { euros: BigInt(amount as number), route };
}

async function ask(dollars: bigint): Promise<Way> {
  const r = await fetch(ROUTES, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({ token_in_address: net.dollar.contract, token_out_address: net.euro.contract, amount: Number(dollars) }),
  });
  if (!r.ok) throw new Error(`the market answered ${r.status}`);
  return wayFrom(await r.json());
}

const nothing = { hold: async () => () => {}, gone() {}, after() {} };
const quoted = async (dollars: bigint): Promise<Way> => ({ euros: await quote(dollars) });
export const shop: Shop = REAL
  ? { way: ask, ...nothing }
  // members keep the euros they get, so in practice nothing comes back to the stock and nobody waits for it
  : MEMBERS ? { way: quoted, ...nothing }
  : { way: quoted, hold: stock.reserveEuros, gone: stock.leftDesk, after: (id) => void stock.returnEuros(id) };
