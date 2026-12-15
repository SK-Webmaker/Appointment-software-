import { ArrowRight } from "lucide-react";
import { Img } from "./Img";
import { HScroll } from "./fx/HScroll";
import { SplitText } from "./fx/SplitText";
import { WORK } from "@/site.config";
import { useBooking } from "@/context/booking";

/**
 * Recent work, as a pinned sideways reel of Bayside's own photos, ending on
 * the pre-sale clean — the job agents send people their way for.
 */
export function Work() {
  const { openSheet } = useBooking();
  return (
    <HScroll
      id="work"
      labelledBy="work-title"
      className="bg-stone text-ink"
      head={
        <div className="flex w-[80vw] shrink-0 flex-col justify-center sm:w-[52vw] lg:w-[30vw]">
          <p className="eyebrow">Recent work</p>
          <SplitText
            as="h2"
            id="work-title"
            text="Fresh off the job."
            accent={["job."]}
            accentClass="text-rose"
            className="mt-3 text-[clamp(44px,5.2vw,88px)] leading-[0.92]"
          />
          <p className="mt-5 max-w-[34ch] text-[16.5px] leading-relaxed text-ash">
            Driveways, pergolas, tiles, eaves and weatherboards from around Melbourne's Bayside. Keep
            scrolling →
          </p>
        </div>
      }
    >
      {WORK.map((w, i) => (
        <figure
          key={w.image + i}
          className="group relative h-[64svh] max-h-[720px] w-[70vw] shrink-0 overflow-hidden rounded-[14px] bg-ink/10 sm:w-[42vw] lg:w-[24vw]"
        >
          <Img
            name={w.image}
            widths={[600, 900, 1200]}
            sizes="(min-width: 1024px) 26vw, (min-width: 640px) 60vw, 100vw"
            alt={w.alt}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.6s] ease-out group-hover:scale-[1.05]"
          />
          <figcaption className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
            <span className="rounded-[4px] bg-noir/80 px-2.5 py-1.5 text-[13.5px] font-bold text-ivory backdrop-blur-sm">
              {w.title}
            </span>
            {"place" in w && (
              <span className="rounded-[4px] bg-silk px-2.5 py-1.5 text-[12.5px] font-bold text-noir">
                {w.place}
              </span>
            )}
          </figcaption>
        </figure>
      ))}
      <article
        className="flex w-[84vw] shrink-0 flex-col overflow-hidden rounded-[14px] bg-noir text-ivory sm:w-[56vw] lg:w-[36vw]"
        aria-labelledby="presale-title"
      >
        <div className="aspect-[16/10] w-full shrink-0 overflow-hidden">
          <Img
            name="house"
            widths={[600, 900, 1200]}
            sizes="(min-width: 1024px) 36vw, (min-width: 640px) 56vw, 84vw"
            alt="A renovated weatherboard home with a clean front path at dusk"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex flex-1 flex-col justify-center p-6 md:p-8">
          <p className="text-[12.5px] font-bold uppercase tracking-[0.2em] text-silk">Selling or leasing?</p>
          <h3 id="presale-title" className="mt-2 text-[clamp(26px,2.4vw,38px)] leading-[1.02]">
            Make the first inspection count.
          </h3>
          <p className="mt-3 max-w-[40ch] text-[15.5px] leading-relaxed text-pearl">
            A pre-sale clean is one of the most cost-effective ways to improve how a property presents —
            agents often recommend it.
          </p>
          <button
            type="button"
            onClick={() => openSheet({ service: "presale" })}
            className="btn-honey mt-6 self-start px-6"
          >
            Quote a pre-sale clean <ArrowRight size={16} />
          </button>
        </div>
      </article>
    </HScroll>
  );
}
