import { motion, useScroll, useTransform } from "framer-motion";
import { useRef, type ReactNode } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { Counter } from "./fx/Counter";
import { Lit } from "./fx/Lit";
import { SITE } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const SCATTER = [
  {
    name: "studio",
    alt: "The studio in black and white: an artist at work under a lamp, flash framed on the walls",
    pos: "left-0 top-[2%] w-[15vw] max-w-[220px] aspect-[3/4]",
    speed: -160,
    turn: -4,
  },
  {
    name: "neon",
    alt: "A red neon skull glowing on the wall of a dark tattoo studio",
    pos: "right-0 top-0 w-[13vw] max-w-[200px] aspect-square",
    speed: -260,
    turn: 5,
  },
  {
    name: "machine",
    alt: "A rotary tattoo machine in a gloved hand, mid-line",
    pos: "left-[3%] bottom-0 w-[12vw] max-w-[180px] aspect-square",
    speed: -60,
    turn: 3,
  },
  {
    name: "glove",
    alt: "A black-gloved hand stretching skin beside fresh black ink",
    pos: "right-[2%] bottom-[4%] w-[14vw] max-w-[210px] aspect-[4/5]",
    speed: -210,
    turn: -3,
  },
] as const;

const STATS = [
  { to: Number(SITE.est), label: "Opened on Smith St", format: (n: number) => String(Math.round(n)) },
  { to: 3, label: "Artists, one chair each", format: (n: number) => String(Math.round(n)) },
  { to: 100, label: "Per cent custom drawn", format: (n: number) => `${Math.round(n)}%` },
  { to: 3, label: "Months of free touch-ups", format: (n: number) => String(Math.round(n)) },
] as const;

/**
 * The studio, in one statement that lights up word by word as you read it,
 * with photos of the room scattered round it at different depths — they
 * drift at different speeds as you scroll, so the page has layers.
 */
export function Studio() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <section
      id="studio"
      ref={ref}
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-36"
      aria-labelledby="studio-title"
    >
      <div className="relative mx-auto max-w-[1320px] px-5 md:px-8">
        <Reveal>
          <p className="eyebrow text-center">The studio</p>
        </Reveal>
        <h2 id="studio-title" className="sr-only">
          About the studio
        </h2>
        <div className="relative">
          {/* the scattered photos (wide screens): each one drifts at its own speed */}
          <div className="pointer-events-none absolute -inset-x-2 inset-y-0 hidden lg:block" aria-hidden="true">
            {SCATTER.map((s) => (
              <Drift key={s.name} p={p} speed={reduce ? 0 : s.speed} turn={s.turn} className={s.pos}>
                    <Img
                      name={s.name}
                      widths={[800, 1200]}
                      sizes="20vw"
                      alt=""
                      className="h-full w-full object-cover"
                    />
              </Drift>
            ))}
          </div>
          <Lit
            text={`A small studio on ${SITE.street}. Three artists, one chair each, and no walk-in rush. Every piece is drawn from scratch for the person wearing it — then healed properly, and touched up free if it needs it.`}
            className="relative mx-auto mt-6 max-w-[22ch] text-center font-display text-[clamp(36px,6.2vw,84px)] leading-[1.02] lg:max-w-[19ch]"
          />
        </div>

        {/* the same photos, as a grid, on smaller screens */}
        <div className="mt-14 grid grid-cols-2 gap-3 lg:hidden">
          {SCATTER.map((s, i) => (
            <Reveal key={s.name} delay={(i % 2) * 0.08} className={i % 2 ? "mt-10" : ""}>
              <div className="aspect-[4/5] overflow-hidden rounded-[14px] bg-coal">
                <Img
                  name={s.name}
                  widths={[800, 1200]}
                  sizes="(min-width:640px) 46vw, 48vw"
                  alt={s.alt}
                  className="h-full w-full object-cover"
                />
              </div>
            </Reveal>
          ))}
        </div>

        <dl className="mx-auto mt-16 grid max-w-[980px] grid-cols-2 gap-y-10 border-t border-ink/15 pt-10 md:mt-28 md:grid-cols-4">
          {STATS.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.06} className="text-center">
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <span className="block font-display text-[clamp(48px,6vw,80px)] leading-none">
                  <Counter to={s.to} format={s.format} />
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
      className={`absolute overflow-hidden rounded-[14px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.55)] will-change-transform ${className}`}
      style={{ y, rotate: r }}
    >
      {children}
    </motion.div>
  );
}
