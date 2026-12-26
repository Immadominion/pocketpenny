/* Who is asking, so one person cannot keep trying the door. */

import { nameless } from "../pay/keys.ts";

/** One home has a whole block of long addresses, so they count as one. */
export function household(ip: string): string {
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (v4 || !ip.includes(":")) return v4 ?? ip;
  const [head, tail = ""] = ip.toLowerCase().split("%")[0].split("::");
  const left = head.split(":").filter(Boolean), right = tail.split(":").filter(Boolean);
  const all = ip.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/** The header a host puts the visitor's address in. Railway's is known. Anyone could make up any other, so a different host has to name its own. */
const HEADER = process.env.PENNYWISE_ADDRESS_HEADER?.trim() || (process.env.RAILWAY_ENVIRONMENT_ID ? "x-real-ip" : undefined);
let warned = false;

/** A name that stands for the address. The address itself is never kept. */
export function whoIsAsking(headers: Headers): string | undefined {
  // when there are several, the last is the one our own host wrote
  const said = HEADER && headers.get(HEADER)?.split(",").at(-1)?.trim();
  if (said) return nameless(household(said));
  if (!warned && process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https")) {
    warned = true;
    console.warn("pocketpenny: nobody says who is asking, so one person can use up everybody's tries. Set PENNYWISE_ADDRESS_HEADER to the header your host puts the visitor's address in.");
  }
}
