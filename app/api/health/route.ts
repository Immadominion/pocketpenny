import { NextResponse } from "next/server";
import { demo } from "@/lib/demo/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** For the host: the file is open and the chats are back. It says nothing about the test network, because a restart would not fix that. */
export function GET() {
  try { demo(); }
  catch (e) {
    console.error("penny:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
