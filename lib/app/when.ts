const DAY = 86_400_000;
const start = (t: number) => new Date(t).setHours(0, 0, 0, 0);
/** "2 min ago", "14:05", "Yesterday", "3 Dec". */
export function when(at: number | undefined, now = Date.now()) {
  if (!at) return "";
  const ago = now - at, days = Math.round((start(now) - start(at)) / DAY);
  if (ago < 60_000) return "Just now";
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`;
  if (!days) return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  return new Date(at).toLocaleDateString([], { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}
/** "6 days left", "5 hours left". */
export function left(until: number, now = Date.now()) {
  const h = Math.max(0, Math.ceil((until - now) / 3_600_000));
  return h > 24 ? `${Math.ceil(h / 24)} days left` : h > 1 ? `${h} hours left` : "Under an hour left";
}
export const monthOf = (at: number) => new Date(at).toLocaleDateString([], { month: "long", ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
/** "1 Jan": the day something is for. */
/** The day by its whole name, in a sentence. */
export const longDayOf = (at: number) => new Date(at).toLocaleDateString([], { day: "numeric", month: "long" });
export const dayOf = (at: number) => new Date(at).toLocaleDateString([], { day: "numeric", month: "short" });
