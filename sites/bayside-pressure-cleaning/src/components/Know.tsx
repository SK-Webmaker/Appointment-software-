import { animate, motion, useInView } from "framer-motion";
import { Footprints, Home, Plus, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { FAQ, METHODS, WHY_CLEAN } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const ICONS = { home: Home, steps: Footprints, shield: ShieldCheck } as const;

/** Good to know: why it's worth doing, how it's done, how often, and the usual questions. Short. */
export function Know() {
  return (
    <section id="know" className="relative bg-ivory py-24 text-ink md:py-32" aria-labelledby="know-title">
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="know-title"
          label="Good to know"
          title="The short version."
          accent={["version."]}
          intro="Why it's worth doing, how it's done, and how often — in under a minute."
        />

        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {WHY_CLEAN.map((w, i) => {
            const Icon = ICONS[w.icon];
            return (
              <Reveal key={w.title} delay={0.06 * i} className="rounded-[14px] bg-card p-6 md:p-7">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-rose text-card">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-[24px] leading-tight">{w.title}</h3>
                <p className="mt-2 text-[15.5px] leading-relaxed text-ash">{w.text}</p>
              </Reveal>
            );
          })}
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          {METHODS.map((m, i) => (
            <Reveal key={m.id} delay={0.06 * i} className="rounded-[14px] bg-noir p-6 text-ivory md:p-7">
              <Gauge level={m.level} />
              <h3 className="mt-4 text-[24px] leading-tight">{m.name}</h3>
              <p className="mt-1 text-[14px] font-semibold text-silk">{m.for}</p>
              <p className="mt-3 text-[15.5px] leading-relaxed text-pearl">{m.text}</p>
            </Reveal>
          ))}
          <Reveal delay={0.12} className="flex flex-col justify-between rounded-[14px] border-2 border-rose p-6 md:p-7">
            <p className="text-[13px] font-bold uppercase tracking-[0.18em] text-rose">How often?</p>
            <p className="wide mt-4 font-display text-[clamp(64px,6vw,92px)] font-[850] leading-[0.9]">
              12–18
            </p>
            <p className="mt-3 text-[15.5px] leading-relaxed text-ash">
              <strong className="font-bold text-ink">months, for most properties.</strong> Sooner for shaded
              areas, or spots near trees and gardens.
            </p>
          </Reveal>
        </div>

        <div className="mt-20 grid gap-8 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <Reveal>
            <h3 className="text-[clamp(32px,3.4vw,52px)] leading-[0.98]">Questions people ask.</h3>
          </Reveal>
          <Reveal delay={0.06}>
            <div className="divide-y divide-ink/12 border-y border-ink/12">
              {FAQ.map((f) => (
                <details key={f.q} className="group">
                  <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] font-bold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <Plus size={18} className="shrink-0 transition-transform duration-300 group-open:rotate-45" />
                  </summary>
                  <p className="max-w-[60ch] pb-5 text-[15.5px] leading-relaxed text-ash">{f.a}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** A pressure dial whose needle swings to the method's setting when it comes into view. */
function Gauge({ level }: { level: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const reduce = useReducedMotionSafe();
  const angle = -90 + 180 * level;
  const [a, setA] = useState(-90);
  useEffect(() => {
    if (reduce) return void setA(angle);
    if (!seen) return undefined;
    const c = animate(-90, angle, { duration: 1.4, ease: [0.22, 1, 0.36, 1], onUpdate: setA });
    return () => c.stop();
  }, [seen, reduce, angle]);
  const ticks = Array.from({ length: 11 }, (_, i) => -90 + i * 18);
  return (
    <svg ref={ref} viewBox="0 0 120 68" className="h-[68px] w-[120px]" aria-hidden="true">
      <path d="M10 62a50 50 0 0 1 100 0" fill="none" stroke="rgb(199 219 236 / 0.2)" strokeWidth="6" strokeLinecap="round" />
      <motion.path
        d="M10 62a50 50 0 0 1 100 0"
        fill="none"
        stroke="#4fbfff"
        strokeWidth="6"
        strokeLinecap="round"
        initial={{ pathLength: reduce ? level : 0 }}
        animate={{ pathLength: seen || reduce ? level : 0 }}
        transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
      />
      {ticks.map((t) => (
        <line
          key={t}
          x1="60"
          y1="22"
          x2="60"
          y2="26"
          stroke="rgb(199 219 236 / 0.5)"
          strokeWidth="1.2"
          transform={`rotate(${t} 60 62)`}
        />
      ))}
      <line
        x1="60"
        y1="62"
        x2="60"
        y2="24"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        transform={`rotate(${a.toFixed(2)} 60 62)`}
      />
      <circle cx="60" cy="62" r="4.5" fill="#ffffff" />
    </svg>
  );
}
