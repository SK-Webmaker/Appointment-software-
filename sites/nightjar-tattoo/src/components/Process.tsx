import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { useRef } from "react";
import { Img } from "./Img";
import { SectionHead } from "./Section";
import { PROCESS } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const TONES = [
  "bg-noir text-ivory",
  "bg-card text-ink",
  "bg-candy text-noir",
  "bg-coal text-ivory",
] as const;
const PHOTOS = [
  { name: "studio", alt: "The studio at work in black and white" },
  { name: "fineline2", alt: "A fine-line design being tattooed, the stencil still visible" },
  { name: "session", alt: "An artist in a cap tattooing a client lying on the bench" },
  { name: "backpiece", alt: "An artist tattooing lettering onto a client's side" },
] as const;

/**
 * How a tattoo happens, as a stack of cards: each one pins under the header
 * and the next slides up over it, while the ones beneath shrink back a little.
 */
export function Process() {
  const list = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: list, offset: ["start start", "end end"] });
  return (
    <section
      id="process"
      className="relative bg-ivory py-24 text-ink md:py-32"
      aria-labelledby="process-title"
    >
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="process-title"
          label="Process"
          title="From an idea to healed skin."
          accent={["healed"]}
          intro="Four steps, no surprises. You'll see your drawing before a needle comes near you, and you'll know the price before you sit down."
        />
        <ol ref={list} className="mt-14 md:mt-20">
          {PROCESS.map((s, i) => (
            <Card key={s.title} i={i} n={PROCESS.length} step={s} progress={scrollYProgress} />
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
  step: (typeof PROCESS)[number];
  progress: MotionValue<number>;
}) {
  const reduce = useReducedMotionSafe();
  const scale = useTransform(progress, [i / n, 1], [1, 1 - (n - 1 - i) * 0.04]);
  const photo = PHOTOS[i % PHOTOS.length]!;
  return (
    <li
      className="sticky mb-[14vh] last:mb-0"
      style={{ top: `calc(var(--nav-h) + 18px + ${i * 18}px)` }}
    >
      <motion.div
        className={`grid origin-top overflow-hidden rounded-[24px] shadow-[0_-24px_60px_-34px_rgba(0,0,0,0.6)] md:min-h-[440px] md:grid-cols-[1.1fr_0.9fr] ${TONES[i % 4]}`}
        style={reduce ? {} : { scale }}
      >
        <div className="flex flex-col justify-between gap-8 p-7 md:p-12">
          <div className="flex items-start justify-between gap-4">
            <span className="font-display text-[clamp(88px,13vw,180px)] leading-[0.78]">
              0{i + 1}
            </span>
            <span className="rounded-full border border-current/30 px-3 py-1 text-[13px] font-semibold">
              {step.meta}
            </span>
          </div>
          <div>
            <h3 className="font-display text-[clamp(36px,4.4vw,64px)] leading-none">{step.title}</h3>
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
