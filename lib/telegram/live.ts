import { demo } from "../demo/live.ts";
import { createApi, TelegramSaid, type Api } from "./api.ts";
import { createBot, WANTED, type Update } from "./bot.ts";

const pause = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1_000));
const store = globalThis as typeof globalThis & { __pennyTelegram?: boolean };

/** Puts Penny on Telegram when there is a token. It asks for new texts, so it needs no public address. */
export function startTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || store.__pennyTelegram) return;
  if (!/^\d+:[\w-]{30,}$/.test(token)) return console.error("penny on telegram: TELEGRAM_BOT_TOKEN is not a bot token, so Penny is not on Telegram.");
  store.__pennyTelegram = true;
  const base = process.env.TELEGRAM_API_URL?.trim() || undefined;
  void listen(createApi(token, base), createApi(token, base, 1));
}

/** `ask` tries once, because this loop does its own waiting. */
async function listen(api: Api, ask: Api) {
  const bot = createBot(demo(), api);
  let ready = false, after: number | undefined, trouble = 0;
  for (;;) {
    try {
      if (!ready) {
        const me = await ask<{ username: string }>("getMe");
        await ask("setMyCommands", { commands: [{ command: "new", description: "Start over with $100" }, { command: "help", description: "How to pay someone" }] });
        console.log(`penny on telegram: https://t.me/${me.username}`);
        demo().warmUp();
        ready = true;
      }
      const updates = await ask<Update[]>("getUpdates", { offset: after, timeout: 50, allowed_updates: WANTED }, 65);
      trouble = 0;
      for (const u of updates) {
        // moved on first, so a text is never read twice
        after = u.update_id + 1;
        try { bot.receive(u); } catch (e) { console.error("penny on telegram:", e instanceof Error ? e.message : "failed"); }
      }
    } catch (e) {
      const code = e instanceof TelegramSaid ? e.code : 0;
      if (code === 401 || code === 404) return console.error("penny on telegram: Telegram does not know this token, so Penny is not on Telegram.");
      if (trouble++ === 0) console.error(code === 409 ? "penny on telegram: another server is using this token. Only one can." : `penny on telegram: ${e instanceof Error ? e.message : "no answer"}`);
      await pause(Math.min(2 ** trouble, 30));
    }
  }
}
