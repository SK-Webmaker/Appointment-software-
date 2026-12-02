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

/** The photo is zoomed in on, so ask for a big file. */
export const HERO_SIZES = "(max-aspect-ratio: 1/1) 200vh, 150vw";
const EASE = [0.22, 1, 0.36, 1] as const;
/** the photo's size, and where the joints are in it (fractions) */
const PHOTO = { w: 2400, h: 3600 };
const JOINTS = {
  hip: { x: 0.55, y: 0.5, label: "Hip extension", unit: "°", base: 21, swing: 4 },
  knee: { x: 0.603, y: 0.555, label: "Knee flexion", unit: "°", base: 64, swing: 6 },
  ankle: { x: 0.616, y: 0.62, label: "Ground contact", unit: " ms", base: 212, swing: 9 },
} as const;
type Joint = keyof typeof JOINTS;

/** where a point of the photo lands on screen, for an object-cover image */
function onScreen(fx: number, fy: number, W: number, H: number) {
  const s = Math.max(W / PHOTO.w, H / PHOTO.h);
  const dw = PHOTO.w * s;
  const dh = PHOTO.h * s;
  return { x: (W - dw) / 2 + fx * dw, y: (H - dh) / 2 + fy * dh };
}

/**
 * The opening scene: a runner mid-stride with an assessment's readouts
 * pinned to the hip, knee and ankle, ticking like a live screen. Scroll and
 * the camera pushes into the knee — the readout grows and counts up through
 * the bend — until the answer comes up over it. Transforms and opacity only.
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
  const away = useOffscreen(stage);
  // on narrow screens the readouts wait until the headline has gone
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const u = () => setWide(mq.matches);
    u();
    mq.addEventListener("change", u);
    return () => mq.removeEventListener("change", u);
  }, []);

  // joint positions on this screen (measured on load and resize only)
  const [pts, setPts] = useState<Record<Joint, { x: number; y: number }> | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = stage.current;
      if (!el) return;
      const W = el.clientWidth;
      const H = el.clientHeight;
      setPts({
        hip: onScreen(JOINTS.hip.x, JOINTS.hip.y, W, H),
        knee: onScreen(JOINTS.knee.x, JOINTS.knee.y, W, H),
        ankle: onScreen(JOINTS.ankle.x, JOINTS.ankle.y, W, H),
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const zoom = useTransform(p, [0, 0.58], [1, 2.6]);
  const shade = useTransform(p, [0.3, 0.66], [0, 0.72]);
  const headO = useTransform(p, [0.02, 0.18], [1, 0]);
  const headY = useTransform(p, [0, 0.25], [0, -50]);
  const headEvents = useTransform(p, (v) => (v > 0.12 ? "none" : "auto"));
  const hudO = useTransform(p, [0.06, 0.2], [1, 0]);
  const kneeS = useTransform(p, [0, 0.5], [1, 2.2]);
  const kneeO = useTransform(p, wide ? [0, 0.42, 0.56] : [0.08, 0.16, 0.42, 0.56], wide ? [1, 1, 0] : [0, 1, 1, 0]);
  const bend = useTransform(p, [0, 0.5], [64, 112], { clamp: true });
  const bendText = useTransform(bend, (v) => `${Math.round(v)}°`);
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
        {/* the runner, pushing in on the knee */}
        <motion.div
          className="absolute inset-0 will-change-transform"
          style={{
            scale: zoom,
            transformOrigin: pts ? `${pts.knee.x}px ${pts.knee.y}px` : "60% 55%",
          }}
          initial={reduce ? false : { opacity: 0 }}
          animate={intro || reduce ? { opacity: 1 } : {}}
          transition={{ duration: 1.2, ease: EASE }}
        >
          <Img
            name="hero"
            widths={[800, 1200, 1600, 2000, 2400]}
            sizes={HERO_SIZES}
            alt="A runner mid-stride on a track at sunrise, backlit"
            priority
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgb(18_21_18/0.82)_0%,rgb(18_21_18/0.45)_38%,rgb(18_21_18/0)_62%)] md:bg-[linear-gradient(90deg,rgb(18_21_18/0.85)_0%,rgb(18_21_18/0.35)_42%,rgb(18_21_18/0)_60%)]" />
          <motion.div className="absolute inset-0 bg-noir" style={{ opacity: shade }} />
        </motion.div>

        {/* the readouts pinned to the joints */}
        {pts && (
          <motion.div
            className="pointer-events-none absolute inset-0 max-md:hidden"
            style={{ opacity: hudO }}
            aria-hidden="true"
          >
            {(["hip", "ankle"] as const).map((j, i) => (
              <motion.div
                key={j}
                className="absolute"
                style={{ left: pts[j].x, top: pts[j].y }}
                initial={reduce ? false : { opacity: 0, scale: 0.6 }}
                animate={intro || reduce ? { opacity: 1, scale: 1 } : {}}
                transition={{ duration: 0.7, ease: EASE, delay: 0.6 + i * 0.15 }}
              >
                <Dot />
                <Readout j={j} live={intro && !reduce} side="right" />
              </motion.div>
            ))}
            <Brackets x={pts.knee.x} y={pts.knee.y} />
          </motion.div>
        )}
        {pts && (
          <motion.div
            className="pointer-events-none absolute will-change-transform"
            style={{ left: pts.knee.x, top: pts.knee.y, scale: kneeS, opacity: kneeO }}
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8, delay: 0.45 }}
            aria-hidden="true"
          >
            <span className="absolute -left-9 -top-9 block h-[72px] w-[72px] rounded-full border-2 border-silk" />
            <Dot />
            <span className="absolute left-12 top-[-30px] block whitespace-nowrap rounded-[8px] bg-noir/80 px-2.5 py-1.5 text-ivory">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-silk">
                Knee flexion
              </span>
              <motion.span className="block font-mono text-[18px] font-semibold leading-tight tabular-nums">
                {bendText}
              </motion.span>
            </span>
          </motion.div>
        )}

        {/* the opening words */}
        <motion.div
          data-qa="layered"
          className="absolute inset-0 z-10 mx-auto flex max-w-[1320px] flex-col justify-end px-5 pb-10 pt-[calc(var(--nav-h)+24px)] will-change-transform md:justify-center md:px-8 md:pb-16"
          style={{ opacity: headO, y: headY, pointerEvents: headEvents }}
        >
          <motion.p
            className="text-[13px] font-semibold uppercase tracking-[0.2em] text-silk"
            initial={reduce ? false : { opacity: 0 }}
            animate={intro || reduce ? { opacity: 1 } : {}}
            transition={{ duration: 0.8 }}
          >
            {SITE.role} · {SITE.area}
          </motion.p>
          <SplitText
            as="h1"
            id="hero-title"
            text="Move the way you used to."
            accent={["used", "to."]}
            accentClass="text-silk"
            go={intro}
            delay={0.2}
            className="mt-4 max-w-[9ch] text-[clamp(48px,12.5vw,72px)] uppercase leading-[0.9] md:text-[clamp(72px,7.4vw,124px)]"
          />
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={intro || reduce ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.8, ease: EASE, delay: 0.85 }}
          >
            <p className="mt-5 max-w-[36ch] text-[17px] leading-relaxed text-pearl">
              Sports and spinal physio in {SITE.area}. No referral needed, health funds claimed on the
              spot. {status ?? ""}
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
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
                <a href="#where" className="btn-ghost-light w-full px-6 sm:w-auto">
                  Where does it hurt? <ArrowDown size={16} />
                </a>
              </Magnetic>
            </div>
          </motion.div>
        </motion.div>

        {/* deep in the knee: the answer */}
        <motion.div
          data-qa="scroll-scene"
          className="absolute inset-x-0 bottom-0 z-20 mx-auto max-w-[1320px] px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] will-change-transform md:px-8 md:pb-16"
          style={{ opacity: outro, y: outroY, pointerEvents: outroEvents }}
        >
          <p className="max-w-[13ch] text-[clamp(42px,10vw,64px)] font-[780] uppercase leading-[0.92] tracking-[-0.035em] [font-stretch:118%] md:text-[clamp(64px,6.6vw,112px)]">
            Every movement starts somewhere. <span className="text-silk">We find where.</span>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#where" className="btn-honey px-7" tabIndex={-1}>
              Show me <ArrowDown size={16} />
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

