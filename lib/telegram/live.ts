import { accounts, members, OPEN } from "../accounts/live.ts";
import { keep } from "../keep.ts";
import { APP_URL, SITE_NAME, SITE_URL } from "../site.ts";
import { createApi, TelegramSaid, type Api } from "./api.ts";
import { calledNow, createBot, WANTED, type Update } from "./bot.ts";

const pause = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1_000));
const store = globalThis as typeof globalThis & { __telegram?: { started: boolean; name?: string } };
/** The bot's name, once Telegram has said who it is. */
export const telegramName = () => store.__telegram?.name;

/** Puts us on Telegram when there is a token. It asks for new texts, so it needs no public address. */
export function startTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || store.__telegram) return;
  if (!/^\d+:[\w-]{30,}$/.test(token)) return console.error("pocketpenny on telegram: TELEGRAM_BOT_TOKEN is not a bot token, so Pocketpenny is not on Telegram.");
  store.__telegram = { started: true };
  // the number before the colon is the bot's public id
  void listen(createApi(token), createApi(token, 1), token.split(":")[0]);
}

/** `ask` tries once, because this loop does its own waiting. */
async function listen(api: Api, ask: Api, id: string) {
  const NEXT = "telegram", UNREAD = `telegram ${id} unread`;
  const { names } = members();
  const bot = createBot(accounts(), api, keep(), { me: telegramName, kind: `telegram ${id} chat`, app: SITE_URL.startsWith("https://") ? SITE_URL + APP_URL : undefined, names, site: SITE_URL, open: OPEN });
  const read = (u: Update) => bot.receive(u).catch((e) => console.error("pocketpenny on telegram:", e instanceof Error ? e.message : "failed"));
  let ready = false, after = keep().get<number>(NEXT, id), trouble = 0;

  for (;;) {
    try {
      if (!ready) {
        const me = await ask<{ username: string; first_name: string; can_join_groups?: boolean; can_read_all_group_messages?: boolean }>("getMe");
        await ask("setMyCommands", { commands: [
          { command: "help", description: "How to pay someone" },
          { command: "group", description: "Pay people in a group" }, { command: "unlink", description: "Leave the app's account" },
        ] });
        await ask("setMyCommands", { commands: [{ command: "tip", description: "Tip whoever you reply to" }, { command: "pay", description: "Pay someone here" }], scope: { type: "all_group_chats" } });
        // whatever it was called when it was made. Telegram only allows this now and then, so only when it differs
        if (me.first_name !== SITE_NAME) await ask("setMyName", { name: SITE_NAME }).catch((e) => console.warn(`pocketpenny on telegram: it is still called ${me.first_name}: ${(e as Error).message}`));
        if (me.can_join_groups === false) console.warn("pocketpenny on telegram: this bot may not join groups. @BotFather can change that with /setjoingroups.");
        if (me.can_read_all_group_messages) console.warn("pocketpenny on telegram: this bot is sent everything people say in its groups. @BotFather can stop that with /setprivacy.");
        console.log(`pocketpenny on telegram: https://t.me/${me.username}`);
        store.__telegram!.name = me.username;
        // from here on people can show their Telegram username, and be asked for by it
        names.asks("telegram", async (uid) => (await calledNow(ask, Number(uid)))?.username);
        accounts().warmUp();
        ready = true;
        // texts Telegram had handed over when the last server stopped. Reading one twice can only make us ask again.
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
      if (code === 401 || code === 404) return console.error("pocketpenny on telegram: Telegram does not know this token, so Pocketpenny is not on Telegram.");
      if (trouble++ === 0) console.error(code === 409 ? "pocketpenny on telegram: another server is using this token. Only one can." : `pocketpenny on telegram: ${e instanceof Error ? e.message : "no answer"}`);
      await pause(Math.min(2 ** trouble, 30));
    }
  }
}
