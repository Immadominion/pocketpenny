/* Who is knocking. A push service wants every knock signed with a key that stays the same, and
   this one grows out of the secret we already have, so nobody has to set anything up. */

import { createECDH, createHash, createPrivateKey, sign } from "node:crypto";

/** A private key on P-256 has to be above nothing and below this. */
const ORDER = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
const HOUR = 3_600_000;
const b64 = (what: string | Uint8Array) => Buffer.from(what).toString("base64url");

/** What the key grows from: 256 bits, from two words that are good for 128 each. `derive` is `nameless`, or anything like it. */
export const pushSecret = (derive: (what: string) => string) => Buffer.from(derive("push key 1") + derive("push key 2"));

export function createVapid(secret: Buffer, subject: string) {
  let d = createHash("sha256").update(secret).digest();
  // next to never, and then the hash of it will do
  while (!(BigInt(`0x${d.toString("hex")}`) > BigInt(0) && BigInt(`0x${d.toString("hex")}`) < ORDER)) d = createHash("sha256").update(d).digest();
  const curve = createECDH("prime256v1");
  curve.setPrivateKey(d);
  const point = curve.getPublicKey();
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: b64(d), x: b64(point.subarray(1, 33)), y: b64(point.subarray(33)) } });
  const publicKey = b64(point);
  const made = new Map<string, { at: number; header: string }>();

  return {
    publicKey,
    /** The Authorization header for one push service. The same one serves it for an hour, because Apple minds a new one each time. */
    headerFor(endpoint: string, now = Date.now()): string {
      const aud = new URL(endpoint).origin, last = made.get(aud);
      if (last && now >= last.at && now - last.at < HOUR) return last.header;
      // under the twelve hours we may ask for, so a clock that runs ahead does no harm
      const body = `${b64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64(JSON.stringify({ aud, exp: Math.floor((now + 11 * HOUR) / 1000), sub: subject }))}`;
      const header = `vapid t=${body}.${b64(sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" }))}, k=${publicKey}`;
      made.set(aud, { at: now, header });
      return header;
    },
  };
}
export type Vapid = ReturnType<typeof createVapid>;
