/* Which money moves. One copy of the site has one kind, from the day it is built,
   with its own file, its own secret and its own accounts:

   - practice: the test network, where money is free. For building and trying things out;
   - real: the real network, and real money.

   Nothing else differs between the two. */

export type Mode = "practice" | "real";
const modeOf = (said: string | undefined): Mode => {
  const mode = said?.trim() || "practice";
  if (mode !== "practice" && mode !== "real") throw new Error(`NEXT_PUBLIC_MONEY is "${mode}". It is practice or real.`);
  return mode;
};

export const MODE = modeOf(process.env.NEXT_PUBLIC_MONEY);
export const REAL = MODE === "real";
/** Whether a friend can be paid in euros. With real money that needs a contract of our own that costs about 18 XLM to put up, so it is off until this says "yes". */
export const EUROS = !REAL || process.env.NEXT_PUBLIC_EUROS?.trim() === "yes";
/** What the server is told when it starts has to be what the build was made for. */
export function sameAsBuilt(now: string | undefined) {
  const told = modeOf(now);
  if (told !== MODE) throw new Error(`this was built for ${MODE} money, and is told to run on ${told}. Build it again with NEXT_PUBLIC_MONEY=${told}.`);
}
