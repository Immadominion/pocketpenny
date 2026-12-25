import { useEffect, useState, type RefObject } from "react";
import { still } from "./frame";

/** How big a part of the page is, and whether this person wants it to stand still. */
export function useBox(ref: RefObject<HTMLElement | null>, w = 1440, h = 800) {
  const [box, setBox] = useState({ w, h, flat: false });
  useEffect(() => {
    const el = ref.current!, put = () => setBox((b) => (b.w === el.offsetWidth && b.h === el.offsetHeight && b.flat === still() ? b : { w: el.offsetWidth, h: el.offsetHeight, flat: still() }));
    const ro = new ResizeObserver(put);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return box;
}
