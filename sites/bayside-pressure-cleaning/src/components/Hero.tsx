import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, Phone, ShieldCheck, Star } from "lucide-react";
import { useEffect, useRef } from "react";
import { Img } from "./Img";
import { Magnetic } from "./fx/Magnetic";
import { SplitText } from "./fx/SplitText";
import { useIntroDone } from "./fx/intro";
import { useOffscreen } from "./fx/offscreen";
import { BOOKING, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

/** The photo is portrait (1973 × 2553): on a tall screen it's height-led. */
export const HERO_SIZES = "(max-aspect-ratio: 773/1000) 78vh, (min-width: 1024px) and (min-aspect-ratio: 1/1) 78vh, 100vw";
export const HERO_WIDTHS = [800, 1200, 1600, 1960];
const EASE = [0.22, 1, 0.36, 1] as const;
const WIDE_MQ = "(min-width: 1024px) and (orientation: landscape)";
/** 1 → 0 as v runs from a to b */
const out = (v: number, a: number, b: number) => 1 - Math.min(1, Math.max(0, (v - a) / (b - a)));

/**
 * The opening scene is one of Bayside's own jobs: a tiled front path, grey
 * with grime. Scroll, and a line of clean water sweeps across it — behind
 * the line it's the same path after Lucas cleaned it (the two photos are
 * aligned to each other, so nothing jumps). Then the promise.
 */
export function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { openSheet } = useBooking();
  const intro = useIntroDone();
  const reduce = useReducedMotionSafe();
  const away = useOffscreen(stage);
  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });

  // On wide screens the words sit beside the photo, so they stay up through
  // the clean; on tall screens they're over it, so they step aside early.
  const wide = useRef(false);
  useEffect(() => {
    const mq = window.matchMedia(WIDE_MQ);
    const update = () => (wide.current = mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const wipe = useTransform(p, [0.08, 0.62], [0, 100]);
  const clip = useTransform(wipe, (v) => `inset(0 ${100 - v}% 0 0)`);
  // the jet rides on a full-width layer slid by transform, so it never moves layout
  const lineX = useTransform(wipe, (v) => `${v - 100}%`);
  const lineO = useTransform(p, [0.05, 0.09, 0.6, 0.64], [0, 1, 1, 0]);
  const zoom = useTransform(p, [0, 1], [1.1, 1]);
  const headO = useTransform(p, (v) => (wide.current ? out(v, 0.58, 0.66) : out(v, 0.12, 0.26)));
  const headY = useTransform(p, (v) => (wide.current ? -40 * (1 - out(v, 0.58, 0.66)) : -60 * (1 - out(v, 0, 0.3))));
  const headEvents = useTransform(p, (v) => (v > (wide.current ? 0.62 : 0.2) ? "none" : "auto"));
  const beforeTagO = useTransform(wipe, [78, 90], [1, 0]);
  const afterTagO = useTransform(wipe, [4, 14], [0, 1]);
  const hintO = useTransform(p, [0, 0.06], [1, 0]);
  const shade = useTransform(p, [0.62, 0.76], [0, 0.62]);
  const outro = useTransform(p, [0.66, 0.8], [0, 1]);
  const outroY = useTransform(p, [0.66, 0.82], [60, 0]);
  const outroEvents = useTransform(p, (v) => (v > 0.68 ? "auto" : "none"));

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
        {/* the path: before underneath, after on top, revealed by the jet. Tall
            screens: the photo fills the screen. Wide screens: the whole photo,
            full height, on the right. */}
        <motion.div
          data-qa="layered"
          className={`absolute inset-0 will-change-transform lg:landscape:left-auto lg:landscape:aspect-[1973/2553] lg:landscape:h-full lg:landscape:max-w-[60%]`}
          style={{ scale: zoom }}
          initial={reduce ? false : { opacity: 0 }}
          animate={intro || reduce ? { opacity: 1 } : {}}
          transition={{ duration: 1.4, ease: EASE }}
        >
          <Img
            name="before"
            widths={HERO_WIDTHS}
            sizes={HERO_SIZES}
            alt="A tiled front path before cleaning, dull and grey with grime"
            priority
            className="absolute inset-0 h-full w-full object-cover object-[50%_62%]"
          />
          <motion.div className="absolute inset-0" style={{ clipPath: clip }}>
            <Img
              name="after"
              widths={HERO_WIDTHS}
              sizes={HERO_SIZES}
              alt="The same path after Bayside's clean, its red tiles bright again"
              priority
              className="h-full w-full object-cover object-[50%_62%]"
            />
          </motion.div>
          <motion.div className={`absolute inset-0 bg-noir lg:landscape:hidden`} style={{ opacity: shade }} />
          <div className={`absolute inset-y-0 left-0 hidden w-[18%] bg-[linear-gradient(90deg,#061a2c,rgb(6_26_44/0))] lg:landscape:block`} />

          {/* the jet: a bright line with wet sheen behind it */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5] will-change-transform"
            style={{ x: lineX, opacity: lineO }}
          >
          <div className="absolute inset-y-0 right-0 w-[22vw] bg-[linear-gradient(90deg,rgb(255_255_255/0)_0%,rgb(214_238_255/0.16)_70%,rgb(240_250_255/0.42)_100%)]" />
          <div className="jet absolute inset-y-0 -right-px w-[2px] bg-white shadow-[0_0_14px_3px_rgb(140_210_255/0.85),0_0_44px_10px_rgb(79_191_255/0.35)]" />
          <motion.span style={{ opacity: beforeTagO }} className="absolute left-full top-[calc(var(--nav-h)+22px)] ml-3 rounded-[4px] bg-noir/70 px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.2em] text-ivory backdrop-blur-sm">
            Before
          </motion.span>
          <motion.span style={{ opacity: afterTagO }} className="absolute right-3 top-[calc(var(--nav-h)+22px)] rounded-[4px] bg-silk px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.2em] text-noir">
            After
          </motion.span>
          </motion.div>
        </motion.div>

        {/* shade for the words */}
        <motion.div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-[6] lg:landscape:hidden`} style={{ opacity: headO }}>
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(6_26_44/0.86)_0%,rgb(6_26_44/0.5)_42%,rgb(6_26_44/0)_66%)] max-md:hidden" />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,rgb(6_26_44/0.94)_0%,rgb(6_26_44/0.7)_44%,rgb(6_26_44/0)_72%)] md:hidden" />
        </motion.div>

        {/* the opening words */}
        <motion.div
          data-qa="layered"
          className={`absolute inset-0 z-10 mx-auto flex max-w-[1320px] flex-col justify-end px-5 pb-10 pt-[calc(var(--nav-h)+24px)] will-change-transform md:justify-center md:px-8 md:pb-16 lg:landscape:mx-0 lg:landscape:max-w-none lg:landscape:pl-[max(2rem,calc((100vw-1320px)/2+2rem))] lg:landscape:pr-[calc(77.3svh+3rem)]`}
          style={{ opacity: headO, y: headY, pointerEvents: headEvents }}
        >
          <motion.p
            className="text-[12.5px] font-bold uppercase tracking-[0.22em] text-silk"
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8 }}
          >
            {SITE.role} · Melbourne's Bayside
          </motion.p>
          <SplitText
            as="h1"
            id="hero-title"
            text="Restore your property today."
            accent={["today."]}
            accentClass="text-silk"
            go={intro}
            delay={0.2}
            className="mt-4 max-w-[11ch] text-[clamp(46px,12.4vw,72px)] leading-[0.92] md:text-[clamp(72px,9vw,112px)] lg:landscape:text-[clamp(56px,5.6vw,108px)]"
          />
          <motion.p
            className="mt-5 max-w-[40ch] text-[16.5px] leading-relaxed text-pearl md:text-[18px]"
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={intro || reduce ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.8, ease: EASE, delay: 0.7 }}
          >
            Driveways, paths, pavers, house washing and more — by {SITE.owner}, a long-time Bayside local.
          </motion.p>
          <motion.div
            className="mt-7 flex flex-col gap-3 sm:flex-row"
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={intro || reduce ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.8, ease: EASE, delay: 0.9 }}
          >
            <Magnetic>
              <button type="button" data-open-booking onClick={() => openSheet()} className="btn-honey w-full px-7 sm:w-auto">
                {BOOKING.cta}
              </button>
            </Magnetic>
            <Magnetic>
              <a href={SITE.phoneHref} className="btn-ghost-light w-full px-6 sm:w-auto">
                <Phone size={16} /> Call {SITE.phone}
              </a>
            </Magnetic>
          </motion.div>
          <motion.ul
            className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-semibold text-ivory/90"
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8, delay: 1.15 }}
          >
            <li className="flex items-center gap-1.5">
              <Star size={14} className="fill-silk text-silk" /> {SITE.rating} on Google · {SITE.reviewCount} reviews
            </li>
            <li className="flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-silk" /> Fully insured
            </li>
            <li className="flex items-center gap-1.5 max-[359px]:hidden">
              <ShieldCheck size={15} className="text-silk" /> Free, no-obligation quotes
            </li>
          </motion.ul>
        </motion.div>

        {/* scroll to clean */}
        <motion.p
          aria-hidden="true"
          className="absolute bottom-8 right-8 z-10 hidden items-center gap-2 text-[12.5px] font-bold uppercase tracking-[0.22em] text-ivory/90 md:flex"
          style={{ opacity: hintO }}
        >
          Scroll to clean <ArrowDown size={15} className="animate-bounce" />
        </motion.p>

        {/* after: the promise */}
        <motion.div
          data-qa="scroll-scene"
          className={`absolute inset-x-0 bottom-0 z-20 mx-auto max-w-[1320px] px-5 pb-[max(3.5rem,env(safe-area-inset-bottom))] will-change-transform md:px-8 md:pb-20 lg:landscape:mx-0 lg:landscape:max-w-none lg:landscape:pl-[max(2rem,calc((100vw-1320px)/2+2rem))] lg:landscape:pr-[calc(77.3svh+3rem)]`}
          style={{ opacity: outro, y: outroY, pointerEvents: outroEvents }}
        >
          <p className="text-[12.5px] font-bold uppercase tracking-[0.22em] text-silk">
            Same path · one clean
          </p>
          <p className="wide mt-3 max-w-[14ch] font-display text-[clamp(40px,10.4vw,64px)] font-[850] leading-[0.94] md:text-[clamp(64px,8vw,100px)] lg:landscape:text-[clamp(48px,4.6vw,92px)]">
            Renovation results, <span className="font-[300] text-silk">without the renovation cost.</span>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => openSheet()} className="btn-honey px-7" tabIndex={-1}>
              {BOOKING.cta}
            </button>
            <a href="#results" className="btn-ghost-light px-6" tabIndex={-1}>
              More results <ArrowDown size={16} />
            </a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
