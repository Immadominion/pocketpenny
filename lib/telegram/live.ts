import { demo } from "../demo/live.ts";
import { keep } from "../keep.ts";
import { MEMBERS } from "../mode.ts";
import { APP_URL, SITE_URL } from "../site.ts";
import { createApi, TelegramSaid, type Api } from "./api.ts";
import { createBot, WANTED, type Update } from "./bot.ts";

const pause = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1_000));
const store = globalThis as typeof globalThis & { __pennyTelegram?: { started: boolean; name?: string } };
/** The bot's name, once Telegram has said who it is. */
export const telegramName = () => store.__pennyTelegram?.name;

/** Puts Penny on Telegram when there is a token. It asks for new texts, so it needs no public address. */
export function startTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || store.__pennyTelegram) return;
  if (!/^\d+:[\w-]{30,}$/.test(token)) return console.error("penny on telegram: TELEGRAM_BOT_TOKEN is not a bot token, so Penny is not on Telegram.");
  store.__pennyTelegram = { started: true };
  const base = process.env.TELEGRAM_API_URL?.trim() || undefined;
  // the number before the colon is the bot's public id
  void listen(createApi(token, base), createApi(token, base, 1), token.split(":")[0]);
}

/** `ask` tries once, because this loop does its own waiting. */
async function listen(api: Api, ask: Api, id: string) {
  const NEXT = "telegram", UNREAD = `telegram ${id} unread`;
  const bot = createBot(demo(), api, keep(), { me: telegramName, kind: `telegram ${id} chat`, app: SITE_URL.startsWith("https://") ? SITE_URL + APP_URL : undefined });
  const read = (u: Update) => bot.receive(u).catch((e) => console.error("penny on telegram:", e instanceof Error ? e.message : "failed"));
  let ready = false, after = keep().get<number>(NEXT, id), trouble = 0;

  for (;;) {
    try {
      if (!ready) {
        const me = await ask<{ username: string; can_join_groups?: boolean; can_read_all_group_messages?: boolean }>("getMe");
        await ask("setMyCommands", { commands: [
          ...(MEMBERS ? [] : [{ command: "new", description: "Start over with $100" }]), { command: "help", description: "How to pay someone" },
          { command: "group", description: "Pay people in a group" }, { command: "unlink", description: "Leave the app's account" },
        ] });
        await ask("setMyCommands", { commands: [{ command: "pay", description: "Pay someone here" }], scope: { type: "all_group_chats" } });
        if (me.can_join_groups === false) console.warn("penny on telegram: this bot may not join groups. @BotFather can change that with /setjoingroups.");
        if (me.can_read_all_group_messages) console.warn("penny on telegram: this bot is sent everything people say in its groups. @BotFather can stop that with /setprivacy.");
        console.log(`penny on telegram: https://t.me/${me.username}`);
        store.__pennyTelegram!.name = me.username;
        demo().warmUp();
        ready = true;
        // texts Telegram had handed over when the last server stopped. Reading one twice can only make Penny ask again.
        for (const [n, u] of keep().all<Update>(UNREAD).sort(([a], [b]) => Number(a) - Number(b))) {
          keep().drop(UNREAD, n);
          void read(u);
        }
      }
      const updates = await ask<Update[]>("getUpdates", { offset: after, timeout: 50, allowed_updates: WANTED }, 65);
      trouble = 0;
      for (const u of updates) {
        // written down first, then moved on, so a text is neither lost nor answered twice
        keep().put(UNREAD, `${u.update_id}`, u);
        keep().put(NEXT, id, after = u.update_id + 1);
        void read(u).then(() => keep().drop(UNREAD, `${u.update_id}`));
      }
    } catch (e) {
      const code = e instanceof TelegramSaid ? e.code : 0;
      if (code === 401 || code === 404) return console.error("penny on telegram: Telegram does not know this token, so Penny is not on Telegram.");
      if (trouble++ === 0) console.error(code === 409 ? "penny on telegram: another server is using this token. Only one can." : `penny on telegram: ${e instanceof Error ? e.message : "no answer"}`);
      await pause(Math.min(2 ** trouble, 30));
    }
  }
}
