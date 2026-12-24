import { MEMBERS, REAL } from "./mode.ts";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:5210";
export const SITE_NAME = "Penny";
export const SITE_TITLE = "Penny. Sending money? Just text Penny.";
export const SITE_DESCRIPTION =
  "Save one contact. Pay anyone from the chat you're already in.";

/** The home screen. */
export const APP_URL = "/app";
/** Leo's and Maya's chats, side by side, on test money. Where people are real that is another site, or nothing. */
export const TRY_URL = MEMBERS ? whole(process.env.NEXT_PUBLIC_TRY_URL) || APP_URL : "/try";

/** Where the network shows a payment. A text says our own address for it instead: `/receipt/` and the same end. */
export const EXPLORER_URL = `https://stellar.expert/explorer/${REAL ? "public" : "testnet"}/tx/`;

/** Opens a chat with Penny once a bot exists. Until then it opens the two chats,
    so the button is never dead. */
export const TEXT_PENNY_URL = whole(process.env.NEXT_PUBLIC_TEXT_PENNY_URL) || TRY_URL;

/** Without its https a browser takes "t.me/penny" for a page of ours, and the button is dead. */
export function whole(link = "") {
  const said = link.trim();
  return !said || /^([a-z]+:|\/)/i.test(said) ? said : `https://${said}`;
}

/** What $20 came to on 23 December 2026. The chats use today's rate instead. */
export const SAMPLE_EUROS = "€18.69";
