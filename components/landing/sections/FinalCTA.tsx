import Image from "next/image";
import { APP_URL, CHAT_URL, SITE_NAME, START } from "@/lib/site";
import { ArrowRight } from "./icons";
import { Reveal } from "./Reveal";
import { Container, Section } from "./ui";

export default function FinalCTA() {
  return (
    <Section id="start" full className="bg-bone">
      <Container>
        <div className="relative flex min-h-[560px] flex-col items-center overflow-hidden rounded-[32px] px-6 pt-14 text-center md:min-h-[620px] md:pt-16">
          <Image
            src="/brand/bridge.jpg"
            alt=""
            fill
            sizes="(max-width: 1152px) 100vw, 1112px"
            className="object-cover object-[36%_100%] md:object-[50%_100%]"
          />
          <Reveal className="relative">
            <h2 className="font-display text-[clamp(44px,8vw,92px)] font-bold uppercase leading-[0.92] tracking-tight text-ink">
              Just text {SITE_NAME}.
            </h2>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a
                href={START.href}
                className="press group inline-flex items-center justify-center gap-2 rounded-full bg-jade-600 px-7 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-jade-700"
              >
                {START.label}
                <ArrowRight className="arrow-slide h-4 w-4" />
              </a>
              {CHAT_URL && (
                <a
                  href={APP_URL}
                  className="press inline-flex items-center justify-center rounded-full border border-ink/10 bg-white/70 px-7 py-3.5 text-sm font-semibold text-ink backdrop-blur hover:bg-white"
                >
                  Open the app
                </a>
              )}
            </div>
          </Reveal>
        </div>
      </Container>
    </Section>
  );
}
