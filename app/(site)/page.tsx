import { connection } from "next/server";
import Hero from "@/components/landing/Hero";
import FAQ from "@/components/landing/sections/FAQ";
import FinalCTA from "@/components/landing/sections/FinalCTA";
import Footer from "@/components/landing/sections/Footer";
import Limit from "@/components/landing/sections/Limit";
import Stickers from "@/components/landing/sections/Stickers";
import HowItWorks from "@/components/landing/sections/HowItWorks";
import Voice from "@/components/landing/sections/Voice";
import YourCard from "@/components/landing/sections/YourCard";
import Yours from "@/components/landing/sections/Yours";
import { worksIn } from "@/lib/apps/live";

export default async function Page() {
  // which apps are on is this server's to say, not the build's
  await connection();
  const on = worksIn();
  return (
    <>
      <main>
        <Hero />
        <HowItWorks />
        <div>
          <Stickers on={on} />
          <Voice />
        </div>
        <YourCard />
        <Limit />
        <Yours />
        <FAQ on={on} />
        <FinalCTA />
      </main>
      <Footer />
    </>
  );
}
