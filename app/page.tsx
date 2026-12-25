import { Footer } from "@/components/footer";
import { Hero } from "@/components/landing/hero";
import { LandingNav } from "@/components/landing/nav";
import { Problem } from "@/components/landing/problem";
import { Developers, Features, FinalCta, HowItWorks, Questions } from "@/components/landing/sections";

export default function Landing() {
  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-bg">Skip to content</a>
      <LandingNav />
      <main id="content"><Hero /><Problem /><HowItWorks /><Features /><Developers /><Questions /><FinalCta /></main>
      <Footer />
    </>
  );
}
