import { MotionConfig } from "framer-motion";
import { useEffect } from "react";
import { About } from "./About";
import { BookingBar } from "./BookingBar";
import { BookingSheet } from "./BookingSheet";
import { Footer } from "./Footer";
import { Hero } from "./Hero";
import { Know } from "./Know";
import { Mark } from "./Logo";
import { Nav } from "./Nav";
import { Quote } from "./Quote";
import { Results } from "./Results";
import { Reviews } from "./Reviews";
import { Services } from "./Services";
import { Work } from "./Work";
import { Cursor } from "./fx/Cursor";
import { Preloader } from "./fx/Preloader";
import { ScrollBar } from "./fx/ScrollBar";
import { BookingProvider } from "@/context/booking";
import { settleHashJump, startSmoothScroll } from "@/lib/smooth";

/** The whole page, chapter by chapter. Composition only. */
export function Site() {
  useEffect(() => {
    const stopSmooth = startSmoothScroll();
    const stopHash = settleHashJump();
    return () => {
      stopHash();
      stopSmooth();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <BookingProvider>
        <a
          href="#quote"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-[6px] focus:bg-noir focus:px-5 focus:py-3 focus:text-ivory"
        >
          Skip to a free quote
        </a>
        <Preloader bg="#061a2c" accent="#4fbfff">
          <span className="flex flex-col items-center gap-4 text-silk">
            <Mark className="h-auto w-[150px] sm:w-[190px]" />
            <span className="wide font-display text-[28px] font-[850] uppercase leading-none tracking-[-0.02em] text-ivory sm:text-[34px]">
              Bayside
            </span>
          </span>
        </Preloader>
        <ScrollBar className="bg-candy" />
        <Cursor />
        <Nav />
        <main>
          <Hero />
          <Results />
          <Services />
          <Work />
          <About />
          <Know />
          <Reviews />
          <Quote />
        </main>
        <Footer />
        <BookingBar />
        <BookingSheet />
      </BookingProvider>
    </MotionConfig>
  );
}
