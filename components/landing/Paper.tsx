import type { ReactNode } from "react";
import { Head } from "@/components/cast/Head";
import { Someone } from "@/components/cast/Someone";
import type { Look } from "@/lib/looks";
import { APP_URL, SITE_NAME } from "@/lib/site";
import Footer from "./sections/Footer";

export type Part = { h: string; says: ReactNode[] };
export const Joel = () => <a href="https://x.com/HeIsJoel0x">@HeIsJoel0x on X</a>;

/** A page that is only words. */
export default function Paper({ title, lead, changed, look, parts }: { title: string; lead: string; changed: string; look: Pick<Look, "face" | "metal">; parts: Part[] }) {
  return (
    <>
      <main className="paper">
        <header className="paper-nav">
          <a href="/" className="flex h-11 items-center gap-2.5" aria-label={SITE_NAME}>
            <svg aria-hidden viewBox="30 30 180 192" className="h-10 w-10 overflow-visible"><Head look={{ face: "smile", metal: "copper" }} /></svg>
            <span className="font-display text-[25px] font-black tracking-[-0.045em] max-[350px]:text-[20px]">{SITE_NAME}</span>
          </a>
          <a href={APP_URL} className="fat" data-small>Open</a>
        </header>
        <div className="paper-top">
          <div>
            <h1 className="big">{title}</h1>
            <p>{lead}</p>
          </div>
          <Someone look={look} act="stand" size="100%" className="paper-who" />
        </div>
        <div className="paper-list">
          {parts.map((p) => (
            <section key={p.h}>
              <h2>{p.h}</h2>
              <div>{p.says.map((s, i) => <p key={i}>{s}</p>)}</div>
            </section>
          ))}
          <p className="paper-changed">Last changed {changed}.</p>
        </div>
      </main>
      <Footer away />
    </>
  );
}
