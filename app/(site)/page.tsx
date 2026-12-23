import Hero from "@/components/landing/Hero";
import HowItWorks from "@/components/landing/sections/HowItWorks";
import Money from "@/components/landing/sections/Money";
import FAQ from "@/components/landing/sections/FAQ";
import FinalCTA from "@/components/landing/sections/FinalCTA";
import Footer from "@/components/landing/sections/Footer";

export default function Page() {
  return (
    <main>
      <Hero />
      <HowItWorks />
      <Money />
      <FAQ />
      <FinalCTA />
      <Footer />
    </main>
  );
}
