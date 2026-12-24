/* Whether somebody is who they say, by their passkey. This is only for the door:
   a payment is checked by the network itself, against the same passkey.

   What is signed here is longer than what a payment is signed as, so an answer
   to one can never be used as the other. */

import { createPublicKey, randomBytes } from "node:crypto";
import type { FaceAnswer } from "../pay/send.ts";
import { sha256, signedWith, written } from "../pay/signing.ts";

const GOOD_FOR = 5 * 60_000, MOST = 5_000;
const from = (s: string) => Buffer.from(s, "base64url");

/** The questions that are out. Each can be answered once. */
export function createQuestions() {
  const out = new Map<string, number>();
  return {
    ask(now = Date.now()): string {
      for (const [q, until] of out) if (until <= now || out.size >= MOST) out.delete(q); else break;
      const q = Buffer.concat([Buffer.from("penny door "), randomBytes(32)]).toString("base64url");
      out.set(q, now + GOOD_FOR);
      return q;
    },
    /** True once for a question of ours that is not too old. */
    answered(q: string, now = Date.now()): boolean {
      const until = out.get(q);
      out.delete(q);
      return until != null && until > now;
    },
  };
}

/** Whether this is a key a passkey can have. It comes from a browser, so it could be anything. */
export function isKey(publicKey: string): boolean {
  try {
    const spki = from(publicKey);
    if (!spki.equals(written(spki.subarray(-65)))) return false;
    createPublicKey({ key: spki, format: "der", type: "spki" }); // throws when the point is not on the curve
    return true;
  } catch { return false; }
}

/** The question an answer says it is for. */
export function questionIn(answer: FaceAnswer): string {
  try { const q = JSON.parse(from(answer.clientDataJSON).toString("utf8"))?.challenge; return typeof q === "string" ? q : ""; } catch { return ""; }
}

/** Whether the owner of this passkey signed that question, here. */
export function signedBy(publicKey: string, question: string, origin: string, a: FaceAnswer): boolean {
  try {
    const spki = from(publicKey), key = spki.subarray(-65), clientData = from(a.clientDataJSON), authenticatorData = from(a.authenticatorData);
    if (!spki.equals(written(key)) || JSON.parse(clientData.toString("utf8")).origin !== origin) return false;
    // whose site it was
    if (!authenticatorData.subarray(0, 32).equals(sha256(Buffer.from(new URL(origin).hostname)))) return false;
    return signedWith(key, question, { authenticatorData, clientData, der: from(a.signature) });
  } catch { return false; }
}