function Dot() {
  return (
    <>
      <span className="absolute -left-[6px] -top-[6px] block h-3 w-3 rounded-full bg-silk" />
      <span className="absolute -left-[6px] -top-[6px] block h-3 w-3 rounded-full bg-silk [animation:ping_1.8s_ease-out_infinite]" />
    </>
  );
}

/** A readout that sways gently, like a live screen (still with reduced motion). */
function Readout({ j, live, side }: { j: Joint; live: boolean; side: "left" | "right" }) {
  const J = JOINTS[j];
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!live) return undefined;
    const id = window.setInterval(() => setT((v) => v + 1), 420);
    return () => window.clearInterval(id);
  }, [live]);
  const label = J.label;
  const value = `${Math.round(J.base + Math.sin(t * 0.9 + J.base) * J.swing)}${J.unit}`;
  return (
    <span
      className={`absolute top-[-12px] flex items-center gap-2 whitespace-nowrap ${side === "left" ? "right-4 flex-row-reverse" : "left-4"}`}
    >
      <span className="block h-px w-10 bg-silk/70" />
      <span className="rounded-[8px] bg-noir/75 px-2.5 py-1.5 text-ivory">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-silk">{label}</span>
        <span className="block font-mono text-[16px] font-semibold leading-tight tabular-nums">{value}</span>
      </span>
    </span>
  );
}

/** corner brackets framing the runner, like a camera locking on */
function Brackets({ x, y }: { x: number; y: number }) {
  return (
    <span
      className="absolute block h-[46vh] max-h-[460px] w-[30vh] max-w-[300px] -translate-x-1/2 -translate-y-[62%]"
      style={{ left: x - 20, top: y }}
    >
      {["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "bottom-0 left-0 border-b-2 border-l-2", "bottom-0 right-0 border-b-2 border-r-2"].map((c) => (
        <span key={c} className={`absolute h-6 w-6 border-ivory/70 ${c}`} />
      ))}
    </span>
  );
}
