import { useEffect, useRef, useState } from "react";
import { CHAPTERS } from "@/site.config";

const STOPS = CHAPTERS.filter((c) => c.id !== "book");
const R = 56;

/**
 * The physio's goniometer — the dial that measures a joint's angle — riding
 * along the bottom corner for the whole page. Its arm swings from 0° to 180°
 * as you scroll the recovery journey, and it names the stage you're in:
 * Assess, Treat, Strengthen, Return. Chapter edges are measured on load and
 * resize; scrolling only turns the arm.
 */
export function Goniometer() {
  const arm = useRef<SVGGElement>(null);
  const deg = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(-1);

  useEffect(() => {
    let tops: number[] = [];
    let start = 0;
    let end = 1;
    const measure = () => {
      const abs = (id: string) => {
        const el = document.getElementById(id);
        return el ? el.getBoundingClientRect().top + window.scrollY : 0;
      };
      tops = STOPS.map((s) => abs(s.id));
      start = tops[0] ?? 0;
      end = abs("book") || start + 1;
    };
    let raf = 0;
    let last = -2;
    const draw = () => {
      raf = 0;
      const y = window.scrollY + window.innerHeight * 0.5;
      const k = Math.min(1, Math.max(0, (y - start) / (end - start)));
      const a = k * 180;
      arm.current?.setAttribute("transform", `rotate(${a - 180} 70 66)`);
      if (deg.current) deg.current.textContent = `${Math.round(a)}°`;
      if (box.current) {
        const show = y > start - window.innerHeight * 0.2 && window.scrollY + window.innerHeight * 0.4 < end;
        box.current.style.opacity = show ? "1" : "0";
        box.current.style.transform = show ? "translate3d(0,0,0)" : "translate3d(0,24px,0)";
      }
      let s = -1;
      tops.forEach((t, i) => {
        if (y >= t) s = i;
      });
      if (s !== last) {
        last = s;
        setStage(s);
      }
    };
    const onScroll = () => (raf ||= requestAnimationFrame(draw));
    const remeasure = () => {
      measure();
      onScroll();
    };
    measure();
    draw();
    const ro = new ResizeObserver(remeasure);
    ro.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", remeasure);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", remeasure);
    };
  }, []);

  return (
    <div
      ref={box}
      className="pointer-events-none fixed right-3 top-[calc(var(--nav-h)+10px)] z-30 w-[96px] opacity-0 transition-[opacity,transform] duration-500 md:right-auto md:left-6 md:top-auto md:bottom-6 md:w-[150px]"
      aria-hidden="true"
    >
      <div className="rounded-[16px] bg-noir/85 px-2 pb-1.5 pt-2 text-ivory shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)] ring-1 ring-ivory/10 backdrop-blur-sm md:px-3 md:pb-3 md:pt-3">
        <svg viewBox="0 0 140 74" className="block w-full">
          {/* the scale */}
          <path d={`M ${70 - R} 66 A ${R} ${R} 0 0 1 ${70 + R} 66`} fill="none" stroke="var(--color-ivory)" strokeOpacity="0.25" strokeWidth="1.2" />
          {Array.from({ length: 19 }, (_, i) => {
            const a = (Math.PI * i) / 18;
            const long = i % 9 === 0;
            const r1 = R - (long ? 9 : 5);
            return (
              <line
                key={i}
                x1={70 - Math.cos(a) * R}
                y1={66 - Math.sin(a) * R}
                x2={70 - Math.cos(a) * r1}
                y2={66 - Math.sin(a) * r1}
                stroke="var(--color-ivory)"
                strokeOpacity={long ? 0.8 : 0.4}
                strokeWidth={long ? 1.6 : 1}
              />
            );
          })}
          {/* the fixed arm and the moving one */}
          <line x1="70" y1="66" x2={70 - R - 4} y2="66" stroke="var(--color-ivory)" strokeWidth="2.4" strokeLinecap="round" />
          <g ref={arm} transform="rotate(-180 70 66)">
            <line x1="70" y1="66" x2={70 + R + 4} y2="66" stroke="var(--color-silk)" strokeWidth="2.8" strokeLinecap="round" />
          </g>
          <circle cx="70" cy="66" r="5" fill="var(--color-silk)" />
        </svg>
        <div className="flex items-baseline justify-between gap-1 px-0.5">
          <span className="truncate text-[8px] font-semibold uppercase tracking-[0.04em] text-silk md:text-[11px] md:tracking-[0.16em]">
            {stage >= 0 ? STOPS[stage]?.stage : "Start"}
          </span>
          <span ref={deg} className="font-mono text-[11px] font-semibold tabular-nums md:text-[13px]">
            0°
          </span>
        </div>
      </div>
    </div>
  );
}
