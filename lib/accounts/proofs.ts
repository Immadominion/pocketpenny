/* Tickets. Whoever showed us that a username is theirs gets one, and shows it when they
   open an account or add that username to one. It is a long random word, and only
   what stands for it is written down.

   There are two kinds. One stays in the browser that signed in over there, so a new account
   can be made with it. The other is in a link from our bot. That can be passed on, so it says
   whose a username is and nobody ever logs in with it. */

import { randomBytes } from "node:crypto";
import type { Keep } from "../keep.ts";
import type { Proved } from "./accounts.ts";

type Ticket = { handle: Proved; until: number };
export const TICKET_FOR = 30 * 60_000;

export function createProofs(keep: Keep, nameless: (what: string) => string, KIND: "ticket" | "link ticket") {
  const id = (word: string) => nameless(`${KIND} ${word}`);
  return {
    make(handle: Proved, now = Date.now()): string {
      for (const [old, t] of keep.all<Ticket>(KIND)) if (t.until <= now) keep.drop(KIND, old);
      const word = randomBytes(32).toString("base64url");
      keep.put(KIND, id(word), { handle: { ...handle, at: now }, until: now + TICKET_FOR } satisfies Ticket);
      return word;
    },
    /** Whose it is, for as long as it is good. */
    look(word?: string, now = Date.now()): Proved | undefined {
      const t = word ? keep.get<Ticket>(KIND, id(word)) : undefined;
      return t && t.until > now ? t.handle : undefined;
    },
    /** It has done its work. */
    drop: (word: string) => keep.drop(KIND, id(word)),
  };
}
