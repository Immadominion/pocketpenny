/* Talking to Telegram's servers. The token is part of every address, so nothing
   here ever prints an address or passes on an error that might hold one. */

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class TelegramSaid extends Error {
  code: number;
  /** the group is called this now */
  movedTo?: number;
  constructor(code: number, what: string, movedTo?: number) { super(what); this.code = code; this.movedTo = movedTo; }
}

export type Api = <T = unknown>(method: string, params?: object, seconds?: number) => Promise<T>;

/** Tries again when the line is bad or Telegram asks for a break. Any other no is final. */
export function createApi(token: string, base = "https://api.telegram.org", tries = 5): Api {
  return async <T>(method: string, params: object = {}, seconds = 15): Promise<T> => {
    for (let n = 1; ; n++) {
      let wait = Math.min(2 ** (n - 1), 15);
      let no = new TelegramSaid(0, `${method}: no answer`);
      try {
        const res = await fetch(`${base}/bot${token}/${method}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params), signal: AbortSignal.timeout(seconds * 1_000),
        });
        const said = await res.json() as { ok: boolean; result: T; description?: string; parameters?: { retry_after?: number; migrate_to_chat_id?: number } };
        if (said.ok) return said.result;
        no = new TelegramSaid(res.status, `${method}: ${res.status} ${said.description ?? ""}`, said.parameters?.migrate_to_chat_id);
        if (res.status === 429) wait = Math.min(said.parameters?.retry_after ?? wait, 60);
        else if (res.status < 500) throw no;
      } catch (e) {
        if (e === no) throw no;
      }
      if (n >= tries) throw no;
      await pause(wait * 1_000);
    }
  };
}
