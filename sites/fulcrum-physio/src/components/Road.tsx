import { Img } from "./Img";
import { HScroll } from "./fx/HScroll";
import { SplitText } from "./fx/SplitText";
import { ROAD } from "@/site.config";

/**
 * The road back, as a pinned sideways reel: the page holds and the four
 * stages of a recovery slide past, each with its word written huge across
 * the photo, what happens, and roughly when.
 */
export function Road() {
  return (
    <HScroll
      id="road"
      labelledBy="road-title"
      className="bg-noir text-ivory"
      head={
        <div className="flex w-[80vw] shrink-0 flex-col justify-center sm:w-[56vw] lg:w-[30vw]">
          <p className="eyebrow text-silk">02 · Treat</p>
          <SplitText
            as="h2"
            id="road-title"
            text="The road back"
            className="mt-3 text-[clamp(44px,6vw,96px)] uppercase leading-[0.9]"
          />
          <p className="mt-5 max-w-[34ch] text-[16.5px] leading-relaxed text-pearl">
            Four stages, at your pace. You'll always know which one you're in and what comes next.
            Keep scrolling →
          </p>
        </div>
      }
    >
      {ROAD.map((r, i) => (
        <article
          key={r.stage}
          className="relative flex h-[68svh] w-[84vw] shrink-0 flex-col justify-end overflow-hidden rounded-[24px] bg-coal sm:w-[62vw] lg:w-[44vw]"
          aria-labelledby={`road-${i}`}
        >
          <Img
            name={r.image}
            widths={[800, 1200, 1600]}
            sizes="(min-width:1024px) 44vw, 84vw"
            alt={r.alt}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(18_21_18/0.95)_10%,rgb(18_21_18/0.5)_50%,rgb(18_21_18/0.1)_80%)]" />
          {/* the stage's word, stretched to fit the panel exactly */}
          <svg
            viewBox="0 0 1000 170"
            className="absolute inset-x-5 top-4 w-[calc(100%-2.5rem)] overflow-visible"
            aria-hidden="true"
          >
            <text
              x="0"
              y="150"
              textLength="1000"
              lengthAdjust="spacingAndGlyphs"
              fill="none"
              stroke="var(--color-silk)"
              strokeWidth="2.4"
              className="font-[800] uppercase [font-stretch:125%]"
              style={{ fontSize: 190 }}
            >
              {r.stage}
            </text>
          </svg>
          <div data-qa="layered" className="relative p-6 md:p-8">
            <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-silk">
              0{i + 1} · {r.weeks}
            </p>
            <h3 id={`road-${i}`} className="mt-2 text-[clamp(30px,3.4vw,48px)] uppercase leading-[0.95]">
              {r.title}
            </h3>
            <p className="mt-3 max-w-[42ch] text-[16px] leading-relaxed text-pearl">{r.text}</p>
          </div>
        </article>
      ))}
    </HScroll>
  );
}
