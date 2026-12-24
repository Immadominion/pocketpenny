/* Which money this Penny moves. One copy of the site has one kind, from the day it
   is built, with its own file, its own secret and its own accounts:

   - test: made-up friends and free money, for anyone to try;
   - practice: real people, but still on the test network, to try the real thing out;
   - real: real people and real money.                                              */

export type Mode = "test" | "practice" | "real";
const said = process.env.NEXT_PUBLIC_PENNY_MONEY?.trim() || "test";
if (said !== "test" && said !== "practice" && said !== "real")
  throw new Error(`NEXT_PUBLIC_PENNY_MONEY is "${said}". It is test, practice or real.`);

export const MODE: Mode = said;
/** What the server is told when it starts has to be what the build was made for. */
export function sameAsBuilt(now: string | undefined) {
  const told = now?.trim() || "test";
  if (told !== MODE) throw new Error(`this was built for ${MODE} money, and is told to run on ${told}. Build it again with NEXT_PUBLIC_PENNY_MONEY=${told}.`);
}
export const REAL = MODE === "real";
/** Everybody here is somebody: they open an account with their own passkey, and pay people they know. */
export const MEMBERS = MODE !== "test";
