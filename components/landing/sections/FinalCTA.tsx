import Image from "next/image";
import { PayLine } from "../PayLine";

export default function FinalCTA() {
  return (
    <section id="start" className="relative flex min-h-[92svh] flex-col items-center px-5 pt-[13vh] text-center">
      <Image src="/brand/bridge.jpg" alt="" fill sizes="100vw" className="object-cover object-[36%_100%] md:object-[50%_100%]" />
      <h2 className="relative font-display text-[clamp(56px,11vw,158px)] font-bold uppercase leading-[0.88] tracking-[-0.02em]">Who do<br />you owe?</h2>
      <div className="relative mt-9 w-full max-w-[540px]"><PayLine /></div>
    </section>
  );
}
