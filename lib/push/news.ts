/* What a knock was about, for a day. Every browser of theirs hears all of it, so one that asks takes nothing from the others. */

import type { Keep } from "../keep.ts";

const KIND = "news";
const MOST = 5, DAY = 86_400_000;
export type Item = { title: string; body?: string; to: string; at: number; stays?: true };

/** A page of ours, or the home screen. Never anywhere else. */
const path = (to: unknown) => (typeof to === "string" && /^\/[\w\/#=-]*$/.test(to) && !to.startsWith("//") ? to : "/app");

export function createNews(keep: Keep) {
  const kept = (chat: string) => keep.get<{ items: Item[] }>(KIND, chat)?.items ?? [];
  const fresh = (items: Item[]) => items.filter((i) => Date.now() - i.at < DAY);
  return {
    tell(chat: string, { title, body, to, stays }: { title: string; body?: string; to?: string; stays?: true }): void {
      const items = kept(chat);
      // no two share a time, because a notification is known by it
      const at = Math.max(Date.now(), (items.at(-1)?.at ?? 0) + 1);
      const all: Item[] = [...fresh(items), { title: title.slice(0, 80), ...(body ? { body: body.slice(0, 200) } : {}), to: path(to), at, ...(stays ? { stays } : {}) }];
      // five payments of a cent must not hide the one that matters
      const over = all.filter((i) => !i.stays).slice(0, Math.max(0, all.length - MOST));
      keep.put(KIND, chat, { items: all.filter((i) => !over.includes(i)).slice(-2 * MOST) });
    },
    /** What came after that moment, oldest first. */
    since(chat: string, at: number): Item[] {
      const items = kept(chat), left = fresh(items);
      if (items.length && !left.length) keep.drop(KIND, chat);
      return left.filter((i) => i.at > at);
    },
  };
}
export type News = ReturnType<typeof createNews>;
