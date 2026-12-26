/* Back from another app, where they just signed in. If that opens an account, they are in.
   If they were in already, it goes on their account. Anybody else gets a ticket for it, and
   goes on to open one. */

import { NextResponse, type NextRequest } from "next/server";
import { heldBy, hold, LATELY, tooMany } from "@/lib/accounts/browser";
import { members } from "@/lib/accounts/live";
import { finish, keysOf, signedIn } from "@/lib/apps/signin";
import type { AppId } from "@/lib/handles";
import { APP_URL, SITE_URL } from "@/lib/site";
import { connectPenny } from "@/lib/x/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ app: string }> }) {
  const { app } = await params, keys = keysOf(app), m = members(), left = heldBy(req, "back"), from = left?.split(".")[3];
  /** Who is in here, asked again after every wait: they may have signed out everywhere meanwhile. */
  const who = () => m.byKey(heldBy(req)), shown = (s = who()) => !!s && m.unlocked(s, heldBy(req), LATELY);
  const on = () => (from === "you" ? `${APP_URL}/you` : from === "app" || who() ? APP_URL : "/claim");
  const go = (where: string) => NextResponse.redirect(`${SITE_URL}${where}`, { status: 303, headers: { "Cache-Control": "no-store" } });
  if (!keys) return go(on());
  if (tooMany(req)) return new NextResponse("busy", { status: 429 });
  const q = req.nextUrl.searchParams;
  const back = { code: q.get("code"), state: q.get("state") }, failed = (e: unknown) => { console.warn(`pocketpenny: signing in with ${(e as Error).message}`); return null; };
  const done = (where: string) => { const res = go(where); hold(req, res, "back", null); return res; };
  if (app === "x" && from === "penny") {
    const may = () => !!who()?.me.first && shown();
    const said = may() ? await signedIn("x", SITE_URL, keys, back, left).catch(failed) : null, no = said && may() ? connectPenny(said) : "penny";
    return done(`${APP_URL}/you${no ? `#not=${no}` : "#penny"}`);
  }
  const proved = await finish(app as AppId, SITE_URL, keys, back, left).catch(failed), s = who();
  // the page says that it did not work out. Nothing about them is in there
  if (!proved) return done(`${on()}#not=${app}`);
  if (s) {
    if (!shown(s)) return done(`${on()}#not=key`);
    m.names.redeem(s, m.names.ticket(proved), true);
    return done(on());
  }
  const known = m.names.logIn(proved), res = done(on());
  if (known) hold(req, res, "", m.letIn(known));
  hold(req, res, "in", known ? null : m.names.ticket(proved));
  return res;
}
