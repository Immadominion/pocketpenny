/* Turns a text into an intent, with no model and no network.
   It only reads. Who, how much and whether it is allowed are checked in
   brain.ts, so nothing written in a message can approve a payment. */

import type { Cents } from "../money.ts";

export type Intent =
  | { kind: "send"; who: string; cents: Cents; note?: string }
  | { kind: "need-amount"; who: string }
  | { kind: "yes" }
  | { kind: "no" }
  | { kind: "unknown" };

const AMOUNT = String.raw`[$€£]?\s?(\d[\d,]*(?:\.\d{1,2})?)(?![\d.,]*\d)\s*(?:dollars?|bucks|usd|\$)?`;
const VERB = String.raw`(?:please\s+)?(?:send|pay|give)`;
const NOTE = String.raw`(?:\s+(?:for|cos of|because of)\s+(.+))?`;

const WHO_FIRST = new RegExp(`^${VERB}\\s+([\\p{L}][\\p{L}'-]*)\\s+${AMOUNT}${NOTE}$`, "iu");
const AMOUNT_FIRST = new RegExp(`^${VERB}\\s+${AMOUNT}\\s+to\\s+([\\p{L}][\\p{L}'-]*)${NOTE}$`, "iu");
const WHO_ONLY = new RegExp(`^${VERB}\\s+([\\p{L}][\\p{L}'-]*)$`, "iu");

const YES = /^(?:yes|y|yeah|yep|yup|sure|ok|okay|send it|do it|go ahead|yes please)$/i;
const NO = /^(?:no|n|nope|nah|stop|cancel|not now|don'?t|wait)$/i;

const toCents = (s: string): Cents | null => {
  const [whole, frac = ""] = s.replaceAll(",", "").split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0") || 0);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
};

export function parse(raw: string): Intent {
  const text = raw.trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (YES.test(text)) return { kind: "yes" };
  if (NO.test(text)) return { kind: "no" };

  // Dollars only for now: "send maya €20" must not quietly become $20.
  if (/[€£]/.test(text)) return { kind: "unknown" };

  let m = WHO_FIRST.exec(text);
  let parts = m && { who: m[1], amount: m[2], note: m[3] };
  if (!parts) {
    m = AMOUNT_FIRST.exec(text);
    parts = m && { who: m[2], amount: m[1], note: m[3] };
  }
  if (parts) {
    const cents = toCents(parts.amount);
    if (!cents) return { kind: "unknown" };
    return { kind: "send", who: parts.who.toLowerCase(), cents, note: parts.note?.trim().slice(0, 80) };
  }

  m = WHO_ONLY.exec(text);
  if (m) return { kind: "need-amount", who: m[1].toLowerCase() };
  return { kind: "unknown" };
}
