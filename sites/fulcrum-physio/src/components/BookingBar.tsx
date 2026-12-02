import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { BOOKING, CHAPTERS, FLOW } from "@/site.config";
import { groupsOf, pickLabel } from "@/booking/types";
import { useBooking } from "@/context/booking";

/**
 * The always-there call to action: a bar in the thumb zone on phones, a pill
 * on desktop. It waits until the opening scene has played, names what you've
 * picked so far, and steps aside on the booking chapter and the footer.
 */
export function BookingBar() {
  const { picks, started, openSheet, sheetOpen } = useBooking();
  const [show, setShow] = useState(false);

  // Section edges are measured in page coordinates on load and resize, never
  // while scrolling — reading layout mid-scroll makes the browser redo it.
  useEffect(() => {
    let marks = { first: Infinity, bookTop: Infinity, bookBottom: -Infinity, footerTop: Infinity };
    const measure = () => {
      const abs = (el: Element | null | undefined) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
      };
      const first = abs(document.getElementById(CHAPTERS[0].id));
      const book = abs(document.getElementById("book"));
      const footer = abs(document.querySelector("footer"));
      marks = {
        first: first?.top ?? Infinity,
        bookTop: book?.top ?? Infinity,
        bookBottom: book?.bottom ?? -Infinity,
        footerTop: footer?.top ?? Infinity,
      };
    };
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY;
      const vh = window.innerHeight;
      const pastHero = marks.first - y < vh * 0.9;
      const onBook = marks.bookTop - y < vh * 0.85 && marks.bookBottom - y > 0;
      const onFooter = marks.footerTop - y < vh;
      setShow(pastHero && !onBook && !onFooter);
    };
    const onScroll = () => (raf ||= requestAnimationFrame(update));
    const remeasure = () => {
      measure();
      onScroll();
    };
    measure();
    update();
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", remeasure);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", remeasure);
    };
  }, []);

  const label = groupsOf(FLOW)
    .map((g) => pickLabel(FLOW, g.key, picks[g.key]))
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ");

  return (
    <AnimatePresence>
      {show && !sheetOpen && (
        <motion.div
          className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 md:inset-x-auto md:bottom-8 md:right-8"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <button
            type="button"
            data-booking-bar
            onClick={() => openSheet()}
            className="group flex w-full items-center justify-between gap-4 rounded-[14px] bg-noir py-2 pl-5 pr-2 text-left text-ivory shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)] ring-1 ring-ivory/15 md:w-auto md:min-w-[340px]"
          >
            <span className="min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={started ? "picked" : "idle"}
                  className="block"
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  <span className="block text-[12.5px] font-semibold text-silk">
                    {started ? BOOKING.barStarted : BOOKING.barIdle.title}
                  </span>
                  <span className="block truncate text-[14.5px]">
                    {started && label ? label : BOOKING.barIdle.line}
                  </span>
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="flex h-12 shrink-0 items-center gap-2 rounded-[10px] bg-silk px-5 text-[15px] font-semibold text-noir transition-colors group-hover:bg-ivory">
              Book <ArrowUpRight size={16} strokeWidth={2} />
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
