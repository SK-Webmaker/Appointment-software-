import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { Img } from "./Img";
import { SectionHead } from "./Section";
import { STEPS } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

type Step = (typeof STEPS)[number];

/**
 * How it works: four cards that stick as you scroll, each sliding over the
 * last, which settles back and dims under it — a stack of job tickets.
 */
export function How() {
  return (
    <section
      id="how"
      className="sheet relative -mt-9 rounded-t-[28px] bg-ivory pb-24 pt-24 text-ink shadow-[0_-24px_50px_-20px_rgb(16_20_25/0.45)] md:-mt-12 md:rounded-t-[44px] md:pb-32 md:pt-32"
      aria-labelledby="how-title"
    >
      <div className="mx-auto max-w-[1360px] px-5 md:px-8">
        <SectionHead
          id="how-title"
          label="03 / How it works"
          title="Noisy at 9. Quiet by 5."
          accent={["Quiet", "by", "5."]}
          intro="No waiting list and no mystery. Four steps from a noisy bike to a quiet one."
        />
        <ol className="mt-14 md:mt-20">
          {STEPS.map((s, i) => (
            <Card key={s.n} step={s} i={i} last={i === STEPS.length - 1} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function Card({ step, i, last }: { step: Step; i: number; last: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  const reduce = useReducedMotionSafe();
  // 0 while it's the top card, 1 once the next card has fully covered it
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, last ? 1 : 0.92]);
  const dim = useTransform(scrollYProgress, [0, 1], [0, last ? 0 : 0.5]);
  return (
    <li
      ref={ref}
      className="sticky mb-6 h-[min(76svh,620px)] min-h-[520px] md:mb-10"
      style={{ top: `calc(var(--nav-h) + ${16 + i * 14}px)` }}
    >
      <motion.article
        className="relative flex h-full origin-top flex-col overflow-hidden rounded-[22px] bg-card will-change-transform md:grid md:grid-cols-[1fr_1.05fr]"
        style={reduce ? {} : { scale }}
        aria-labelledby={`step-${step.n}`}
      >
        <div className="flex min-h-0 flex-1 flex-col justify-between p-6 md:p-10">
          <p className="font-display text-[clamp(72px,12vw,180px)] font-[850] leading-[0.8] text-rose">
            {step.n}
          </p>
          <div>
            <h3 id={`step-${step.n}`} className="text-[clamp(40px,5vw,76px)] leading-[0.86]">
              {step.title}
            </h3>
            <p className="mt-4 max-w-[38ch] text-[16px] leading-relaxed text-ash md:text-[17.5px]">
              {step.text}
            </p>
          </div>
        </div>
        <div className="relative order-first h-[38%] shrink-0 md:order-none md:h-auto">
          <Img
            name={step.image}
            widths={step.image === "commute" || step.image === "hub" ? [480, 720, 1000] : [600, 900, 1200]}
            sizes="(min-width: 1360px) 700px, (min-width: 768px) 52vw, 92vw"
            alt={step.alt}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-noir"
          style={{ opacity: reduce ? 0 : dim }}
        />
      </motion.article>
    </li>
  );
}
