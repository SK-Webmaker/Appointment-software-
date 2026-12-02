import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useRef } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { HOURS, PRICES } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

/**
 * The room: the photo starts as a rounded card in the middle of the dark and
 * opens out to fill the screen as you walk in, with the hours and the chef's
 * counter laid over it.
 */
export function Room() {
  const { openSheet } = useBooking();
  const reduce = useReducedMotionSafe();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start end", "start start"] });
  const scale = useTransform(p, [0, 1], [0.72, 1]);
  const radius = useTransform(p, [0, 1], [36, 0]);
  const counter = PRICES.find((x) => x.label === "Chef's counter");
  return (
    <section
      id="room"
      ref={ref}
      className="relative overflow-hidden bg-noir text-ivory"
      aria-labelledby="room-title"
    >
      <motion.div
        className="relative min-h-[100svh] overflow-hidden will-change-transform"
        style={reduce ? {} : { scale, borderRadius: radius }}
      >
        <Img
          name="room"
          widths={[800, 1200, 1600, 2000]}
          sizes="100vw"
          alt="A dim dining room with dark timber tables under low pendant lamps"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(17_13_10/0.95)_12%,rgb(17_13_10/0.55)_55%,rgb(17_13_10/0.3)_100%)]" />
        <div
          data-qa="layered"
          className="relative mx-auto flex min-h-[100svh] max-w-[1320px] flex-col justify-end px-5 pb-16 pt-32 md:px-8 md:pb-24"
        >
          <Reveal>
            <p className="eyebrow text-silk">The room</p>
            <h2 id="room-title" className="mt-3 max-w-[14ch] text-[clamp(44px,7vw,104px)] leading-[0.98]">
              Forty-eight seats. <em className="text-silk">Six at the fire.</em>
            </h2>
          </Reveal>
          <div className="mt-10 grid gap-8 md:grid-cols-[1.1fr_0.9fr] md:items-end">
            <Reveal>
              <p className="max-w-[46ch] text-[17px] leading-relaxed text-pearl">
                Low light, timber and the oven's glow at the back of the room. The chef's counter is six
                stools facing the fire — you eat the tasting menu as it comes off the coals, and the
                cooks talk you through it.
              </p>
              <button
                type="button"
                onClick={() => openSheet({ menu: "counter" })}
                className="btn-honey mt-7 px-6"
              >
                Book the counter · {counter?.value} <ArrowRight size={16} />
              </button>
            </Reveal>
            <Reveal delay={0.08}>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-ivory/20 pt-6 text-[15px]">
                {HOURS.map((h) => (
                  <div key={h.days}>
                    <dt className="text-mist">{h.days}</dt>
                    <dd className="font-medium">{h.time}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
