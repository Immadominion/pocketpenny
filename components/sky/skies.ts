import type { Look } from "@/lib/looks";

export type Place = Exclude<Look["sky"], "clock">;
type Bird = "birds" | "stars" | "snow" | "drops" | "none";
/** From the top of the sky down to where the land starts. `ink` is what can be read on it. */
export const PLACES: Record<Place, { label: string; sky: [string, string, string, string]; land: string; ink: "dark" | "light"; life: Bird; clouds: number; night?: string; bow?: true; sun?: [number, number, string] }> = {
  sea: { label: "Morning sea", sky: ["#8DBAD6", "#B8CDD5", "#F0D7C0", "#FCE3C3"], land: "/land/sea.webp", ink: "dark", life: "birds", clouds: 0.62, sun: [64, 82, "#FFF3D6"] },
  hills: { label: "Noon hills", sky: ["#5DB2E8", "#8ECDF1", "#C3E6F6", "#EAF6F1"], land: "/land/rain.webp", ink: "dark", life: "birds", clouds: 0.95, sun: [82, 20, "#FFF7DC"] },
  city: { label: "City dusk", sky: ["#33407F", "#80548F", "#E2857F", "#FFC583"], land: "/land/city.svg", ink: "light", life: "birds", clouds: 0.2, sun: [50, 88, "#FFDFA0"] },
  lake: { label: "Midnight", sky: ["#0B1233", "#152150", "#2B3D7E", "#5468A6"], land: "/land/snow.webp", ink: "light", life: "stars", clouds: 0, night: "#2C3B86" },
  dunes: { label: "Pink dunes", sky: ["#A6B6E4", "#CDC9DC", "#F4CFC9", "#FCE5CD"], land: "/land/dunes.webp", ink: "dark", life: "birds", clouds: 0.6 },
  beach: { label: "Beach day", sky: ["#7BCFD8", "#B2DCD8", "#F8DCC6", "#FFF1CE"], land: "/land/beach.webp", ink: "dark", life: "birds", clouds: 0.6, sun: [50, 78, "#FFFBE6"] },
  snow: { label: "First snow", sky: ["#AFD1E6", "#CEDFE7", "#EFDFDA", "#FBE9DA"], land: "/land/snow.webp", ink: "dark", life: "snow", clouds: 0.7 },
  rain: { label: "After rain", sky: ["#AFCDCF", "#CEDBD1", "#EAE0D4", "#F4E1D3"], land: "/land/rain.webp", ink: "dark", life: "drops", clouds: 0.8, bow: true },
};

/** The sky outside, by their own clock. */
export function placeAt(hour: number): Place {
  return hour < 5 || hour >= 20 ? "lake" : hour < 8 ? "sea" : hour < 16 ? "hills" : "city";
}
export const placeOf = (sky: Look["sky"], now = new Date()): Place => (sky === "clock" ? placeAt(now.getHours()) : sky);
export const helloAt = (hour: number) => (hour < 5 ? "Still up" : hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening");
