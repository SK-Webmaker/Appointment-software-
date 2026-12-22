import { MotionConfig } from "framer-motion";
import { useEffect } from "react";
import { Book } from "./Book";
import { BookingBar } from "./BookingBar";
import { BookingSheet } from "./BookingSheet";
import { Check } from "./Check";
import { Footer } from "./Footer";
import { Hero } from "./Hero";
import { How } from "./How";
import { Mark } from "./Logo";
import { Menu } from "./Menu";
import { Nav } from "./Nav";
import { Shop } from "./Shop";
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
          href="#book"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-full focus:bg-noir focus:px-5 focus:py-3 focus:text-ivory"
        >
          Skip to booking
        </a>
        <Preloader bg="#101419" accent="#ff6a2b">
          <span className="flex flex-col items-center gap-4 text-silk">
            <Mark className="h-auto w-[120px] sm:w-[150px]" />
            <span className="font-display text-[40px] font-[850] uppercase leading-none tracking-[0.01em] text-ivory sm:text-[52px]">
              Spokehouse
            </span>
          </span>
        </Preloader>
        <ScrollBar className="bg-silk" />
        <Cursor color="#ff6a2b" />
        <Nav />
        <main>
          <Hero />
          <Menu />
          <Check />
          <How />
          <Work />
          <Shop />
          <Book />
        </main>
        <Footer />
        <BookingBar />
        <BookingSheet />
      </BookingProvider>
    </MotionConfig>
  );
}
