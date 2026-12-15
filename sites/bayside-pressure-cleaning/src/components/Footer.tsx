import { Wordmark } from "./Logo";
import { SplitText } from "./fx/SplitText";
import { BOOKING, CHAPTERS, SITE } from "@/site.config";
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
            Pressure cleaning and soft washing across Melbourne's Bayside, by {SITE.owner} — fully insured,
            fully mobile, with a 100% satisfaction guarantee.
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
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-mist">Contact</p>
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
            <li>
              <a href={SITE.facebook} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center hover:text-silk">
                Facebook ↗
              </a>
            </li>
            <li>
              <a href={SITE.instagram} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center hover:text-silk">
                Instagram ↗
              </a>
            </li>
          </ul>
          <p className="mt-4 text-[15px] text-pearl">
            {SITE.hours}
            <br />
            {SITE.days}
          </p>
        </div>
      </div>
      <div aria-hidden="true" className="overflow-hidden px-2">
        <SplitText
          as="p"
          text="Bayside"
          stagger={0.05}
          className="wide text-center font-display text-[22vw] font-[900] uppercase leading-[0.8] text-ivory/[0.08]"
        />
      </div>
      <div className="border-t border-ivory/10">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-2 px-5 py-6 text-[13px] text-mist md:flex-row md:justify-between md:gap-8 md:px-8">
          <p className="shrink-0">
            © {__BUILD_YEAR__} {SITE.name} · {SITE.area} {SITE.region}
          </p>
          <p className="md:text-right">All photos are Bayside Pressure Cleaning's own jobs.</p>
        </div>
      </div>
    </footer>
  );
}
