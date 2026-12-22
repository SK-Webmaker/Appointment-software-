import { Wordmark } from "./Logo";
import { SplitText } from "./fx/SplitText";
import { BOOKING, CHAPTERS, HOURS, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";

/** The footer: who, how to reach them, the page, and the name once more, enormous. */
export function Footer() {
  const { openSheet } = useBooking();
  return (
    <footer className="relative overflow-hidden bg-onyx-deep pb-[34px] text-ivory" aria-label="Footer">
      <div className="mx-auto grid max-w-[1320px] gap-10 px-5 pb-10 pt-20 md:grid-cols-[1.4fr_1fr_1fr] md:px-8">
        <div>
          <Wordmark size={42} tone="light" />
          <p className="mt-6 max-w-[38ch] text-[15px] leading-relaxed text-pearl">
            Bike servicing and repairs on {SITE.street}. Fixed prices on the board, a text before
            anything extra, and 30 days of free tweaks.
          </p>
          <button type="button" onClick={() => openSheet()} className="btn-honey mt-7">
            {BOOKING.cta}
          </button>
        </div>
        <nav aria-label="Footer">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-mist">On this page</p>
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
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-mist">Contact</p>
          <ul className="mt-3 text-[15.5px]">
            <li>
              <a href={SITE.phoneHref} className="inline-flex min-h-[44px] items-center hover:text-silk">
                {SITE.phone}
              </a>
            </li>
            <li>
              <a href={`mailto:${SITE.email}`} className="inline-flex min-h-[44px] items-center break-all hover:text-silk">
                {SITE.email}
              </a>
            </li>
          </ul>
          <ul className="mt-4 space-y-1 text-[15px] text-pearl">
            {HOURS.map((h) => (
              <li key={h.days}>
                {h.days} · {h.time}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div aria-hidden="true" className="overflow-hidden px-2">
        <SplitText
          as="p"
          text="Spokehouse"
          stagger={0.05}
          className="whitespace-nowrap text-center font-display text-[19vw] font-[900] uppercase leading-[0.8] text-ivory/[0.08]"
        />
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-2 px-5 py-6 text-[13px] text-mist md:flex-row md:justify-between md:gap-8 md:px-8">
          <p className="shrink-0">
            © {__BUILD_YEAR__} {SITE.name} · {SITE.area} {SITE.region}
          </p>
          <p className="md:text-right">{SITE.concept} Photos from Unsplash.</p>
        </div>
      </div>
    </footer>
  );
}
