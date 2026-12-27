import drawn from "./drawn.json";
import { inked } from "./Ink";
import { PLACES, placeAt } from "./skies";

/** Where this browser keeps which sky its person has. Not there: nobody is in, and they get the way in. */
export const LAST_SKY = "sky";
const hours = Array.from({ length: 24 }, (_, h) => placeAt(h)), known = Object.keys(PLACES), out = ["land", "friend", "pal"].map(inked);
const script = `(()=>{try{const s=localStorage.getItem(${JSON.stringify(LAST_SKY)}),k=${JSON.stringify(known)},h=${JSON.stringify(hours)};
for(const u of s?["/ink/"+(k.includes(s)?s:h[new Date().getHours()])+".svg?${drawn.v}"]:${JSON.stringify(out)}){const l=document.createElement("link");l.rel="preload";l.as="image";l.fetchPriority="high";l.href=u;document.head.append(l)}}catch{}})()`;

/** Sends for the drawing the moment the page arrives, so it is up by the time we know who is there. */
export const FirstInk = () => <script dangerouslySetInnerHTML={{ __html: script }} />;
