import { MotionConfig } from "framer-motion";
import { useEffect } from "react";
import { Aftercare } from "./Aftercare";
import { Artists } from "./Artists";
import { Book } from "./Book";
import { BookingBar } from "./BookingBar";
import { BookingSheet } from "./BookingSheet";
import { Footer } from "./Footer";
import { Hero } from "./Hero";
import { InkLine } from "./InkLine";
import { Nav } from "./Nav";
import { Process } from "./Process";
import { Studio } from "./Studio";
import { Styles } from "./Styles";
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
          Skip to booking a consult
        </a>
        <Preloader bg="#0d0c0b" accent="#ff7a5c">
          <span className="inline-block origin-center scale-[0.7] sm:scale-100">
            <Wordmark size={72} tone="light" />
          </span>
        </Preloader>
        <ScrollBar className="bg-candy" />
        <Cursor />
        <Nav />
        <main>
          <Hero />
          {/* everything after the opening shares one ink line */}
          <div className="relative">
            <InkLine />
            <Studio />
            <Styles />
            <Artists />
            <Process />
            <Aftercare />
            <Book />
          </div>
        </main>
        <Footer />
        <BookingBar />
        <BookingSheet />
      </BookingProvider>
    </MotionConfig>
  );
}
