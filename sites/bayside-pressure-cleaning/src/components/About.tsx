import { Check } from "lucide-react";
import { Mark } from "./Logo";
import { Reveal } from "./Reveal";
import { Lit } from "./fx/Lit";
import { SplitText } from "./fx/SplitText";
import { ABOUT, GUARANTEE, PROMISES, SITE } from "@/site.config";

/** Who does the work, the guarantee in his words, and what you can count on. */
export function About() {
  return (
    <section id="about" className="relative overflow-hidden bg-noir py-24 text-ivory md:py-32" aria-labelledby="about-title">
      <Mark className="pointer-events-none absolute -right-24 top-16 h-auto w-[min(70vw,760px)] text-ivory/[0.04]" />
      <div className="relative mx-auto max-w-[1320px] px-5 md:px-8">
        <div className="grid gap-14 lg:grid-cols-[1fr_1.25fr] lg:gap-20">
          <div>
            <Reveal>
              <p className="eyebrow text-silk">About</p>
            </Reveal>
            <SplitText
              as="h2"
              id="about-title"
              text={`Meet ${SITE.owner}.`}
              accent={[`${SITE.owner}.`]}
              accentClass="text-silk"
              className="mt-3 text-[clamp(44px,6.4vw,96px)] leading-[0.92]"
            />
            <Reveal delay={0.08}>
              <p className="mt-6 max-w-[44ch] text-[17px] leading-relaxed text-pearl">{ABOUT}</p>
            </Reveal>
            <Reveal delay={0.12}>
              <div className="mt-7 flex flex-wrap gap-x-6 gap-y-1 text-[15px] font-semibold">
                <a href={SITE.facebook} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center hover:text-silk">
                  Facebook ↗
                </a>
                <a href={SITE.instagram} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center hover:text-silk">
                  Instagram ↗
                </a>
              </div>
            </Reveal>
          </div>
          <div className="lg:pt-10">
            <Reveal>
              <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-silk">100% satisfaction guarantee</p>
            </Reveal>
            <Lit
              text={`“${GUARANTEE}”`}
              className="wide mt-5 font-display text-[clamp(32px,3.9vw,60px)] font-[800] leading-[1.06]"
              dim={0.18}
            />
          </div>
        </div>

        <ul className="mt-20 grid gap-x-6 gap-y-5 border-t border-ivory/15 pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {PROMISES.map((p, i) => (
            <Reveal as="li" key={p} delay={0.04 * (i % 4)} className="flex items-start gap-3 text-[16px] font-semibold leading-snug">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-silk text-noir">
                <Check size={14} strokeWidth={3} aria-hidden="true" />
              </span>
              {p}
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
