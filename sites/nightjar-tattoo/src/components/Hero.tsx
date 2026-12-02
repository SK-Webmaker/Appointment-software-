import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDown } from "lucide-react";
import { useEffect, useState } from "react";
import { useRef } from "react";
import { Img } from "./Img";
import { Magnetic } from "./fx/Magnetic";
import { SplitText } from "./fx/SplitText";
import { useIntroDone } from "./fx/intro";
import { useOffscreen } from "./fx/offscreen";
import { BOOKING, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";
import { openStatus } from "@/lib/slots";

/** The lens is drawn at its full-screen size and scaled down, so it's sharp when it opens. */
export const HERO_SIZES = "150vmax";
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The opening scene. The studio's name is drawn in outline, stroke by stroke,
 * like a stencil going on; the work waits inside a small round lens ringed
 * with stitches. Scroll and you fly through the letters as the lens opens
 * until the studio fills the screen, then the promise comes up over it.
 * Transforms and opacity only.
 */
export function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { openSheet } = useBooking();
  const intro = useIntroDone();
  const reduce = useReducedMotionSafe();
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => setStatus(openStatus().text), []);
  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });

  // the lens: a circle the size of the screen's diagonal, scaled down to a
  // small round window; scroll opens it to cover everything
  // (the lens element is 150vmax across, always at least the diagonal)
  const [fit, setFit] = useState({ start: 0.2, end: 0.95 });
  useEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const box = Math.max(w, h) * 1.5;
      setFit({ start: Math.min(w * 0.62, h * 0.4, 400) / box, end: (Math.hypot(w, h) + 8) / box });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const lens = useTransform(p, [0, 0.58], [fit.start, fit.end]);
  const ring = useTransform(p, [0, 0.58], [fit.start * 1.16, fit.end * 1.25]);
  const ringTurn = useTransform(p, [0, 1], [0, 220]);
  const ringO = useTransform(p, [0.4, 0.56], [1, 0]);
  const shade = useTransform(p, [0.3, 0.66], [0.15, 0.68]);
  const word = useTransform(p, [0, 0.5], [1, 2.6]);
  const wordO = useTransform(p, [0.12, 0.42], [1, 0]);
  const headO = useTransform(p, [0.02, 0.2], [1, 0]);
  const headY = useTransform(p, [0, 0.25], [0, -60]);
  const headEvents = useTransform(p, (v) => (v > 0.15 ? "none" : "auto"));
  const outro = useTransform(p, [0.62, 0.76], [0, 1]);
  const outroY = useTransform(p, [0.62, 0.78], [60, 0]);
  const outroEvents = useTransform(p, (v) => (v > 0.64 ? "auto" : "none"));
  // stop painting the scene only once it has fully left the screen
  const away = useOffscreen(stage);

  return (
    <section
      id="top"
      ref={section}
      className="relative isolate h-[280svh] bg-noir text-ivory lg:h-[280vh]"
      aria-labelledby="hero-title"
    >
      <div
        ref={stage}
        className="sticky top-0 h-[100svh] min-h-[620px] overflow-hidden"
        style={{ contentVisibility: away ? "hidden" : "visible" }}
      >
        {/* the name, in outline, drawn on like a stencil */}
        <motion.div
          className="pointer-events-none absolute inset-x-0 top-[21%] flex justify-center will-change-transform md:top-[16%]"
          style={{ scale: word, opacity: wordO }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 1000 200" className="w-[min(96vw,1500px)] overflow-visible">
            <text
              x="500"
              y="160"
              textAnchor="middle"
              className={`stencil font-display ${intro || reduce ? "stencil-on" : ""}`}
              style={{ fontSize: 196, letterSpacing: "0.02em" }}
              fill="none"
              stroke="var(--color-silk)"
              strokeWidth="1.4"
            >
              NIGHTJAR
            </text>
          </svg>
        </motion.div>

        {/* the stitched ring around the lens */}
        <motion.div
          className="pointer-events-none absolute left-1/2 top-[44%] md:top-[54%] aspect-square w-[150vmax] will-change-transform"
          style={{
            x: "-50%",
            y: "-50%",
            scale: ring,
            rotate: ringTurn,
            opacity: ringO,
          }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 100 100" className="h-full w-full">
            <circle
              cx="50"
              cy="50"
              r="49.4"
              fill="none"
              stroke="var(--color-pearl)"
              strokeOpacity="0.55"
              strokeWidth="0.25"
              strokeDasharray="0.9 1.6"
            />
          </svg>
        </motion.div>

        {/* the lens: the studio at work */}
        <motion.div
          className="absolute left-1/2 top-[44%] md:top-[54%] aspect-square w-[150vmax] overflow-hidden rounded-full bg-coal will-change-transform"
          style={{ x: "-50%", y: "-50%", scale: lens }}
          initial={reduce ? false : { opacity: 0 }}
          animate={intro || reduce ? { opacity: 1 } : {}}
          transition={{ duration: 1.2, ease: EASE, delay: 0.3 }}
        >
          <Img
            name="hero"
            widths={[800, 1200, 1600, 2000, 2400]}
            sizes={HERO_SIZES}
            alt="A tattoo artist leaning in over a client's arm, working under a low lamp"
            priority
            className="h-full w-full object-cover object-[50%_40%]"
          />
          <motion.div className="absolute inset-0 bg-noir" style={{ opacity: shade }} />
        </motion.div>

        {/* the opening words */}
        <motion.div
          className="absolute inset-0 z-10 mx-auto flex max-w-[1320px] flex-col justify-between px-5 pb-8 pt-[calc(var(--nav-h)+22px)] will-change-transform md:px-8 md:pb-12"
          style={{ opacity: headO, y: headY, pointerEvents: headEvents }}
          data-qa="layered"
        >
          <motion.div
            className="flex items-start justify-between gap-6 text-[12.5px] uppercase tracking-[0.2em] text-pearl"
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8 }}
          >
            <p>
              {SITE.role} · {SITE.area}, {SITE.city}
            </p>
            <p className="hidden text-right sm:block">{status ?? `Since ${SITE.est}`}</p>
          </motion.div>
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <SplitText
              as="h1"
              id="hero-title"
              text="Drawn for you. Built to last."
              accent={["last."]}
              accentClass="italic text-silk"
              go={intro}
              delay={0.25}
              className="max-w-[12ch] text-[clamp(46px,11vw,64px)] leading-[0.95] md:text-[clamp(64px,6.6vw,104px)]"
            />
            <motion.div
              className="flex flex-col gap-3 sm:flex-row md:mb-2"
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={intro || reduce ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.8, ease: EASE, delay: 0.9 }}
            >
              <Magnetic>
                <button
                  type="button"
                  data-open-booking
                  onClick={() => openSheet()}
                  className="btn-honey w-full px-7 sm:w-auto"
                >
                  {BOOKING.cta}
                </button>
              </Magnetic>
              <Magnetic>
                <a href="#styles" className="btn-ghost-light w-full px-6 sm:w-auto">
                  See the styles <ArrowDown size={16} />
                </a>
              </Magnetic>
            </motion.div>
          </div>
        </motion.div>

        {/* inside the studio: the promise */}
        <motion.div
          data-qa="scroll-scene"
          className="absolute inset-x-0 bottom-0 z-20 mx-auto max-w-[1320px] px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] will-change-transform md:px-8 md:pb-16"
          style={{ opacity: outro, y: outroY, pointerEvents: outroEvents }}
        >
          <p className="max-w-[14ch] font-display text-[clamp(44px,10vw,64px)] leading-[0.95] md:text-[clamp(64px,6.4vw,108px)]">
            One artist. One chair. <em className="text-silk">One piece, only yours.</em>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => openSheet()} className="btn-honey px-7" tabIndex={-1}>
              {BOOKING.cta}
            </button>
            <a href="#studio" className="btn-ghost-light px-6" tabIndex={-1}>
              Step inside <ArrowDown size={16} />
            </a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
