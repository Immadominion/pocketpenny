"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "./demo";
import { canUseFace, makePasskey, signWithFace } from "./face";

export type Who = "leo" | "maya";
type Face = { make: string } | { credentialId: string; challenges: string[] };
type Answer = View & { face?: Face };

class Failed extends Error {
  status: number;
  constructor(status: number) { super(`${status}`); this.status = status; }
}
async function ask(body?: object): Promise<Answer> {
  const res = await fetch("/api/penny", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  if (!res.ok) throw new Failed(res.status);
  return res.json();
}

/** Long enough to see that Penny is typing, short enough not to wait for it. */
const TYPING = 480;

/** Both chats, live. The server holds the truth; this shows it and passes on what you do. */
export function usePenny() {
  const [view, setView] = useState<View | null>(null);
  /** a text on its way to Penny, shown before the answer comes back */
  const [ghost, setGhost] = useState<{ from: Who; text: string } | null>(null);
  const [face, setFace] = useState<"making" | "asking" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const next = await ask();
      if (!busy.current) setView(next);
      setProblem(null);
    } catch (e) { setProblem(e instanceof Failed && e.status === 429 ? "Too many people right now. Try again in a minute." : "No connection."); }
  }, []);

  useEffect(() => {
    void refresh();
    const back = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [refresh]);

  // while money is moving, or the page could not reach us, look again soon
  const watch = view?.moving || problem != null;
  useEffect(() => {
    if (!watch) return;
    const t = window.setInterval(refresh, problem ? 3_000 : 700);
    return () => clearInterval(t);
  }, [watch, problem, refresh]);

  const act = useCallback(async (body: object, shown?: { from: Who; text: string }): Promise<Answer | null> => {
    if (busy.current) return null;
    busy.current = true;
    if (shown) setGhost(shown);
    try {
      const [next] = await Promise.all([ask(body), new Promise((r) => setTimeout(r, shown ? TYPING : 0))]);
      setView(next);
      setProblem(null);
      return next;
    } catch (e) {
      const status = e instanceof Failed ? e.status : 0;
      setProblem(status === 429 ? "One at a time. Give it a moment." : status === 410 ? "That chat timed out, so here is a new one." : "No connection. That didn't send.");
      return null;
    } finally {
      busy.current = false;
      setGhost(null);
    }
  }, []);

  // the payment on the screen goes along, so a yes can only be for that one
  const seen = view?.waiting?.id;
  const send = useCallback((from: Who, text: string) => act({ do: "text", from, text, seen }, { from, text }), [act, seen]);
  const tap = useCallback((does: "yes" | "no", id: string) => act({ do: does, id }, { from: "leo", text: does === "yes" ? "Yes" : "Not now" }), [act]);
  const setLimit = useCallback((cents: number) => act({ do: "limit", cents }), [act]);
  const startOver = useCallback(() => act({ do: "start over" }), [act]);

  const useFace = useCallback(async (id: string) => {
    if (!canUseFace()) return setProblem("This browser has no Face ID or passkeys. Try a smaller amount.");
    setFace("asking");
    let learned = false;
    try {
      let answer = await act({ do: "face ask", id });
      if (answer?.face && "make" in answer.face) {
        const passkey = await makePasskey("Leo");
        setFace("making");
        if (!(await act({ do: "face learn", ...passkey }))) return;
        learned = true;
        setFace("asking");
        answer = await act({ do: "face ask", id });
      }
      if (!answer?.face || "make" in answer.face) return;
      const answers = await signWithFace(answer.face.credentialId, answer.face.challenges);
      await act({ do: "face send", id, answers });
    } catch {
      // some browsers want a fresh tap after the passkey is made
      setProblem(learned ? "Face ID is ready. Tap it once more to send." : "Face ID didn't finish. Nothing was sent.");
    }
    finally { setFace(null); }
  }, [act]);

  return { view, ghost, face, problem, send, tap, useFace, setLimit, startOver };
}
export type Penny = ReturnType<typeof usePenny>;
