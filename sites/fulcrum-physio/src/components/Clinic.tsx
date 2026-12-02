import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { Counter } from "./fx/Counter";
import { Lit } from "./fx/Lit";
import { SITE, TEAM } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

const SCATTER = [
  { name: "band", alt: "A physio guiding a resistance band exercise for the arm", pos: "left-0 top-[4%] w-[15vw] max-w-[220px] aspect-[3/4]", speed: -180, turn: -4 },
  { name: "gun", alt: "A massage gun working on a shoulder", pos: "right-0 top-0 w-[13vw] max-w-[200px] aspect-square", speed: -260, turn: 4 },
  { name: "stretch", alt: "A man stretching his arm across his chest on an outdoor court", pos: "left-[3%] bottom-0 w-[12vw] max-w-[180px] aspect-[4/5]", speed: -80, turn: 3 },
  { name: "kettlebell", alt: "A woman squatting with a kettlebell", pos: "right-[2%] bottom-[4%] w-[14vw] max-w-[210px] aspect-[4/5]", speed: -210, turn: -3 },
] as const;

const STATS = [
  { to: Number(SITE.est), label: "Opened in New Farm" },
  { to: 3, label: "Physios, all hands-on" },
  { to: 45, label: "Minutes at your first visit" },
  { to: 4, label: "Reformers in the studio" },
] as const;

/**
 * The clinic, in a statement that lights up as you read it, with the work
 * scattered round it at different depths. Then the three of us.
 */
export function Clinic() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const { openSheet } = useBooking();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <section
      id="clinic"
      ref={ref}
      className="relative overflow-hidden bg-noir py-24 text-ivory md:py-36"
      aria-labelledby="clinic-title"
    >
      <div className="relative mx-auto max-w-[1320px] px-5 md:px-8">
        <Reveal>
          <p className="eyebrow text-center text-silk">04 · Return</p>
        </Reveal>
        <h2 id="clinic-title" className="sr-only">
          The clinic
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
            text={`A bright clinic on ${SITE.street} with a gym out the back. We don't do ten-minute appointments or machines that buzz while you wait. We find what's wrong, treat it with our hands, and build you back stronger than before.`}
            className="relative z-10 mx-auto mt-6 max-w-[22ch] text-center text-[clamp(30px,4.6vw,64px)] font-[760] uppercase leading-[0.98] tracking-[-0.035em] [font-stretch:112%] lg:max-w-[19ch]"
          />
        </div>

        <div className="mt-14 grid grid-cols-2 gap-3 lg:hidden">
          {SCATTER.map((s, i) => (
            <Reveal key={s.name} delay={(i % 2) * 0.08} className={i % 2 ? "mt-10" : ""}>
              <div className="aspect-[4/5] overflow-hidden rounded-[16px] bg-coal">
                <Img name={s.name} widths={[800, 1200, 1600]} sizes="(min-width:640px) 64vw, 60vw" alt={s.alt} className="h-full w-full object-cover" />
              </div>
            </Reveal>
          ))}
        </div>

        <dl className="mx-auto mt-16 grid max-w-[1000px] grid-cols-2 gap-y-10 border-t border-ivory/15 pt-10 md:mt-28 md:grid-cols-4">
          {STATS.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.06} className="text-center">
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <span className="block text-[clamp(44px,5.4vw,72px)] font-[800] leading-none tracking-[-0.04em] text-silk [font-stretch:118%]">
                  <Counter to={s.to} />
                </span>
                <span className="mt-2 block text-[14px] text-pearl">{s.label}</span>
              </dd>
            </Reveal>
          ))}
        </dl>

        <ul className="mx-auto mt-20 grid max-w-[1000px] gap-3 md:grid-cols-3">
          {TEAM.map((t, i) => (
            <Reveal as="li" key={t.id} delay={i * 0.06}>
              <button
                type="button"
                onClick={() => openSheet({ physio: t.id })}
                className="group flex w-full items-center justify-between gap-4 rounded-[18px] border border-ivory/15 px-5 py-5 text-left transition-colors hover:border-silk hover:bg-silk hover:text-noir"
              >
                <span>
                  <span className="block text-[19px] font-[760] uppercase tracking-[-0.02em] [font-stretch:112%]">
                    {t.name}
                  </span>
                  <span className="block text-[14px] text-pearl group-hover:text-noir">{t.role}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold">
                  Book with {t.name.split(" ")[0]} <ArrowRight size={16} />
                </span>
              </button>
            </Reveal>
          ))}
        </ul>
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
