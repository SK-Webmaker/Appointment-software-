import { ArrowRight } from "lucide-react";
import { Img } from "./Img";
import { HScroll } from "./fx/HScroll";
import { SplitText } from "./fx/SplitText";
import { COURSES, PRICES } from "@/site.config";
import { useBooking } from "@/context/booking";

/**
 * The tasting menu, course by course, as a pinned sideways reel: the page
 * holds and six plates slide past, each in its own round, with its numeral
 * huge behind it. The last panel books the tasting.
 */
export function Courses() {
  const { openSheet } = useBooking();
  const tasting = PRICES.find((p) => p.label === "Tasting menu");
  return (
    <HScroll
      id="courses"
      labelledBy="courses-title"
      className="bg-noir text-ivory"
      head={
        <div className="flex w-[80vw] shrink-0 flex-col justify-center sm:w-[56vw] lg:w-[30vw]">
          <p className="eyebrow text-silk">Tasting menu · {tasting?.value}</p>
          <SplitText
            as="h2"
            id="courses-title"
            text="Six courses from one fire."
            accent={["fire."]}
            accentClass="italic text-silk"
            className="mt-3 text-[clamp(44px,5.6vw,92px)] leading-[0.98]"
          />
          <p className="mt-5 max-w-[34ch] text-[16.5px] leading-relaxed text-pearl">
            The menu changes with what the boats and the farms bring in. This is this week's. Keep
            scrolling →
          </p>
        </div>
      }
    >
      {COURSES.map((c) => (
        <article
          key={c.n}
          className="group relative flex h-[70svh] w-[82vw] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[28px] bg-coal px-6 text-center sm:w-[56vw] lg:w-[34vw]"
          aria-labelledby={`course-${c.n}`}
        >
          <span
            className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-display text-[clamp(200px,26vw,380px)] italic leading-none text-ivory/[0.06]"
            aria-hidden="true"
          >
            {c.n}
          </span>
          <div className="relative aspect-square w-[min(58vw,34vh,320px)] overflow-hidden rounded-full shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)] ring-1 ring-ivory/10 transition-transform duration-[1.2s] ease-out group-hover:rotate-[8deg] group-hover:scale-[1.04]">
            <Img
              name={c.image}
              widths={[800, 1200]}
              sizes="(min-width:1024px) 320px, 58vw"
              alt={c.alt}
              className="h-full w-full object-cover"
              style={"pos" in c ? { objectPosition: c.pos } : {}}
            />
          </div>
          <p className="relative mt-7 text-[13px] font-semibold uppercase tracking-[0.24em] text-silk">
            {c.n} · {c.name}
          </p>
          <h3 id={`course-${c.n}`} className="relative mt-2 max-w-[18ch] text-[clamp(26px,2.6vw,38px)] leading-[1.08]">
            {c.dish}
          </h3>
          <p className="relative mt-3 max-w-[32ch] text-[15px] leading-relaxed text-pearl">{c.note}</p>
        </article>
      ))}
      <div className="flex w-[72vw] shrink-0 flex-col justify-center pr-4 sm:w-[44vw] lg:w-[26vw]">
        <p className="font-display text-[clamp(38px,4.4vw,64px)] leading-[1]">
          {tasting?.value} a head. <em className="text-silk">Wines, {PRICES[1]?.value}.</em>
        </p>
        <button
          type="button"
          onClick={() => openSheet({ menu: "tasting" })}
          className="btn-honey mt-7 self-start px-6"
        >
          Book the tasting <ArrowRight size={16} />
        </button>
      </div>
    </HScroll>
  );
}
