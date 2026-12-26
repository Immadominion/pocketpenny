/* Every key we hold comes from one secret. It is made on first run and kept in a
   file git ignores, or given as PENNYWISE_SEED where the site is hosted.

   The word a key grows from is part of the key. Change "bank" and the house has
   another address, and whatever was sent to the old one stays there. */

import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { HOME } from "../keep.ts";
import type { Signer } from "./signing.ts";

const FILE = join(HOME, ".pennywise-seed");

function readSeed(): Buffer {
  // building the site loads this file but signs nothing, so it gets a secret that is good for nothing
  if (process.env.NEXT_PHASE === "phase-production-build") return randomBytes(32);
  const given = process.env.PENNYWISE_SEED?.trim();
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
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${given ? "PENNYWISE_SEED" : FILE} must be 64 hex characters`);
  return Buffer.from(hex, "hex");
}
let seed: Buffer | undefined;
const derive = (label: string) => createHmac("sha256", (seed ??= readSeed())).update(label).digest();

/** Stands for something we need to recognise again but not to know, like a visitor's address or a code. */
export const nameless = (what: string) => derive(`nameless ${what}`).toString("base64url").slice(0, 22);

/** Goes into every PIN before it is written down, so our file alone is not enough to try them all. */
export const pepper = (what: string): Uint8Array => createHmac("sha256", derive("pin")).update(what).digest();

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

/** The same for a sound. It only opens for what it was sealed for. */
export function sealedBytes(what: Uint8Array, about: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", derive("sealed voice"), iv).setAAD(Buffer.from(about));
  return Buffer.concat([iv, c.update(what), c.final(), c.getAuthTag()]).toString("base64url");
}
export function unsealedBytes(box: string, about: string): Uint8Array<ArrayBuffer> {
  const all = Buffer.from(box, "base64url"), d = createDecipheriv("aes-256-gcm", derive("sealed voice"), all.subarray(0, 12)).setAAD(Buffer.from(about));
  d.setAuthTag(all.subarray(-16));
  return new Uint8Array(Buffer.concat([d.update(all.subarray(12, -16)), d.final()]));
}

export const keypair = (label: string) => Keypair.fromRawEd25519Seed(derive(label));

/** Our own key: it can move up to the daily limit, and nothing else. */
export function helperSigner(verifier: string): Signer {
  const kp = keypair("helper");
  return { verifier, publicKey: kp.rawPublicKey(), sign: (d) => kp.sign(d) };
}
