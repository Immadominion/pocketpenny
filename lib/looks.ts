/* What somebody looks like here: a coin with a face, in a metal of their own, under a sky of their own. */

/** "smile" wears nothing. The rest is what it wears. */
export const FACES = ["smile", "cap", "phones", "shades", "glasses", "crown", "grad", "tophat", "sunhat", "bow", "flower"] as const;
export const METALS = ["copper", "gold", "rose", "violet", "blue", "jade", "silver", "night"] as const;
/** "clock" is the sky outside: it goes with the time of day where they are. */
export const SKIES = ["clock", "sea", "hills", "city", "lake", "dunes", "beach", "snow", "rain"] as const;
export type Look = { face: (typeof FACES)[number]; metal: (typeof METALS)[number]; sky: (typeof SKIES)[number] };

const sum = (s: string) => [...s].reduce((n, c) => (Math.imul(n, 31) + c.codePointAt(0)!) >>> 0, 7);
/** What somebody looks like before they picked anything. The same name always looks the same. */
export function lookOf(name: string): Look {
  const n = sum(name.toLowerCase());
  return { face: FACES[n % FACES.length], metal: METALS[(n >>> 5) % (METALS.length - 1)], sky: SKIES[1 + ((n >>> 9) % (SKIES.length - 1))] };
}
/** Only what we know, from a page or a file. */
export function tidyLook(said: unknown, was: Look): Look {
  const o = (said ?? {}) as Record<string, unknown>, pick = <T extends string>(all: readonly T[], v: unknown, old: T) => (all.includes(v as T) ? (v as T) : old);
  return { face: pick(FACES, o.face, was.face), metal: pick(METALS, o.metal, was.metal), sky: pick(SKIES, o.sky, was.sky) };
}

/** What a payment was for. The words decide, and the person can change it. */
export const TAGS = ["food", "rent", "ride", "fun", "work", "gift", "bills", "other"] as const;
export type Tag = (typeof TAGS)[number];
const WORDS: [Tag, RegExp][] = [
  ["food", /\b(food|lunch|dinner|breakfast|brunch|pizza|coffee|drinks?|groceries|snacks?|eat|ate|meal|restaurant|burgers?|rice|tea|cake)\b/i],
  ["rent", /\b(rent|landlord|deposit|apartment|flat|house|room|airbnb|hotel)\b/i],
  ["ride", /\b(ride|taxi|cab|uber|lyft|bolt|bus|train|flight|ticket home|fuel|gas|petrol|parking|trip)\b/i],
  ["bills", /\b(bills?|electric(ity)?|light|water|internet|wifi|phone|data|airtime|subscription|netflix|spotify|insurance|school|fees|tuition)\b/i],
  ["work", /\b(work|job|design|logo|website|edit(ing)?|invoice|client|project|freelance|shoot|video|salary|help(ed)? me)\b/i],
  ["gift", /\b(gift|birthday|present|love|thanks|thank you|christmas|wedding|baby|congrat\w*)\b/i],
  ["fun", /\b(movies?|cinema|concert|party|tickets?|games?|club|show|festival|beach|football|bowling|karaoke)\b/i],
];
export const tagOf = (words: string): Tag => WORDS.find(([, r]) => r.test(words))?.[0] ?? "other";

/** What can stand on a goal. The words decide first here too. */
export const GOAL_THINGS = ["beach", "rent", "ride", "work", "gift", "fun", "food", "other"] as const;
export type GoalThing = (typeof GOAL_THINGS)[number];
export const thingOf = (words: string): GoalThing => {
  if (/\b(trip|travel|holiday|vacation|beach|flights?|lagos|bali|japan|paris|lisbon|rome|london|tokyo|new york|detty|summer)\b/i.test(words)) return "beach";
  if (/\b(car|bike|bicycle|scooter)\b/i.test(words)) return "ride";
  if (/\b(laptop|macbook|computer|camera|desk|school|course)\b/i.test(words)) return "work";
  const tag = tagOf(words);
  if (tag === "bills") return "rent";
  // "Accra in March": somewhere, some time
  return tag === "other" && /\bin (january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(words) ? "beach" : tag;
};
