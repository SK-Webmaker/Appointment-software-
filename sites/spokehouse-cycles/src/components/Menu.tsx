import { ArrowRight, Check } from "lucide-react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { EXTRAS, SERVICES } from "@/site.config";
import { useBooking } from "@/context/booking";

/**
 * The board: four services at fixed prices, each with what's done and how
 * long it takes, and the one most bikes need lit up. Under it, the small
 * jobs, priced like a workshop chalkboard.
 */
export function Menu() {
  const { openSheet } = useBooking();
  return (
    <section
      id="menu"
      className="sheet relative -mt-9 rounded-t-[28px] bg-ivory pb-24 pt-24 text-ink shadow-[0_-24px_50px_-20px_rgb(16_20_25/0.45)] md:-mt-12 md:rounded-t-[44px] md:pb-32 md:pt-32"
      aria-labelledby="menu-title"
    >
      <div className="mx-auto max-w-[1360px] px-5 md:px-8">
        <SectionHead
          id="menu-title"
          label="01 / The board"
          title="Fixed prices. No guessing."
          accent={["guessing."]}
          intro="Every service has one price, on the board, labour included. Parts are extra — and you'll see the price before anything goes on."
        />

        <ol className="mt-14 grid gap-4 md:mt-20 md:grid-cols-2 xl:grid-cols-4">
          {SERVICES.map((s, i) => {
            const hot = "popular" in s && s.popular;
            return (
              <Reveal as="li" key={s.id} delay={i * 0.07} className="flex">
                <article
                  aria-labelledby={`svc-${s.id}`}
                  className={`relative flex w-full flex-col rounded-[22px] p-6 md:p-7 ${hot ? "bg-noir text-ivory shadow-[0_30px_60px_-30px_rgb(255_106_43/0.55)]" : "bg-card text-ink"}`}
                >
                  <div className="flex items-center justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.08em]">
                    <span className={hot ? "text-mist" : "text-ash"}>0{i + 1}</span>
                    <span
                      className={`rounded-full px-2.5 py-1 ${hot ? "bg-silk text-noir" : "border border-ink/15 text-ash"}`}
                    >
                      {hot ? "Most bikes" : s.spec}
                    </span>
                  </div>
                  <h3
                    id={`svc-${s.id}`}
                    className="mt-8 text-[clamp(38px,3.4vw,50px)] leading-[0.86]"
                  >
                    {s.name}
                  </h3>
                  <p className="mt-1 flex items-start font-display font-[800] leading-[0.8]">
                    <span className={`mt-2 text-[28px] ${hot ? "text-silk" : "text-rose"}`}>$</span>
                    <span className="text-[clamp(88px,8vw,116px)] tracking-[-0.02em]">{s.price}</span>
                  </p>
                  <p className={`mt-3 text-[15px] leading-snug ${hot ? "text-pearl" : "text-ash"}`}>
                    {s.text}
                  </p>
                  <ul
                    className={`mt-5 space-y-2 border-t pt-5 text-[14.5px] ${hot ? "border-ivory/15" : "border-ink/10"}`}
                  >
                    {s.includes.map((x) => (
                      <li key={x} className="flex gap-2.5 leading-snug">
                        <Check
                          size={16}
                          strokeWidth={2.4}
                          className={`mt-[2px] shrink-0 ${hot ? "text-silk" : "text-rose"}`}
                        />
                        {x}
                      </li>
                    ))}
                  </ul>
                  <p
                    className={`mt-6 font-mono text-[11px] uppercase tracking-[0.08em] ${hot ? "text-mist" : "text-ash"}`}
                  >
                    {s.time}
                  </p>
                  <button
                    type="button"
                    onClick={() => openSheet({ service: s.id })}
                    className={`${hot ? "btn-honey" : "btn-primary"} mt-4 w-full`}
                  >
                    Book the {s.name.toLowerCase()} <ArrowRight size={16} />
                  </button>
                </article>
              </Reveal>
            );
          })}
        </ol>

        {/* the small jobs */}
        <div className="mt-20 grid gap-10 md:mt-28 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-16">
          <Reveal className="relative aspect-[4/3] overflow-hidden rounded-[22px] bg-stone lg:aspect-[5/4]">
            <Img
              name="bench"
              widths={[600, 900, 1200]}
              sizes="(min-width: 1024px) 44vw, 92vw"
              alt="A workbench under a pegboard: chainrings, a chain, cranks and blue-handled tools"
              className="h-full w-full object-cover"
            />
          </Reveal>
          <div>
            <Reveal>
              <p className="eyebrow">Also on the board</p>
              <h3 className="mt-3 text-[clamp(44px,5vw,72px)] leading-[0.86]">Small jobs, small prices.</h3>
            </Reveal>
            <Reveal delay={0.08}>
              <ul className="mt-8 border-t border-ink/12">
                {EXTRAS.map((x) => (
                  <li
                    key={x.id}
                    className="flex items-baseline gap-3 border-b border-ink/12 py-3.5 text-[16px]"
                  >
                    <span className="font-semibold">{x.name}</span>
                    {"note" in x && (
                      <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ash max-[379px]:hidden">
                        {x.note}
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className="mx-1 flex-1 translate-y-[-4px] border-b border-dotted border-ink/30"
                    />
                    <span className="font-mono text-[14px] font-medium text-rose">{x.price}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={0.12}>
              <button
                type="button"
                onClick={() => openSheet({ service: "fix" })}
                className="btn-ghost mt-8"
              >
                Book a specific fix <ArrowRight size={16} />
              </button>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
