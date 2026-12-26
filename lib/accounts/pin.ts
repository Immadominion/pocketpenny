/* A PIN as it is written down. Six numbers are few enough to try them all, so what we keep is
   slow to make, different for everybody, and good for nothing without our secret. */

import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export type Pin = {
  salt: string; hash: string;
  /** when they picked it */
  at: number;
  /** How often it was typed wrong, by browser. Only the right one, typed there, takes that off again. So whoever has just a login gets a few guesses, once. */
  wrong?: Record<string, number>;
  /** it was wrong too often, and stays off until they pick another */
  off?: true;
};
/** Mixes our secret in, so a stolen file cannot be tried out anywhere else. */
export type Pepper = (what: string) => Uint8Array;

/** About a tenth of a second and 32 MB each time. Never change it: every PIN there is was made this way. */
const SLOW = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 2 ** 20 };
const slowly = (pepper: Pepper, salt: string, said: string) => new Promise<Buffer>((done, no) =>
  scrypt(pepper(`${salt} ${said}`), Buffer.from(salt, "base64url"), 32, SLOW, (e, key) => (e ? no(e) : done(key))));

export async function writtenPin(pepper: Pepper, said: string): Promise<Pick<Pin, "salt" | "hash">> {
  const salt = randomBytes(16).toString("base64url");
  return { salt, hash: (await slowly(pepper, salt, said)).toString("base64url") };
}
export const samePin = async (pepper: Pepper, pin: Pin, said: string) => timingSafeEqual(await slowly(pepper, pin.salt, said), Buffer.from(pin.hash, "base64url"));
export const wrongs = (pin: Pin) => Object.values(pin.wrong ?? {}).reduce((n, x) => n + x, 0);
