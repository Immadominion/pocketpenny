/* What a knock was about, until a browser comes to ask. Told once, then forgotten. */

import type { Keep } from "../keep.ts";

const KIND = "news";
const MOST = 5, DAY = 86_400_000;
export type Item = { title: string; body?: string; to: string; at: number };

/** A page of ours, or the home screen. Never anywhere else. */
const path = (to: unknown) => (typeof to === "string" && /^\/[\w\/#=-]*$/.test(to) && !to.startsWith("//") ? to : "/app");

export function createNews(keep: Keep) {
  const kept = (chat: string) => keep.get<{ items: Item[] }>(KIND, chat)?.items ?? [];
  const fresh = (items: Item[]) => items.filter((i) => Date.now() - i.at < DAY);
  return {
    tell(chat: string, { title, body, to }: { title: string; body?: string; to?: string }): void {
      const items = kept(chat);
      // no two share a time, because a notification is known by it
      const at = Math.max(Date.now(), (items.at(-1)?.at ?? 0) + 1);
      keep.put(KIND, chat, { items: [...fresh(items), { title: title.slice(0, 80), ...(body ? { body: body.slice(0, 200) } : {}), to: path(to), at }].slice(-MOST) });
    },
    /** Oldest first. What is handed over is gone. */
    take(chat: string): Item[] {
      const items = kept(chat);
      if (items.length) keep.drop(KIND, chat);
      return fresh(items);
    },
  };
}
export type News = ReturnType<typeof createNews>;
