/* What a browser that is logged in has to show before it may do something.

   Whatever is on neither list takes their key, so something new is shut until somebody opens it. */

import type { Accounts, Member } from "./accounts.ts";
import { LATELY } from "./browser.ts";
import type { Members } from "./members.ts";

/** What a login is enough for. Nothing here leaves, and nothing new gets in. */
const JUST_LOOKING = new Set(["come in", "sign in", "question", "unlock", "lost", "not lost", "sign out", "pin", "add", "want", "my link", "meet", "no", "saw why", "saw posts"]);
/** What a yes is for. The PIN is enough for these, and nothing else is on it: nothing that pays somebody by itself, and nothing that shuts somebody out.
    Savings only ever go from one pocket of theirs to the other, and to earn they take the passkey itself. */
const A_YES = new Set(["text", "yes", "pay", "say", "call back", "stop repeating", "ask", "ask off", "accept", "call", "practice money", "swap", "save", "earn", "unsave", "goal", "no goal", "round up", "save every", "save share"]);
/** What lets something else in: another login, another chat, a new PIN. For those the key was shown this short a time ago. A code in the mail takes a moment longer. */
const NOW = 10 * 60_000, LETS_IN: Record<string, number> = { prove: NOW, link: NOW, "take on": NOW, "penny on": NOW, "new pin": NOW, code: LATELY };

/** `takes`: what is missing. "key": showing their passkey, "type": their PIN, "pick": a PIN, because there is none that works. Nothing: go on.
    `forPin`: the key is for picking one. `goes`: money leaves on this one. */
export type Gate = { takes?: "key" | "type" | "pick"; forPin?: boolean; goes: boolean };
export function gate(a: Accounts, m: Members, s: Member, word: string, body: { [more: string]: unknown }): Gate {
  const what = typeof body.do === "string" ? body.do : "", shown = (lately?: number) => m.unlocked(s, word, lately);
  const goes = (what === "yes" && a.waitsForYes(s)) || (what === "text" && typeof body.text === "string" && a.saysYes(s, body.text.slice(0, 300).trim()));
  // signing out everywhere also stops who hears it when something is wrong, so a login alone cannot
  const everywhere = body.everywhere === true, aYes = !everywhere && A_YES.has(what);
  if (!everywhere && JUST_LOOKING.has(what)) return { goes };
  // words cannot make a payment repeat, but one that does may be waiting for its yes
  const goesOn = (what !== "save every" && !!body.every) || !!s.account.draft?.legs.some((l) => l.every);
  if ((!aYes || goesOn) && !shown(everywhere ? NOW : Object.hasOwn(LETS_IN, what) ? LETS_IN[what] : undefined)) return { takes: "key", forPin: what === "new pin", goes };
  // to get a payment ready, this browser was shown their key or their PIN once. To let it go, their PIN a moment ago
  if (!aYes || (goes ? m.mayPay(s, word) : m.trusted(s, word))) return { goes };
  return m.pinOf(s) === "on" ? { takes: "type", goes } : shown(NOW) ? { takes: "pick", goes } : { takes: "key", forPin: true, goes };
}
