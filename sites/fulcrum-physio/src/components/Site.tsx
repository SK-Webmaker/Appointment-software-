import { MotionConfig } from "framer-motion";
import { useEffect } from "react";
import { Book } from "./Book";
import { BookingBar } from "./BookingBar";
import { BookingSheet } from "./BookingSheet";
import { Footer } from "./Footer";
import { Clinic } from "./Clinic";
import { Goniometer } from "./Goniometer";
import { Hero } from "./Hero";
import { Nav } from "./Nav";
import { Road } from "./Road";
import { Services } from "./Services";
import { Where } from "./Where";
import { Wordmark } from "./Logo";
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
          href="#book"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-full focus:bg-noir focus:px-5 focus:py-3 focus:text-ivory"
        >
          Skip to booking a visit
        </a>
        <Preloader bg="#121512" accent="#d4ff3f">
          <span className="inline-block origin-center scale-[0.7] sm:scale-100">
            <Wordmark size={72} tone="light" />
          </span>
        </Preloader>
        <ScrollBar className="bg-candy" />
        <Cursor />
        <Nav />
        <Goniometer />
        <main>
          <Hero />
          <Where />
          <Road />
          <Services />
          <Clinic />
          <Book />
        </main>
        <Footer />
        <BookingBar />
        <BookingSheet />
      </BookingProvider>
    </MotionConfig>
  );
}
