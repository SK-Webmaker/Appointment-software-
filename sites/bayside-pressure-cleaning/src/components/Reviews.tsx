import { Star } from "lucide-react";
import { Reveal } from "./Reveal";
import { SplitText } from "./fx/SplitText";
import { Tilt } from "./fx/Tilt";
import { REVIEWS, SITE } from "@/site.config";

const Stars = ({ size = 18, className = "" }: { size?: number; className?: string }) => (
  <span className={`flex gap-1 ${className}`} aria-hidden="true">
    {Array.from({ length: 5 }, (_, i) => (
      <Star key={i} size={size} className="fill-current" />
    ))}
  </span>
);

/** What customers say, word for word from their Google reviews. */
export function Reviews() {
  return (
    <section id="reviews" className="relative bg-stone py-24 text-ink md:py-32" aria-labelledby="reviews-title">
      <div className="mx-auto grid max-w-[1320px] gap-12 px-5 md:px-8 lg:grid-cols-[0.9fr_2fr] lg:gap-16">
        <div>
          <Reveal>
            <p className="eyebrow">Reviews</p>
          </Reveal>
          <SplitText
            as="h2"
            id="reviews-title"
            text="In their words."
            accent={["words."]}
            accentClass="text-rose"
            className="mt-3 text-[clamp(44px,5vw,80px)] leading-[0.92]"
          />
          <Reveal delay={0.08}>
            <div className="mt-8 flex items-end gap-4">
              <span className="wide font-display text-[96px] font-[850] leading-[0.8]">{SITE.rating}</span>
              <span className="pb-1">
                <Stars className="text-rose" />
                <span className="mt-1.5 block text-[14.5px] font-semibold text-ash">
                  from {SITE.reviewCount} Google reviews
                </span>
              </span>
            </div>
            <a
              href={SITE.maps}
              target="_blank"
              rel="noreferrer"
              className="mt-6 inline-flex min-h-[44px] items-center text-[15.5px] font-bold text-rose underline decoration-rose/30 underline-offset-4 hover:decoration-rose"
            >
              Read them all on Google ↗
            </a>
          </Reveal>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {REVIEWS.map((r, i) => (
            <Reveal key={r.name} delay={0.06 * i} className={i === 1 ? "md:row-span-2" : ""}>
              <Tilt className="h-full" max={4}>
                <figure className="flex h-full flex-col justify-between rounded-[14px] bg-card p-6 shadow-[0_24px_50px_-30px_rgb(7_25_42/0.35)] md:p-8">
                  <div>
                    <Stars size={16} className="text-rose" />
                    <blockquote className={`mt-4 leading-snug ${i === 1 ? "text-[clamp(19px,1.55vw,22px)]" : "text-[18px]"}`}>
                      “{r.text}”
                    </blockquote>
                  </div>
                  <figcaption className="mt-6 text-[15px]">
                    <span className="font-bold">{r.name}</span>
                    {"place" in r && <span className="text-ash"> · {r.place}</span>}
                    <span className="text-ash"> · Google review</span>
                  </figcaption>
                </figure>
              </Tilt>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
