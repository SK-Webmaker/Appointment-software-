import { Wordmark } from "./Logo";
import { SplitText } from "./fx/SplitText";
import { BOOKING, CHAPTERS, HOURS, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";

/** The footer: who we are, where, when, and the name one more time, enormous. */
export function Footer() {
  const { openSheet } = useBooking();
  return (
    <footer className="relative overflow-hidden bg-noir text-ivory" aria-label="Footer">
      <div className="mx-auto grid max-w-[1320px] gap-10 px-5 pb-10 pt-20 md:grid-cols-[1.4fr_1fr_1fr] md:px-8">
        <div>
          <Wordmark size={46} tone="light" />
          <p className="mt-6 max-w-[36ch] text-[15px] leading-relaxed text-pearl">
            Sports and spinal physio on {SITE.street}, {SITE.area}, {SITE.city}. Hands-on treatment,
            strength you can feel, and a plan back to what you love.
          </p>
          <button type="button" onClick={() => openSheet()} className="btn-honey mt-7">
            {BOOKING.cta}
          </button>
        </div>
        <nav aria-label="Footer">
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-mist">On this page</p>
          <ul className="mt-3 text-[15.5px]">
            {CHAPTERS.map((c) => (
              <li key={c.id}>
                <a href={`#${c.id}`} className="inline-flex min-h-[44px] min-w-[44px] items-center hover:text-silk">
                  {c.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-mist">Hours</p>
          <ul className="mt-3 space-y-2 text-[15px]">
            {HOURS.map((h) => (
              <li key={h.days}>
                <span className="block text-pearl">{h.days}</span>
                {h.time}
              </li>
            ))}
          </ul>
          <a href={SITE.phoneHref} className="mt-5 inline-flex min-h-[44px] items-center text-[15.5px] hover:text-silk">
            {SITE.phone}
          </a>
        </div>
      </div>
      <div aria-hidden="true" className="overflow-hidden px-2">
        <SplitText
          as="p"
          text="FULCRUM"
          stagger={0.05}
          className="text-center text-[17.5vw] font-[800] leading-[0.8] tracking-[-0.05em] text-ivory/[0.09] [font-stretch:125%]"
        />
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-2 px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[13px] text-mist md:flex-row md:justify-between md:gap-8 md:px-8">
          <p className="shrink-0">
            © {__BUILD_YEAR__} {SITE.name}
          </p>
          <p className="md:text-right">{SITE.concept} Photos from Unsplash.</p>
        </div>
      </div>
    </footer>
  );
}
