import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { RevealImg } from "./fx/RevealImg";
import { Tilt } from "./fx/Tilt";
import { VelocityMarquee } from "./fx/VelocityMarquee";
import { LESSONS, QUIZ, type LessonId } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Add up the answers and pick the lesson with the most points. */
function pick(answers: (number | null)[]): LessonId | null {
  if (answers.some((a) => a === null)) return null;
  const score: Record<string, number> = {};
  answers.forEach((a, i) => {
    const opt = QUIZ[i]?.options[a ?? 0];
    if (!opt) return;
    for (const [k, v] of Object.entries(opt.score)) score[k] = (score[k] ?? 0) + v;
  });
  return (Object.entries(score).sort((x, y) => y[1] - x[1])[0]?.[0] as LessonId) ?? null;
}

/**
 * Lessons: three quick questions and the right lesson lights up, ready to
 * book. Then all four lessons, with what they cost and who they're for.
 */
export function Lessons() {
  const { openSheet } = useBooking();
  const reduce = useReducedMotionSafe();
  const [answers, setAnswers] = useState<(number | null)[]>(QUIZ.map(() => null));
  const best = pick(answers);
  const lesson = LESSONS.find((l) => l.id === best);
  return (
    <section
      id="lessons"
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-32"
      aria-labelledby="lessons-title"
    >
      <VelocityMarquee
        items={["Pop up", "Paddle", "Read the rip", "Pick the wave", "Ride it in", "Do it again"]}
        outline
        className="-mt-6 mb-16 font-display text-[clamp(72px,13vw,200px)] font-[850] uppercase leading-none text-ink md:mb-24"
      />
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="lessons-title"
          label="Lessons"
          title="Which lesson is yours?"
          accent={["yours?"]}
          intro="Three questions and we'll point you to the right one. Boards, wetsuits and sunscreen are always included."
        />

        <div className="mt-12 grid gap-6 lg:mt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
          <Reveal className="space-y-7 rounded-[26px] bg-noir p-6 text-ivory md:p-9">
            {QUIZ.map((q, qi) => (
              <fieldset key={q.q} className="min-w-0">
                <legend className="mb-3 font-display text-[clamp(26px,2.6vw,34px)] font-[800] uppercase leading-none">
                  <span className="text-silk">0{qi + 1}</span> {q.q}
                </legend>
                <div role="radiogroup" aria-label={q.q} className="grid gap-2 sm:grid-cols-3">
                  {q.options.map((o, oi) => {
                    const on = answers[qi] === oi;
                    return (
                      <button
                        key={o.label}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setAnswers((a) => a.map((x, i) => (i === qi ? oi : x)))}
                        className={`min-h-[52px] rounded-[14px] border-2 px-3 text-[15px] font-bold transition-colors ${on ? "border-silk bg-silk text-noir" : "border-ivory/20 hover:border-ivory/60"}`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {answers.some((a) => a !== null) && (
              <button
                type="button"
                onClick={() => setAnswers(QUIZ.map(() => null))}
                className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-pearl hover:text-ivory"
              >
                <RotateCcw size={15} /> Start again
              </button>
            )}
          </Reveal>

          <div className="relative min-h-[420px]" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {lesson ? (
                <motion.article
                  key={lesson.id}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 40, rotate: 2 }}
                  animate={{ opacity: 1, y: 0, rotate: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -20 }}
                  transition={{ duration: 0.6, ease: EASE }}
                  className="flex h-full flex-col overflow-hidden rounded-[26px] bg-card shadow-[0_40px_80px_-40px_rgba(6,34,42,0.6)] ring-2 ring-rose"
                >
                  <div className="relative aspect-[16/10] overflow-hidden">
                    <Img name={lesson.image} widths={[800, 1200]} sizes="(min-width:1024px) 600px, 92vw" alt={lesson.alt} className="h-full w-full object-cover" />
                    <p data-qa="layered" className="absolute left-4 top-4 rounded-full bg-rose px-3 py-1 text-[13px] font-bold uppercase tracking-[0.14em] text-white">
                      Your lesson
                    </p>
                  </div>
                  <div className="flex flex-1 flex-col p-6 md:p-8">
                    <h3 className="text-[clamp(36px,3.6vw,52px)] leading-[0.9]">{lesson.name}</h3>
                    <p className="mt-1 text-[15px] font-semibold text-rose">{lesson.who}</p>
                    <p className="mt-3 flex-1 text-[16px] leading-relaxed text-ash">{lesson.text}</p>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                      <p className="font-display text-[44px] font-[850] leading-none">
                        {lesson.price} <span className="text-[18px] font-[600] text-ash">· {lesson.length}</span>
                      </p>
                      <button type="button" onClick={() => openSheet({ lesson: lesson.id })} className="btn-primary px-6">
                        Book this lesson <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                </motion.article>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="grid h-full min-h-[420px] place-items-center rounded-[26px] border-2 border-dashed border-ink/20 p-8 text-center"
                >
                  <p className="max-w-[24ch] font-display text-[clamp(32px,3.2vw,44px)] font-[800] uppercase leading-[0.95] text-ash">
                    Answer all three and your lesson appears here.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <ul className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LESSONS.map((l, i) => (
            <Reveal as="li" key={l.id} delay={(i % 4) * 0.06}>
              <Tilt className="h-full" max={7}>
                <article className={`flex h-full flex-col overflow-hidden rounded-[22px] bg-card ring-1 transition-shadow ${best === l.id ? "ring-2 ring-rose" : "ring-ink/10"}`}>
                  <RevealImg className="aspect-[4/3] bg-stone" delay={(i % 4) * 0.08}>
                    <Img name={l.image} widths={[800, 1200]} sizes="(min-width:1024px) 300px, (min-width:640px) 46vw, 92vw" alt={l.alt} className="h-full w-full object-cover" />
                  </RevealImg>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="text-[28px] leading-none">{l.name}</h3>
                    <p className="mt-1 text-[14px] font-semibold text-rose">{l.who}</p>
                    <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-ash">{l.text}</p>
                    <div className="mt-4 flex items-center justify-between border-t border-ink/10 pt-4">
                      <p className="text-[14px] text-ash">
                        <span className="font-display text-[28px] font-[850] text-ink">{l.price}</span> · {l.length}
                      </p>
                      <button type="button" onClick={() => openSheet({ lesson: l.id })} aria-label={`Book: ${l.name}`} className="inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-bold text-rose hover:underline">
                        Book <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                </article>
              </Tilt>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
