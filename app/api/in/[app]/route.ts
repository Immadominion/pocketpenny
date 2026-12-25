/* Off to another app's own sign-in page, to show that a username there is theirs. */

import { NextResponse, type NextRequest } from "next/server";
import { hold, tooMany } from "@/lib/accounts/browser";
import { begin, keysOf } from "@/lib/apps/signin";
import type { AppId } from "@/lib/handles";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ app: string }> }) {
  const { app } = await params, keys = keysOf(app), headers = { "Cache-Control": "no-store" };
  // a page somewhere else has no reason to send anybody off from here
  if (!keys || req.headers.get("sec-fetch-site") === "cross-site") return new NextResponse("gone", { status: 404, headers });
  if (tooMany(req)) return new NextResponse("busy", { status: 429, headers });
  const { url, hold: left } = begin(app as AppId, SITE_URL, keys), res = NextResponse.redirect(url, { status: 303, headers });
  // where the page they left from was, so that is where they come back to
  hold(req, res, "back", req.nextUrl.searchParams.has("you") ? `${left}.you` : left);
  return res;
}
