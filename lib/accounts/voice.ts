/* What a payment was for, in their own words, and maybe out loud. It hangs on their own side of
   the payment, so whoever is on the other side never knows of it. The sound is sealed
   before it is written down, and only the one who said it can ever hear it again. */

import type { Keep } from "../keep.ts";
import { TAGS, tagOf, type Tag } from "../looks.ts";
import { voiceOf, VOICE, type Member } from "./accounts.ts";
import { No } from "./no.ts";
import { often } from "./often.ts";

/** What a phone's or a laptop's own recorder makes. Nothing else is taken, because it is handed back under the same name. */
export const SOUNDS = ["audio/webm", "audio/mp4", "audio/ogg"] as const;
export const soundOf = (type: string | null) => SOUNDS.find((s) => s === type?.split(";")[0].trim().toLowerCase());
/** Thirty seconds is about half of that. */
export const MOST_SOUND = 250_000, MOST_VOICES = 150;
type Kept = { type: (typeof SOUNDS)[number]; box: string };
/** `about` is what a sound belongs to. One that was moved somewhere else in the file does not open there. */
export type Seal = { seal(what: Uint8Array, about: string): string; open(box: string, about: string): Uint8Array<ArrayBuffer> };

export function createVoices(keep: Keep, { seal, open }: Seal, touch: (s: Member) => void) {
  const tooMany = often(60, 3_600_000);
  const lineOf = (s: Member, id: number) => { const l = s.lines.find((x) => x.id === id); return l?.kind === "money" ? l : undefined; };
  const NOT_THERE = "I can't find that payment.";
  return {
    /** The words, the label, how long they talked, and what that looks like. No words and no sound takes it all away. */
    say(s: Member, id: number, { words: raw, tag, seconds: long, wave }: { words: unknown; tag: unknown; seconds: unknown; wave: unknown }) {
      const line = lineOf(s, id);
      if (!line) throw new No(NOT_THERE);
      const words = typeof raw === "string" ? raw.normalize("NFC").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 200) : "";
      const seconds = typeof long === "number" && long > 0 ? Math.min(Math.round(long * 10) / 10, 60) : 0;
      if (!seconds) quiet(s, id);
      if (!words && !seconds) delete line.said;
      else line.said = {
        words, tag: TAGS.includes(tag as Tag) ? (tag as Tag) : tagOf(words), seconds,
        wave: seconds && Array.isArray(wave) ? wave.slice(0, 64).map((n) => (typeof n === "number" && n > 0 ? Math.min(Math.round(n * 100) / 100, 1) : 0)) : [],
        ...(line.said?.voice ? { voice: true as const } : {}),
      };
      touch(s);
    },
    put(s: Member, id: number, type: Kept["type"], sound: Uint8Array) {
      const line = lineOf(s, id);
      if (!line) throw new No(NOT_THERE);
      if (tooMany(s.id)) throw new No("That's a lot of talking. Try again in an hour.");
      const at = voiceOf(s, id);
      keep.put(VOICE, at, { type, box: seal(sound, at) } satisfies Kept);
      line.said = { ...(line.said ?? { words: "", tag: "other", seconds: 0, wave: [] }), voice: true };
      // the oldest make room
      for (const old of s.lines.filter((l) => l.kind === "money" && l.said?.voice).slice(0, -MOST_VOICES)) if (old.kind === "money") quiet(s, old.id);
      touch(s);
    },
    get(s: Member, id: number): { type: string; sound: Uint8Array<ArrayBuffer> } | undefined {
      const at = voiceOf(s, id), kept = lineOf(s, id)?.said?.voice ? keep.get<Kept>(VOICE, at) : undefined;
      return kept && { type: kept.type, sound: open(kept.box, at) };
    },
  };
  function quiet(s: Member, id: number) {
    keep.drop(VOICE, voiceOf(s, id));
    delete lineOf(s, id)?.said?.voice;
  }
}
export type Voices = ReturnType<typeof createVoices>;
