import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { REAL } from "./mode";
import { SITE_URL } from "./site";

/** A passkey only works at the address it was made at, so with real money there is one address.
    What is behind the # comes along: browsers keep it. */
export async function oneAddress(path: string) {
  if (!REAL) return;
  const h = await headers(), host = h.get("x-forwarded-host") ?? h.get("host");
  if (host !== new URL(SITE_URL).host) redirect(`${SITE_URL}${path}`);
}
