import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { AREAS, type AreaId } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Where does it hurt? A figure with the usual trouble spots marked: tap one
 * and see what's usually behind it, what your first session involves and
 * how many visits it tends to take — then book with that area filled in.
 */
export function Where() {
  const { openSheet } = useBooking();
  const reduce = useReducedMotionSafe();
  const [id, setId] = useState<AreaId>("knee");
  const a = AREAS.find((x) => x.id === id) ?? AREAS[0];
  return (
    <section
      id="where"
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-32"
      aria-labelledby="where-title"
    >
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="where-title"
          label="01 · Assess"
          title="Where does it hurt?"
          accent={["hurt?"]}
          intro="Tap the spot. You'll see what it usually is, what we'll do first, and roughly how long it takes to come right."
        />

        <div className="mt-12 grid items-start gap-10 md:mt-16 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          {/* the figure */}
          <Reveal className="relative mx-auto w-full max-w-[300px] lg:max-w-[340px]">
            <div className="relative aspect-[200/440]">
              <Figure />
              <div role="radiogroup" aria-label="Area" className="absolute inset-0">
                {AREAS.map((x) => {
                  const on = x.id === id;
                  return (
                    <button
                      key={x.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={x.label}
                      onClick={() => setId(x.id)}
                      className="group absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
                      style={{ left: `${x.x}%`, top: `${x.y}%` }}
                    >
                      <span
                        className={`relative block h-4 w-4 rounded-full border-2 transition-transform duration-300 group-hover:scale-125 ${on ? "scale-125 border-ink bg-candy" : "border-ink bg-ivory"}`}
                      >
                        {on && !reduce && (
                          <span className="absolute inset-[-2px] rounded-full bg-candy [animation:ping_1.6s_ease-out_infinite]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2" aria-hidden="true">
              {AREAS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  tabIndex={-1}
                  onClick={() => setId(x.id)}
                  className={`min-h-[40px] rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${x.id === id ? "border-ink bg-ink text-ivory" : "border-ink/20 hover:border-ink/60"}`}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </Reveal>

          {/* what it usually is */}
          <div className="relative min-h-[560px]" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.article
                key={a.id}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -20 }}
                transition={{ duration: 0.5, ease: EASE }}
                className="overflow-hidden rounded-[24px] bg-card shadow-[0_30px_70px_-40px_rgba(0,0,0,0.45)] ring-1 ring-ink/8"
              >
                <div className="relative aspect-[16/9] overflow-hidden">
                  <motion.div
                    className="h-full w-full"
                    initial={reduce ? false : { scale: 1.15 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 1.2, ease: EASE }}
                  >
                    <Img
                      name={a.image}
                      widths={[800, 1200]}
                      sizes="(min-width:1024px) 720px, 92vw"
                      alt={a.alt}
                      className="h-full w-full object-cover"
                    />
                  </motion.div>
                  <p data-qa="layered" className="absolute bottom-4 left-5 rounded-full bg-noir/80 px-3 py-1 text-[13px] font-semibold uppercase tracking-[0.16em] text-silk">
                    {a.label}
                  </p>
                </div>
                <div className="grid gap-6 p-6 md:grid-cols-2 md:p-8">
                  <div>
                    <h3 className="text-[13px] font-semibold uppercase tracking-[0.16em] text-ash [font-stretch:100%]">
                      Usually
                    </h3>
                    <ul className="mt-3 space-y-2">
                      {a.common.map((c) => (
                        <li key={c} className="flex gap-3 text-[16.5px] font-semibold leading-snug">
                          <span className="mt-[0.55em] block h-1.5 w-1.5 shrink-0 rounded-full bg-rose" />
                          {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-[13px] font-semibold uppercase tracking-[0.16em] text-ash [font-stretch:100%]">
                      Your first session
                    </h3>
                    <p className="mt-3 text-[15.5px] leading-relaxed text-ash">{a.first}</p>
                    <p className="mt-3 text-[15px] font-semibold">Typically {a.sessions}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 px-6 py-5 md:px-8">
                  <p className="text-[13.5px] text-ash">A guide, not a diagnosis — that's what the visit is for.</p>
                  <button
                    type="button"
                    onClick={() => openSheet({ area: a.id })}
                    className="btn-primary px-6"
                  >
                    Book for your {a.label.toLowerCase()} <ArrowRight size={16} />
                  </button>
                </div>
              </motion.article>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

/** A clean line figure, front on, with its joints marked. */
function Figure() {
  const joints = [
    [66, 88], [134, 88], [52, 148], [148, 148], [44, 200], [156, 200],
    [82, 210], [118, 210], [80, 306], [120, 306], [80, 398], [118, 398],
  ];
  return (
    <svg viewBox="0 0 200 440" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <g fill="none" stroke="var(--color-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="100" cy="38" r="22" />
        <path d="M92 60v12M108 60v12" />
        <path d="M66 86c10-8 22-12 34-12s24 4 34 12" />
        <path d="M66 88c-2 34 4 66 14 98M134 88c2 34-4 66-14 98" />
        <path d="M80 186c8 14 32 18 40 0" />
        <path d="M66 88 52 148 44 200M134 88l14 60 8 52" />
        <path d="M44 200c-3 8-3 14 2 18M156 200c3 8 3 14-2 18" />
        <path d="M82 210c-4 32-4 64-2 96s2 62 0 92M118 210c4 32 4 64 2 96s-2 62 0 92" />
        <path d="M80 398c-4 8-12 14-20 16M118 398c4 8 12 14 20 16" />
        <path d="M100 196v14" strokeOpacity="0.4" />
      </g>
      <g fill="var(--color-ink)">
        {joints.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" />
        ))}
      </g>
    </svg>
  );
}
