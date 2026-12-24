"use client";

import Image from "next/image";
import homeShot from "@/public/brand/home.webp";
import { useState } from "react";
import { Bubble } from "@/components/chat/Bubble";
import { LimitDial } from "@/components/LimitDial";
import { APP_URL, SAMPLE_EUROS, SITE_NAME } from "@/lib/site";
import { ArrowUpIcon } from "@/components/app/icons";
import { ArrowRight } from "./icons";
import { Reveal } from "./Reveal";
import { Container, Section } from "./ui";

export default function Money() {
  const [limit, setLimit] = useState(50);

  return (
    <Section id="money" stage dwell className="bg-bone">
      <Container>
        <div className="grid grid-cols-2 gap-3 md:auto-rows-[152px] md:grid-cols-4 md:gap-4">
          {/* what the money does */}
          <Reveal className="col-span-2 md:row-span-2">
            <div className="flex h-full min-h-[280px] flex-col justify-between rounded-[28px] bg-jade-600 p-7 text-white">
              <p className="flex items-center gap-3 text-[34px] font-bold leading-none tracking-[-0.03em]">
                $20
                <ArrowRight className="h-6 w-6 text-white/70" />
                {SAMPLE_EUROS}
              </p>
              <h2 className="font-display text-[32px] font-semibold leading-[1.04] tracking-tight md:text-[40px]">
                Leaves in dollars.
                <br />
                Lands in euros.
              </h2>
            </div>
          </Reveal>

          {/* the app itself, peeking up from the bottom */}
          <Reveal delay={70} className="col-span-2 md:row-span-2">
            <a
              href={APP_URL}
              aria-label={`Open ${SITE_NAME}`}
              className="press relative block h-full min-h-[320px] overflow-hidden rounded-[28px] bg-[linear-gradient(180deg,#84bde3,#c4dbe1_62%,#ece3cf)]"
            >
              <div className="absolute left-1/2 top-[58px] w-[270px] -translate-x-1/2 overflow-hidden rounded-t-[36px] border-[7px] border-b-0 border-night bg-[#F1F1F1] shadow-[0_24px_60px_-24px_rgba(20,24,28,0.45)]">
                <Image src={homeShot} alt="" sizes="270px" className="block w-full" />
              </div>
            </a>
          </Reveal>

          {/* the limit */}
          <Reveal delay={140} className="col-span-2 md:row-span-2">
            <div className="flex h-full flex-col justify-between gap-8 rounded-[28px] border border-ink/10 bg-white p-7">
              <LimitDial value={limit} onChange={setLimit} />
              <div>
                <h2 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-ink">
                  Just say yes.
                </h2>
                <p className="mt-2 max-w-[36ch] text-[17px] leading-relaxed text-ink/65">
                  Up to this much a day. Above it, {SITE_NAME} asks for Face ID.
                </p>
              </div>
            </div>
          </Reveal>

          {/* what Maya sees */}
          <Reveal delay={210} className="col-span-2 md:col-span-1 md:row-span-2">
            <div className="flex h-full min-h-[240px] flex-col justify-end rounded-[28px] bg-[#E9F3FA] p-5 pl-6">
              <Bubble side="them" tone="white" className="w-full">
                <div className="p-4 pb-5">
                  <p className="text-[15px] text-ink/55">Leo sent you</p>
                  <p className="mt-1 text-[36px] font-bold leading-none tracking-[-0.03em]">{SAMPLE_EUROS}</p>
                  <p className="mt-2 text-[17px]">For dinner</p>
                </div>
              </Bubble>
            </div>
          </Reveal>

          <Reveal delay={280} className="col-span-1">
            <div className="grid h-full min-h-[152px] place-items-center rounded-[28px] bg-[linear-gradient(180deg,#5c9fd6,#b9d9ee)]">
              <Image src="/brand/coin.webp" alt="" width={236} height={236} className="w-[118px]" />
            </div>
          </Reveal>

          <Reveal delay={350} className="col-span-1">
            <a
              href={APP_URL}
              className="press group flex h-full min-h-[152px] flex-col justify-between rounded-[28px] border border-ink/10 bg-white p-5"
            >
              <span aria-hidden className="flex h-[52px] items-center justify-between gap-2 rounded-full bg-mist pl-5 pr-1.5 text-[17px] text-ink">
                send maya 20
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-night text-white">
                  <ArrowUpIcon className="h-5 w-5" />
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[17px] font-bold text-jade-600">
                Open the app
                <ArrowRight className="arrow-slide h-4 w-4" />
              </span>
            </a>
          </Reveal>
        </div>
      </Container>
    </Section>
  );
}
