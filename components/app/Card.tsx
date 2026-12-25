"use client";

import { useRef, useState, type ReactNode } from "react";
import { Coin } from "@/components/coin/Coin";
import { Sky } from "@/components/sky/Sky";
import { PLACES, placeOf } from "@/components/sky/skies";
import { FACES, METALS, SKIES, type Look } from "@/lib/looks";
import { DiceIcon } from "./icons";

const METAL_WORDS: Record<Look["metal"], string> = { copper: "Copper", gold: "Gold", rose: "Rose", violet: "Violet", blue: "Blue", jade: "Jade", silver: "Silver", night: "Night" };
const FACE_WORDS: Record<Look["face"], string> = { smile: "Nothing", cap: "Cap", phones: "Headphones", shades: "Shades", glasses: "Glasses", crown: "Crown", grad: "Graduation cap", tophat: "Top hat", sunhat: "Sun hat", bow: "Bow", flower: "Flower" };
const any = <T,>(all: readonly T[], not?: T) => { const rest = all.filter((x) => x !== not); return rest[crypto.getRandomValues(new Uint32Array(1))[0] % rest.length]; };

/** Somebody's sky, with them standing on the edge of it. */
export function CardTop({ look, wink, size = 108, children }: { look: Look; wink?: boolean; size?: number; children?: ReactNode }) {
  return (
    <div className="winks relative pt-2">
      <Sky place={placeOf(look.sky)} small className="card-sky">{children}</Sky>
      <Coin look={look} size={size} wink={wink} className="!absolute bottom-0 left-7 translate-y-[42%]" />
    </div>
  );
}

/** Your own card, and everything there is to change about it. */
export function CardEditor({ look, onLook, name, onName, onNameDone, autoFocus, children }: { look: Look; onLook(l: Look): void; name: string; onName(n: string): void; onNameDone?(): void; autoFocus?: boolean; children?: ReactNode }) {
  const [turns, setTurns] = useState(0), [wink, setWink] = useState(false);
  const t = useRef(0);
  const pick = (more: Partial<Look>) => { onLook({ ...look, ...more }); setWink(true); clearTimeout(t.current); t.current = window.setTimeout(() => setWink(false), 420); };
  return (
    <div className="card w-full max-w-[440px] pb-6">
      <CardTop look={look} wink={wink} size={116}>
        <button type="button" onClick={() => { setTurns(turns + 1); pick({ face: any(FACES, look.face), metal: any(METALS, look.metal), sky: any(SKIES, look.sky) }); }} aria-label="Surprise me" title="Surprise me" className="press absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white text-night shadow-[0_4px_12px_-4px_rgb(10_10_10/0.4)]">
          <DiceIcon className="h-6 w-6 transition-transform duration-300 ease-out" /><span className="sr-only">{turns}</span>
        </button>
      </CardTop>
      <div className="px-7">
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          onBlur={onNameDone}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          autoFocus={autoFocus}
          maxLength={20}
          autoComplete="given-name"
          autoCapitalize="words"
          spellCheck={false}
          aria-label="Your name"
          placeholder="Your name"
          className="mt-3 h-[52px] w-full pl-[124px] font-display text-[30px] font-semibold tracking-[-0.02em] outline-none placeholder:text-ink/30"
        />
        <div className="mt-5 grid gap-4">
          <Row label="Colour">
            {METALS.map((m) => <Pick key={m} on={look.metal === m} label={METAL_WORDS[m]} onClick={() => pick({ metal: m })}><Coin look={{ face: "smile", metal: m }} size={32} /></Pick>)}
          </Row>
          <Row label="Wearing">
            {FACES.map((f) => <Pick key={f} on={look.face === f} label={FACE_WORDS[f]} onClick={() => pick({ face: f })}><Coin look={{ face: f, metal: look.metal }} size={30} className="mt-1.5" /></Pick>)}
          </Row>
          <Row label="Sky">
            {SKIES.map((s) => {
              const p = PLACES[placeOf(s)];
              return (
                <Pick key={s} on={look.sky === s} label={s === "clock" ? "The sky outside" : p.label} onClick={() => pick({ sky: s })} wide>
                  <span className="relative block h-9 w-[52px] overflow-hidden rounded-[11px]" style={{ background: s === "clock" ? "conic-gradient(from 200deg, #8ECDF1 0 28%, #FFC583 0 46%, #80548F 0 58%, #152150 0 84%, #F0D7C0 0)" : `linear-gradient(${p.sky.join(",")})` }}>
                    {s !== "clock" && <span className="absolute inset-x-0 bottom-0 h-5 bg-cover bg-bottom" style={{ backgroundImage: `url(${p.land})`, filter: p.night ? "brightness(.45) saturate(1.4) hue-rotate(20deg)" : undefined }} />}
                  </span>
                </Pick>
              );
            })}
          </Row>
        </div>
        {children}
      </div>
    </div>
  );
}
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="no-scrollbar -mx-7 flex gap-1 overflow-x-auto px-6 py-1.5">{children}</div>
);
const Pick = ({ on, label, onClick, children, wide }: { on: boolean; label: string; onClick(): void; children: ReactNode; wide?: boolean }) => (
  <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={`pick h-11 shrink-0 ${wide ? "w-[60px]" : "w-11"}`} data-tight>{children}</button>
);
