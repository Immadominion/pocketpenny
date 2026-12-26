"use client";

import { useEffect, useRef } from "react";
import { Head } from "@/components/cast/Head";
import { Someone, type Handle } from "@/components/cast/Someone";
import { AT_BOWL, AT_TAIL, Tube } from "@/components/cast/Tube";
import { onFrame, still } from "@/lib/motion/frame";
import { onScroll } from "@/lib/motion/scroll";
import { APP_URL, SITE_NAME } from "@/lib/site";
import { Bit } from "./bits/Bit";

const LINKS = [["How it works", "#how-it-works"], ["Your card", "#card"], ["Questions", "#faq"]] as const;
/** Where on the ring the runner turns round, in degrees. 0 is the right, -90 the top. On a wide window it is before the button. */
const FROM = -164, TO = -88, FAR = -38, RING = 419;

export default function Hero() {
  const root = useRef<HTMLElement>(null), at = useRef<HTMLDivElement>(null), runner = useRef<HTMLDivElement>(null), penny = useRef<Handle>(null), eye = useRef<Handle>(null);

  useEffect(() => {
    const ring = at.current!, el = runner.current!;
    let u = ring.offsetWidth / 1_000, dir = 1, a = FROM + 40, run = 0, wait = 0;
    const put = () => { const r = (a * Math.PI) / 180; el.style.transform = `translate3d(${((500 + Math.cos(r) * RING) * u).toFixed(2)}px,${((500 + Math.sin(r) * RING) * u).toFixed(2)}px,0) rotate(${(a + 90).toFixed(2)}deg)`; };
    const ro = new ResizeObserver(() => { u = ring.offsetWidth / 1_000; put(); });
    ro.observe(ring);
    if (still()) { a = -112; put(); return () => ro.disconnect(); }
    let off = () => {};
    const tick = (_: number, dt: number) => {
      if (wait > 0) { wait -= dt; if (wait <= 0) { dir = -dir; penny.current?.turn(dir < 0); penny.current?.act("run", "smile"); } put(); return; }
      const step = 40 * dt;
      a += dir * step; run += step;
      // a leg's length at a time, however big it is drawn
      penny.current?.stride(run / 21);
      if ((dir > 0 && a > (window.innerWidth < 768 ? FAR : TO)) || (dir < 0 && a < FROM)) { wait = 1.1; penny.current?.act(dir > 0 ? "wave" : "cheer", "grin"); }
      put();
    };
    const io = new IntersectionObserver(([e]) => { off(); off = e.isIntersecting ? onFrame(tick) : () => {}; });
    io.observe(root.current!);
    const layers = [...root.current!.querySelectorAll<HTMLElement>("[data-slow]")];
    const stop = onScroll(root.current!, ({ top }) => { for (const l of layers) l.style.transform = `translate3d(0,${(-top * Number(l.dataset.slow)).toFixed(1)}px,0)`; });
    return () => { off(); io.disconnect(); ro.disconnect(); stop(); };
  }, []);

  return (
    <section ref={root} className="hero">
      <header className="site-nav">
        <a href="#" className="flex h-11 items-center gap-2.5" aria-label={SITE_NAME}>
          <svg aria-hidden viewBox="30 30 180 192" className="h-10 w-10 overflow-visible"><Head look={{ face: "smile", metal: "copper" }} /></svg>
          <span className="font-display text-[25px] font-black tracking-[-0.045em] max-[350px]:text-[20px]">{SITE_NAME}</span>
        </a>
        <nav className="ml-[4vw] mr-auto hidden items-center gap-8 whitespace-nowrap text-[17px] font-bold md:flex">{LINKS.map(([l, href]) => <a key={l} href={href} className="site-link">{l}</a>)}</nav>
        <a href={APP_URL} className="fat" data-small>Open<span className="hidden sm:inline md:hidden lg:inline">&nbsp;{SITE_NAME}</span></a>
      </header>

      <div className="hero-at" data-slow="0.28">
        <div ref={at} className="hero-ring">
          <svg aria-hidden viewBox="0 0 1000 1000" className="hero-hole"><circle cx="500" cy="500" r="130" fill="#6C46DB" /></svg>
          <Someone ref={eye} look={{ face: "smile", metal: "violet" }} bare size="33%" className="hero-eye" />
          <svg aria-hidden viewBox="0 0 1000 1000" className="absolute inset-0 h-full w-full overflow-visible"><Tube d={AT_BOWL} w={104} /><Tube d={AT_TAIL} w={104} /></svg>
          <div ref={runner} className="hero-runner"><Someone ref={penny} look={{ face: "smile", metal: "copper" }} act="run" watch={false} size="100%" /></div>
        </div>
      </div>

      <Someone look={{ face: "flower", metal: "rose" }} seed={3} act="hang" mouth="grin" className="hero-top" />
      <Bit kind="plus" fill="#FFC42E" className="hero-b1" /><Bit kind="blob" fill="#00B368" className="hero-b2" /><Bit kind="ring" fill="#fff" className="hero-b3" /><Bit kind="plus" fill="#fff" className="hero-b4" />

      <div className="hero-words" data-slow="-0.12">
        <h1>
          <span>Got</span> <span>their @?</span> <span>Send them</span>{" "}
          <span>money.<Someone look={{ face: "cap", metal: "gold" }} seed={1} act="point" size="0.74em" shoes="#0B4FE0" className="hero-gold" /></span>
        </h1>
        <a href={APP_URL} className="fat mt-[3.4vh]">Send money</a>
      </div>
    </section>
  );
}
