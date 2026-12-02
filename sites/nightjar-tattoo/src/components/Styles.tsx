import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Img } from "./Img";
import { Reveal } from "./Reveal";
import { SectionHead } from "./Section";
import { VelocityMarquee } from "./fx/VelocityMarquee";
import { useFinePointer } from "./fx/intro";
import { STYLES, artistOf } from "@/site.config";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";

/**
 * The styles, as a list of huge names. On a desktop, the photo of whichever
 * style you're over follows the pointer, tilting with its speed; on a phone
 * each row carries its own picture. "Start" opens the booking with that
 * style already chosen.
 */
export function Styles() {
  const { openSheet } = useBooking();
  const fine = useFinePointer();
  const reduce = useReducedMotionSafe();
  const list = useRef<HTMLOListElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  // the floating frame chases the pointer (lerped, with a lean from its speed)
  useEffect(() => {
    if (!fine || reduce) return undefined;
    const el = list.current;
    const f = frame.current;
    if (!el || !f) return undefined;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    const loop = () => {
      const dx = tx - x;
      x += dx * 0.14;
      y += (ty - y) * 0.14;
      f.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${Math.max(-12, Math.min(12, dx * 0.08))}deg)`;
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.4 ? requestAnimationFrame(loop) : 0;
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = e.clientX - r.left;
      ty = e.clientY - r.top;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    el.addEventListener("pointermove", move);
    return () => {
      el.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, [fine, reduce]);

  return (
    <section
      id="styles"
      className="relative overflow-hidden bg-noir py-24 text-ivory md:py-32"
      aria-labelledby="styles-title"
    >
      <VelocityMarquee
        items={STYLES.map((s) => s.name)}
        outline
        className="-mt-6 mb-16 font-display text-[clamp(64px,11vw,170px)] leading-none text-silk md:mb-24"
      />
      <div className="mx-auto max-w-[1320px] px-5 md:px-8">
        <SectionHead
          id="styles-title"
          label="Styles"
          title="Six styles. One standard."
          accent={["standard."]}
          intro="Every artist here has a speciality, and we'll steer you to the right one. Hover a style to see it; start a booking from any row."
          light
        />

        <ol
          ref={list}
          className="relative mt-14 border-t border-ivory/15 md:mt-20"
          onPointerLeave={() => setActive(null)}
        >
          {/* the frame that follows the pointer (fine pointers only) */}
          {fine && !reduce && (
            <div
              ref={frame}
              className="pointer-events-none absolute left-0 top-0 z-20 hidden h-[340px] w-[270px] will-change-transform lg:block"
              aria-hidden="true"
            >
              {STYLES.map((s, i) => (
                <motion.div
                  key={s.id}
                  className="absolute inset-0 overflow-hidden rounded-[14px] shadow-2xl"
                  initial={false}
                  animate={{ opacity: active === i ? 1 : 0, scale: active === i ? 1 : 0.86 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Img
                    name={s.image}
                    widths={[800]}
                    sizes="270px"
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </motion.div>
              ))}
            </div>
          )}

          {STYLES.map((s, i) => (
            <li
              key={s.id}
              onPointerEnter={() => setActive(i)}
              className="group relative border-b border-ivory/15"
            >
              <div className="flex items-center gap-4 py-5 md:gap-8 md:py-7">
                <span className="w-8 shrink-0 font-mono text-[13px] text-mist md:w-12">
                  0{i + 1}
                </span>
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-[10px] lg:hidden">
                  <Img
                    name={s.image}
                    widths={[800]}
                    sizes="64px"
                    alt={s.alt}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-[clamp(38px,7vw,104px)] leading-[0.92] transition-[color,transform] duration-500 ease-out group-hover:translate-x-3 group-hover:text-silk">
                    {s.name}
                  </h3>
                  <p className="mt-1 max-w-[46ch] text-[15px] text-pearl lg:hidden">{s.note}</p>
                </div>
                <p className="hidden max-w-[30ch] text-[15px] leading-relaxed text-pearl lg:block">
                  {s.note}
                  <span className="mt-1 block text-[13.5px] text-mist">
                    {artistOf(s.artist)?.name}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => openSheet({ style: s.id, artist: s.artist })}
                  aria-label={`Start a booking: ${s.name}`}
                  className="hidden h-12 shrink-0 items-center gap-2 rounded-full border border-ivory/25 px-5 text-[14.5px] font-semibold transition-colors hover:border-silk hover:bg-silk hover:text-noir sm:inline-flex"
                >
                  Start <ArrowRight size={16} />
                </button>
              </div>
              <button
                type="button"
                onClick={() => openSheet({ style: s.id, artist: s.artist })}
                className="-mt-1 mb-5 ml-12 inline-flex min-h-[44px] items-center gap-2 text-[15px] font-semibold text-silk sm:hidden"
              >
                Start with {s.name} <ArrowRight size={16} />
              </button>
            </li>
          ))}
        </ol>
        <Reveal>
          <p className="mt-8 max-w-[60ch] text-[13.5px] text-mist">
            Photos show the styles, by other artists — Nightjar is a concept studio.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
