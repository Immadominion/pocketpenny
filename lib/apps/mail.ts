/* Showing that an address is yours, with six numbers we send to it. What we asked is only in
   memory: after a restart they ask again. Nothing here says whether anybody has an account. */

import { randomBytes, randomInt } from "node:crypto";
import type { Handle } from "../handles.ts";
import { No } from "../accounts/no.ts";
import { often } from "../accounts/often.ts";

export const CODE_FOR = 10 * 60_000, TRIES = 5;
const HOUR = 3_600_000;
type Asked = { to: Handle; code: string; until: number; tries: number };

/** `send` puts the code in the mail. */
export function createMail(send: (to: string, code: string) => Promise<void>) {
  const all = new Map<string, Asked>(), toOne = often(3, HOUR), fromOne = often(10, HOUR), inAll = often(300, 24 * HOUR);
  return {
    /** Answers with a word for this browser, because the numbers only count where they were asked for. */
    async ask(to: Handle, asker: string, now = Date.now()): Promise<string> {
      if (fromOne(asker, now)) throw new No("That's a lot of mail. Try again in an hour.");
      if (toOne(to.name, now)) throw new No("I sent you three already. Look in your mail, or try again in an hour.");
      if (inAll("", now)) throw new No("I can't send mail right now. Try again later.");
      for (const [w, a] of all) if (a.until <= now) all.delete(w);
      const word = randomBytes(24).toString("base64url"), code = `${randomInt(1_000_000)}`.padStart(6, "0");
      all.set(word, { to, code, until: now + CODE_FOR, tries: 0 });
      try { await send(to.name, code); }
      catch (e) {
        all.delete(word);
        console.warn(`pocketpenny: sending mail: ${(e as Error).message}`);
        throw new No("I can't send mail right now. Try again in a minute.");
      }
      return word;
    },
    /** Whose address it is, once. */
    answer(word: string | undefined, said: string, now = Date.now()): Handle {
      const a = word ? all.get(word) : undefined;
      if (!a || a.until <= now) throw new No("That code is too old. Ask for a new one.");
      if (said.replace(/\D/g, "") !== a.code) {
        if (++a.tries >= TRIES) { all.delete(word!); throw new No("That's not it, and that was the last try. Ask for a new one."); }
        throw new No("That's not it. Look again.");
      }
      all.delete(word!);
      return a.to;
    },
  };
}
export type Mail = ReturnType<typeof createMail>;

/** One letter to one address. */
export type Send = (to: string, subject: string, text: string) => Promise<void>;
/** Through Resend. An error only ever says the number, never the address. */
export const byResend = (key: string, from: string, go: typeof fetch = fetch): Send => async (to, subject, text) => {
  const res = await go("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000), redirect: "error",
    body: JSON.stringify({ from, to: [to], subject, text }),
  }).catch(() => { throw new Error("no answer"); });
  if (!res.ok) throw new Error(`status ${res.status}`);
};
export const codeBy = (send: Send) => (to: string, code: string) =>
  send(to, `${code} is your Pocketpenny code`, `${code}\n\nType it where you asked for it. It works for ten minutes.\n\nIf that wasn't you, leave it. Nothing happens without it.`);
