import type { AppId } from "../handles.ts";
import { REAL } from "../mode.ts";
import { SITE_URL } from "../site.ts";
import { byResend, codeBy, createMail, type Mail, type Send } from "./mail.ts";
import { DOORS, keysOf } from "./signin.ts";

/** One for the whole process: it holds the codes that are out. */
const store = globalThis as typeof globalThis & { __mail?: Mail };
/** On your own machine, with practice money, there is no mail to set up: whoever runs it reads the code here. */
const AT_HOME = !REAL && ["localhost", "127.0.0.1"].includes(new URL(SITE_URL).hostname);
const printed = async (_: string, code: string) => console.log(`pocketpenny: no mail is set up, so here is the code: ${code}`);
/** Any letter, once there is something to send it with. */
export function letters(): Send | undefined {
  const key = process.env.RESEND_API_KEY?.trim(), from = process.env.MAIL_FROM?.trim();
  return key && from ? byResend(key, from) : undefined;
}
/** Codes by mail. */
export function mail(): Mail | undefined {
  const send = letters();
  return send ? (store.__mail ??= createMail(codeBy(send))) : AT_HOME ? (store.__mail ??= createMail(printed)) : undefined;
}
/** Where somebody can log in. Each is on once its two keys are there. */
export const signIns = (): AppId[] => [...(Object.keys(DOORS) as AppId[]).filter((app) => keysOf(app)), ...(mail() ? ["email" as const] : [])];
/** Where money sent to a username can be claimed today, for the front page. */
export const worksIn = (): AppId[] => [...new Set([...(process.env.TELEGRAM_BOT_TOKEN?.trim() ? ["telegram" as const] : []), ...signIns()])];
