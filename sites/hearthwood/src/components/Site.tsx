import { MotionConfig } from "framer-motion";
import { useEffect } from "react";
import { Book } from "./Book";
import { BookingBar } from "./BookingBar";
import { BookingSheet } from "./BookingSheet";
import { Footer } from "./Footer";
import { Courses } from "./Courses";
import { Embers } from "./Embers";
import { Fire } from "./Fire";
import { Hero } from "./Hero";
import { Menu } from "./Menu";
import { Room } from "./Room";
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
          Skip to booking a table
        </a>
        <Preloader bg="#110d0a" accent="#ff8a4c">
          <span className="inline-block origin-center scale-[0.7] sm:scale-100">
            <Wordmark size={72} tone="light" />
          </span>
        </Preloader>
        <ScrollBar className="bg-candy" />
        <Cursor />
        <Nav />
        <Embers />
        <main>
          <Hero />
          <Fire />
          <Courses />
          <Menu />
          <Room />
          <Book />
        </main>
        <Footer />
        <BookingBar />
        <BookingSheet />
      </BookingProvider>
    </MotionConfig>
  );
}
