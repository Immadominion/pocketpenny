import { NextResponse, type NextRequest } from "next/server";
import { smallBody } from "@/lib/body";
import { HEADER } from "@/lib/imessage/door";
import { text } from "@/lib/imessage/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** a text can be 18,996 signs long */
const MAX_BODY = 200_000;
const say = (status: number) => NextResponse.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });

/** Sendblue tells us about a text here. Never answers 410: that would make them forget this address. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  try {
    const taken = await text(address, req.headers.get(HEADER), async () => {
      const raw = await smallBody(req, MAX_BODY);
      try { return JSON.parse(raw ?? ""); } catch { return null; }
    });
    // the same answer whatever was wrong, and when there is no iMessage here at all
    return say(taken ? 200 : 404);
  } catch {
    // not even what went wrong: it could quote the text. They try again after this.
    console.error("pocketpenny on imessage: could not write a text down");
    return say(503);
  }
}
