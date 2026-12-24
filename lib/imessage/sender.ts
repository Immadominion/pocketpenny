/* Who a text is from. A phone number is somebody's private thing, so Penny works with
   a name that stands for it, made with her own secret: the same number always gives the
   same name, and the name does not give the number back.

   The number itself is needed for one thing, to write back. It is kept for that alone,
   locked with the same secret, and opened only to put it in the request that sends. */

import { sealed, nameless, unsealed } from "../pay/keys.ts";

/** A phone number, or the email address some people send iMessages from. Nothing for anything else, like a short code. */
export function sender(from: unknown): string | null {
  if (typeof from !== "string" || from.length > 254) return null;
  const text = from.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return text.toLowerCase();
  const number = text.replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(number) ? number : null;
}

export const nameFor = (who: string) => nameless(`imessage ${who}`);
export const lock = (who: string) => sealed(who);
export const unlock = (box: string) => unsealed(box);
