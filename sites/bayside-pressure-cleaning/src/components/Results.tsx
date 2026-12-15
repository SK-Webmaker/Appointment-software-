import { motion, useInView } from "framer-motion";
import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { Counter } from "./fx/Counter";
import { RevealImg } from "./fx/RevealImg";
import { PAIRS, STATS } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const EASE = [0.65, 0, 0.35, 1] as const;

/** Results: a job caught halfway, two before-and-afters you can flip, and the numbers. */
export function Results() {
  return (
    <section id="results" className="relative bg-ivory py-24 text-ink md:py-32" aria-labelledby="results-title">
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="results-title"
          label="Results"
          title="See the difference."
          accent={["difference."]}
          intro="A few recent Bayside jobs, before and after. Tap Before or After to compare."
        />

        <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-12 lg:gap-6">
          <figure data-qa="layered" className="relative md:col-span-2 lg:col-span-6">
            <RevealImg className="relative aspect-[4/5] rounded-[14px] bg-stone md:aspect-[16/11] lg:aspect-[4/5]">
              <Img
                name="halfway"
                widths={[600, 900, 1200, 1600]}
                sizes="(min-width: 1024px) 46vw, 100vw"
                alt="Pavers mid-clean: the right-hand side washed to a warm sandstone, the left still dark with grime"
                className="h-full w-full object-cover object-[50%_60%]"
              />
            </RevealImg>
            <figcaption className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2">
              <span className="rounded-[4px] bg-silk px-2.5 py-1.5 text-[13px] font-bold text-noir">Mid-job</span>
              <span className="rounded-[4px] bg-noir/75 px-2.5 py-1.5 text-[13px] font-semibold text-ivory backdrop-blur-sm">
                Right side cleaned · left side next
              </span>
            </figcaption>
          </figure>
          {PAIRS.map((p, i) => (
            <Flip key={p.id} pair={p} delay={0.08 * (i + 1)} />
          ))}
        </div>

        <dl className="mt-16 grid gap-8 border-t border-ink/15 pt-10 sm:grid-cols-3 md:mt-20">
          {STATS.map((s, i) => (
            <Reveal key={s.label} delay={0.06 * i}>
              <dt className="sr-only">{s.label}</dt>
              <dd className="flex items-start gap-2 font-display text-[clamp(64px,7vw,104px)] font-[850] leading-[0.9] tracking-[-0.04em]">
                <Counter to={s.value} format={(n) => `${n.toFixed(s.decimals)}${s.suffix}`} />
                {"star" in s && (
                  <Star size={34} className="mt-2 shrink-0 fill-rose text-rose" aria-hidden="true" />
                )}
              </dd>
              <dd className="mt-3 max-w-[26ch] text-[15.5px] leading-snug text-ash">{s.label}</dd>
            </Reveal>
          ))}
        </dl>
      </div>
    </section>
  );
}

type Pair = (typeof PAIRS)[number];

/**
 * A before-and-after that flips by itself the first time you see it, then
 * lets you flip it back and forth. The two photos were taken from slightly
 * different spots, so it wipes between them rather than sliding a divider.
 */
function Flip({ pair, delay }: { pair: Pair; delay: number }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -25% 0px" });
  const reduce = useReducedMotionSafe();
  const [after, setAfter] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    if (!seen || touched.current) return undefined;
    const t = window.setTimeout(() => !touched.current && setAfter(true), reduce ? 0 : 1100);
    return () => window.clearTimeout(t);
  }, [seen, reduce]);

  const pick = (v: boolean) => {
    touched.current = true;
    setAfter(v);
  };

  return (
    <figure ref={ref} data-qa="layered" className="lg:col-span-3">
      <Reveal delay={delay} className="relative aspect-[4/5] overflow-hidden rounded-[14px] bg-stone lg:aspect-auto lg:h-full">
        <Img
          name={pair.before}
          widths={[600, 900, 1200]}
          sizes="(min-width: 1024px) 24vw, (min-width: 768px) 50vw, 100vw"
          alt={`${pair.alt}, before cleaning`}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <motion.div
          className="absolute inset-0"
          initial={false}
          animate={{ clipPath: after ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)" }}
          transition={{ duration: reduce ? 0 : 1.1, ease: EASE }}
        >
          <Img
            name={pair.after}
            widths={[600, 900, 1200]}
            sizes="(min-width: 1024px) 24vw, (min-width: 768px) 50vw, 100vw"
            alt={`${pair.alt}, after cleaning`}
            className="h-full w-full object-cover"
          />
        </motion.div>
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          initial={false}
          animate={{ x: after ? "0%" : "-100%", opacity: [0, 1, 1, 0] }}
          transition={{ duration: reduce ? 0 : 1.1, ease: EASE }}
        >
          <span className="absolute inset-y-0 -right-px w-[2px] bg-white shadow-[0_0_12px_3px_rgb(140_210_255/0.8)]" />
        </motion.span>
        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
          <span className="rounded-[4px] bg-noir/75 px-2.5 py-1.5 text-[13px] font-bold text-ivory backdrop-blur-sm">
            {pair.title}
          </span>
          <div className="flex rounded-[6px] bg-noir/75 p-1 backdrop-blur-sm" role="group" aria-label={`${pair.title}: before or after`}>
            {(["Before", "After"] as const).map((l) => {
              const on = (l === "After") === after;
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(l === "After")}
                  className={`min-h-[40px] min-w-[58px] rounded-[4px] px-2.5 text-[13px] font-bold transition-colors ${on ? "bg-silk text-noir" : "text-ivory hover:text-silk"}`}
                >
                  {l}
                </button>
              );
            })}
          </div>
        </div>
      </Reveal>
    </figure>
  );
}
