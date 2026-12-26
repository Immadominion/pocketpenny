/* Back from another app. Whoever is signed in here gets that username on their account.
   Anybody else gets a ticket for it, and goes on to open one. */

import { NextResponse, type NextRequest } from "next/server";
import { heldBy, hold, tooMany } from "@/lib/accounts/browser";
import { members } from "@/lib/accounts/live";
import { finish, keysOf, signedIn } from "@/lib/apps/signin";
import type { AppId } from "@/lib/handles";
import { APP_URL, SITE_URL } from "@/lib/site";
import { connectPenny } from "@/lib/x/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ app: string }> }) {
  const { app } = await params, keys = keysOf(app), m = members(), s = m.byKey(heldBy(req)), left = heldBy(req, "back"), on = !s ? "/claim" : left?.endsWith(".you") ? `${APP_URL}/you` : APP_URL;
  const go = (where: string) => NextResponse.redirect(`${SITE_URL}${where}`, { status: 303, headers: { "Cache-Control": "no-store" } });
  if (!keys) return go(on);
  if (tooMany(req)) return new NextResponse("busy", { status: 429 });
  const q = req.nextUrl.searchParams;
  const back = { code: q.get("code"), state: q.get("state") }, failed = (e: unknown) => { console.warn(`pocketpenny: signing in with ${(e as Error).message}`); return null; };
  if (app === "x" && left?.endsWith(".penny")) {
    const said = s?.me.first ? await signedIn("x", SITE_URL, keys, back, left).catch(failed) : null, no = said ? connectPenny(said) : "penny";
    const res = go(`${APP_URL}/you${no ? `#not=${no}` : "#penny"}`);
    hold(req, res, "back", null);
    return res;
  }
  const proved = await finish(app as AppId, SITE_URL, keys, back, left).catch(failed);
  // the page says that it did not work out. Nothing about them is in there
  const res = go(proved ? on : `${on}#not=${app}`);
  hold(req, res, "back", null);
  if (!proved) return res;
  const ticket = m.names.ticket(proved);
  if (s) m.names.redeem(s, ticket, true); else hold(req, res, "in", ticket);
  return res;
}
