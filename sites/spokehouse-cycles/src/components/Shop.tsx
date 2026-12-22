import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { Img } from "./Img";
import { Mark } from "./Logo";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { Counter } from "./fx/Counter";
import { Lit } from "./fx/Lit";
import { RULES, SHOP, STATS } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

/**
 * The workshop: who's behind the bench, said once and lit word by word;
 * a whole bike laid out in parts; three numbers that matter; and the house
 * rules, as they'd be pinned on the wall.
 */
export function Shop() {
  const photo = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: photo, offset: ["start end", "end start"] });
  const drift = useTransform(scrollYProgress, [0, 1], ["-6%", "6%"]);

  return (
    <section
      id="shop"
      className="sheet relative -mt-9 rounded-t-[28px] bg-ivory pb-24 pt-24 text-ink shadow-[0_-24px_50px_-20px_rgb(16_20_25/0.45)] md:-mt-12 md:rounded-t-[44px] md:pb-32 md:pt-32"
      aria-labelledby="shop-title"
    >
      <div className="mx-auto max-w-[1360px] px-5 md:px-8">
        <SectionHead
          id="shop-title"
          label="05 / The workshop"
          title="A workshop, not a shop."
          accent={["not", "a", "shop."]}
        />
        <Lit
          text={SHOP}
          className="mt-10 max-w-[30ch] text-[clamp(26px,3.4vw,46px)] font-semibold leading-[1.15] tracking-[-0.015em] md:mt-14"
        />

        <div
          ref={photo}
          data-qa="layered"
          className="relative mt-14 aspect-[4/3] overflow-hidden rounded-[22px] bg-stone md:mt-20 md:aspect-[16/9]"
        >
          <motion.div
            className="absolute inset-x-0 -inset-y-[7%] will-change-transform"
            style={{ y: reduce ? 0 : drift }}
          >
            <Img
              name="exploded"
              widths={[800, 1200, 1600, 2000]}
              sizes="(min-width: 1360px) 1300px, 96vw"
              alt="A whole road bike laid out in parts on a wooden floor: frame, fork, wheels, cranks, brakes and bolts"
              className="h-full w-full object-cover"
            />
          </motion.div>
        </div>
        <p className="mt-4 flex justify-between gap-4 font-mono text-[11px] uppercase tracking-[0.06em] text-ash">
          <span>Overhaul · every part off, every part back</span>
          <span className="max-sm:hidden">Ticket 241 · 3–4 days</span>
        </p>

        <dl className="mt-14 grid gap-8 border-t border-ink/12 pt-10 sm:grid-cols-3 md:mt-20">
          {STATS.map((s) => (
            <Reveal key={s.label}>
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-display text-[clamp(84px,9vw,140px)] font-[850] leading-[0.8] text-ink">
                <Counter to={s.value} format={(n) => `${s.prefix}${Math.round(n)}`} />
                <span className="text-rose">{s.suffix}</span>
              </dd>
              <p aria-hidden="true" className="mt-3 max-w-[24ch] text-[15.5px] leading-snug text-ash">
                {s.label}
              </p>
            </Reveal>
          ))}
        </dl>

        {/* the house rules */}
        <Reveal className="mt-16 md:mt-24">
          <div className="relative overflow-hidden rounded-[22px] bg-noir p-6 text-ivory md:p-12">
            <Mark className="pointer-events-none absolute -right-10 -top-6 h-[320px] w-[320px] text-ivory/[0.04] md:h-[460px] md:w-[460px]" />
            <p className="eyebrow text-silk">Pinned above the bench</p>
            <h3 className="mt-3 text-[clamp(48px,6vw,92px)] leading-[0.84]">House rules.</h3>
            <ol className="relative mt-8 grid gap-x-10 md:mt-12 md:grid-cols-2">
              {RULES.map((r, i) => (
                <li key={r} className="flex items-baseline gap-4 border-t border-ivory/15 py-4">
                  <span className="font-mono text-[12px] text-silk">{String(i + 1).padStart(2, "0")}</span>
                  <span className="text-[18px] font-semibold leading-snug md:text-[20px]">{r}</span>
                </li>
              ))}
            </ol>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
