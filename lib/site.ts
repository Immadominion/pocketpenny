import { REAL } from "./mode.ts";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:5210";
export const SITE_NAME = "Pennywise";
export const SITE_TITLE = "Pennywise. Sending money? Just text Pennywise.";
export const SITE_DESCRIPTION =
  "Save one contact. Pay anyone from the chat you're already in.";

/** The home screen. */
export const APP_URL = "/app";

/** Where the network shows a payment. A text says our own address for it instead: `/receipt/` and the same end. */
export const EXPLORER_URL = `https://stellar.expert/explorer/${REAL ? "public" : "testnet"}/tx/`;

/** The chat with Pennywise, such as https://t.me/its_name. */
export const CHAT_URL = whole(process.env.NEXT_PUBLIC_CHAT_URL);
/** What the big button does. Until there is a chat it opens the app, so it is never dead. */
export const START = CHAT_URL ? { label: "Text Pennywise", href: CHAT_URL } : { label: "Open Pennywise", href: APP_URL };

/** Without its https a browser takes "t.me/somebody" for a page of ours, and the button is dead. */
export function whole(link = "") {
  const said = link.trim();
  return !said || /^([a-z]+:|\/)/i.test(said) ? said : `https://${said}`;
}

/** What $20 came to on 23 December 2026. The chats use today's rate instead. */
export const SAMPLE_EUROS = "€18.69";
