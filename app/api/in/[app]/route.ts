/* Off to another app's own sign-in page, to log in, or to show that a username there is theirs. */

import { NextResponse, type NextRequest } from "next/server";
import { heldBy, hold, LATELY, tooMany } from "@/lib/accounts/browser";
import { members } from "@/lib/accounts/live";
import { begin, keysOf } from "@/lib/apps/signin";
import type { AppId } from "@/lib/handles";
import { SITE_URL } from "@/lib/site";
import { PENNY_ASKS } from "@/lib/x/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ app: string }> }) {
  const { app } = await params, keys = keysOf(app), headers = { "Cache-Control": "no-store" };
  // a page somewhere else has no reason to send anybody off from here
  if (!keys || req.headers.get("sec-fetch-site") === "cross-site") return new NextResponse("gone", { status: 404, headers });
  if (tooMany(req)) return new NextResponse("busy", { status: 429, headers });
  // Penny's own account there. Only whoever opened Pocketpenny can give her one
  const penny = app === "x" && req.nextUrl.searchParams.has("penny");
  const s = members().byKey(heldBy(req)), asked = req.nextUrl.searchParams;
  if (penny && !(s?.me.first && members().unlocked(s, heldBy(req), LATELY))) return new NextResponse("gone", { status: 404, headers });
  const { url, hold: left } = begin(app as AppId, SITE_URL, keys, penny ? PENNY_ASKS : undefined), res = NextResponse.redirect(url, { status: 303, headers });
  // where the page they left from was, so that is where they come back to
  hold(req, res, "back", penny ? `${left}.penny` : asked.has("you") ? `${left}.you` : asked.has("app") ? `${left}.app` : left);
  return res;
}
