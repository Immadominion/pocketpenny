import { keep } from "../keep.ts";
import { REAL } from "../mode.ts";
import { DAILY_LIMIT, addressFor, almostOpen, builtOn, carryIn, doorFor, holds, marketNow, mayGo, openDoor, openFor, openHouse, ownerOf, roomInTheHouse, saltFor, swapAt, worth } from "../pay/house.ts";
import { nameless, pepper, sealedBytes, unsealedBytes } from "../pay/keys.ts";
import { practiceDollars } from "../pay/practice.ts";
import { lendFor, poolNow, sharesOf, takeFor } from "../pay/savings.ts";
import { beginBy, beginning, begun, carryOn, challengeFor, keyFor, limitFor, limitOf, passkeyFrom, ruleOn, sendOnYes } from "../pay/send.ts";
import { news, push } from "../push/live.ts";
import { APP_URL, SITE_URL } from "../site.ts";
import { createAccounts, type Accounts } from "./accounts.ts";
import { letters, signIns } from "../apps/live.ts";
import { createMembers, type Members } from "./members.ts";
import { often } from "./often.ts";
import { createVoices, type Voices } from "./voice.ts";

/** One for the whole process: the chats and the payments on their way all live in it. The first call picks up what a restart left behind. */
const store = globalThis as typeof globalThis & { __accounts?: Accounts; __members?: Members; __voices?: Voices };
export const accounts = () => (store.__accounts ??= createAccounts({ sendOnYes, begun, carryOn, challengeFor, passkeyFrom, openFor, market: marketNow }, keep()));

/** How many people there may be while Pocketpenny is new. */
const MOST = Number(process.env.PENNYWISE_MOST_PEOPLE) || 25;
/** Whether anybody may come in. For practice, yes, unless this says "no". With real money it takes an invitation, or money that waits for them, until this says "yes". */
export const OPEN = REAL ? process.env.PENNYWISE_OPEN?.trim() === "yes" : process.env.PENNYWISE_OPEN?.trim() !== "no";
/** The most one person can be sent at once: what the rate is asked for, and what anyone should trust to something this new. */
const AT_ONCE = 20_000;
/** We pay a fee for each payment, a penny as much as a hundred dollars. This is far more than anybody sends to friends, and far less than it takes to empty the house. */
const A_DAY = 50;
export const members = () => (store.__members ??= createMembers(accounts(), {
  room: roomInTheHouse, soon: almostOpen, holds, saltFor, addressFor, ownerOf, openDoor, doorFor, carryIn, worth, swapAt, mayGo, nameless, pepper,
  beginning: (account, until, passkey) => beginning(account, DAILY_LIMIT, until, passkeyFrom(passkey)),
  limitOf: (account) => limitOf({ account }), limitFor: (account, cents, passkey, rule) => limitFor({ account }, cents, passkeyFrom(passkey, rule)),
  keyFor: (account, more, passkey, rule) => keyFor({ account }, passkeyFrom(more), passkeyFrom(passkey, rule)), ruleOn: (account, more, after) => ruleOn({ account }, passkeyFrom(more), after),
  pool: poolNow, sharesOf, lendFor, takeFor, ...(REAL ? {} : { practice: practiceDollars }),
}, keep(), { most: MOST, open: OPEN, apps: signIns, account: { most: AT_ONCE, aDay: A_DAY } }));
export { beginBy };
/** What people said their payments were for. */
export const voices = () => (store.__voices ??= createVoices(keep(), { seal: sealedBytes, open: unsealedBytes }, accounts().touch));

/** Opens up. Whoever runs this reads here how to get in first. */
export function start() {
  if (REAL && !SITE_URL.startsWith("https://")) console.warn("pocketpenny: NEXT_PUBLIC_SITE_URL has to be this site's https address, or nobody can make a passkey.");
  const m = members(), was = keep().get<{ at: string }>("mode", "contracts")?.at;
  if (was && was !== builtOn() && accounts().all().length)
    throw new Error(`people's accounts were opened with other contracts than this Pocketpenny has, so nobody could pay. lib/pay/network.${REAL ? "main" : "practice"}.json changed. Put back what was there before.`);
  keep().put("mode", "contracts", { at: builtOn() });
  // for whoever asked to be told. What it says stays here until their own browser comes for it
  accounts().whenNews((s, n) => { if (push().has(s.id)) { news().tell(s.id, n); void push().knock(s.id); } });
  // some of it is worth a letter, for whoever logs in with an address
  const tooManyLetters = often(3, 86_400_000);
  accounts().whenNews((s, n) => {
    const to = n.letter && s.me.logins?.find((l) => l.app === "email")?.name, send = to ? letters() : undefined;
    if (to && send && !tooManyLetters(s.id)) send(to, n.title, `${n.body ?? n.title}\n\n${SITE_URL}${n.to ?? APP_URL}`).catch((e) => console.warn(`pocketpenny: sending a letter: ${(e as Error).message}`));
  });
  void openHouse().then(() => {
    m.rounds();
    if (!accounts().all().length) console.log(`pocketpenny: the first account is opened at ${SITE_URL}${APP_URL}#from=${m.first()}`);
  });
}
