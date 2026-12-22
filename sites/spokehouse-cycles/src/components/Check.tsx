import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check as Tick, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { CHECKS, SERVICES, suggestFor } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Is it due? Tick what the bike is doing; each tick explains what's going
 * on in a line, and the card beside it gives our call — the service we'd
 * book it in for — with the four services as a scale so you can see why.
 */
export function Check() {
  const [on, setOn] = useState<string[]>([]);
  const { openSheet } = useBooking();
  const reduce = useReducedMotionSafe();
  const points = CHECKS.filter((c) => on.includes(c.id)).reduce((n, c) => n + c.weight, 0);
  const pick = suggestFor(points);
  const level = SERVICES.findIndex((s) => s.id === pick);
  const svc = SERVICES[level]!;
  const toggle = (id: string) =>
    setOn((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));

  const verdict =
    on.length === 0
      ? "Tick anything that sounds familiar. If nothing does, a quick safety check before a big ride is plenty."
      : pick === "tune"
        ? "Nothing serious — a yearly tune-up sorts all of that in a day."
        : pick === "full"
          ? "A few things wearing at once. It's worth taking the drivetrain off and doing it properly."
          : pick === "overhaul"
            ? "It needs a proper strip-down. Every bearing, every cable — back to like-new."
            : "Sounds healthy.";

  return (
    <section
      id="check"
      className="sheet relative -mt-9 rounded-t-[28px] bg-noir pb-24 pt-24 text-ivory shadow-[0_-24px_50px_-20px_rgb(16_20_25/0.45)] md:-mt-12 md:rounded-t-[44px] md:pb-32 md:pt-32"
      aria-labelledby="check-title"
    >
      <div className="glow-clip" aria-hidden="true">
        <div className="absolute -right-[20%] top-[10%] h-[70%] w-[70%] bg-[radial-gradient(closest-side,rgb(255_106_43/0.16),transparent)]" />
      </div>
      <div className="relative mx-auto max-w-[1360px] px-5 md:px-8">
        <SectionHead
          light
          id="check-title"
          label="02 / Is it due?"
          title="What's your bike telling you?"
          accent={["telling", "you?"]}
          intro="Tick what it's doing. We'll tell you what it needs — and why — before you book anything."
        />

        <div className="mt-14 grid gap-8 md:mt-20 lg:grid-cols-[1.25fr_1fr] lg:gap-14">
          <ul className="border-t border-ivory/15" aria-label="Symptoms">
            {CHECKS.map((c) => {
              const ticked = on.includes(c.id);
              return (
                <li key={c.id} className="border-b border-ivory/15">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={ticked}
                    onClick={() => toggle(c.id)}
                    className="group flex min-h-[64px] w-full items-start gap-4 py-4 text-left"
                  >
                    <span
                      className={`mt-[1px] grid h-7 w-7 shrink-0 place-items-center rounded-[8px] border-2 transition-colors duration-200 ${ticked ? "border-silk bg-silk text-noir" : "border-ivory/35 group-hover:border-ivory/70"}`}
                    >
                      {ticked && <Tick size={16} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-semibold leading-snug md:text-[19px]">
                        {c.q}
                      </span>
                      <AnimatePresence initial={false}>
                        {ticked && (
                          <motion.span
                            className="block overflow-hidden"
                            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                            transition={{ duration: 0.4, ease: EASE }}
                          >
                            <span className="block pt-1.5 text-[15px] leading-relaxed text-pearl">
                              {c.why}
                            </span>
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <Reveal className="lg:sticky lg:top-[calc(var(--nav-h)+28px)] lg:self-start">
            <div className="rounded-[22px] bg-coal p-6 md:p-8" aria-live="polite">
              <p className="eyebrow text-silk">Our call</p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={pick + (on.length ? "" : "-idle")}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <p className="mt-3 font-display text-[clamp(56px,6vw,84px)] font-[850] uppercase leading-[0.84]">
                    {on.length === 0 ? "Probably fine." : svc.name}
                  </p>
                  {on.length > 0 && (
                    <p className="mt-2 font-mono text-[13px] uppercase tracking-[0.06em] text-pearl">
                      ${svc.price} · {svc.spec}
                    </p>
                  )}
                  <p className="mt-4 text-[16px] leading-relaxed text-pearl">{verdict}</p>
                </motion.div>
              </AnimatePresence>

              {/* the four services as a scale */}
              <ol className="mt-7 grid grid-cols-4 gap-1.5" aria-label="Services, lightest to most thorough">
                {SERVICES.map((s, i) => {
                  const lit = i <= level && on.length > 0;
                  const here = i === level && on.length > 0;
                  return (
                    <li key={s.id} aria-current={here ? "true" : undefined}>
                      <span
                        className={`block h-2 rounded-full transition-colors duration-500 ${lit ? "bg-silk" : "bg-ivory/12"}`}
                      />
                      <span
                        className={`mt-2 block truncate font-mono text-[10px] uppercase tracking-[0.04em] ${here ? "text-ivory" : "text-mist"}`}
                      >
                        {s.name}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => openSheet({ service: pick })}
                  className="btn-honey flex-1 whitespace-nowrap"
                >
                  Book the {svc.name.toLowerCase()} <ArrowRight size={16} />
                </button>
                {on.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOn([])}
                    className="btn-ghost-light w-[50px] shrink-0 px-0"
                    aria-label="Clear the ticks"
                  >
                    <RotateCcw size={17} />
                  </button>
                )}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
