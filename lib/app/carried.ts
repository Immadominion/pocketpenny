/* What somebody began on the front page and goes on with in the app: a line for the box, and a card.
   It is theirs alone, and it is gone with the tab. */

import { FACES, METALS, SKIES, type Look } from "../looks.ts";

const LINE = "pennywise line", CARD = "pennywise card";
const put = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* then they start again there */ } };
const get = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };

export const carryLine = (line: string) => put(LINE, line);
/** Once: it is theirs to change after that. */
export const carriedLine = () => { const l = get(LINE); try { sessionStorage.removeItem(LINE); } catch { /* it was never there */ } return l?.slice(0, 200) || null; };

export const carryCard = (name: string, look: Look) => put(CARD, JSON.stringify({ name, look }));
export function carriedCard(): { name: string; look: Look } | null {
  try {
    const { name, look } = JSON.parse(get(CARD) ?? "null");
    return FACES.includes(look.face) && METALS.includes(look.metal) && SKIES.includes(look.sky) ? { name: String(name).slice(0, 20), look } : null;
  } catch { return null; }
}
