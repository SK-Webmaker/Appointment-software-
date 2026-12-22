import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, Phone } from "lucide-react";
import { useEffect, useRef } from "react";
import { Img } from "./Img";
import { Magnetic } from "./fx/Magnetic";
import { SplitText } from "./fx/SplitText";
import { useIntroDone } from "./fx/intro";
import { useOffscreen } from "./fx/offscreen";
import { BOOKING, SERVICES, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

/** The workshop photo fills the screen at the end of the scene. */
// on screens taller than the 3:2 photo, its height sets its width
export const HERO_SIZES = "(max-aspect-ratio: 3/2) 150vh, 100vw";
export const HERO_WIDTHS = [800, 1200, 1600, 2000];
const EASE = [0.22, 1, 0.36, 1] as const;

/* ------------------------------------------------------------ the wheel
   A 32-spoke wheel, laced three-cross, drawn in a 400 × 400 box. Spokes go
   in the order a wheel builder laces them: every fourth hole, four rounds. */
const C = 200;
const HUB = 17;
const RIM = 163;
const N = 32;
const ORDER = [0, 1, 2, 3].flatMap((k) => Array.from({ length: 8 }, (_, j) => j * 4 + k));
const SPOKES = ORDER.map((i) => {
  const a = (i / N) * Math.PI * 2 - Math.PI / 2;
  // three-cross: the hub hole sits ±67.5° from its rim hole, alternating in pairs
  const dir = Math.floor(i / 2) % 2 ? 1 : -1;
  const h = a + dir * ((67.5 * Math.PI) / 180);
  return {
    x1: C + Math.cos(h) * HUB,
    y1: C + Math.sin(h) * HUB,
    x2: C + Math.cos(a) * RIM,
    y2: C + Math.sin(a) * RIM,
  };
});
const f = (n: number) => n.toFixed(1);
/** Every spoke laced so far as one path, the one going in drawn part-way. */
function lacedPath(n: number) {
  const whole = Math.floor(n);
  let d = "";
  for (let i = 0; i < Math.min(whole, N); i++) {
    const s = SPOKES[i]!;
    d += `M${f(s.x1)} ${f(s.y1)}L${f(s.x2)} ${f(s.y2)}`;
  }
  return d || "M0 0";
}
function currentPath(n: number) {
  const i = Math.floor(n);
  const t = n - i;
  const s = SPOKES[i];
  if (!s || t <= 0) return "M0 0";
  return `M${f(s.x1)} ${f(s.y1)}L${f(s.x1 + (s.x2 - s.x1) * t)} ${f(s.y1 + (s.y2 - s.y1) * t)}`;
}

/**
 * The opening scene: a bare rim and hub. Scroll, and the wheel is laced
 * spoke by spoke in a wheel builder's order, the readout counting along.
 * Once it's true, the wheel opens like an aperture onto the workshop —
 * a mechanic truing a wheel — and the promise settles: in by 9, out by 5.
 */
export function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const wheelBox = useRef<HTMLDivElement>(null);
  const geo = useRef({ x: 0.5, y: 0.4, r: 120, far: 1400 });
  const { openSheet } = useBooking();
  const intro = useIntroDone();
  const reduce = useReducedMotionSafe();
  const away = useOffscreen(stage);
  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });
  const tune = SERVICES.find((s) => s.id === "tune")!;

  // where the wheel sits in the stage — measured on load and resize, never on scroll
  useEffect(() => {
    const measure = () => {
      const s = stage.current?.getBoundingClientRect();
      const w = wheelBox.current?.getBoundingClientRect();
      if (!s || !w) return;
      const x = w.left - s.left + w.width / 2;
      const y = w.top - s.top + w.height / 2;
      const far = Math.max(
        Math.hypot(x, y),
        Math.hypot(s.width - x, y),
        Math.hypot(x, s.height - y),
        Math.hypot(s.width - x, s.height - y),
      );
      geo.current = { x, y, r: (w.width / 2) * (RIM / 200), far: far + 8 };
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (stage.current) ro.observe(stage.current);
    if (wheelBox.current) ro.observe(wheelBox.current);
    return () => ro.disconnect();
  }, []);

  const laced = useTransform(p, [0.03, 0.42], [0, N]);
  const done = useTransform(laced, (n) => Math.min(N, Math.floor(n)));
  const count = useTransform(done, (n) => String(n).padStart(2, "0"));
  const lacedD = useTransform(laced, lacedPath);
  const currentD = useTransform(laced, currentPath);
  const tension = useTransform(laced, [0, N], [0, 1]);
  const trueO = useTransform(p, [0.41, 0.45], [0, 1]);
  const lacingO = useTransform(p, [0.41, 0.45], [1, 0]);
  const spin = useTransform(p, [0, 0.62], [0, -120]);

  // the aperture: the photo shows inside the rim, then opens to fill the screen
  const open = useTransform(p, [0.44, 0.72], [0, 1]);
  const photoO = useTransform(p, [0.4, 0.47], [0, 1]);
  const clip = useTransform(open, (t) => {
    const g = geo.current;
    const e = 1 - Math.pow(1 - t, 3);
    return `circle(${(g.r + (g.far - g.r) * e).toFixed(1)}px at ${g.x.toFixed(1)}px ${g.y.toFixed(1)}px)`;
  });
  const photoScale = useTransform(p, [0.44, 1], [1.18, 1]);
  const wheelO = useTransform(p, [0.5, 0.62], [1, 0]);
  const wheelScale = useTransform(p, [0.44, 0.66], [1, 1.5]);
  const headO = useTransform(p, [0.46, 0.58], [1, 0]);
  const headY = useTransform(p, [0.46, 0.6], [0, -50]);
  const headEvents = useTransform(p, (v) => (v > 0.52 ? "none" : "auto"));
  const hintO = useTransform(p, [0, 0.05], [1, 0]);
  const shade = useTransform(p, [0.66, 0.8], [0, 1]);
  const outro = useTransform(p, [0.72, 0.84], [0, 1]);
  const outroY = useTransform(p, [0.72, 0.86], [60, 0]);
  const outroEvents = useTransform(p, (v) => (v > 0.74 ? "auto" : "none"));

  return (
    <section
      id="top"
      ref={section}
      className="relative isolate h-[290svh] bg-noir text-ivory lg:h-[290vh]"
      aria-labelledby="hero-title"
    >
      <div
        ref={stage}
        className="sticky top-0 h-[100svh] min-h-[600px] overflow-hidden"
        style={{ contentVisibility: away ? "hidden" : "visible" }}
      >
        {/* a faint workshop grid, like a cutting mat */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#c6ccd3_1px,transparent_1px),linear-gradient(90deg,#c6ccd3_1px,transparent_1px)] [background-size:48px_48px]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(60%_55%_at_72%_50%,rgb(255_106_43/0.13),transparent_70%)] max-lg:bg-[radial-gradient(70%_40%_at_50%_34%,rgb(255_106_43/0.14),transparent_70%)]"
        />

        {/* the workshop, behind the aperture */}
        <motion.div
          data-qa="layered"
          className="absolute inset-0 z-[2]"
          style={{ clipPath: clip, opacity: photoO }}
        >
          <motion.div data-qa="scroll-scene" className="absolute inset-0 will-change-transform" style={{ scale: photoScale }}>
            <Img
              name="true"
              widths={HERO_WIDTHS}
              sizes={HERO_SIZES}
              alt="A mechanic in an orange hoodie truing a bicycle wheel in a truing stand, a wall of tools behind"
              priority
              className="h-full w-full object-cover object-[60%_40%] md:object-[50%_35%]"
            />
          </motion.div>
          <motion.div
            className="absolute inset-0 bg-[linear-gradient(0deg,rgb(16_20_25/0.94)_0%,rgb(16_20_25/0.72)_38%,rgb(16_20_25/0.1)_70%)] md:bg-[linear-gradient(90deg,rgb(16_20_25/0.92)_0%,rgb(16_20_25/0.66)_40%,rgb(16_20_25/0)_72%)]"
            style={{ opacity: shade }}
          />
        </motion.div>

        {/* layout: words and wheel. Phones stack them (wheel takes what height
            is left); wide screens set them side by side. */}
        <div className="relative z-[3] mx-auto flex h-full max-w-[1360px] flex-col px-5 pb-8 pt-[calc(var(--nav-h)+14px)] md:px-8 md:pb-12 lg:landscape:grid lg:landscape:grid-cols-[1.05fr_1fr] lg:landscape:items-center lg:landscape:gap-10 lg:landscape:pb-0 lg:landscape:pt-[var(--nav-h)]">
          {/* the wheel */}
          <motion.div
            className="relative flex min-h-0 flex-1 items-center justify-center lg:landscape:order-2 lg:landscape:h-full"
            initial={reduce ? false : { opacity: 0, scale: 0.92 }}
            animate={intro || reduce ? { opacity: 1, scale: 1 } : {}}
            transition={{ duration: 1.3, ease: EASE }}
          >
            <motion.div
              ref={wheelBox}
              className="relative aspect-square h-full max-h-[min(76vh,620px)] max-w-full will-change-transform"
              style={{ opacity: wheelO, scale: wheelScale }}
            >
              <motion.svg
                viewBox="0 0 400 400"
                className="absolute inset-0 h-full w-full"
                style={{ rotate: spin }}
                aria-hidden="true"
              >
                {/* tyre and tread */}
                <circle cx={C} cy={C} r={187} fill="none" stroke="#1e242b" strokeWidth="22" />
                <circle cx={C} cy={C} r={187} fill="none" stroke="#2e353e" strokeWidth="16" strokeDasharray="3 7" />
                {/* rim */}
                <circle cx={C} cy={C} r={171} fill="none" stroke="#8c95a0" strokeWidth="9" />
                <circle cx={C} cy={C} r={165} fill="none" stroke="#4b535d" strokeWidth="1.5" />
                {/* valve */}
                <rect x={C - 3} y={C - 182} width="6" height="16" rx="2" fill="#8c95a0" />
                {/* spoke holes */}
                <circle
                  cx={C}
                  cy={C}
                  r={RIM}
                  fill="none"
                  stroke="#c6ccd3"
                  strokeWidth="3"
                  strokeDasharray={`1.2 ${((2 * Math.PI * RIM) / N - 1.2).toFixed(2)}`}
                  transform={`rotate(-90 ${C} ${C})`}
                  opacity="0.55"
                />
                {/* spokes */}
                <motion.path d={lacedD} stroke="#c6ccd3" strokeWidth="1.7" strokeLinecap="round" fill="none" />
                <motion.path d={currentD} stroke="#ff6a2b" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                {/* hub */}
                <circle cx={C} cy={C} r={HUB + 9} fill="#1a1f26" stroke="#8c95a0" strokeWidth="3" />
                <circle cx={C} cy={C} r={HUB} fill="none" stroke="#c6ccd3" strokeWidth="2.4" strokeDasharray="1.4 1.94" />
                <circle cx={C} cy={C} r="7" fill="#ff6a2b" />
              </motion.svg>

              {/* the readout */}
              <div className="pointer-events-none absolute inset-x-0 -bottom-1 flex justify-center font-mono text-[10.5px] uppercase tracking-[0.08em] text-pearl sm:text-[11.5px]">
                <motion.span style={{ opacity: lacingO }} className="flex items-center gap-2.5 rounded-full bg-noir/85 px-3.5 py-1.5">
                  <span>
                    Lacing <motion.span className="text-ivory">{count}</motion.span>/32
                  </span>
                  <span className="relative block h-[3px] w-12 overflow-hidden rounded-full bg-ivory/15">
                    <motion.span
                      className="absolute inset-0 origin-left bg-silk"
                      style={{ scaleX: tension }}
                    />
                  </span>
                  <span className="max-[360px]:hidden">3-cross</span>
                </motion.span>
                <motion.span
                  data-qa="scroll-scene"
                  style={{ opacity: trueO }}
                  className="absolute rounded-full bg-silk px-3.5 py-1.5 font-medium text-noir"
                >
                  True to 0.2 mm ✓
                </motion.span>
              </div>
            </motion.div>
          </motion.div>

          {/* the opening words */}
          <motion.div
            data-qa="layered"
            className="relative shrink-0 pt-5 will-change-transform lg:landscape:order-1 lg:landscape:pt-0"
            style={{ opacity: headO, y: headY, pointerEvents: headEvents }}
          >
            <motion.p
              className="font-mono text-[11px] uppercase tracking-[0.08em] text-silk sm:text-[12px]"
              initial={reduce ? false : { opacity: 0 }}
              animate={intro || reduce ? { opacity: 1 } : {}}
              transition={{ duration: 0.8 }}
            >
              Bike workshop · {SITE.street}
            </motion.p>
            <SplitText
              as="h1"
              id="hero-title"
              text="Bikes, put right."
              accent={["right."]}
              accentClass="text-silk"
              go={intro}
              delay={0.2}
              className="mt-3 text-[clamp(64px,19vw,104px)] leading-[0.84] md:text-[clamp(104px,13vw,150px)] lg:landscape:text-[clamp(96px,10.4vw,200px)]"
            />
            <motion.p
              className="mt-4 max-w-[42ch] text-[16px] leading-relaxed text-pearl md:mt-6 md:text-[18px]"
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={intro || reduce ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.8, ease: EASE, delay: 0.7 }}
            >
              Servicing and repairs for every kind of bike. Fixed prices on the board, and a text before
              anything extra.
            </motion.p>
            <motion.div
              className="mt-5 flex gap-3 md:mt-7"
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={intro || reduce ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.8, ease: EASE, delay: 0.9 }}
            >
              <Magnetic>
                <button
                  type="button"
                  data-open-booking
                  onClick={() => openSheet()}
                  className="btn-honey px-7"
                >
                  {BOOKING.cta}
                </button>
              </Magnetic>
              <Magnetic>
                <a href="#menu" className="btn-ghost-light px-6 max-[379px]:hidden">
                  See prices
                </a>
              </Magnetic>
              <a
                href={SITE.phoneHref}
                className="btn-ghost-light w-[50px] shrink-0 px-0 min-[380px]:hidden"
                aria-label={`Call ${SITE.phone}`}
              >
                <Phone size={17} />
              </a>
            </motion.div>
            <motion.p
              className="mt-5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-mist max-md:hidden md:mt-7 md:text-[11.5px]"
              initial={reduce ? false : { opacity: 0 }}
              animate={intro || reduce ? { opacity: 1 } : {}}
              transition={{ duration: 0.8, delay: 1.15 }}
            >
              Tune-up ${tune.price} · same day · 30 days of free tweaks
            </motion.p>
          </motion.div>
        </div>

        {/* scroll to lace */}
        <motion.p
          aria-hidden="true"
          className="absolute bottom-7 right-8 z-[4] hidden items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-pearl lg:flex"
          style={{ opacity: hintO }}
        >
          Scroll to lace the wheel <ArrowDown size={14} className="animate-bounce" />
        </motion.p>

        {/* the promise */}
        <motion.div
          data-qa="scroll-scene"
          className="absolute inset-x-0 bottom-0 z-[5] mx-auto max-w-[1360px] px-5 pb-[max(3.5rem,env(safe-area-inset-bottom))] will-change-transform md:px-8 md:pb-20"
          style={{ opacity: outro, y: outroY, pointerEvents: outroEvents }}
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-silk sm:text-[12px]">
            Tune-up · ${tune.price} · {tune.spec}
          </p>
          <p className="wide mt-3 max-w-[9ch] font-display text-[clamp(64px,18vw,96px)] font-[850] leading-[0.84] md:text-[clamp(96px,11vw,176px)]">
            In by 9. <span className="font-[300] text-silk">Out by 5.</span>
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => openSheet()} className="btn-honey px-7" tabIndex={-1}>
              {BOOKING.cta}
            </button>
            <a href="#menu" className="btn-ghost-light px-6" tabIndex={-1}>
              See prices <ArrowDown size={16} />
            </a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
