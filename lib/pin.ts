/* The six numbers somebody pays with. The page and the server go by the same rules for them. */

/** How many times it may be typed wrong before it is off. */
export const MOST_WRONG = 5;
export const isPin = (v: unknown): v is string => typeof v === "string" && /^[0-9]{6}$/.test(v);

/** What everybody tries first: 111111, 123456, 987654, 121212, 123123. */
export function tooEasy(pin: string): boolean {
  const d = [...pin].map(Number), step = (by: number) => d.every((n, i) => !i || n === (d[i - 1] + by + 10) % 10);
  return step(1) || step(-1) || [1, 2, 3].some((long) => d.every((n, i) => n === d[i % long]));
}
export const TOO_EASY = "That's easy to guess. Pick another.";
