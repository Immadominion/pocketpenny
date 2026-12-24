/* One account in two places. The app shows a code, and whoever texts it to Penny
   from Telegram, or from iMessage, gets that chat joined to the account.

   A code works once, for ten minutes, and a new one replaces the old. There are
   about 400 billion of them, and a chat gets five wrong tries an
   hour, so guessing one that happens to be alive does not work.

   Anybody can send somebody else a link with a code in it. So a code only makes
   Penny ask, and the chat moves when its owner says the account is theirs. */

import { randomInt } from "node:crypto";
import type { Keep } from "../keep.ts";

export type Side = "leo" | "maya";
type Made = { chat: string; side: Side; until: number };

const KIND = "code";
export const GOOD_FOR = 10 * 60_000;
// without 0, O, 1, I and L, which look alike
const SIGNS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const mixed = (half: string) => /\d/.test(half) && /[A-Z]/.test(half);

function half(): string {
  const h = Array.from({ length: 4 }, () => SIGNS[randomInt(SIGNS.length)]).join("");
  return mixed(h) ? h : half();
}

/** The code, when a text is nothing else. Both halves mix letters and numbers, so "send maya" is never one. */
export function codeIn(text: string): string | null {
  const m = /^([2-9A-HJKMNP-Z]{4})[- ]?([2-9A-HJKMNP-Z]{4})$/.exec(text.trim().toUpperCase());
  return m && mixed(m[1]) && mixed(m[2]) ? `${m[1]}-${m[2]}` : null;
}

export function createCodes(keep: Keep) {
  return {
    make(chat: string, side: Side, now = Date.now()) {
      for (const [code, m] of keep.all<Made>(KIND)) if (m.until <= now || (m.chat === chat && m.side === side)) keep.drop(KIND, code);
      const code = `${half()}-${half()}`, until = now + GOOD_FOR;
      keep.put(KIND, code, { chat, side, until } satisfies Made);
      return { code, until };
    },
    /** None of this chat's codes work from now on. */
    drop(chat: string) {
      for (const [code, m] of keep.all<Made>(KIND)) if (m.chat === chat) keep.drop(KIND, code);
    },
    /** Whether it would work, without using it. */
    look(code: string, now = Date.now()): Made | null {
      const made = keep.get<Made>(KIND, code);
      return made && made.until > now ? made : null;
    },
    /** Gone the moment it is used, whatever comes of it. */
    use(code: string, now = Date.now()): Made | null {
      const made = keep.get<Made>(KIND, code);
      if (!made) return null;
      keep.drop(KIND, code);
      return made.until > now ? made : null;
    },
  };
}
