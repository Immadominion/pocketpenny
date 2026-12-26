import { PLACES, placeAt } from "./skies";
import { COVERS, UPRIGHT, files } from "./Wall";

/** Where this browser keeps which sky its person has. Not there: nobody is in, and they get the street. */
export const LAST_SKY = "sky";
const walls = Object.fromEntries(Object.entries(PLACES).map(([place, p]) => [place, files(p.wall, "avif", true)]));
const hours = Array.from({ length: 24 }, (_, h) => placeAt(h));
const script = `(()=>{try{const s=localStorage.getItem(${JSON.stringify(LAST_SKY)}),l=document.createElement("link");l.rel="preload";l.as="image";l.type="image/avif";l.fetchPriority="high";
if(!s&&matchMedia(${JSON.stringify(UPRIGHT)}).matches)l.href="/wall/tall.avif";
else{const w=${JSON.stringify(walls)},h=${JSON.stringify(hours)};l.imageSizes=${JSON.stringify(COVERS)};l.imageSrcset=s?w[s]||w[h[new Date().getHours()]]:${JSON.stringify(files("wide", "avif", false))}}
document.head.append(l)}catch{}})()`;

/** Sends for the wall the moment the page arrives, so it is up by the time we know who is there. */
export const FirstWall = () => <script dangerouslySetInnerHTML={{ __html: script }} />;
