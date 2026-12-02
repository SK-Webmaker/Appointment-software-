import { motion, useScroll, useTransform } from "framer-motion";
import { useRef, type ReactNode } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { Counter } from "./fx/Counter";
import { Lit } from "./fx/Lit";
import { SITE } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const SCATTER = [
  { name: "grill", alt: "Meat searing over glowing coals, flames licking up", pos: "left-0 top-[4%] w-[15vw] max-w-[220px] aspect-[3/4]", speed: -180, turn: -4 },
  { name: "flames", alt: "A gloved hand turning food as flames burst up from the grill", pos: "right-0 top-0 w-[14vw] max-w-[210px] aspect-square", speed: -260, turn: 4 },
  { name: "logs", alt: "Split logs burning in an open fireplace", pos: "left-[3%] bottom-0 w-[13vw] max-w-[190px] aspect-[4/5]", speed: -80, turn: 3 },
  { name: "plating", alt: "A chef plating dishes in a dim kitchen, in black and white", pos: "right-[2%] bottom-[4%] w-[15vw] max-w-[220px] aspect-[4/5]", speed: -210, turn: -3 },
] as const;

const STATS = [
  { to: Number(SITE.est), label: "First lit on Henry St" },
  { to: 1, label: "Fire, no gas, no electric grill" },
  { to: 6, label: "Courses on the tasting" },
  { to: 48, label: "Seats, and six at the counter" },
] as const;

/**
 * The fire, in a statement that lights up as you read it, with the kitchen
 * scattered round it at different depths, drifting as you scroll.
 */
export function Fire() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <section
      id="fire"
      ref={ref}
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-36"
      aria-labelledby="fire-title"
    >
      <div className="relative mx-auto max-w-[1320px] px-5 md:px-8">
        <Reveal>
          <p className="eyebrow text-center">The fire</p>
        </Reveal>
        <h2 id="fire-title" className="sr-only">
          The fire
        </h2>
        <div className="relative">
          <div className="pointer-events-none absolute -inset-x-2 inset-y-0 hidden lg:block" aria-hidden="true">
            {SCATTER.map((s) => (
              <Drift key={s.name} p={p} speed={reduce ? 0 : s.speed} turn={s.turn} className={s.pos}>
                <Img name={s.name} widths={[800, 1200]} sizes="20vw" alt="" className="h-full w-full object-cover" />
              </Drift>
            ))}
          </div>
          <Lit
            text={`There is no gas in our kitchen. Every plate on ${SITE.street} is cooked over ironbark and jarrah — seared on the coals, roasted in the ash, baked in the oven we light at noon and let die after the last table.`}
            className="relative z-10 mx-auto mt-6 max-w-[22ch] text-center font-display text-[clamp(34px,5.4vw,76px)] leading-[1.05] lg:max-w-[20ch]"
          />
        </div>

        <div className="mt-14 grid grid-cols-2 gap-3 lg:hidden">
          {SCATTER.map((s, i) => (
            <Reveal key={s.name} delay={(i % 2) * 0.08} className={i % 2 ? "mt-10" : ""}>
              <div className="aspect-[4/5] overflow-hidden rounded-[16px] bg-stone">
                <Img name={s.name} widths={[800, 1200, 1600]} sizes="(min-width:640px) 64vw, 60vw" alt={s.alt} className="h-full w-full object-cover" />
              </div>
            </Reveal>
          ))}
        </div>

        <dl className="mx-auto mt-16 grid max-w-[1000px] grid-cols-2 gap-y-10 border-t border-ink/15 pt-10 md:mt-28 md:grid-cols-4">
          {STATS.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.06} className="text-center">
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <span className="block font-display text-[clamp(48px,6vw,84px)] leading-none">
                  <Counter to={s.to} />
                </span>
                <span className="mt-2 block text-[14px] text-ash">{s.label}</span>
              </dd>
            </Reveal>
          ))}
        </dl>

      </div>
    </section>
  );
}

function Drift({
  p,
  speed,
  turn,
  className,
  children,
}: {
  p: ReturnType<typeof useScroll>["scrollYProgress"];
  speed: number;
  turn: number;
  className: string;
  children: ReactNode;
}) {
  const y = useTransform(p, [0, 1], [speed * -0.5, speed * 0.5]);
  const r = useTransform(p, [0, 1], [turn, -turn]);
  return (
    <motion.div
      className={`absolute overflow-hidden rounded-[16px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.7)] will-change-transform ${className}`}
      style={{ y, rotate: r }}
    >
      {children}
    </motion.div>
  );
}
