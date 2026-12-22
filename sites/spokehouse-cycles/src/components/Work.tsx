import { ArrowRight } from "lucide-react";
import { Img } from "./Img";
import { HScroll } from "./fx/HScroll";
import { SplitText } from "./fx/SplitText";
import { WORK } from "@/site.config";
import { useBooking } from "@/context/booking";

// Landscape photos fill tall cards, so the card height sets how wide they render.
const WIDTHS: Record<string, number[]> = {
  true: [800, 1200, 1600, 2000],
  hub: [480, 720, 1000],
  mtbframe: [480, 720, 1000],
  commute: [480, 720, 1000],
  tray: [480, 720, 1000],
};

/**
 * On the stand this week: a pinned sideways reel of the jobs on the bench,
 * each tagged like a workshop ticket — the job, and the one number that
 * mattered. It ends on a ticket with your name on it.
 */
export function Work() {
  const { openSheet } = useBooking();
  return (
    <HScroll
      id="work"
      labelledBy="work-title"
      className="sheet -mt-9 rounded-t-[28px] bg-noir text-ivory shadow-[0_-24px_50px_-20px_rgb(16_20_25/0.45)] md:-mt-12 md:rounded-t-[44px]"
      head={
        <div className="flex w-[80vw] shrink-0 flex-col justify-center sm:w-[52vw] lg:w-[30vw]">
          <p className="eyebrow text-silk">04 / On the stand</p>
          <SplitText
            as="h2"
            id="work-title"
            text="This week, on the bench."
            accent={["bench."]}
            accentClass="text-silk"
            className="mt-3 text-[clamp(56px,6vw,104px)] leading-[0.84]"
          />
          <p className="mt-5 max-w-[34ch] text-[16.5px] leading-relaxed text-pearl">
            Road, steel, trail and commuter — whatever comes through the door. Keep scrolling →
          </p>
        </div>
      }
    >
      {WORK.map((w, i) => (
        <figure
          key={w.image}
          className="group relative h-[64svh] max-h-[720px] w-[74vw] shrink-0 overflow-hidden rounded-[18px] bg-coal sm:w-[46vw] lg:w-[28vw]"
        >
          <Img
            name={w.image}
            widths={WIDTHS[w.image] ?? [600, 900, 1200, 1600]}
            sizes="min(100vh, 1100px)"
            alt={w.alt}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.6s] ease-out group-hover:scale-[1.05]"
          />
          <figcaption className="absolute inset-x-3 bottom-3 rounded-[12px] bg-noir/85 p-3.5 backdrop-blur-sm">
            <span className="flex items-center justify-between gap-3 font-mono text-[10.5px] uppercase tracking-[0.06em] text-mist">
              <span>Ticket {String(214 + i * 3)}</span>
              <span className="text-silk">{w.note}</span>
            </span>
            <span className="mt-1.5 block text-[16px] font-semibold leading-snug text-ivory">{w.job}</span>
          </figcaption>
        </figure>
      ))}
      <article
        className="flex w-[84vw] shrink-0 flex-col justify-between rounded-[18px] border-2 border-dashed border-ivory/25 p-7 sm:w-[56vw] md:p-10 lg:w-[34vw]"
        aria-labelledby="yours-title"
      >
        <p className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-mist">
          <span>Ticket {String(214 + WORK.length * 3)}</span>
          <span className="text-silk">Open</span>
        </p>
        <div>
          <h3 id="yours-title" className="text-[clamp(52px,5.4vw,96px)] leading-[0.84]">
            Your bike, <span className="font-[300] text-silk">next.</span>
          </h3>
          <p className="mt-4 max-w-[36ch] text-[16px] leading-relaxed text-pearl">
            Pick a morning, drop it in by 9, and it's back on the road by 5.
          </p>
          <button type="button" onClick={() => openSheet()} className="btn-honey mt-7 px-7">
            Book a service <ArrowRight size={16} />
          </button>
        </div>
      </article>
    </HScroll>
  );
}
