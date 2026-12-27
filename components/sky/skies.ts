import type { Look } from "@/lib/looks";

export type Place = Exclude<Look["sky"], "clock">;
/** Each is drawn under its own name. `sky` is there before the drawing is, `ink` is what can be read on it, and `life` is what moves in it. */
export const PLACES: Record<Place, { label: string; sky: string; ink: "dark" | "light"; life?: "birds" | "snow" }> = {
  sea: { label: "Morning sea", sky: "#FFD3AE", ink: "dark" },
  hills: { label: "Noon", sky: "#8FD0E8", ink: "dark", life: "birds" },
  city: { label: "City dusk", sky: "#5A4391", ink: "light" },
  lake: { label: "Midnight", sky: "#2F4C8C", ink: "light" },
  dunes: { label: "Pink dunes", sky: "#F6BFC4", ink: "dark" },
  beach: { label: "Beach day", sky: "#8EDAD6", ink: "dark", life: "birds" },
  snow: { label: "First snow", sky: "#A9CDE8", ink: "dark", life: "snow" },
  rain: { label: "After rain", sky: "#A5CCC6", ink: "dark" },
};

/** The sky outside, by their own clock. */
export function placeAt(hour: number): Place {
  return hour < 5 || hour >= 20 ? "lake" : hour < 8 ? "sea" : hour < 16 ? "hills" : "city";
}
export const placeOf = (sky: Look["sky"], now = new Date()): Place => (sky === "clock" ? placeAt(now.getHours()) : sky);
export const helloAt = (hour: number) => (hour < 5 ? "Still up" : hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening");
