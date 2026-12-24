import { keep } from "../keep.ts";
import { REAL } from "../mode.ts";
import { addressFor, builtOn, carryIn, doorFor, holds, marketNow, mayGo, openDoor, openFor, openHouse, ownerOf, roomInTheHouse, saltFor } from "../pay/house.ts";
import { nameless } from "../pay/keys.ts";
import { begun, carryOn, challengeFor, limitFor, limitOf, passkeyFrom, sendOnYes } from "../pay/send.ts";
import { APP_URL, SITE_URL } from "../site.ts";
import { createAccounts, type Accounts } from "./accounts.ts";
import { createMembers, type Members } from "./members.ts";

/** One for the whole process: the chats and the payments on their way all live in it. The first call picks up what a restart left behind. */
const store = globalThis as typeof globalThis & { __accounts?: Accounts; __members?: Members };
export const accounts = () => (store.__accounts ??= createAccounts({ sendOnYes, begun, carryOn, challengeFor, passkeyFrom, openFor, market: marketNow }, keep()));

/** How many people there may be while Pennywise is new. */
const MOST = Number(process.env.PENNYWISE_MOST_PEOPLE) || 25;
/** The most one person can be sent at once: what the rate is asked for, and what anyone should trust to something this new. */
const AT_ONCE = 20_000;
/** We pay a fee for each payment. This is far more than anybody sends to friends, and far less than it takes to empty the house. */
const LEAST = 50, A_DAY = 30;
export const members = () => (store.__members ??= createMembers(accounts(), {
  room: roomInTheHouse, holds, saltFor, addressFor, ownerOf, openDoor, doorFor, carryIn, mayGo, nameless,
  limitOf: (account) => limitOf({ account }), limitFor: (account, cents, passkey) => limitFor({ account }, cents, passkeyFrom(passkey)),
}, keep(), { most: MOST, account: { most: AT_ONCE, least: LEAST, aDay: A_DAY } }));

/** Opens up. Whoever runs this reads here how to get in first. */
export function start() {
  if (REAL && !SITE_URL.startsWith("https://")) console.warn("pennywise: NEXT_PUBLIC_SITE_URL has to be this site's https address, or nobody can make a passkey.");
  const m = members(), was = keep().get<{ at: string }>("mode", "contracts")?.at;
  if (was && was !== builtOn() && accounts().all().length)
    throw new Error("people's accounts were opened with other contracts than this Pennywise has, so nobody could pay. Either PENNYWISE_SEED or the files in contracts/wasm changed. Put back what was there before.");
  keep().put("mode", "contracts", { at: builtOn() });
  void openHouse().then(() => {
    m.rounds();
    if (!accounts().all().length) console.log(`pennywise: the first account is opened at ${SITE_URL}${APP_URL}#from=${m.first()}`);
  });
}
