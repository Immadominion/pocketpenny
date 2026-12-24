/* Every key the demo holds comes from one secret. It is made on first run and
   kept in a file git ignores, or given as PENNY_SEED where the site is hosted. */

import { createCipheriv, createDecipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign as nodeSign } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { HOME } from "../keep.ts";
import { assertion, rawSignature, sha256, type Signer } from "./signing.ts";

const FILE = join(HOME, ".penny-seed");

function readSeed(): Buffer {
  // building the site loads this file but signs nothing, so it gets a secret that is good for nothing
  if (process.env.NEXT_PHASE === "phase-production-build") return randomBytes(32);
  const given = process.env.PENNY_SEED?.trim();
  if (!given && !existsSync(FILE)) {
    // written whole, then moved into place, so nobody ever reads half a secret
    mkdirSync(HOME, { recursive: true });
    const draft = `${FILE}.${randomBytes(6).toString("hex")}`;
    writeFileSync(draft, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
    try { linkSync(draft, FILE); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
    finally { unlinkSync(draft); }
  }
  const hex = given || readFileSync(FILE, "utf8").trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${given ? "PENNY_SEED" : FILE} must be 64 hex characters`);
  return Buffer.from(hex, "hex");
}
let seed: Buffer | undefined;
const derive = (label: string) => createHmac("sha256", (seed ??= readSeed())).update(label).digest();

/** Stands for something we need to recognise again but not to know, like a visitor's address or a code. */
export const nameless = (what: string) => derive(`nameless ${what}`).toString("base64url").slice(0, 22);

/** For the little we have to know again and nobody else should read, like where to send an answer. */
export function sealed(what: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", derive("sealed"), iv);
  return Buffer.concat([iv, c.update(what, "utf8"), c.final(), c.getAuthTag()]).toString("base64url");
}
export function unsealed(box: string): string {
  const all = Buffer.from(box, "base64url"), d = createDecipheriv("aes-256-gcm", derive("sealed"), all.subarray(0, 12));
  d.setAuthTag(all.subarray(-16));
  return Buffer.concat([d.update(all.subarray(12, -16)), d.final()]).toString("utf8");
}

export const keypair = (label: string) => Keypair.fromRawEd25519Seed(derive(label));

/** Penny's own key: it can move up to the daily limit, and nothing else. */
export function pennySigner(verifier: string): Signer {
  const kp = keypair("penny");
  return { verifier, publicKey: kp.rawPublicKey(), sign: (d) => kp.sign(d) };
}

/**
 * The owner's key for a demo account, standing in for a phone. It only opens the
 * account and adds the visitor's real passkey when they first use Face ID.
 */
export function ownerSigner(verifier: string, label: string): Signer {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(derive(`owner ${label}`));
  const publicKey = ecdh.getPublicKey();
  const privateKey = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC", crv: "P-256", d: ecdh.getPrivateKey().toString("base64url").padStart(43, "A"),
      x: publicKey.subarray(1, 33).toString("base64url"), y: publicKey.subarray(33).toString("base64url"),
    },
  });
  return {
    verifier, publicKey,
    sign(digest) {
      const clientData = Buffer.from(JSON.stringify({
        type: "webauthn.get", challenge: Buffer.from(digest).toString("base64url"), origin: "penny-demo", crossOrigin: false,
      }));
      const authenticatorData = Buffer.concat([sha256(Buffer.from("penny-demo")), Buffer.from([0x05]), Buffer.alloc(4)]);
      const der = nodeSign("sha256", Buffer.concat([authenticatorData, sha256(clientData)]), privateKey);
      return assertion({ authenticatorData, clientData, signature: rawSignature(der) });
    },
  };
}
