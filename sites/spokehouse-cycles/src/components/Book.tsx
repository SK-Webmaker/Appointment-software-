import { ArrowRight, Clock, Mail, MapPin, Phone, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { Magnetic } from "./fx/Magnetic";
import { Spotlight } from "./fx/Spotlight";
import { VelocityMarquee } from "./fx/VelocityMarquee";
import { BIKES, BOOKING, FAQ, HOURS, SERVICES, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";
import { dayLabel, freeTimes, openDays, timeLabel } from "@/lib/slots";

/** The next free drop-off, worked out in the browser (it depends on today). */
function useNextSlot() {
  const [slot, setSlot] = useState<{ day: string; time: number } | null>(null);
  useEffect(() => {
    const day = openDays(14).find((d) => !d.closed);
    const t = day ? freeTimes(day.iso)[0] : undefined;
    if (day && t !== undefined) setSlot({ day: day.iso, time: t });
  }, []);
  return slot;
}

/** Book in: the next free morning, the services as one-tap starts, and where to find us. */
export function Book() {
  const { openSheet, setDay, setTime } = useBooking();
  const slot = useNextSlot();
  return (
    <section
      id="book"
      className="sheet relative -mt-9 overflow-hidden rounded-t-[28px] bg-noir pb-24 text-ivory shadow-[0_-24px_50px_-20px_rgb(16_20_25/0.45)] md:-mt-12 md:rounded-t-[44px] md:pb-32"
      aria-labelledby="book-title"
    >
      <VelocityMarquee
        items={BIKES.map((b) => b.label)}
        speed={2.4}
        outline
        className="border-b border-ivory/10 pb-6 pt-12 font-display text-[clamp(56px,7vw,116px)] font-[850] uppercase leading-none md:pt-16"
      />
      <div className="relative mx-auto max-w-[1360px] px-5 pt-20 md:px-8 md:pt-28">
        <SectionHead
          light
          id="book-title"
          label="06 / Book in"
          title="Pick a morning."
          accent={["morning."]}
          intro="Choose the service and a drop-off between 8 and 9. It takes about a minute — and you can change it by phone any time."
        />

        <div className="mt-14 grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:gap-8">
          <Reveal className="relative overflow-hidden rounded-[22px] bg-coal p-6 md:p-10">
            <Spotlight color="rgb(255 106 43 / 0.14)" />
            <p className="eyebrow relative text-silk">Next free drop-off</p>
            <p className="relative mt-3 min-h-[1.7em] font-display text-[clamp(44px,5vw,76px)] font-[850] uppercase leading-[0.86]">
              {slot ? `${dayLabel(slot.day, { weekday: "long" })}, ${timeLabel(slot.time)}` : "This week"}
            </p>
            {slot && (
              <button
                type="button"
                onClick={() => {
                  setDay(slot.day);
                  setTime(slot.time);
                  openSheet();
                }}
                className="relative mt-3 min-h-[44px] font-mono text-[12px] uppercase tracking-[0.06em] text-pearl underline decoration-silk underline-offset-[6px] hover:text-silk"
              >
                Take this slot →
              </button>
            )}
            <ul className="relative mt-7 flex flex-wrap gap-2.5">
              {SERVICES.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => openSheet({ service: s.id })}
                    className="flex min-h-[46px] items-center gap-2.5 rounded-full border border-ivory/20 px-4 text-left text-[15px] font-semibold transition-colors hover:border-silk hover:bg-silk hover:text-noir"
                  >
                    {s.name}
                    <span className="font-mono text-[12px] font-normal opacity-80">${s.price}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Magnetic className="relative mt-8">
              <button
                type="button"
                data-open-booking
                onClick={() => openSheet()}
                className="btn-honey px-7 text-[16px]"
              >
                {BOOKING.cta} <ArrowRight size={17} />
              </button>
            </Magnetic>
          </Reveal>

          <Reveal delay={0.06} className="rounded-[22px] border border-ivory/15 p-6 md:p-10">
            <p className="eyebrow text-silk">The workshop</p>
            <ul className="mt-4 space-y-1 text-[16px]">
              <li className="flex min-h-[48px] items-center gap-3 text-pearl">
                <MapPin size={18} className="shrink-0" /> {SITE.street}
              </li>
              <li>
                <a
                  href={SITE.phoneHref}
                  className="inline-flex min-h-[48px] items-center gap-3 font-semibold hover:text-silk"
                >
                  <Phone size={18} /> {SITE.phone}
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${SITE.email}`}
                  className="inline-flex min-h-[48px] items-center gap-3 break-all font-semibold hover:text-silk"
                >
                  <Mail size={18} className="shrink-0" /> {SITE.email}
                </a>
              </li>
            </ul>
            <dl className="mt-5 border-t border-ivory/15 pt-4">
              {HOURS.map((h) => (
                <div key={h.days} className="flex items-baseline justify-between gap-4 py-2 text-[15.5px]">
                  <dt className="flex items-center gap-3 text-pearl">
                    <Clock size={16} className="shrink-0" /> {h.days}
                  </dt>
                  <dd className="text-right font-semibold">{h.time}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>

        <div className="mt-20 grid gap-8 md:mt-28 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
          <Reveal>
            <h3 className="text-[clamp(48px,5vw,80px)] leading-[0.86]">Before you ask.</h3>
          </Reveal>
          <Reveal delay={0.06}>
            <div className="border-t border-ivory/15">
              {FAQ.map((f) => (
                <details key={f.q} className="group border-b border-ivory/15">
                  <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <Plus
                      size={20}
                      className="shrink-0 text-silk transition-transform duration-300 group-open:rotate-45"
                    />
                  </summary>
                  <p className="max-w-[60ch] pb-5 text-[16px] leading-relaxed text-pearl">{f.a}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
