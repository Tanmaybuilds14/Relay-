import { MarketingFooter } from "./_marketing/footer";
import { Hero } from "./_marketing/hero";
import { MarketingNav } from "./_marketing/nav";
import {
  ClosingCta,
  Features,
  HowItWorks,
  Reliability,
} from "./_marketing/sections";

export default function LandingPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-background">
      <MarketingNav />
      <main>
        <Hero />
        <Features />
        <HowItWorks />
        <Reliability />
        <ClosingCta />
      </main>
      <MarketingFooter />
    </div>
  );
}
