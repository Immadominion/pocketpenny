import { accounts, OPEN } from "../accounts/live.ts";
import { keep } from "../keep.ts";
import { APP_URL, SITE_URL } from "../site.ts";
import { createApi, SendblueSaid } from "./api.ts";
import { createBot } from "./bot.ts";
import { opens, SECRET_LENGTH } from "./door.ts";
import { sender } from "./sender.ts";

type On = { number: string; secret: string; bot: ReturnType<typeof createBot> };
const store = globalThis as typeof globalThis & { __imessage?: On };
/** Our own number, while we are on iMessage. */
export const imessageNumber = () => store.__imessage?.number;

const NAMES = ["SENDBLUE_API_KEY", "SENDBLUE_API_SECRET", "SENDBLUE_NUMBER", "SENDBLUE_WEBHOOK_SECRET"];

/** Puts us on iMessage when all four variables are there. */
export function startIMessage() {
  if (store.__imessage) return;
  const [key, secret, given, door] = NAMES.map((name) => process.env[name]?.trim());
  if (!key && !secret && !given && !door) return;
  const off = (why: string) => console.error(`pocketpenny on imessage: ${why}, so Pocketpenny is not on iMessage.`);
  if (!key || !secret || !given || !door) return off(`${NAMES.filter((name) => !process.env[name]?.trim()).join(" and ")} missing`);
  const number = sender(given);
  if (!number?.startsWith("+")) return off("SENDBLUE_NUMBER is not a number that starts with + and the country");
  if (door.length < SECRET_LENGTH) return off(`SENDBLUE_WEBHOOK_SECRET is shorter than ${SECRET_LENGTH} characters`);

  const online = SITE_URL.startsWith("https://");
  const bot = createBot(accounts(), createApi({ key, secret, from: number }), keep(), {
    ours: number, open: OPEN, ...(online ? { site: SITE_URL, app: SITE_URL + APP_URL } : {}),
  });
  store.__imessage = { number, secret: door, bot };
  console.log("pocketpenny on imessage: ready for texts");
  accounts().warmUp();
  // for a quarter of an hour, if Sendblue is away too
  const catchUp = (n = 0): Promise<void> => bot.catchUp().catch((e) => {
    console.error("pocketpenny on imessage:", e instanceof SendblueSaid ? e.message : "failed");
    if (n < 15) setTimeout(() => void catchUp(n + 1), 60_000).unref();
  });
  void catchUp();
}

/** Takes in a text. False when it did not come from Sendblue, or when we are not on iMessage. */
export function text(address: string, header: string | null, read: () => Promise<unknown>): Promise<boolean> | false {
  const on = store.__imessage;
  if (!on || !opens(on.secret, address, header)) return false;
  // `receive` has it on disk when it returns, and only then does Sendblue hear that we have it
  return read().then((body) => { void on.bot.receive(body).catch(() => console.error("pocketpenny on imessage: failed")); return true; });
}
