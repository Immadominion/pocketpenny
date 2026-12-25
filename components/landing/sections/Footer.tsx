import { Coin } from "@/components/coin/Coin";
import { REAL } from "@/lib/mode";
import { APP_URL, CHAT_URL, SITE_NAME } from "@/lib/site";

const LINKS = [["How it works", "#how-it-works"], ["Your card", "#card"], ["Your limit", "#limit"], ["Questions", "#faq"], ["Open the app", APP_URL], ...(CHAT_URL ? [[`${SITE_NAME} on Telegram`, CHAT_URL]] : [])];
const CROWD = [{ face: "cap", metal: "gold" }, { face: "flower", metal: "rose" }, { face: "phones", metal: "blue" }, { face: "crown", metal: "violet" }, { face: "glasses", metal: "jade" }, { face: "tophat", metal: "silver" }] as const;

export default function Footer() {
  return (
    <footer className="relative bg-[#16171B] text-white">
      <div aria-hidden className="absolute inset-x-0 bottom-full mx-auto flex max-w-6xl justify-between px-5 sm:justify-end sm:gap-6">
        {CROWD.map((c) => <span key={c.metal} className="winks"><Coin look={c} size="clamp(38px,5.4vw,70px)" className="translate-y-[4px]" /></span>)}
      </div>
      <div className="mx-auto flex max-w-6xl flex-col gap-9 px-5 py-14 md:flex-row md:items-end md:justify-between">
        <p className="font-display text-[clamp(44px,7vw,92px)] font-bold leading-none tracking-[-0.03em]">{SITE_NAME}</p>
        <ul className="flex flex-wrap gap-x-7 md:max-w-[420px] md:justify-end">{LINKS.map(([l, href]) => <li key={l}><a href={href} className="inline-flex h-11 items-center text-[16px] font-medium text-white/65 hover:text-white">{l}</a></li>)}</ul>
      </div>
      <p className="mx-auto max-w-6xl px-5 pb-8 text-[14px] text-white/45">© {new Date().getFullYear()} {SITE_NAME}{REAL ? "" : ". Practice money, for now."}</p>
    </footer>
  );
}
