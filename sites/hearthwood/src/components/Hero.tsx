import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Img } from "./Img";
import { Magnetic } from "./fx/Magnetic";
import { SplitText } from "./fx/SplitText";
import { useIntroDone } from "./fx/intro";
import { useOffscreen } from "./fx/offscreen";
import { BOOKING, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";
import { openStatus } from "@/lib/slots";

/** The oven photo is zoomed far into, so ask for a big file. */
export const HERO_SIZES = "(max-aspect-ratio: 1/1) 300vh, 200vw";
const EASE = [0.22, 1, 0.36, 1] as const;
const PHOTO = { w: 2400, h: 1600 };
/** the middle of the oven's mouth, as fractions of the photo */
const MOUTH = { x: 0.535, y: 0.47 };

function onScreen(W: number, H: number) {
  const s = Math.max(W / PHOTO.w, H / PHOTO.h);
  const dw = PHOTO.w * s;
  const dh = PHOTO.h * s;
  return { x: (W - dw) / 2 + MOUTH.x * dw, y: (H - dh) / 2 + MOUTH.y * dh };
}

/**
 * The opening scene: a dark room and the mouth of the wood oven, glowing.
 * Scroll and you walk into it — the camera pushes through the mouth into the
 * flames until fire fills the screen, and the promise comes up out of it.
 * Transforms and opacity only.
 */
export function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { openSheet } = useBooking();
  const intro = useIntroDone();
  const reduce = useReducedMotionSafe();
  const away = useOffscreen(stage);
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => setStatus(openStatus().text), []);
  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });

  const [mouth, setMouth] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = stage.current;
      if (el) setMouth(onScreen(el.clientWidth, el.clientHeight));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const push = useTransform(p, [0, 0.5], [1, 4.2]);
  const ovenO = useTransform(p, [0.34, 0.5], [1, 0]);
  const fireS = useTransform(p, [0.3, 0.7], [1.35, 1]);
  const fireO = useTransform(p, [0.3, 0.48], [0, 1]);
  const shade = useTransform(p, [0.5, 0.72], [0.15, 0.62]);
  const headO = useTransform(p, [0.02, 0.18], [1, 0]);
  const headY = useTransform(p, [0, 0.25], [0, -50]);
  const headEvents = useTransform(p, (v) => (v > 0.12 ? "none" : "auto"));
  const outro = useTransform(p, [0.6, 0.74], [0, 1]);
  const outroY = useTransform(p, [0.6, 0.76], [60, 0]);
  const outroEvents = useTransform(p, (v) => (v > 0.62 ? "auto" : "none"));

  return (
    <section
      id="top"
      ref={section}
      className="relative isolate h-[270svh] bg-noir text-ivory lg:h-[270vh]"
      aria-labelledby="hero-title"
    >
      <div
        ref={stage}
        className="sticky top-0 h-[100svh] min-h-[620px] overflow-hidden"
        style={{ contentVisibility: away ? "hidden" : "visible" }}
      >
        {/* inside: the fire */}
        <motion.div
          className="absolute inset-0 will-change-transform"
          style={{ scale: fireS, opacity: fireO }}
          aria-hidden="true"
        >
          <Img
            name="fire"
            widths={[800, 1200, 1600, 2000, 2400]}
            sizes="(max-aspect-ratio: 1/1) 160vh, 100vw"
            alt=""
            className="h-full w-full object-cover"
          />
          <motion.div className="absolute inset-0 bg-noir" style={{ opacity: shade }} />
        </motion.div>

        {/* outside: the oven's mouth, and the push into it */}
        <motion.div
          className="absolute inset-0 will-change-transform"
          style={{
            scale: push,
            opacity: ovenO,
            transformOrigin: mouth ? `${mouth.x}px ${mouth.y}px` : "53% 47%",
          }}
          initial={reduce ? false : { opacity: 0 }}
          animate={intro || reduce ? { opacity: 1 } : {}}
          transition={{ duration: 1.4, ease: EASE }}
        >
          <Img
            name="oven"
            widths={[800, 1200, 1600, 2000, 2400]}
            sizes={HERO_SIZES}
            alt="The glowing mouth of a wood-fired oven in a dark kitchen"
            priority
            className="h-full w-full object-cover"
          />
          {/* the fire breathing */}
          {mouth && !reduce && (
            <span
              className="absolute block h-[46vmin] w-[46vmin] -translate-x-1/2 -translate-y-1/2 rounded-full [animation:flicker_2.6s_ease-in-out_infinite]"
              style={{
                left: mouth.x,
                top: mouth.y,
                background: "radial-gradient(closest-side, rgb(255 140 60 / 0.4), transparent)",
              }}
              aria-hidden="true"
            />
          )}
          <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(17_13_10/0.92)_4%,rgb(17_13_10/0.25)_45%,rgb(17_13_10/0.6)_100%)]" />
        </motion.div>

        {/* the opening words */}
        <motion.div
          data-qa="layered"
          className="absolute inset-0 z-10 mx-auto flex max-w-[1320px] flex-col justify-between px-5 pb-10 pt-[calc(var(--nav-h)+24px)] will-change-transform md:px-8 md:pb-14"
          style={{ opacity: headO, y: headY, pointerEvents: headEvents }}
        >
          <motion.div
            className="flex items-start justify-between gap-6 text-[12.5px] uppercase tracking-[0.22em] text-pearl"
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8 }}
          >
            <p>
              {SITE.role} · {SITE.street}, {SITE.area}
            </p>
            <p className="hidden text-right sm:block">{status ?? ""}</p>
          </motion.div>
          <div className="text-center">
            <SplitText
              as="h1"
              id="hero-title"
              text="Everything here touches the fire."
              accent={["fire."]}
              accentClass="italic text-silk"
              go={intro}
              delay={0.25}
              className="mx-auto max-w-[13ch] text-[clamp(46px,11vw,64px)] leading-[0.98] md:text-[clamp(64px,7vw,116px)]"
            />
            <motion.div
              className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"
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
                <a href="#courses" className="btn-ghost-light w-full px-6 sm:w-auto">
                  See the menu <ArrowDown size={16} />
                </a>
              </Magnetic>
            </motion.div>
          </div>
        </motion.div>

        {/* in the fire: the promise */}
        <motion.div
          data-qa="scroll-scene"
          className="absolute inset-x-0 bottom-0 z-20 mx-auto max-w-[1320px] px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] will-change-transform md:px-8 md:pb-16"
          style={{ opacity: outro, y: outroY, pointerEvents: outroEvents }}
        >
          <p className="max-w-[14ch] font-display text-[clamp(44px,10vw,64px)] leading-[0.98] md:text-[clamp(64px,6.4vw,108px)]">
            One fire. Six courses. <em className="text-silk">Every night but Monday.</em>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#fire" className="btn-honey px-7" tabIndex={-1}>
              Come in <ArrowDown size={16} />
            </a>
            <button type="button" onClick={() => openSheet()} className="btn-ghost-light px-6" tabIndex={-1}>
              {BOOKING.cta}
            </button>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
