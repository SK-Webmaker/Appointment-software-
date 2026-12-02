import { ArrowRight, Mail, MapPin, Phone, Plus } from "lucide-react";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { Magnetic } from "./fx/Magnetic";
import { Spotlight } from "./fx/Spotlight";
import { BOOKING, FAQ, HOURS, SERVICES, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";

/** Book a consult: the button, what it costs, when we're in, and the usual questions. */
export function Book() {
  const { openSheet } = useBooking();
  return (
    <section
      id="book"
      className="relative overflow-hidden bg-ivory py-24 text-ink md:py-32"
      aria-labelledby="book-title"
    >
      <div className="relative mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="book-title"
          label="05 · Book"
          title="Get moving again."
          accent={["again."]}
          intro="Book online in a minute, any time. Early mornings and evenings go first — if you can't find a time, call and we'll squeeze you in."
        />

        <div className="mt-14 grid gap-5 lg:grid-cols-[1fr_1fr] lg:gap-8">
          <Reveal className="relative overflow-hidden rounded-[22px] bg-noir p-7 text-ivory md:p-10">
            <Spotlight color="rgb(212 255 63 / 0.14)" />
            <p className="text-[clamp(36px,4.2vw,60px)] font-[780] uppercase leading-[0.92] tracking-[-0.035em] [font-stretch:118%]">
              Tell us where it hurts. <span className="text-silk">We'll take it from there.</span>
            </p>
            <Magnetic className="mt-8">
              <button
                type="button"
                data-open-booking
                onClick={() => openSheet()}
                className="btn-honey px-7"
              >
                {BOOKING.cta} <ArrowRight size={17} />
              </button>
            </Magnetic>
            <ul className="mt-10 space-y-1 text-[15.5px]">
              <li>
                <a href={SITE.phoneHref} className="inline-flex min-h-[44px] items-center gap-3 hover:text-silk">
                  <Phone size={17} /> {SITE.phone}
                </a>
              </li>
              <li>
                <a href={`mailto:${SITE.email}`} className="inline-flex min-h-[44px] items-center gap-3 hover:text-silk">
                  <Mail size={17} /> {SITE.email}
                </a>
              </li>
              <li className="flex min-h-[44px] items-center gap-3 text-pearl">
                <MapPin size={17} className="shrink-0" /> {SITE.street}, {SITE.area} {SITE.region} —
                parking out the back
              </li>
            </ul>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-ivory/15 pt-6 text-[14.5px]">
              {HOURS.map((h) => (
                <div key={h.days}>
                  <dt className="text-mist">{h.days}</dt>
                  <dd className="font-semibold">{h.time}</dd>
                </div>
              ))}
            </dl>
          </Reveal>

          <div className="space-y-5">
            <Reveal delay={0.06}>
              <dl className="divide-y divide-ink/12 rounded-[22px] border border-ink/12 bg-card">
                {SERVICES.map((p) => (
                  <div key={p.id} className="flex items-baseline justify-between gap-6 px-6 py-4 md:px-8">
                    <dt>
                      <span className="block text-[16.5px] font-semibold">{p.name}</span>
                      <span className="block text-[14px] text-ash">{p.length}</span>
                    </dt>
                    <dd className="text-[32px] font-[800] leading-none tracking-[-0.04em] [font-stretch:118%]">{p.price}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
            <Reveal delay={0.1}>
              <div className="divide-y divide-ink/12 border-y border-ink/12">
                {FAQ.map((f) => (
                  <details key={f.q} className="group">
                    <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-[16.5px] font-semibold [&::-webkit-details-marker]:hidden">
                      {f.q}
                      <Plus
                        size={18}
                        className="shrink-0 transition-transform duration-300 group-open:rotate-45"
                      />
                    </summary>
                    <p className="pb-5 text-[15.5px] leading-relaxed text-ash">{f.a}</p>
                  </details>
                ))}
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
