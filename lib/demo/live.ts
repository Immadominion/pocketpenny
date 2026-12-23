import { keep } from "../keep.ts";
import { begun, carryOn, challengeFor, learnFace, passkeyFrom, sendOnYes } from "../pay/send.ts";
import { market, roomForOneMore, takeAccount, visitorFrom, warmUp } from "../pay/treasury.ts";
import { createDemo, type Demo } from "./demo.ts";

/** One for the whole process: the chats, the accounts and the euro queue all live in it. The first call picks up what a restart left behind. */
const store = globalThis as typeof globalThis & { __penny?: Demo };
export const demo = () => (store.__penny ??= createDemo({
  warmUp, market, roomForOneMore, takeAccount, visitorFrom, sendOnYes, begun, carryOn, challengeFor, learnFace, passkeyFrom,
}, keep()));
