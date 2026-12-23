export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:5210";
export const SITE_NAME = "Penny";
export const SITE_TITLE = "Penny. Sending money? Just text Penny.";
export const SITE_DESCRIPTION =
  "Save one contact. Pay anyone from the chat you're already in.";

/** The home screen, and where "Try it here" goes. */
export const APP_URL = "/app";

/** Opens a chat with Penny once a bot exists. Until then it opens the app,
    so the button is never dead. */
export const TEXT_PENNY_URL = process.env.NEXT_PUBLIC_TEXT_PENNY_URL || APP_URL;
