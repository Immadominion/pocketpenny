import { NextResponse, type NextRequest } from "next/server";
import { isBusy } from "@/lib/demo/demo";
import { demo } from "@/lib/demo/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE = "penny";
const MAX_BODY = 12_000;
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Who is asking, when a host in front of us says so. Its word is the last one in the list. */
let warned = false;
function from(req: NextRequest) {
  const said = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  if (process.env.PENNY_BEHIND_PROXY === "1") return said;
  if (said && !warned && process.env.NEXT_PUBLIC_SITE_URL) {
    warned = true;
    console.warn("penny: set PENNY_BEHIND_PROXY=1 if a host sits in front of this server, or one address can use up the hour's accounts");
  }
}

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
  const res = NextResponse.json({ ...demo().view(session), ...extra }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(COOKIE, session.id, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 7_200,
    // anything but a plain http visit, which only happens on your own machine or network
    secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https"),
  });
  return res;
}

export async function GET(req: NextRequest) {
  const d = demo();
  d.warmUp();
  try { return answer(req, d.find(req.cookies.get(COOKIE)?.value) ?? d.open(from(req))); }
  catch (e) { return isBusy(e) ? no(429, "busy") : no(500, "failed"); }
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);

export async function POST(req: NextRequest) {
  // only our own page may speak for a visitor
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== req.headers.get("host")) return no(403, "not from here");
  const raw = await smallBody(req);
  if (raw == null) return no(413, "too long");
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return no(400, "not understood"); }
  if (!body || typeof body !== "object") return no(400, "not understood");

  const d = demo();
  const mine = d.find(req.cookies.get(COOKIE)?.value);
  try {
    if (body.do === "start over") return mine?.moving ? no(409, "still moving") : answer(req, d.open(from(req), mine));
    if (!mine) return no(410, "gone");
    const id = str(body.id, 40);

    if (body.do === "text") {
      const words = str(body.text, 300);
      if (!words?.trim()) return no(400, "empty");
      await d.text(mine, body.from === "maya" ? "maya" : "leo", words.trim(), (draftId) => draftId === body.seen);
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
