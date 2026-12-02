import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useRef } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { MENU } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

/** À la carte: the menu as it's printed, with a dish drifting in its frame beside it. */
export function Menu() {
  const { openSheet } = useBooking();
  const reduce = useReducedMotionSafe();
  const frame = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: frame, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], ["-10%", "10%"]);
  return (
    <section
      id="menu"
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-32"
      aria-labelledby="menu-title"
    >
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="menu-title"
          label="À la carte"
          title="Or order as you like."
          accent={["like."]}
          intro="Wednesday to Saturday, and Sunday lunch. Most dishes are made to share; ask us how much to order."
        />
        <div className="mt-14 grid gap-12 lg:mt-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20">
          <div className="space-y-12">
            {MENU.map((g, gi) => (
              <Reveal key={g.group} delay={gi * 0.05}>
                <h3 className="font-display text-[clamp(30px,3.2vw,44px)] italic leading-none text-rose">
                  {g.group}
                </h3>
                <ul className="mt-5 divide-y divide-ink/12 border-y border-ink/12">
                  {g.items.map((it) => (
                    <li key={it.name} className="flex items-baseline gap-4 py-4">
                      <span className="text-[17px] font-medium">{it.name}</span>
                      <span className="mb-1 min-w-6 flex-1 border-b border-dotted border-ink/30" aria-hidden="true" />
                      <span className="font-display text-[22px] tabular-nums">{it.price}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            ))}
            <Reveal>
              <button
                type="button"
                onClick={() => openSheet({ menu: "carte" })}
                className="btn-primary px-6"
              >
                Book à la carte <ArrowRight size={16} />
              </button>
            </Reveal>
          </div>
          <div className="lg:sticky lg:top-[calc(var(--nav-h)+32px)] lg:self-start">
            <Reveal>
              <div ref={frame} data-qa="layered" className="relative aspect-[4/5] overflow-hidden rounded-[28px] bg-stone">
                <motion.div className="absolute -inset-y-[12%] inset-x-0" style={reduce ? {} : { y }}>
                  <Img
                    name="forkful"
                    widths={[800, 1200, 1600]}
                    sizes="(min-width:1024px) 520px, 92vw"
                    alt="A forkful lifted from a shared plate in a warm, busy dining room"
                    className="h-full w-full object-cover"
                  />
                </motion.div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
