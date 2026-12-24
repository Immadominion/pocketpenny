import { keep } from "../keep.ts";
import { MEMBERS, REAL } from "../mode.ts";
import { APP_URL, SITE_URL } from "../site.ts";
import { addressFor, builtOn, carryIn, holds, marketNow, mayGo, openDoor, openFor, openHouse, ownerOf, roomInTheHouse, saltFor } from "../pay/house.ts";
import { nameless } from "../pay/keys.ts";
import { begun, carryOn, challengeFor, learnFace, passkeyFrom, sendOnYes } from "../pay/send.ts";
import { market, roomForOneMore, takeAccount, visitorFrom, warmUp } from "../pay/treasury.ts";
import { createDemo, type Demo } from "./demo.ts";
import { createMembers, type Members } from "./members.ts";

/** One for the whole process: the chats, the accounts and the euro queue all live in it. The first call picks up what a restart left behind. */
const store = globalThis as typeof globalThis & { __penny?: Demo; __pennyMembers?: Members };
const paying = { sendOnYes, begun, carryOn, challengeFor, passkeyFrom };

export const demo = () => (store.__penny ??= createDemo(MEMBERS
  ? {
      ...paying, openFor, market: marketNow, visitorFrom: (o) => o,
      warmUp: () => void marketNow(), roomForOneMore: () => false, takeAccount: () => { throw new Error("nobody gets an account without a passkey here"); }, learnFace: () => { throw new Error("they have one already"); },
    }
  : { ...paying, warmUp, market, roomForOneMore, takeAccount, visitorFrom, learnFace }, keep()));

/** How many people there may be while Penny is new. */
const MOST = Number(process.env.PENNY_MOST_PEOPLE) || 25;
/** The most one person can be sent at once: what the rate is asked for, and what anyone should trust to something this new. */
const AT_ONCE = 20_000;
/** We pay a fee for each payment. This is far more than anybody sends to friends, and far less than it takes to empty the house. */
const LEAST = 50, A_DAY = 30;
export const members = () => (store.__pennyMembers ??= createMembers(demo(), {
  room: roomInTheHouse, holds, saltFor, addressFor, ownerOf, openDoor, carryIn, mayGo, nameless,
}, keep(), { most: MOST, account: { most: AT_ONCE, least: LEAST, aDay: A_DAY } }));

/** Opens up for real people. Whoever runs this reads here how to get in first. */
export function startMembers() {
  if (!MEMBERS) return;
  if (REAL && !SITE_URL.startsWith("https://")) console.warn("penny: NEXT_PUBLIC_SITE_URL has to be this site's https address, or nobody can make a passkey.");
  const m = members(), was = keep().get<{ at: string }>("mode", "contracts")?.at;
  if (was && was !== builtOn() && demo().members().length)
    throw new Error("people's accounts were opened with other contracts than this Penny has, so nobody could pay. Either PENNY_SEED or the files in contracts/wasm changed. Put back what was there before.");
  keep().put("mode", "contracts", { at: builtOn() });
  void openHouse().then(() => {
    m.rounds();
    if (!demo().members().length) console.log(`penny: the first account is opened at ${SITE_URL}${APP_URL}#from=${m.first()}`);
  });
}
