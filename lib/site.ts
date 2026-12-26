import { REAL } from "./mode.ts";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:5210";
export const SITE_NAME = "Pocketpenny";
export const SITE_TITLE = "Pocketpenny. Got their @? Send them money.";
export const SITE_DESCRIPTION =
  "They sign in with that username, and it's theirs.";

/** The home screen. */
export const APP_URL = "/app";

/** Where the network shows a payment. A text says our own address for it instead: `/receipt/` and the same end. */
export const EXPLORER_URL = `https://stellar.expert/explorer/${REAL ? "public" : "testnet"}/tx/`;

/** The chat with Pocketpenny, such as https://t.me/its_name. */
export const CHAT_URL = whole(process.env.NEXT_PUBLIC_CHAT_URL);

/** Without its https a browser takes "t.me/somebody" for a page of ours, and the button is dead. */
export function whole(link = "") {
  const said = link.trim();
  return !said || /^([a-z]+:|\/)/i.test(said) ? said : `https://${said}`;
}
