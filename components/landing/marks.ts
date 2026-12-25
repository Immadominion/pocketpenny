/** Everywhere people already have a name. The road shows them and the stickers are made of them.
    Which of them work today is said next to the stickers. */
export const MARKS = [
  "telegram", "instagram", "x", "whatsapp", "discord", "tiktok", "email", "imessage", "snapchat", "messenger", "reddit",
  "threads", "twitch", "bluesky", "youtube", "github", "facebook", "line", "spotify", "wechat", "pinterest", "kakaotalk",
] as const;
const LABELS: Partial<Record<(typeof MARKS)[number], string>> = { x: "X", tiktok: "TikTok", whatsapp: "WhatsApp", imessage: "iMessage", youtube: "YouTube", github: "GitHub", line: "LINE", wechat: "WeChat", kakaotalk: "KakaoTalk" };
export const labelOf = (m: (typeof MARKS)[number]) => LABELS[m] ?? m[0].toUpperCase() + m.slice(1);
/** "Telegram, X and Discord", or nothing when none is on. */
export const listed = (on: readonly string[]) => on.map((a) => labelOf(a as (typeof MARKS)[number])).join(", ").replace(/, ([^,]+)$/, " and $1");
