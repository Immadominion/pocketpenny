export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:5210";
export const SITE_NAME = "Penny";
export const SITE_TITLE = "Penny. Sending money? Just text Penny.";
export const SITE_DESCRIPTION =
  "Save one contact. Pay anyone from the chat you're already in.";

/** The home screen. */
export const APP_URL = "/app";
/** Leo's and Maya's chats, side by side. */
export const TRY_URL = "/try";

/** Opens a chat with Penny once a bot exists. Until then it opens the two chats,
    so the button is never dead. */
export const TEXT_PENNY_URL = process.env.NEXT_PUBLIC_TEXT_PENNY_URL || TRY_URL;

/** What $20 came to on 23 December 2026. The chats use today's rate instead. */
export const SAMPLE_EUROS = "€18.69";
