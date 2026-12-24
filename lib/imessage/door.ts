/* The way in for texts. Sendblue carries Penny's iMessages and calls an address of
   ours for each one. The address ends in a long part nobody can guess, and every call
   carries our secret in a header. Both have to be right, or nothing is even read.

   The part in the address is made from the secret, so there is one thing to keep, and
   a log that holds addresses does not hold the secret. */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Sendblue sends the secret itself in here. It is not a signature. */
export const HEADER = "sb-signing-secret";
/** shorter than this could be guessed */
export const SECRET_LENGTH = 24;

const part = (secret: string) => createHmac("sha256", secret).update("penny imessage address").digest("base64url");
/** Where Sendblue has to call. */
export const pathFor = (secret: string) => `/api/imessage/${part(secret)}`;

/** Takes as long for a near miss as for a wild guess, whatever the length. */
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export function opens(secret: string, address: string, header: string | null): boolean {
  const right = [same(address, part(secret)), same(header ?? "", secret)];
  return secret.length >= SECRET_LENGTH && right.every(Boolean);
}
