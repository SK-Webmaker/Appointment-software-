import { ArrowRight, BadgeCheck, CreditCard, FileCheck2 } from "lucide-react";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { Tilt } from "./fx/Tilt";
import { VelocityMarquee } from "./fx/VelocityMarquee";
import { AREAS, SERVICES } from "@/site.config";
import { useBooking } from "@/context/booking";

const PERKS = [
  { icon: FileCheck2, title: "No referral needed", text: "Book straight in. GP care plans welcome." },
  { icon: CreditCard, title: "Health funds on the spot", text: "Claim with your card; pay only the gap." },
  { icon: BadgeCheck, title: "Forty-five minutes first", text: "Long enough to find the real cause." },
] as const;

/** What we do and what it costs, with the promises that matter. */
export function Services() {
  const { openSheet } = useBooking();
  return (
    <section
      id="services"
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-32"
      aria-labelledby="services-title"
    >
      <VelocityMarquee
        items={AREAS.map((a) => a.label)}
        outline
        className="-mt-6 mb-16 text-[clamp(64px,11vw,170px)] font-[800] uppercase leading-none tracking-[-0.04em] text-ink [font-stretch:125%] md:mb-24"
      />
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="services-title"
          label="03 · Strengthen"
          title="Visits and prices"
          accent={["prices"]}
          intro="Every visit is one-on-one with a physio. Your programme lives in our app, with videos of every exercise."
        />
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 md:mt-16">
          {SERVICES.map((s, i) => (
            <Reveal as="li" key={s.id} delay={(i % 3) * 0.06}>
              <Tilt className="h-full" max={6}>
                <article className="flex h-full flex-col rounded-[22px] bg-card p-6 ring-1 ring-ink/10 md:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <h3 className="text-[24px] uppercase leading-[0.95]">{s.name}</h3>
                    <span className="shrink-0 rounded-full bg-ink px-3 py-1 text-[13px] font-semibold text-ivory">
                      {s.length}
                    </span>
                  </div>
                  <p className="mt-3 flex-1 text-[15.5px] leading-relaxed text-ash">{s.note}</p>
                  <div className="mt-6 flex items-end justify-between gap-4 border-t border-ink/10 pt-5">
                    <p className="text-[44px] font-[800] leading-none tracking-[-0.04em] [font-stretch:118%]">
                      {s.price}
                    </p>
                    <button
                      type="button"
                      onClick={() => openSheet({ visit: s.id })}
                      aria-label={`Book: ${s.name}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-rose hover:underline"
                    >
                      Book <ArrowRight size={16} />
                    </button>
                  </div>
                </article>
              </Tilt>
            </Reveal>
          ))}
          <Reveal as="li" delay={0.12}>
            <div className="flex h-full flex-col justify-between gap-6 rounded-[22px] bg-noir p-6 text-ivory md:p-7">
              {PERKS.map((p) => (
                <div key={p.title} className="flex gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-silk text-noir">
                    <p.icon size={20} strokeWidth={2} />
                  </span>
                  <span>
                    <span className="block text-[16px] font-semibold">{p.title}</span>
                    <span className="block text-[14.5px] text-pearl">{p.text}</span>
                  </span>
                </div>
              ))}
            </div>
          </Reveal>
        </ul>
      </div>
    </section>
  );
}
