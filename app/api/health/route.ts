import { NextResponse } from "next/server";
import { accounts } from "@/lib/accounts/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** For the host: the file is open and the accounts are back. It says nothing about the payment network, because a restart would not fix that. */
export function GET() {
  try { accounts(); }
  catch (e) {
    console.error("pocketpenny:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
