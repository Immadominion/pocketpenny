/* Where people already have a name. A handle is one of those apps and the name
   somebody has there. The page and the server both read this. */

export type AppId =
  | "telegram" | "x" | "discord" | "github" | "twitch" | "reddit" | "email"
  | "instagram" | "tiktok" | "snapchat" | "whatsapp" | "imessage" | "messenger";
export type Handle = { app: AppId; name: string };

type App = {
  id: AppId;
  label: string;
  /** what the box asks for */
  asks: string;
  /** the mark's own colour, for its tile */
  tint: string;
  /** what a name looks like there, once it is tidy */
  rule: RegExp;
  /** where to write to somebody there, with words ready when the app allows it */
  write?(name: string, words: string): string;
};

const enc = encodeURIComponent;
/** In the order they are shown. Which of them work today, the server says. */
export const APPS: App[] = [
  { id: "telegram", label: "Telegram", asks: "username", tint: "#2AABEE", rule: /^[a-z][a-z0-9_]{3,31}$/, write: (n, w) => `https://t.me/${n}?text=${enc(w)}` },
  { id: "x", label: "X", asks: "username", tint: "#0A0A0A", rule: /^[a-z0-9_]{1,15}$/, write: (n) => `https://x.com/${n}` },
  { id: "discord", label: "Discord", asks: "username", tint: "#5865F2", rule: /^(?!.*\.\.)[a-z0-9_.]{2,32}$/ },
  { id: "email", label: "Email", asks: "email address", tint: "#EA5B3A", rule: /^[^\s@<>"',;:()[\]\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/, write: (n, w) => `mailto:${n}?subject=${enc("I sent you money")}&body=${enc(w)}` },
  { id: "instagram", label: "Instagram", asks: "username", tint: "#E1306C", rule: /^(?!.*\.\.)[a-z0-9_.]{1,30}$/, write: (n) => `https://ig.me/m/${n}` },
  { id: "tiktok", label: "TikTok", asks: "username", tint: "#0A0A0A", rule: /^[a-z0-9_.]{2,24}$/, write: (n) => `https://www.tiktok.com/@${n}` },
  { id: "whatsapp", label: "WhatsApp", asks: "number", tint: "#25D366", rule: /^\+\d{8,15}$/ },
  { id: "imessage", label: "iMessage", asks: "number", tint: "#34C759", rule: /^\+\d{8,15}$/ },
  { id: "snapchat", label: "Snapchat", asks: "username", tint: "#FFFC00", rule: /^[a-z][a-z0-9_.-]{2,14}$/ },
  { id: "messenger", label: "Messenger", asks: "username", tint: "#0A7CFF", rule: /^[a-z0-9.]{5,50}$/ },
  { id: "twitch", label: "Twitch", asks: "username", tint: "#9146FF", rule: /^[a-z0-9_]{3,25}$/ },
  { id: "reddit", label: "Reddit", asks: "username", tint: "#FF4500", rule: /^[a-z0-9_-]{3,20}$/ },
  { id: "github", label: "GitHub", asks: "username", tint: "#24292F", rule: /^[a-z0-9](?:[a-z0-9-]{0,38})$/ },
];
export const appOf = (id: string): App | undefined => APPS.find((a) => a.id === id);

/** The one way a name is written down, so the same person is found however it was typed. Null when nobody there can be called that. */
export function handleOf(app: string, said: string): Handle | null {
  const a = appOf(app);
  if (!a) return null;
  let name = said.normalize("NFKC").trim().toLowerCase();
  if (a.asks === "number") name = name.replace(/[\s().-]/g, "").replace(/^00/, "+");
  else if (a.id !== "email") name = name.replace(/^https?:\/\/(www\.)?[^/]+\/(@|u\/|user\/)?/, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  return name.length <= 254 && a.rule.test(name) ? { app: a.id, name } : null;
}
export const sameHandle = (a: Handle, b: Handle) => a.app === b.app && a.name === b.name;
/** "@leo", or an address as it is. */
export const shown = ({ app, name }: Handle) => (app === "email" || /^[+•]/.test(name) ? name : `@${name}`);
/** An address that somebody else may be looking at. They have to know the rest of it. */
export const masked = (h: Handle): Handle => (h.app === "email" ? { app: h.app, name: h.name.replace(/^(.).*(?=@)/, "$1•••") } : h.name.startsWith("+") ? { app: h.app, name: `•••${h.name.slice(-2)}` } : h);
export const isMasked = (h: Handle) => h.name.includes("•");
/** "@leo on Telegram", for a sentence. */
export const inWords = (h: Handle) => (h.app === "email" ? h.name : `${shown(h)} on ${appOf(h.app)!.label}`);

/** The first handle in a text, and what is left of it: "send @leo 10 on x" is @leo on X, and "send 10".
    `usual` is the app somebody means when they name none. */
export function handleIn(text: string, usual: AppId = "telegram"): { handle: Handle; rest: string } | null {
  const mail = /(?:^|\s)([^\s@]+@[^\s@]+\.[a-z]{2,})(?=$|[\s,!?])/i.exec(text);
  if (mail) { const handle = handleOf("email", mail[1]); if (handle) return { handle, rest: text.replace(mail[1], " ").replace(/\s+/g, " ").trim() }; }
  const at = /(?:^|\s)@([\w.-]{1,40}\w|\w)/.exec(text);
  if (!at) return null;
  let rest = text.replace(`@${at[1]}`, " "), app: AppId = usual;
  for (const a of APPS) {
    const named = new RegExp(`\\b(?:on|in|at|from)\\s+${a.label}\\b`, "i");
    if (named.test(rest)) { app = a.id; rest = rest.replace(named, " "); break; }
  }
  const handle = handleOf(app, at[1]);
  return handle && { handle, rest: rest.replace(/\s+/g, " ").trim() };
}
