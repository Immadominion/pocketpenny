/* The way from dollars to euros. With real money each payment is a trade on the open
   market, and its own route finder says how to get there. In practice there is a desk
   of our own that always has some. */

import { xdr } from "@stellar/stellar-sdk";
import { REAL } from "../mode.ts";
import { net, ROUTES } from "./network.ts";
import { REASON, Refused, quote } from "./stellar.ts";

/** What some dollars come to right now, and how to get there. */
export type Way = { euros: bigint; route?: xdr.ScVal };

/** Reads what the market's own route finder says. It is only ever a suggestion: the contract counts what comes out. */
export function wayFrom(said: unknown): Way {
  const { success, swap_chain_xdr: chain, amount } = (said ?? {}) as Record<string, unknown>;
  if (success !== true || typeof chain !== "string" || !Number.isSafeInteger(amount) || (amount as number) <= 0) throw new Refused("no way to euros", [REASON.noPrice]);
  const route = xdr.ScVal.fromXdr(chain, "base64");
  if (route.type !== "scvVec" || !route.vec?.length || route.vec.length > 5) throw new Refused("a strange way to euros", [REASON.noPrice]);
  return { euros: BigInt(amount as number), route };
}

async function askTheMarket(dollars: bigint): Promise<Way> {
  const r = await fetch(ROUTES, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({ token_in_address: net.dollar.contract, token_out_address: net.euro.contract, amount: Number(dollars) }),
  });
  if (!r.ok) throw new Error(`the market answered ${r.status}`);
  return wayFrom(await r.json());
}

export const wayToEuros = (dollars: bigint): Promise<Way> => (REAL ? askTheMarket(dollars) : quote(dollars).then((euros) => ({ euros })));
