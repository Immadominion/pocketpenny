import { useId, type SVGProps } from "react";
import type React from "react";
import type { Look } from "@/lib/looks";
import { INK, SHAPES, TONES } from "./shapes";

export type Mouth = "smile" | "grin" | "oh" | "flat" | "smirk" | "sleep";
const line = { fill: "none", stroke: INK, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const MOUTHS: Record<Mouth, string> = {
  smile: "M98 148Q120 168 142 148",
  grin: "M92 145Q120 153 148 145Q146 178 120 178Q94 178 92 145Z",
  oh: "M110 158a10 12 0 1 0 20 0a10 12 0 1 0 -20 0Z",
  flat: "M104 156L136 156",
  smirk: "M102 156Q122 162 140 148",
  sleep: "M112 156Q120 162 128 156",
};
const OPEN: Mouth[] = ["grin", "oh"];

type Eye = { x: number; y: number; r: number };
/** Nobody has the same face. `rest` is how far down the eyelids hang when nothing is going on. */
export const FACE_OF: Record<Look["metal"], { eyes: Eye[]; rest: number; mouthY: number }> = {
  copper: { eyes: [{ x: 93, y: 110, r: 24 }, { x: 148, y: 110, r: 24 }], rest: 0, mouthY: 0 },
  gold: { eyes: [{ x: 90, y: 106, r: 29 }, { x: 148, y: 112, r: 19 }], rest: 0, mouthY: 2 },
  rose: { eyes: [{ x: 94, y: 114, r: 20 }, { x: 146, y: 114, r: 20 }], rest: 0.12, mouthY: -2 },
  violet: { eyes: [{ x: 120, y: 102, r: 35 }], rest: 0, mouthY: 8 },
  blue: { eyes: [{ x: 95, y: 114, r: 22 }, { x: 145, y: 114, r: 22 }], rest: 0, mouthY: 4 },
  jade: { eyes: [{ x: 78, y: 116, r: 17 }, { x: 120, y: 92, r: 20 }, { x: 162, y: 116, r: 17 }], rest: 0, mouthY: 2 },
  silver: { eyes: [{ x: 95, y: 108, r: 21 }, { x: 145, y: 108, r: 21 }], rest: 0.42, mouthY: 6 },
  night: { eyes: [{ x: 90, y: 104, r: 18 }, { x: 150, y: 104, r: 18 }], rest: 0, mouthY: -6 },
};
/** What only one of them has. */
const OWN: Partial<Record<Look["metal"], React.ReactNode>> = {
  rose: <g {...line} strokeWidth="5.500"><path d="M74 104L66 97M80 97L75 88M166 104L174 97M160 97L165 88" /><g stroke="none" fill="#F0432A" opacity=".45"><circle cx="72" cy="142" r="9" /><circle cx="168" cy="142" r="9" /></g></g>,
  blue: <g {...line} strokeWidth="11"><path d="M76 84L108 80M164 84L132 80" /></g>,
  silver: <path d="M120 141Q108 131 92 139Q82 144 76 139Q82 158 102 154Q114 152 120 147Q126 152 138 154Q158 158 164 139Q158 144 148 139Q132 131 120 141Z" fill={INK} />,
  night: <path d="M104 146L109 156L114 149M126 149L131 156L136 146" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" />,
};

/** One coin's face, drawn in a 240 square with the coin 168 across in the middle of it. */
export function Head({ look, mouth = "smile", wink, ...g }: { look: Pick<Look, "face" | "metal">; mouth?: Mouth; wink?: boolean } & SVGProps<SVGGElement>) {
  const c = TONES[look.metal], d = SHAPES[look.metal], id = useId().replace(/[^\w-]/g, ""), f = FACE_OF[look.metal];
  return (
    <g {...g}>
      <g strokeLinejoin="round">
        <path d={d} transform="translate(10 5)" fill={c.deep} stroke={INK} strokeWidth="7" />
        <path d={d} transform="translate(5 2.5)" fill={c.deep} />
        <path d={d} fill={c.base} stroke={INK} strokeWidth="7" />
      </g>
      <path d={d} transform="translate(120 120) scale(.85) translate(-120 -120)" fill="none" stroke={c.deep} strokeWidth="5" opacity=".55" />
      <path d="M60 96Q70 62 104 52" fill="none" stroke={c.light} strokeWidth="11" strokeLinecap="round" />
      <circle cx="120" cy="49.500" r="5.500" fill={c.light} />
      <g transform={`translate(0 ${f.mouthY})`}><path data-part="mouth" d={MOUTHS[mouth]} {...line} strokeWidth="6.500" fill={OPEN.includes(mouth) ? "#7A1420" : "none"} /></g>
      {OWN[look.metal]}
      {f.eyes.map(({ x, y, r }, i) => (
        <g key={x} className="eye" data-last={i === f.eyes.length - 1 || undefined} data-shut={wink && i === f.eyes.length - 1 ? "" : undefined}>
          <circle cx={x} cy={y} r={r} fill="#fff" />
          <g data-part="pupil" data-r={r}><circle cx={x} cy={y + 1} r={r * 0.54} fill={INK} /><circle cx={x + r * 0.2} cy={y - r * 0.16} r={r * 0.18} fill="#fff" /></g>
          <clipPath id={`${id}${i}`}><circle cx={x} cy={y} r={r} /></clipPath>
          <g clipPath={`url(#${id}${i})`}><path data-part="lid" data-r={r} className="lid" style={{ "--r": `${r}px` } as React.CSSProperties} d={`M${x - r * 1.8} ${y - r * 4}H${x + r * 1.8}V${y}Q${x} ${y + r * 0.5} ${x - r * 1.8} ${y}Z`} transform={`translate(0 ${lidAt(r, f.rest)})`} fill={c.deep} stroke={INK} strokeWidth="6" /></g>
          <circle cx={x} cy={y} r={r} fill="none" stroke={INK} strokeWidth="6" />
        </g>
      ))}
      {look.face === "glasses" || look.face === "shades" ? <Specs eyes={f.eyes} dark={look.face === "shades"} /> : look.face !== "smile" && <g>{WEAR[look.face]}</g>}
    </g>
  );
}
/** Where an eyelid is: 0 is open and 1 is shut. */
export const lidAt = (r: number, shut: number) => Math.round((-1.5 * r + shut * (r * 1.95)) * 10) / 10;

/** One thing to wear, with nobody in it. */
export const Thing = ({ face }: { face: Look["face"] }) => (face === "glasses" || face === "shades" ? <Specs eyes={FACE_OF.copper.eyes} dark={face === "shades"} /> : face === "smile" ? null : <g>{WEAR[face]}</g>);
/** Glasses have as many lenses as there are eyes. */
function Specs({ eyes, dark }: { eyes: Eye[]; dark: boolean }) {
  const a = eyes[0], z = eyes[eyes.length - 1], big = dark ? 7 : 6;
  return (
    <g fill="none">
      <path d={`M${a.x - a.r} ${a.y - 6}L36 ${a.y - 12}M${z.x + z.r} ${z.y - 6}L204 ${z.y - 12}`} {...o} strokeWidth="10" />
      {eyes.slice(1).map((e, i) => <path key={i} d={`M${eyes[i].x} ${eyes[i].y - 4}L${e.x} ${e.y - 4}`} {...o} strokeWidth="12" />)}
      {eyes.map((e) => dark
        ? <g key={e.x}><path d={`M${e.x - e.r - big} ${e.y - e.r * 0.8}H${e.x + e.r + big}Q${e.x + e.r + big} ${e.y + e.r + 6} ${e.x} ${e.y + e.r + 7}Q${e.x - e.r - big} ${e.y + e.r + 6} ${e.x - e.r - big} ${e.y - e.r * 0.8}Z`} fill={INK} {...o} /><path d={`M${e.x - e.r * 0.5} ${e.y - e.r * 0.25}L${e.x} ${e.y - e.r * 0.25}`} {...o} stroke="#fff" strokeWidth="7" /></g>
        : <g key={e.x}><circle cx={e.x} cy={e.y} r={e.r + big} {...o} strokeWidth="14" /><circle cx={e.x} cy={e.y} r={e.r + big} {...o} stroke="#F0432A" strokeWidth="5.500" /></g>)}
    </g>
  );
}

const o = { stroke: INK, strokeWidth: 6.5, strokeLinejoin: "round", strokeLinecap: "round" } as const;
/** What there is to wear, and where on a coin it goes. */
const WEAR: Record<Exclude<Look["face"], "smile" | "glasses" | "shades">, React.ReactNode> = {
  cap: <g transform="rotate(-6 120 60)"><path d="M46 80Q50 14 118 12Q184 14 188 78Q118 56 46 80Z" fill="#F0432A" {...o} /><path d="M118 12Q104 34 104 65" fill="none" {...o} strokeWidth="4" opacity=".5" /><path d="M134 62Q208 50 232 82Q236 91 224 91Q180 78 140 82Q128 76 134 62Z" fill="#FFF" {...o} /><circle cx="118" cy="12" r="6" fill="#fff" {...o} strokeWidth="5" /></g>,
  phones: <g fill="none"><path d="M36 108C34 6 206 6 204 108" {...o} strokeWidth="24" /><path d="M36 108C34 6 206 6 204 108" {...o} stroke="#F5F2EA" strokeWidth="12" />{[20, 184].map((x) => <g key={x}><rect x={x} y="86" width="36" height="58" rx="17" fill="#0B4FE0" {...o} /><path d={`M${x + 10} 102V122`} {...o} stroke="#9FC0FF" strokeWidth="6" /></g>)}</g>,
  crown: <g transform="rotate(8 150 40)"><path d="M84 54L76 2L104 24L122 -10L140 24L170 4L160 56Q122 44 84 54Z" fill="#FFD23F" {...o} />{([[122, 32, "#F0432A"], [98, 36, "#0B4FE0"], [147, 37, "#0B4FE0"]] as const).map(([x, y, f]) => <circle key={x} cx={x} cy={y} r="6" fill={f} />)}</g>,
  grad: <g><path d="M70 46V66Q120 84 170 66V46Z" fill="#2A2E45" {...o} /><path d="M120 -4L212 30L120 64L28 30Z" fill="#3B4160" {...o} /><path d="M120 30Q180 34 194 46V72" fill="none" {...o} stroke="#FFC42E" strokeWidth="6" /><path d="M187 70H201L203 92H185Z" fill="#FFC42E" {...o} strokeWidth="5" /></g>,
  tophat: <g transform="rotate(-8 120 40)"><path d="M78 44L70 -40Q120 -52 170 -40L162 44Z" fill="#2A2E45" {...o} /><path d="M76 24L78 44H162L164 24Q120 34 76 24Z" fill="#F0432A" {...o} /><path d="M44 46Q120 30 196 46Q198 60 184 60Q120 48 56 60Q42 60 44 46Z" fill="#2A2E45" {...o} /><path d="M88 -24V4" {...o} stroke="#6A7296" strokeWidth="7" /></g>,
  sunhat: <g transform="rotate(-6 120 50)"><path d="M70 50Q72 -4 120 -4Q168 -4 170 50Z" fill="#FFE29A" {...o} /><path d="M69 34Q120 46 171 34L170 54H70Z" fill="#F0432A" {...o} /><path d="M10 62Q60 34 120 48Q180 34 230 62Q232 76 214 74Q120 56 26 74Q8 76 10 62Z" fill="#FFE29A" {...o} /></g>,
  bow: <g transform="rotate(14 156 42)"><path d="M156 42Q112 10 108 24Q100 44 110 62Q120 72 156 42Z" fill="#F0432A" {...o} /><path d="M156 42Q200 10 204 24Q212 44 202 62Q192 72 156 42Z" fill="#F0432A" {...o} /><rect x="143" y="29" width="26" height="26" rx="10" fill="#FF8A70" {...o} /></g>,
  flower: <g transform="translate(172 52) rotate(10)">{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-20" rx="14" ry="17" transform={`rotate(${a})`} fill="#fff" {...o} />)}<circle r="12" fill="#FFC42E" {...o} /></g>,
};
