import Image from "next/image";
import { SITE_NAME, START } from "@/lib/site";
import { Container } from "./ui";

const links = [
  { l: "How it works", href: "#how-it-works" },
  { l: "Your limit", href: "#money" },
  { l: "Questions", href: "#faq" },
  { l: START.label, href: START.href },
];

export default function Footer() {
  return (
    <footer className="border-t border-ink/10 bg-bone-200">
      <Container className="flex flex-col gap-8 py-14 md:flex-row md:items-center md:justify-between">
        <a href="#" className="flex items-center gap-2.5">
          <Image src="/brand/coin.webp" alt="" width={36} height={36} className="h-9 w-9 object-contain" />
          <span className="font-display text-2xl font-bold leading-none tracking-tight text-ink">{SITE_NAME}</span>
        </a>
        <ul className="flex flex-wrap gap-x-7 gap-y-1">
          {links.map(({ l, href }) => (
            <li key={l}>
              <a href={href} className="inline-block py-2 text-sm font-medium text-ink/65 transition-colors hover:text-ink">
                {l}
              </a>
            </li>
          ))}
        </ul>
      </Container>
      <div className="bg-ink text-bone">
        <Container className="flex items-center justify-between gap-4 py-6 text-xs text-bone/60">
          <p>By invitation, for now.</p>
          <p>© {new Date().getFullYear()} {SITE_NAME}</p>
        </Container>
      </div>
    </footer>
  );
}
