import { challengeFor, learnFace, passkeyFrom, sendOnYes } from "../pay/send.ts";
import { market, roomForOneMore, takeAccount, warmUp } from "../pay/treasury.ts";
import { createDemo, type Demo } from "./demo.ts";

/** One for the whole process: the sessions, the accounts and the euro queue all live in it. */
const store = globalThis as typeof globalThis & { __penny?: Demo };
export const demo = () => (store.__penny ??= createDemo({ warmUp, market, roomForOneMore, takeAccount, sendOnYes, challengeFor, learnFace, passkeyFrom }));
