import { ArrowRight } from "lucide-react";
import { Img } from "./Img";
import { HScroll } from "./fx/HScroll";
import { SplitText } from "./fx/SplitText";
import { BREAKS, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";

/**
 * Where we surf, as a pinned sideways reel: the page holds and the coast
 * slides past from above, beach by beach, each with who it suits.
 */
export function Breaks() {
  const { openSheet } = useBooking();
  return (
    <HScroll
      id="breaks"
      labelledBy="breaks-title"
      className="bg-noir text-ivory"
      head={
        <div className="flex w-[80vw] shrink-0 flex-col justify-center sm:w-[56vw] lg:w-[30vw]">
          <p className="eyebrow text-silk">Where we surf · {SITE.area}</p>
          <SplitText
            as="h2"
            id="breaks-title"
            text="We go where the waves are kind."
            accent={["kind."]}
            accentClass="text-silk"
            className="mt-3 text-[clamp(52px,6vw,104px)] leading-[0.86]"
          />
          <p className="mt-5 max-w-[34ch] text-[16.5px] leading-relaxed text-pearl">
            We check the banks, the wind and the tide every morning, then pick the beach. Keep
            scrolling →
          </p>
        </div>
      }
    >
      {BREAKS.map((b, i) => (
        <article
          key={b.name}
          className="group relative h-[70svh] w-[84vw] shrink-0 overflow-hidden rounded-[28px] bg-coal sm:w-[58vw] lg:w-[38vw]"
          aria-labelledby={`break-${i}`}
        >
          <Img
            name={b.image}
            widths={[800, 1200, 1600, 2000]}
            sizes="120vh"
            alt={b.alt}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.6s] ease-out group-hover:scale-[1.06]"
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(6_42_51/0.1)_30%,rgb(6_42_51/0.92)_100%)]" />
          <span
            className="pointer-events-none absolute right-5 top-3 font-display text-[clamp(110px,12vw,200px)] font-[850] leading-none text-ivory/25"
            aria-hidden="true"
          >
            0{i + 1}
          </span>
          <div data-qa="layered" className="absolute inset-x-0 bottom-0 p-6 md:p-8">
            <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-silk">{b.level}</p>
            <h3 id={`break-${i}`} className="mt-2 text-[clamp(40px,4.4vw,68px)] leading-[0.88]">
              {b.name}
            </h3>
            <p className="mt-3 max-w-[38ch] text-[15.5px] leading-relaxed text-ivory/90">{b.text}</p>
          </div>
        </article>
      ))}
      <div className="flex w-[72vw] shrink-0 flex-col justify-center pr-4 sm:w-[44vw] lg:w-[26vw]">
        <p className="font-display text-[clamp(44px,5vw,76px)] font-[850] uppercase leading-[0.9]">
          Too big or too flat? <span className="text-silk">We move it, free.</span>
        </p>
        <button type="button" onClick={() => openSheet()} className="btn-honey mt-7 self-start px-6">
          Book a lesson <ArrowRight size={16} />
        </button>
      </div>
    </HScroll>
  );
}
