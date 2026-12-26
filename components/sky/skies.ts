import type { Look } from "@/lib/looks";
import type { Painted } from "./Wall";

export type Place = Exclude<Look["sky"], "clock">;
type Bird = "birds" | "stars" | "snow" | "drops" | "none";
/** The wall it is painted on, and the colours of its sky from the top down, which are there before the wall is. `ink` is what can be read on it. */
export const PLACES: Record<Place, { label: string; wall: Painted; sky: [string, string, string, string]; ink: "dark" | "light"; life: Bird }> = {
  sea: { label: "Morning sea", wall: "sea", sky: ["#9CCBE4", "#D9DEDC", "#F5DFC0", "#F0B7A6"], ink: "dark", life: "none" },
  hills: { label: "Noon", wall: "noon", sky: ["#7CC4DE", "#BFDDD9", "#EADFC3", "#EFE3C6"], ink: "dark", life: "birds" },
  city: { label: "City dusk", wall: "dusk", sky: ["#3E3A78", "#7D4C86", "#D2695F", "#F0A24E"], ink: "light", life: "birds" },
  lake: { label: "Midnight", wall: "night", sky: ["#14254A", "#1F3A72", "#443A77", "#5A3F74"], ink: "light", life: "stars" },
  dunes: { label: "Pink dunes", wall: "dunes", sky: ["#A9B0DE", "#DDB9C6", "#F0CDB9", "#F3DDB8"], ink: "dark", life: "birds" },
  beach: { label: "Beach day", wall: "beach", sky: ["#6FC3C4", "#A9D4C4", "#E4DDB9", "#F0DDAE"], ink: "dark", life: "birds" },
  snow: { label: "First snow", wall: "snow", sky: ["#A8CDE0", "#CBDCE2", "#EBD8C6", "#F2D9BD"], ink: "dark", life: "snow" },
  rain: { label: "After rain", wall: "rain", sky: ["#9CC3BF", "#C5D5C2", "#E8DEC0", "#EFE0BC"], ink: "dark", life: "drops" },
};

/** The sky outside, by their own clock. */
export function placeAt(hour: number): Place {
  return hour < 5 || hour >= 20 ? "lake" : hour < 8 ? "sea" : hour < 16 ? "hills" : "city";
}
export const placeOf = (sky: Look["sky"], now = new Date()): Place => (sky === "clock" ? placeAt(now.getHours()) : sky);
export const helloAt = (hour: number) => (hour < 5 ? "Still up" : hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening");
