import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";
import { ArrowUpRight, Phone } from "lucide-react";
import { useEffect, useState } from "react";
import { BOOKING, CHAPTERS, FLOW, SITE } from "@/site.config";
import { groupsOf, pickLabel } from "@/booking/types";
import { useBooking } from "@/context/booking";

/** A small wheel that rolls as the page scrolls. */
function Wheel() {
  const { scrollY } = useScroll();
  const rotate = useTransform(scrollY, (v) => v * 0.45);
  return (
    <motion.span className="block h-10 w-10 shrink-0" style={{ rotate }} aria-hidden="true">
      <svg viewBox="0 0 40 40" className="h-full w-full">
        <circle cx="20" cy="20" r="17.5" fill="none" stroke="currentColor" strokeWidth="3" />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <line
              key={i}
              x1="20"
              y1="20"
              x2={(20 + Math.cos(a) * 16).toFixed(2)}
              y2={(20 + Math.sin(a) * 16).toFixed(2)}
              stroke="currentColor"
              strokeWidth="1.1"
            />
          );
        })}
        <circle cx="20" cy="20" r="3.6" fill="currentColor" />
      </svg>
    </motion.span>
  );
}

/**
 * The always-there booking: a thumb bar on phones (call, or book in), a
 * pill with a rolling wheel on desktop. It waits until the opening scene
 * has played, names what you've picked so far, and steps aside on the
 * booking chapter and the footer.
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
    .slice(0, 2)
    .join(" · ");

  return (
    <AnimatePresence>
      {show && !sheetOpen && (
        <motion.div
          className="fixed inset-x-3 bottom-[max(2.6rem,env(safe-area-inset-bottom))] z-40 flex gap-2 md:inset-x-auto md:bottom-8 md:right-8"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <a
            href={SITE.phoneHref}
            aria-label={`Call ${SITE.phone}`}
            className="grid h-[60px] w-[60px] shrink-0 place-items-center rounded-full bg-noir text-silk shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)] ring-1 ring-ivory/15 md:hidden"
          >
            <Phone size={22} />
          </a>
          <button
            type="button"
            data-booking-bar
            onClick={() => openSheet()}
            className="group flex h-[60px] min-w-0 flex-1 items-center justify-center gap-3 rounded-full bg-silk px-4 text-left text-noir shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)] md:h-auto md:min-w-[380px] md:flex-none md:justify-between md:bg-noir md:py-2 md:pl-4 md:pr-2 md:text-ivory md:ring-1 md:ring-ivory/15"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="md:text-silk">
                <Wheel />
              </span>
              <span className="text-[16px] font-bold md:hidden">{BOOKING.cta}</span>
              <span className="hidden min-w-0 md:block">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={started ? "picked" : "idle"}
                    className="block"
                    initial={{ y: 10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -10, opacity: 0 }}
                    transition={{ duration: 0.3 }}
                  >
                    <span className="block truncate text-[12.5px] font-semibold text-silk">
                      {started ? BOOKING.barStarted : BOOKING.barIdle.title}
                    </span>
                    <span className="block truncate text-[14.5px]">
                      {started && label ? label : BOOKING.barIdle.line}
                    </span>
                  </motion.span>
                </AnimatePresence>
              </span>
            </span>
            <span className="hidden h-11 shrink-0 items-center gap-1.5 rounded-full bg-silk md:flex px-4 text-[15px] font-bold text-noir transition-colors group-hover:bg-ivory">
              {BOOKING.short} <ArrowUpRight size={16} strokeWidth={2.2} />
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
