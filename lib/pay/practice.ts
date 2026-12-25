/* Money to practise with. The test network gives anybody its own coin for nothing, and
   that buys test dollars there. Every time from an account nobody uses again, so
   nothing of ours is spent. */

import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import { REAL } from "../mode.ts";
import { net } from "./network.ts";
import { addr, i128 } from "./signing.ts";
import { DOLLAR, friendbot, housekeep, units } from "./stellar.ts";

/** Nearly everything the giver starts with. What it costs depends on the test market that day. */
const MOST = "9000";

export async function practiceDollars(account: string, cents: Cents) {
  if (REAL) throw new Error("nothing is free on the real network");
  const giver = Keypair.random();
  await friendbot(giver.publicKey());
  await housekeep(giver, [
    Operation.changeTrust({ asset: DOLLAR }),
    Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: MOST, destination: giver.publicKey(), destAsset: DOLLAR, destAmount: (cents / 100).toFixed(2) }),
  ]);
  await housekeep(giver, [Operation.invokeContractFunction({
    contract: net.dollar.contract, function: "transfer", args: [addr(giver.publicKey()), addr(account), i128(units(cents))],
  })]);
}
