import { ArrowRight, Clock, Mail, MapPin, MessageSquare, Phone } from "lucide-react";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { Magnetic } from "./fx/Magnetic";
import { Spotlight } from "./fx/Spotlight";
import { VelocityMarquee } from "./fx/VelocityMarquee";
import { AREAS, BOOKING, SERVICES, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";

/** The free quote: start it in one tap, or call, text or email. Then where we work. */
export function Quote() {
  const { openSheet } = useBooking();
  return (
    <section id="quote" className="relative overflow-hidden bg-noir pb-24 text-ivory md:pb-32" aria-labelledby="quote-title">
      <VelocityMarquee
        items={AREAS.slice(0, 16)}
        speed={2.4}
        outline
        className="border-b border-ivory/10 py-6 font-display text-[clamp(44px,6vw,92px)] font-[850] leading-none"
      />
      <div className="relative mx-auto max-w-[1320px] px-5 pt-20 md:px-8 md:pt-28">
        <SectionHead
          light
          id="quote-title"
          label="Free quote"
          title="Get a free quote."
          accent={["free", "quote."]}
          intro="Tell us what needs doing and where. It's free, there's no obligation, and a couple of photos help us price it accurately."
        />

        <div className="mt-14 grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:gap-8">
          <Reveal className="relative overflow-hidden rounded-[16px] bg-coal p-6 md:p-10">
            <Spotlight color="rgb(79 191 255 / 0.16)" />
            <p className="relative text-[13px] font-bold uppercase tracking-[0.2em] text-silk">What needs a clean?</p>
            <ul className="relative mt-5 flex flex-wrap gap-2.5">
              {SERVICES.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => openSheet({ service: s.id })}
                    className="min-h-[44px] rounded-[6px] border border-ivory/20 px-4 text-left text-[15px] font-semibold transition-colors hover:border-silk hover:bg-silk hover:text-noir"
                  >
                    {s.name}
                  </button>
                </li>
              ))}
            </ul>
            <Magnetic className="relative mt-8">
              <button type="button" data-open-booking onClick={() => openSheet()} className="btn-honey px-7 text-[16px]">
                {BOOKING.cta} <ArrowRight size={17} />
              </button>
            </Magnetic>
            <p className="relative mt-4 text-[14px] text-mist">Takes about a minute. Lucas replies with a price.</p>
          </Reveal>

          <Reveal delay={0.06} className="rounded-[16px] border border-ivory/15 p-6 md:p-10">
            <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-silk">Or get in touch</p>
            <ul className="mt-4 space-y-1 text-[16px]">
              <li>
                <a href={SITE.phoneHref} className="inline-flex min-h-[48px] items-center gap-3 font-semibold hover:text-silk">
                  <Phone size={18} /> Call {SITE.phone}
                </a>
              </li>
              <li>
                <a href={SITE.smsHref} className="inline-flex min-h-[48px] items-center gap-3 font-semibold hover:text-silk">
                  <MessageSquare size={18} /> Text photos to {SITE.phone}
                </a>
              </li>
              <li>
                <a href={`mailto:${SITE.email}`} className="inline-flex min-h-[48px] items-center gap-3 break-all font-semibold hover:text-silk">
                  <Mail size={18} className="shrink-0" /> {SITE.email}
                </a>
              </li>
              <li className="flex min-h-[48px] items-center gap-3 text-pearl">
                <Clock size={18} className="shrink-0" /> {SITE.hours} · {SITE.days}
              </li>
              <li className="flex min-h-[48px] items-center gap-3 text-pearl">
                <MapPin size={18} className="shrink-0" /> Based in {SITE.area}. Fully mobile.
              </li>
            </ul>
          </Reveal>
        </div>

        <Reveal className="mt-16">
          <h3 className="text-[clamp(26px,2.6vw,38px)] leading-tight">Where we work</h3>
          <p className="mt-2 text-[15.5px] text-pearl">
            Melbourne's Bayside and south-east, and Melbourne-wide. Including:
          </p>
          <p className="mt-5 max-w-[110ch] text-[15px] leading-[1.9] text-mist">{AREAS.join(" · ")}</p>
        </Reveal>
      </div>
    </section>
  );
}
