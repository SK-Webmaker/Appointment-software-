import { MotionConfig } from "framer-motion";
import { useEffect } from "react";
import { Book } from "./Book";
import { BookingBar } from "./BookingBar";
import { BookingSheet } from "./BookingSheet";
import { Footer } from "./Footer";
import { Breaks } from "./Breaks";
import { Day } from "./Day";
import { Hero } from "./Hero";
import { Lessons } from "./Lessons";
import { Swell } from "./Swell";
import { Nav } from "./Nav";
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
          Skip to booking a lesson
        </a>
        <Preloader bg="#062a33" accent="#ff8fa9">
          <span className="inline-block origin-center scale-[0.7] sm:scale-100">
            <Wordmark size={60} tone="light" />
          </span>
        </Preloader>
        <ScrollBar className="bg-candy" />
        <Cursor />
        <Nav />
        <Swell />
        <main>
          <Hero />
          <Lessons />
          <Breaks />
          <Day />
          <Book />
        </main>
        <Footer />
        <BookingBar />
        <BookingSheet />
      </BookingProvider>
    </MotionConfig>
  );
}
