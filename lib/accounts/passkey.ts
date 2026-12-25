/* Whether somebody is who they say, by their passkey. This is only for the door:
   a payment is checked by the network itself, against the same passkey.

   What is signed here is longer than what a payment is signed as, so an answer
   to one can never be used as the other. The one thing a new passkey signs first is not
   from here: that is an approval for the network, and says what it is for. */

import { createPublicKey, randomBytes, timingSafeEqual } from "node:crypto";
import type { FaceAnswer } from "../pay/send.ts";
import { sha256, signedWith, written } from "../pay/signing.ts";

const GOOD_FOR = 5 * 60_000;
const from = (s: string) => Buffer.from(s, "base64url");

const DOOR = Buffer.from("pennywise door ");
/** Questions we know again by our own mark on them. None is written down when it is asked, so however many
    somebody asks for, nobody else's is pushed out. Each can be answered once. `mark` is made with our secret. */
export function createQuestions(mark: (what: string) => string, born = Date.now()) {
  const used = new Map<string, number>();
  return {
    ask(now = Date.now()): string {
      const at = Buffer.alloc(8);
      at.writeBigInt64BE(BigInt(now));
      const body = Buffer.concat([DOOR, at, randomBytes(16)]);
      return Buffer.concat([body, Buffer.from(mark(body.toString("hex")))]).toString("base64url");
    },
    /** True once for a question of ours that is not too old. One from before a restart is, because we no longer know whether it was used. */
    answered(q: string, now = Date.now()): boolean {
      const all = from(q), body = all.subarray(0, DOOR.length + 24), theirs = all.subarray(body.length), ours = Buffer.from(mark(body.toString("hex")));
      if (all.toString("base64url") !== q || theirs.length !== ours.length || !timingSafeEqual(theirs, ours)) return false;
      const until = Number(body.readBigInt64BE(DOOR.length)) + GOOD_FOR;
      if (until - GOOD_FOR < born || until <= now || used.has(q)) return false;
      for (const [old, over] of used) if (over <= now) used.delete(old);
      used.set(q, until);
      return true;
    },
    /** A number we told somebody and did not write down. It comes back with what they did with it. */
    slip(about: string, n: number, now = Date.now()): string {
      const body = `${n}.${now}`;
      return `${body}.${mark(`slip ${about} ${body}`)}`;
    },
    /** The number, once, when it is ours, about that, and not too old. */
    slipped(slip: string, about: string, now = Date.now()): number | undefined {
      const [n, at] = slip.split(".").map(Number), until = at + GOOD_FOR, ours = Buffer.from(`${n}.${at}.${mark(`slip ${about} ${n}.${at}`)}`), theirs = Buffer.from(slip);
      if (theirs.length !== ours.length || !timingSafeEqual(theirs, ours) || at < born || until <= now || used.has(slip)) return;
      used.set(slip, until);
      return n;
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
