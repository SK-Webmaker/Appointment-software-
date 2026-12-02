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

/** The barrel is zoomed far into, so ask for a big file. */
export const HERO_SIZES = "(max-aspect-ratio: 1/1) 300vh, 200vw";
const EASE = [0.22, 1, 0.36, 1] as const;
const PHOTO = { w: 2400, h: 1800 };
/** the bright eye of the barrel, as fractions of the photo */
const EYE = { x: 0.655, y: 0.625 };

function onScreen(W: number, H: number) {
  const s = Math.max(W / PHOTO.w, H / PHOTO.h);
  const dw = PHOTO.w * s;
  const dh = PHOTO.h * s;
  return { x: (W - dw) / 2 + EYE.x * dw, y: (H - dh) / 2 + EYE.y * dh };
}

/**
 * The opening scene: inside the barrel of a wave, looking out at the light,
 * with a ring of words turning round the eye. Scroll and you ride through the
 * tube — the camera pushes into the bright eye until it's all white water —
 * and you come out the other side over open sea, where the promise is.
 */
export function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { openSheet } = useBooking();
  const intro = useIntroDone();
  const reduce = useReducedMotionSafe();
  const away = useOffscreen(stage);
  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });

  const [eye, setEye] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = stage.current;
      if (el) setEye(onScreen(el.clientWidth, el.clientHeight));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const push = useTransform(p, [0, 0.5], [1, 5]);
  const tubeO = useTransform(p, [0.36, 0.5], [1, 0]);
  const flash = useTransform(p, [0.3, 0.42, 0.56], [0, 0.85, 0]);
  const seaS = useTransform(p, [0.4, 0.8], [1.3, 1]);
  const seaO = useTransform(p, [0.42, 0.5], [0, 1]);
  const shade = useTransform(p, [0.55, 0.72], [0.1, 0.55]);
  const ringTurn = useTransform(p, [0, 0.5], [0, 200]);
  const ringS = useTransform(p, [0, 0.45], [1, 3.2]);
  const ringO = useTransform(p, [0.25, 0.4], [1, 0]);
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
        {/* out the other side: open sea */}
        <motion.div className="absolute inset-0 will-change-transform" style={{ scale: seaS, opacity: seaO }} aria-hidden="true">
          <Img
            name="aerial"
            widths={[800, 1200, 1600, 2000, 2400]}
            sizes="(max-aspect-ratio: 1/1) 160vh, 100vw"
            alt=""
            className="h-full w-full object-cover"
          />
          <motion.div className="absolute inset-0 bg-noir" style={{ opacity: shade }} />
        </motion.div>

        {/* inside the tube, and the ride through it */}
        <motion.div
          className="absolute inset-0 will-change-transform"
          style={{ scale: push, opacity: tubeO, transformOrigin: eye ? `${eye.x}px ${eye.y}px` : "65% 62%" }}
          initial={reduce ? false : { opacity: 0, scale: 1.08 }}
          animate={intro || reduce ? { opacity: 1, scale: 1 } : {}}
          transition={{ duration: 1.6, ease: EASE }}
        >
          <Img
            name="barrel"
            widths={[800, 1200, 1600, 2000, 2400]}
            sizes={HERO_SIZES}
            alt="Inside the barrel of a breaking wave, looking out at the light"
            priority
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(6_42_51/0.78)_0%,rgb(6_42_51/0.35)_40%,rgb(6_42_51/0)_62%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,rgb(6_42_51/0.92)_0%,rgb(6_42_51/0.6)_42%,rgb(6_42_51/0)_68%)] md:hidden" />
        </motion.div>

        {/* the white-out as you come through */}
        <motion.div className="pointer-events-none absolute inset-0 bg-ivory" style={{ opacity: flash }} aria-hidden="true" />

        {/* a ring of words turning round the eye */}
        {eye && (
          <motion.div
            className="pointer-events-none absolute h-[min(44vmin,360px)] max-md:hidden w-[min(44vmin,360px)] will-change-transform"
            style={{ left: eye.x, top: eye.y, x: "-50%", y: "-50%", rotate: ringTurn, scale: ringS, opacity: ringO }}
            aria-hidden="true"
          >
            <motion.svg
              viewBox="0 0 200 200"
              className="h-full w-full"
              initial={reduce ? false : { opacity: 0, rotate: -40 }}
              animate={intro || reduce ? { opacity: 1, rotate: 0 } : {}}
              transition={{ duration: 1.4, ease: EASE, delay: 0.5 }}
            >
              <defs>
                <path id="ring" d="M100 100m-82 0a82 82 0 1 1 164 0a82 82 0 1 1-164 0" />
              </defs>
              <text className="fill-ivory font-display text-[17px] font-bold uppercase" style={{ letterSpacing: "0.32em" }}>
                <textPath href="#ring">
                  {`${SITE.area} · surf school · since ${SITE.est} · ride the barrel ·`}
                </textPath>
              </text>
            </motion.svg>
          </motion.div>
        )}

        {/* the opening words */}
        <motion.div
          data-qa="layered"
          className="absolute inset-0 z-10 mx-auto flex max-w-[1320px] flex-col justify-end px-5 pb-10 pt-[calc(var(--nav-h)+24px)] will-change-transform md:justify-center md:px-8 md:pb-16"
          style={{ opacity: headO, y: headY, pointerEvents: headEvents }}
        >
          <motion.p
            className="text-[13px] font-bold uppercase tracking-[0.24em] text-silk"
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8 }}
          >
            {SITE.role} · {SITE.street}, {SITE.area}
          </motion.p>
          <SplitText
            as="h1"
            id="hero-title"
            text="Stand up on your first morning."
            accent={["first", "morning."]}
            accentClass="text-silk"
            go={intro}
            delay={0.2}
            className="mt-4 max-w-[10ch] text-[clamp(60px,16vw,96px)] leading-[0.86] md:text-[clamp(96px,10vw,168px)]"
          />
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
              <a href="#lessons" className="btn-ghost-light w-full px-6 sm:w-auto">
                Which lesson? <ArrowDown size={16} />
              </a>
            </Magnetic>
          </motion.div>
        </motion.div>

        {/* out over the sea: the promise */}
        <motion.div
          data-qa="scroll-scene"
          className="absolute inset-x-0 bottom-0 z-20 mx-auto max-w-[1320px] px-5 pb-[max(3.5rem,env(safe-area-inset-bottom))] will-change-transform md:px-8 md:pb-20"
          style={{ opacity: outro, y: outroY, pointerEvents: outroEvents }}
        >
          <p className="max-w-[12ch] font-display text-[clamp(56px,13vw,84px)] font-[850] uppercase leading-[0.86] md:text-[clamp(84px,8vw,140px)]">
            Soft boards. Small waves. <span className="text-silk">Two coaches in with you.</span>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#lessons" className="btn-honey px-7" tabIndex={-1}>
              Paddle out <ArrowDown size={16} />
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
