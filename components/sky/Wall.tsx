/** A painted wall that fills whatever it is in, in the smallest file that does. */
export type Painted = "wide" | "night" | "noon" | "dusk" | "sea" | "dunes" | "beach" | "snow" | "rain";
/** The files of one, smallest first, and how wide it is drawn. A wall is 16 by 9, and covers what it is in. */
export const files = (name: string, kind: string, small: boolean) => `${small ? `/wall/${name}-s.${kind} 880w, ` : ""}/wall/${name}-m.${kind} 1500w, /wall/${name}.${kind} 2400w`;
export const COVERS = "max(100vw, 139vh)", UPRIGHT = "(max-aspect-ratio: 1/1), (max-width: 719px)";
export function Wall({ name, small, tall, first, className = "" }: { name: Painted; /** on a card */ small?: boolean; /** another painting of it, for windows that are higher than wide */ tall?: string; /** it is what people came to see */ first?: boolean; className?: string }) {
  const sizes = small ? "440px" : COVERS, withSmall = name !== "wide";
  return (
    <picture>
      {tall && ["avif", "webp"].map((k) => <source key={k} media={UPRIGHT} type={`image/${k}`} srcSet={`/wall/${tall}.${k}`} />)}
      <source type="image/avif" srcSet={files(name, "avif", withSmall)} sizes={sizes} />
      <img src={`/wall/${name}-m.webp`} srcSet={files(name, "webp", withSmall)} sizes={sizes} alt="" fetchPriority={first ? "high" : undefined} decoding="async" draggable={false} className={`wall ${className}`} />
    </picture>
  );
}
