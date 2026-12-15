import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Plus } from "lucide-react";
import { useState } from "react";
import { Img } from "./Img";
import { SectionHead } from "./Section";
import { SERVICES } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * What we clean: seven services as one list. Open one to read what it
 * covers and start a quote for it; on wide screens its photo washes in
 * beside the list.
 */
export function Services() {
  const [open, setOpen] = useState(0);
  const [shown, setShown] = useState(0);
  const { openSheet } = useBooking();
  const reduce = useReducedMotionSafe();
  const active = SERVICES[shown] ?? SERVICES[0];

  return (
    <section id="services" className="relative bg-noir py-24 text-ivory md:py-32" aria-labelledby="services-title">
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          light
          id="services-title"
          label="Services"
          title="What we clean."
          accent={["clean."]}
          intro="Homes, rentals, commercial and body corporate. Fully mobile, with commercial-grade equipment."
        />

        <div className="mt-14 grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <ol className="border-t border-ivory/15">
            {SERVICES.map((s, i) => {
              const on = open === i;
              return (
                <li key={s.id} className="border-b border-ivory/15">
                  <h3 className="m-0">
                    <button
                      type="button"
                      aria-expanded={on}
                      aria-controls={`svc-${s.id}`}
                      onClick={() => {
                        setOpen(on ? -1 : i);
                        if (!on) setShown(i);
                      }}
                      className="group flex min-h-[76px] w-full items-center gap-4 py-4 text-left md:gap-6"
                    >
                      <span className="w-7 shrink-0 font-sans text-[13px] font-bold tracking-normal text-mist">
                        0{i + 1}
                      </span>
                      <span
                        className={`flex-1 text-[clamp(22px,2.5vw,34px)] font-[800] leading-[1.05] transition-colors ${on ? "text-silk" : "group-hover:text-silk"}`}
                      >
                        {s.name}
                      </span>
                      <Plus
                        size={22}
                        className={`shrink-0 transition-transform duration-300 ${on ? "rotate-45 text-silk" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                  </h3>
                  <AnimatePresence initial={false}>
                    {on && (
                      <motion.div
                        id={`svc-${s.id}`}
                        className="overflow-hidden"
                        initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                        exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        transition={{ duration: 0.5, ease: EASE }}
                      >
                        <div className="pb-7 pl-11 md:pl-[52px]">
                          <div className="mb-5 aspect-[16/10] overflow-hidden rounded-[12px] bg-coal lg:hidden">
                            <Img
                              name={s.image}
                              widths={[600, 900, 1200]}
                              sizes="90vw"
                              alt={s.alt}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <p className="max-w-[46ch] text-[16.5px] leading-relaxed text-pearl">{s.text}</p>
                          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Covers">
                            {s.tags.map((t) => (
                              <li
                                key={t}
                                className="rounded-[4px] border border-ivory/20 px-2.5 py-1 text-[13px] font-semibold text-ivory/90"
                              >
                                {t}
                              </li>
                            ))}
                          </ul>
                          <button
                            type="button"
                            onClick={() => openSheet({ service: s.id })}
                            className="btn-honey mt-6 px-6"
                          >
                            Quote this <ArrowRight size={16} />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>

          <div className="hidden lg:block" aria-hidden="true">
            <div className="sticky top-[calc(var(--nav-h)+32px)] aspect-[4/5] overflow-hidden rounded-[14px] bg-coal">
              <AnimatePresence initial={false}>
                <motion.div
                  key={active.id}
                  className="absolute inset-0"
                  initial={reduce ? { opacity: 0 } : { clipPath: "inset(0 0 100% 0)" }}
                  animate={reduce ? { opacity: 1 } : { clipPath: "inset(0 0 0% 0)" }}
                  exit={{ opacity: 1 }}
                  transition={{ duration: 0.9, ease: [0.65, 0, 0.35, 1] }}
                >
                  <Img
                    name={active.image}
                    widths={[600, 900, 1200]}
                    sizes="40vw"
                    alt=""
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(0deg,rgb(6_26_44/0.85),rgb(6_26_44/0))] px-6 pb-5 pt-16">
                    <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-silk">
                      0{shown + 1} · {active.name}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
