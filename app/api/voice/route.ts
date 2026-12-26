/* What somebody said a payment was for. Only they can put it there, and only they can hear it. */

import { NextResponse, type NextRequest } from "next/server";
import { fromHere, heldBy } from "@/lib/accounts/browser";
import { members, voices } from "@/lib/accounts/live";
import { isNo } from "@/lib/accounts/members";
import { MOST_SOUND, soundOf } from "@/lib/accounts/voice";
import { smallBytes } from "@/lib/body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const lineOf = (req: NextRequest) => { const n = req.nextUrl.searchParams.get("line") ?? ""; return /^\d{1,12}$/.test(n) ? Number(n) : 0; };

export async function POST(req: NextRequest) {
  if (!fromHere(req)) return no(403, "not from here");
  const s = members().byKey(heldBy(req)), type = soundOf(req.headers.get("content-type"));
  if (!s) return no(410, "gone");
  if (!members().unlocked(s, heldBy(req))) return no(403, "key");
  if (!type) return no(415, "not a sound");
  const sound = await smallBytes(req, MOST_SOUND);
  if (!sound) return no(413, "too long");
  if (!sound.length) return no(400, "empty");
  try { voices().put(s, lineOf(req), type, sound); }
  catch (e) {
    if (isNo(e)) return no(422, e.message);
    console.error("pocketpenny:", e);
    return no(503, "failed");
  }
  return NextResponse.json({ ok: true }, { headers: HEADERS });
}

export function GET(req: NextRequest) {
  const s = members().byKey(heldBy(req)), kept = s && voices().get(s, lineOf(req));
  if (!kept) return no(404, "nothing here");
  return new NextResponse(kept.sound, { headers: {
    ...HEADERS, "Content-Type": kept.type, "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
