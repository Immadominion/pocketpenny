import { NextResponse, type NextRequest } from "next/server";
import { whoIsAsking } from "@/lib/demo/address";
import { IDLE, isBusy } from "@/lib/demo/demo";
import type { Side } from "@/lib/demo/link";
import { demo } from "@/lib/demo/live";
import { telegramName } from "@/lib/telegram/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE = "penny";
const MAX_BODY = 12_000;
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Stops reading as soon as it is too long, whatever the sender said about its size. */
async function smallBody(req: NextRequest): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let next = await reader?.read(); next && !next.done; next = await reader!.read()) {
    size += next.value.length;
    if (size > MAX_BODY) { await reader!.cancel(); return null; }
    parts.push(next.value);
  }
  return Buffer.concat(parts).toString("utf8");
}

function answer(req: NextRequest, session: ReturnType<ReturnType<typeof demo>["open"]>, extra: object = {}) {
  const res = NextResponse.json({ ...demo().view(session), telegram: telegramName(), ...extra }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(COOKIE, session.id, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: IDLE / 1_000,
    // anything but a plain http visit, which only happens on your own machine or network
    secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https"),
  });
  return res;
}

export async function GET(req: NextRequest) {
  const d = demo();
  d.warmUp();
  try { return answer(req, d.find(req.cookies.get(COOKIE)?.value) ?? d.open(whoIsAsking(req.headers))); }
  catch (e) { return isBusy(e) ? no(429, "busy") : no(500, "failed"); }
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);

/** Only our own page may speak for a visitor. A page somewhere else cannot set either of these host headers. */
function fromHere(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host !== "" && (host === req.headers.get("host") || host === req.headers.get("x-forwarded-host"));
}

export async function POST(req: NextRequest) {
  if (!fromHere(req)) return no(403, "not from here");
  const raw = await smallBody(req);
  if (raw == null) return no(413, "too long");
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return no(400, "not understood"); }
  if (!body || typeof body !== "object") return no(400, "not understood");

  const d = demo();
  const mine = d.find(req.cookies.get(COOKIE)?.value);
  try {
    if (body.do === "start over") return mine && d.moving(mine) ? no(409, "still moving") : answer(req, d.open(whoIsAsking(req.headers), mine));
    if (!mine) return no(410, "gone");
    const id = str(body.id, 40);
    const side = (who: unknown): Side => (who === "maya" ? "maya" : "leo");

    if (body.do === "text") {
      const words = str(body.text, 300);
      if (!words?.trim()) return no(400, "empty");
      await d.text(mine, side(body.from), words.trim(), (draftId) => draftId === body.seen, { key: str(body.key, 40) });
      return answer(req, mine);
    }
    if ((body.do === "yes" || body.do === "no") && id) {
      d.button(mine, body.do, id);
      return answer(req, mine);
    }
    if (body.do === "limit" && Number.isSafeInteger(body.cents)) {
      d.limit(mine, body.cents as number);
      return answer(req, mine);
    }
    if (body.do === "link") return telegramName() ? answer(req, mine, { code: d.linkCode(mine, side(body.side)) }) : no(404, "not on Telegram");
    if (body.do === "unlink") {
      d.unlink(mine, side(body.side));
      return answer(req, mine);
    }
    if (body.do === "face ask" && id) return answer(req, mine, { face: await d.faceAsk(mine, id) });
    if (body.do === "face learn") {
      const credentialId = str(body.credentialId, 1_400), publicKey = str(body.publicKey, 400);
      if (!credentialId || !publicKey) return no(400, "not understood");
      await d.faceLearn(mine, credentialId, publicKey);
      return answer(req, mine);
    }
    if (body.do === "face send" && id && Array.isArray(body.answers)) {
      const answers = body.answers.slice(0, 6).map((a: Record<string, unknown>) => ({
        authenticatorData: str(a?.authenticatorData, 2_000) ?? "",
        clientDataJSON: str(a?.clientDataJSON, 2_000) ?? "",
        signature: str(a?.signature, 200) ?? "",
      }));
      d.faceSend(mine, id, answers);
      return answer(req, mine);
    }
    return no(400, "not understood");
  } catch (e) {
    if (isBusy(e)) return no(429, "busy");
    console.error("penny:", e);
    return no(503, "failed");
  }
}
