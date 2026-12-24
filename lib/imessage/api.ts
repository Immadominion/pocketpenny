/* Talking to Sendblue, who carry Penny's iMessages. A phone number is in most of what
   is sent and in much of what comes back, so an error here only ever holds a status and
   one of their own fixed words, never anything they wrote out. */

import { randomUUID } from "node:crypto";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class SendblueSaid extends Error {
  code: number;
  /** it will be no the next time too. "hushed": until they text "start", because they texted something like "stop". */
  final: boolean | "hushed";
  constructor(code: number, what: string, final: boolean | "hushed" = false) { super(what); this.code = code; this.final = final; }
}

/** Where a text of ours has got to. "going" may still turn into any of the others. "hushed" was not sent, because they asked for that. */
export type Fate = "sent" | "lost" | "hushed" | "going";
type Answer = Record<string, unknown>;
export type Api = {
  /** Answers with the text's handle, if it got one, once Sendblue has taken it. That it was taken does not mean that it arrives. */
  send(to: string, text: string): Promise<string | undefined>;
  typing(to: string): Promise<unknown>;
  /** null: this account may not ask. */
  fate(handle: string): Promise<Fate | null>;
  /** The iMessages that came in since then, as the webhook would have told them. null: this account may not ask. */
  since(ms: number): Promise<unknown[] | null>;
};

const SENT = ["SENT", "DELIVERED", "READ", "RECEIVED", "SUCCESS"], LOST = ["ERROR", "DECLINED"];
/** Codes that say wait, or that something broke on their side. */
const SOON = new Set([429, 4001, 5000, 5003, 5509]);
const wrong = (a: Answer) => LOST.includes(`${a.status}`) || (a.error_code != null && a.error_code !== "" && Number(a.error_code) !== 0);
const hushed = (a: Answer) => a.error_key === "OPTED_OUT" || a.opted_out === true;
/** One of their fixed words, like OPTED_OUT. Anything else could hold a number. */
const word = (a: Answer) => (typeof a.error_key === "string" && /^[A-Z_]{3,60}$/.test(a.error_key) ? ` ${a.error_key}` : Number.isInteger(a.error_code) ? ` ${a.error_code}` : "");

/** Tries again when the line is bad or Sendblue asks for a break. Any other no is final. */
export function createApi({ key, secret, from, base = "https://api.sendblue.com", tries = 4 }: { key: string; secret: string; from: string; base?: string; tries?: number }): Api {
  async function ask(what: string, path: string, most: number, body?: object): Promise<Answer> {
    // the same text asked for again after no answer: with one name for both, they can tell
    let name = randomUUID();
    for (let n = 1; ; n++) {
      let no = new SendblueSaid(0, `${what}: no answer`);
      try {
        const res = await fetch(base + path, {
          ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
          headers: { "sb-api-key-id": key, "sb-api-secret-key": secret, ...(body ? { "Content-Type": "application/json", "Idempotency-Key": name } : {}) },
          signal: AbortSignal.timeout(15_000), redirect: "error",
        });
        const said = await res.json().then((a) => (a && typeof a === "object" ? a as Answer : {}), () => ({} as Answer));
        // a text can be turned down in an answer that is otherwise fine
        if (res.ok && !(body && (wrong(said) || hushed(said)))) return said;
        const soon = res.status >= 500 || [401, 408, 429].includes(res.status) || SOON.has(Number(said.error_code));
        no = new SendblueSaid(res.status, `${what}: ${res.status}${word(said)}`, hushed(said) ? "hushed" : !soon);
        if (no.final || res.status === 401) throw no;
        name = randomUUID();
      } catch (e) { if (e === no) throw no; }
      if (n >= most) throw no;
      await pause(Math.min(2 ** (n - 1), 15) * 1_000);
    }
  }
  /** Asking may not be part of the plan. That is not a reason to stop. Once there was an answer, it is part of the plan, and a no is just a no. */
  const askable = () => {
    let may = false;
    return <T>(answer: Promise<T>): Promise<T | null> => answer.then((a) => { may = true; return a; }, (e) => {
      if (!may && e instanceof SendblueSaid && [402, 403, 404].includes(e.code)) return null;
      throw e;
    });
  };
  const status = askable(), list = askable();

  return {
    async send(to, text) {
      const { message_handle: handle } = await ask("send", "/api/send-message", tries, { number: to, from_number: from, content: text });
      // it was taken, so without a handle it is still not sent again
      return typeof handle === "string" && handle ? handle : undefined;
    },
    typing: (to) => ask("typing", "/api/send-typing-indicator", 1, { number: to, from_number: from }),
    fate: (handle) => status(ask("status", `/api/status?handle=${encodeURIComponent(handle)}`, 2).then((a) => (wrong(a) ? (hushed(a) ? "hushed" : "lost") : SENT.includes(`${a.status}`) ? "sent" : "going"))),
    since: (ms) => list(ask("messages", `/api/v2/messages?${new URLSearchParams({ is_outbound: "false", service: "iMessage", created_at_gte: new Date(ms).toISOString(), limit: "100" })}`, 2)
      .then((a) => (Array.isArray(a.data) ? a.data : []))),
  };
}
