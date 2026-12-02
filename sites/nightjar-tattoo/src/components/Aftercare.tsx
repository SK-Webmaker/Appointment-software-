import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { HEAL } from "@/site.config";
import { useReducedMotionSafe } from "@/lib/motion";

const DAYS = 30;
const R = 92;
const C = 2 * Math.PI * R;

/**
 * Healing, day by day: drag through the first month and see what your
 * tattoo is doing and what to do about it. The ring fills as the days go.
 */
export function Aftercare() {
  const [day, setDay] = useState(1);
  const reduce = useReducedMotionSafe();
  const stage = [...HEAL].reverse().find((h) => day - 1 >= h.day) ?? HEAL[0];
  const idx = HEAL.indexOf(stage);
  return (
    <section
      id="aftercare"
      className="relative overflow-hidden bg-noir py-24 text-ivory md:py-32"
      aria-labelledby="aftercare-title"
    >
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="aftercare-title"
          label="Aftercare"
          title="Healing, day by day."
          accent={["day."]}
          intro="Slide through your first month. Most problems with a tattoo happen after you leave the chair — here's how to avoid them."
          light
        />

        <div className="mt-14 grid items-center gap-12 md:mt-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <Reveal className="relative mx-auto aspect-square w-full max-w-[420px]">
            <div data-qa="layered" className="absolute inset-0">
              <div className="absolute inset-[11%] overflow-hidden rounded-full">
                <Img
                  name="floral"
                  widths={[800, 1200]}
                  sizes="340px"
                  alt="A healed black and grey floral sleeve"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-noir/45" />
              </div>
              <svg
                viewBox="0 0 200 200"
                className="absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="100"
                  cy="100"
                  r={R}
                  fill="none"
                  stroke="var(--color-ivory)"
                  strokeOpacity="0.12"
                  strokeWidth="3"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={R}
                  fill="none"
                  stroke="var(--color-silk)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={C}
                  strokeDashoffset={C * (1 - day / DAYS)}
                  style={{
                    transition: reduce
                      ? "none"
                      : "stroke-dashoffset 0.5s cubic-bezier(0.22,1,0.36,1)",
                  }}
                />
              </svg>
              <div
                className="absolute inset-0 grid place-items-center text-center"
                aria-live="polite"
              >
                <div>
                  <p className="text-[13px] font-semibold uppercase tracking-[0.2em] text-silk">
                    Day
                  </p>
                  <p className="font-display text-[clamp(84px,10vw,128px)] leading-[0.85] tabular-nums">
                    {day}
                  </p>
                </div>
              </div>
            </div>
          </Reveal>

          <div>
            <label className="block">
              <span className="sr-only">Days since your tattoo</span>
              <input
                type="range"
                min={1}
                max={DAYS}
                value={day}
                onChange={(e) => setDay(Number(e.target.value))}
                aria-valuetext={`Day ${day}: ${stage.title}`}
                className="h-11 w-full cursor-pointer accent-[#ff7a5c]"
              />
            </label>
            <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label="Jump to a stage">
              {HEAL.map((h, i) => (
                <button
                  key={h.title}
                  type="button"
                  onClick={() => setDay(h.day + 1)}
                  aria-pressed={i === idx}
                  className={`min-h-[44px] rounded-full border px-2 text-[13px] font-semibold transition-colors ${i === idx ? "border-silk bg-silk text-noir" : "border-ivory/20 text-pearl hover:border-ivory/60"}`}
                >
                  {h.title.split(" · ")[0]}
                </button>
              ))}
            </div>
            <div className="relative mt-10 min-h-[190px]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={stage.title}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -18 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                  <h3 className="font-display text-[clamp(36px,4.4vw,60px)] leading-none">
                    {stage.title.split(" · ")[1]}
                  </h3>
                  <p className="mt-4 max-w-[46ch] text-[17.5px] leading-relaxed text-pearl">
                    {stage.text}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
            <p className="mt-6 border-t border-ivory/15 pt-5 text-[15px] text-mist">
              Something not right? Send us a photo any time in the first month — touch-ups in the
              first three months are free.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
