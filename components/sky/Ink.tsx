/** Where a drawing is. scripts/ink.mjs draws them all. */
export const inked = (name: string) => `/ink/${name}.svg`;
/** One that fills whatever it is in, from the ground up. `first`: it is what people came to see. */
export const Ink = ({ name, first, className = "wall" }: { name: string; first?: boolean; className?: string }) => <img src={inked(name)} alt="" fetchPriority={first ? "high" : undefined} decoding="async" draggable={false} className={className} />;
