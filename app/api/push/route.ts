/* Which browsers want to be told, and what a knock was about. */

import { NextResponse, type NextRequest } from "next/server";
import { fromHere, heldBy } from "@/lib/accounts/browser";
import { members } from "@/lib/accounts/live";
import { isNo } from "@/lib/accounts/members";
import { smallBody } from "@/lib/body";
import { news, push, vapid } from "@/lib/push/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const yes = (what: object) => NextResponse.json(what, { headers: HEADERS });

export function GET(req: NextRequest) {
  const asked = req.nextUrl.searchParams;
  if (asked.has("key")) return yes({ key: vapid().publicKey });
  if (!asked.has("news")) return no(404, "nothing here");
  // asking empties it. Another site's page cannot send this header without asking first, and we never say yes.
  if (req.headers.get("x-pennywise") !== "news") return no(403, "not from here");
  const s = members().byKey(heldBy(req));
  if (!s) return no(410, "gone");
  return yes({ news: news().take(s.id) });
}

export async function POST(req: NextRequest) {
  if (!fromHere(req)) return no(403, "not from here");
  const s = members().byKey(heldBy(req));
  if (!s) return no(410, "gone");
  const text = await smallBody(req, 2_000), may = members().unlocked(s, heldBy(req));
  if (text === null) return no(413, "too long");
  let said: { do?: unknown; endpoint?: unknown } | null;
  try { said = JSON.parse(text); }
  catch { return no(400, "not understood"); }
  if (said?.do !== "on" && said?.do !== "off") return no(400, "not understood");
  // there is only so much room, and a new one takes the place of an old one. So a login alone cannot push out whoever has to hear of it
  if (said.do === "on" && !may) return no(403, "key");
  try {
    if (said.do === "on") push().add(s.id, { endpoint: said.endpoint });
    else if (typeof said.endpoint === "string") push().drop(s.id, said.endpoint);
  } catch (e) {
    if (isNo(e)) return no(422, e.message);
    console.error("pocketpenny:", e);
    return no(503, "failed");
  }
  return yes({ ok: true });
}
