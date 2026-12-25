"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CardEditor } from "@/components/app/Card";
import { ArrowRightIcon } from "@/components/app/icons";
import { Sky } from "@/components/sky/Sky";
import { placeOf } from "@/components/sky/skies";
import { carryCard } from "@/lib/app/carried";
import type { Look } from "@/lib/looks";
import { APP_URL } from "@/lib/site";

/** Make one here, and it is yours when you go in. The whole place is under the sky you pick. */
export default function YourCard() {
  const router = useRouter();
  const [name, setName] = useState(""), [look, setLook] = useState<Look>({ face: "shades", metal: "violet", sky: "dunes" });
  const go = () => { carryCard(name.trim(), look); router.push(APP_URL); };
  return (
    <section id="card">
      <Sky place={placeOf(look.sky)} className="flex min-h-[100svh] items-center py-24">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1fr_440px]">
          <div>
            <h2 className="max-w-[8ch] font-display text-[clamp(52px,8.4vw,116px)] font-bold leading-[0.9] tracking-[-0.03em]">{name.trim() ? `Hi, ${name.trim()}.` : "This one's you."}</h2>
            <p className="mt-6 max-w-[27ch] text-[clamp(18px,1.7vw,22px)] font-medium leading-snug opacity-80">Pick a colour, something to wear, and a sky to live under. It&apos;s what people see when your money lands.</p>
          </div>
          <CardEditor look={look} onLook={setLook} name={name} onName={setName}>
            <button type="button" onClick={go} className="btn mt-6 w-full">Keep this one<ArrowRightIcon /></button>
          </CardEditor>
        </div>
      </Sky>
    </section>
  );
}
