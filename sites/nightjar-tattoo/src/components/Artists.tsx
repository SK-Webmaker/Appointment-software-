import { ArrowRight } from "lucide-react";
import { Img } from "./Img";
import { HScroll } from "./fx/HScroll";
import { SplitText } from "./fx/SplitText";
import { ARTISTS } from "@/site.config";
import { useBooking } from "@/context/booking";

/**
 * The artists, as a pinned sideways reel: the page holds still and the
 * three of them slide past, each with their work, what they love doing, and
 * when their books are open. Faces stay out of it — the work does the talking.
 */
export function Artists() {
  const { openSheet } = useBooking();
  return (
    <HScroll
      id="artists"
      labelledBy="artists-title"
      className="bg-coal text-ivory"
      head={
        <div className="flex w-[80vw] shrink-0 flex-col justify-center sm:w-[56vw] lg:w-[32vw]">
          <p className="eyebrow text-silk">The artists</p>
          <SplitText
            as="h2"
            id="artists-title"
            text="Three chairs. Three hands."
            accent={["hands."]}
            accentClass="italic text-silk"
            className="mt-3 text-[clamp(44px,6vw,96px)] leading-[0.92]"
          />
          <p className="mt-5 max-w-[34ch] text-[16.5px] leading-relaxed text-pearl">
            Each of us draws every piece we tattoo. Pick an artist, or let us match you. Keep
            scrolling →
          </p>
        </div>
      }
    >
      {ARTISTS.map((a, i) => (
        <article
          key={a.id}
          data-cursor="Book"
          className="group relative flex h-[68svh] w-[84vw] shrink-0 flex-col justify-end overflow-hidden rounded-[22px] bg-noir sm:w-[60vw] lg:w-[38vw]"
          aria-labelledby={`artist-${a.id}`}
        >
          <Img
            name={a.image}
            widths={[800, 1200, 1600]}
            sizes="(min-width:1024px) 38vw, 84vw"
            alt={a.alt}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.4s] ease-out group-hover:scale-[1.05]"
          />
          <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(13_12_11/0.94)_8%,rgb(13_12_11/0.55)_45%,rgb(13_12_11/0)_75%)]" />
          <span
            className="absolute right-5 top-4 font-display text-[64px] leading-none text-ivory/85"
            aria-hidden="true"
          >
            0{i + 1}
          </span>
          <div data-qa="layered" className="relative p-6 md:p-8">
            <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-silk">
              {a.specialty}
            </p>
            <h3 id={`artist-${a.id}`} className="mt-2 text-[clamp(36px,4vw,56px)] leading-none">
              {a.name}
            </h3>
            <p className="mt-3 max-w-[40ch] text-[15.5px] leading-relaxed text-pearl">{a.line}</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button
                type="button"
                onClick={() => openSheet({ artist: a.id })}
                className="btn-honey px-5"
              >
                Book with {a.name.split(" ")[0]} <ArrowRight size={16} />
              </button>
              <span className="text-[14px] text-pearl">{a.books}</span>
            </div>
          </div>
        </article>
      ))}
      <div className="flex w-[70vw] shrink-0 flex-col justify-center pr-4 sm:w-[44vw] lg:w-[26vw]">
        <p className="font-display text-[clamp(36px,4.4vw,64px)] leading-[0.95]">
          Not sure who? <em className="text-silk">We'll match you.</em>
        </p>
        <button
          type="button"
          onClick={() => openSheet({ artist: "any" })}
          className="btn-ghost-light mt-6 self-start px-6"
        >
          Tell us the idea <ArrowRight size={16} />
        </button>
      </div>
    </HScroll>
  );
}
