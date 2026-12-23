import { NextResponse, type NextRequest } from "next/server";
import { Busy } from "@/lib/demo/demo";
import { demo } from "@/lib/demo/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE = "penny";
const MAX_BODY = 12_000;
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

function answer(session: ReturnType<ReturnType<typeof demo>["open"]>, extra: object = {}) {
  const res = NextResponse.json({ ...demo().view(session), ...extra }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(COOKIE, session.id, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 7_200,
    secure: (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://"),
  });
  return res;
}

export async function GET(req: NextRequest) {
  const d = demo();
  d.warmUp();
  try { return answer(d.find(req.cookies.get(COOKIE)?.value) ?? d.open()); }
  catch (e) { return e instanceof Busy ? no(429, "busy") : no(500, "failed"); }
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);

export async function POST(req: NextRequest) {
  // only our own page may speak for a visitor
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== req.headers.get("host")) return no(403, "not from here");
  const raw = await req.text();
  if (raw.length > MAX_BODY) return no(413, "too long");
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return no(400, "not understood"); }
  if (!body || typeof body !== "object") return no(400, "not understood");

  const d = demo();
  const mine = d.find(req.cookies.get(COOKIE)?.value);
  try {
    if (body.do === "start over") return mine?.moving ? no(409, "still moving") : answer(d.open());
    if (!mine) return no(410, "gone");
    const id = str(body.id, 40);

    if (body.do === "text") {
      const words = str(body.text, 300);
      if (!words?.trim()) return no(400, "empty");
      await d.text(mine, body.from === "maya" ? "maya" : "leo", words.trim());
      return answer(mine);
    }
    if ((body.do === "yes" || body.do === "no") && id) {
      d.button(mine, body.do, id);
      return answer(mine);
    }
    if (body.do === "limit" && Number.isSafeInteger(body.cents)) {
      d.limit(mine, body.cents as number);
      return answer(mine);
    }
    if (body.do === "face ask" && id) return answer(mine, { face: await d.faceAsk(mine, id) });
    if (body.do === "face learn") {
      const credentialId = str(body.credentialId, 1_400), publicKey = str(body.publicKey, 400);
      if (!credentialId || !publicKey) return no(400, "not understood");
      await d.faceLearn(mine, credentialId, publicKey);
      return answer(mine);
    }
    if (body.do === "face send" && id && Array.isArray(body.answers)) {
      const answers = body.answers.slice(0, 6).map((a: Record<string, unknown>) => ({
        authenticatorData: str(a?.authenticatorData, 2_000) ?? "",
        clientDataJSON: str(a?.clientDataJSON, 2_000) ?? "",
        signature: str(a?.signature, 200) ?? "",
      }));
      d.faceSend(mine, id, answers);
      return answer(mine);
    }
    return no(400, "not understood");
  } catch (e) {
    if (e instanceof Busy) return no(429, "busy");
    console.error("penny:", e);
    return no(503, "failed");
  }
}
