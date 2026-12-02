import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { useRef } from "react";
import { Img } from "./Img";
import { SectionHead } from "./Section";
import { DAY } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const TONES = [
  "bg-noir text-ivory",
  "bg-card text-ink",
  "bg-silk text-noir",
  "bg-coal text-ivory",
] as const;
const PHOTOS = [
  { name: "boards", alt: "A row of surfboards standing in the sand under palm trees" },
  { name: "sets", alt: "A set of waves breaking white across the bay" },
  { name: "crash", alt: "A green wave pitching over into white water" },
  { name: "sunset", alt: "A wave curling over with the sun low behind it" },
] as const;

/**
 * Your first morning, as a stack of cards: each time of day pins under the
 * header and the next slides up over it, the ones beneath easing back.
 */
export function Day() {
  const list = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: list, offset: ["start start", "end end"] });
  return (
    <section id="day" className="relative bg-ivory py-24 text-ink md:py-32" aria-labelledby="day-title">
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="day-title"
          label="Your morning"
          title="Two hours, start to stoke."
          accent={["stoke."]}
          intro="What a first lesson looks like, from the shed to the coffee van."
        />
        <ol ref={list} className="mt-14 md:mt-20">
          {DAY.map((s, i) => (
            <Card key={s.title} i={i} n={DAY.length} step={s} progress={scrollYProgress} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function Card({
  i,
  n,
  step,
  progress,
}: {
  i: number;
  n: number;
  step: (typeof DAY)[number];
  progress: MotionValue<number>;
}) {
  const reduce = useReducedMotionSafe();
  const scale = useTransform(progress, [i / n, 1], [1, 1 - (n - 1 - i) * 0.04]);
  const photo = PHOTOS[i % PHOTOS.length]!;
  return (
    <li className="sticky mb-[14vh] last:mb-0" style={{ top: `calc(var(--nav-h) + 18px + ${i * 18}px)` }}>
      <motion.div
        className={`grid origin-top overflow-hidden rounded-[24px] shadow-[0_-24px_60px_-34px_rgba(0,0,0,0.6)] md:min-h-[440px] md:grid-cols-[1.1fr_0.9fr] ${TONES[i % 4]}`}
        style={reduce ? {} : { scale }}
      >
        <div className="flex flex-col justify-between gap-8 p-7 md:p-12">
          <p className="font-display text-[clamp(88px,13vw,190px)] font-[850] leading-[0.78] tabular-nums">
            {step.time}
            <span className="sr-only"> am</span>
          </p>
          <div>
            <h3 className="text-[clamp(38px,4.6vw,68px)] leading-[0.9]">{step.title}</h3>
            <p className="mt-4 max-w-[42ch] text-[17px] leading-relaxed">{step.text}</p>
          </div>
        </div>
        <div className="relative aspect-[16/10] md:aspect-auto">
          <Img
            name={photo.name}
            widths={[800, 1200]}
            sizes="(min-width:768px) 560px, 92vw"
            alt={photo.alt}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>
      </motion.div>
    </li>
  );
}
