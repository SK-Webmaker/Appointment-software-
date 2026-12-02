import { useEffect, useRef, useState } from "react";
import { useReducedMotionSafe } from "@/lib/motion";

type Geo = { w: number; h: number; d: string };

/**
 * One line of ink that runs the length of the page. It travels down the
 * margin and, at every chapter break, swings across to the other side like a
 * stitch pulling two pieces together. It draws itself as you scroll, and the
 * needle's tip rides along at your reading point.
 *
 * The path is built from the chapters' measured positions (on load and
 * resize, never while scrolling). Scrolling only looks up a precomputed
 * table and moves the dash offset and the tip — no layout reads.
 */
export function InkLine() {
  const box = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotionSafe();
  const [geo, setGeo] = useState<Geo | null>(null);

  // build the path from the chapter edges
  useEffect(() => {
    const host = box.current?.parentElement;
    if (!host) return undefined;
    const build = () => {
      const W = host.clientWidth;
      const H = host.offsetHeight;
      const top = host.getBoundingClientRect().top;
      const edges = [...host.querySelectorAll<HTMLElement>(":scope > section, :scope > div > section")]
        .map((s) => s.getBoundingClientRect().top - top)
        .filter((y) => y > 60 && y < H - 60);
      const gutter = Math.max(0, (W - 1320) / 2);
      const L = Math.min(76, Math.max(8, gutter * 0.45 + 10));
      const R = W - L;
      const swing = Math.min(170, W * 0.14);
      let side = 0; // 0 = left, 1 = right
      const x = () => (side ? R : L);
      let d = `M ${L} 0`;
      let y = 0;
      for (const e of edges) {
        // a small waver down the margin, then the stitch across
        const mid = (y + e - swing) / 2;
        if (e - swing > y + 120) {
          d += ` Q ${x() + (side ? -22 : 22)} ${mid} ${x()} ${e - swing}`;
        }
        const from = x();
        side = 1 - side;
        d += ` C ${from} ${e} ${x()} ${e} ${x()} ${e + swing}`;
        y = e + swing;
      }
      d += ` Q ${x() + (side ? -22 : 22)} ${(y + H) / 2} ${x()} ${H}`;
      setGeo({ w: W, h: H, d });
    };
    build();
    const ro = new ResizeObserver(() => build());
    ro.observe(host);
    window.addEventListener("load", build);
    return () => {
      ro.disconnect();
      window.removeEventListener("load", build);
    };
  }, []);

  // draw it as you scroll
  useEffect(() => {
    const p = path.current;
    const host = box.current?.parentElement;
    if (!geo || !p || !host) return undefined;
    const len = p.getTotalLength();
    p.style.strokeDasharray = `${len}`;
    if (reduce) {
      p.style.strokeDashoffset = "0";
      return undefined;
    }
    // y → length along the path, sampled once
    const ys: number[] = [];
    const ls: number[] = [];
    const xs: number[] = [];
    for (let l = 0; l <= len; l += 16) {
      const pt = p.getPointAtLength(l);
      ys.push(pt.y);
      ls.push(l);
      xs.push(pt.x);
    }
    let hostTop = host.getBoundingClientRect().top + window.scrollY;
    let raf = 0;
    const draw = () => {
      raf = 0;
      const y = window.scrollY + window.innerHeight * 0.62 - hostTop;
      let lo = 0;
      let hi = ys.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if ((ys[m] ?? 0) < y) lo = m + 1;
        else hi = m;
      }
      const l = y <= 0 ? 0 : (ls[lo] ?? len);
      p.style.strokeDashoffset = `${len - l}`;
      if (tip.current) {
        const on = y > 0 && y < geo.h;
        tip.current.style.opacity = on ? "1" : "0";
        tip.current.style.transform = `translate3d(${xs[lo] ?? 0}px, ${ys[lo] ?? 0}px, 0)`;
      }
    };
    const onScroll = () => (raf ||= requestAnimationFrame(draw));
    const onResize = () => {
      hostTop = host.getBoundingClientRect().top + window.scrollY;
      onScroll();
    };
    draw();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [geo, reduce]);

  return (
    <div
      ref={box}
      className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
      aria-hidden="true"
    >
      {geo && (
        <svg
          width={geo.w}
          height={geo.h}
          viewBox={`0 0 ${geo.w} ${geo.h}`}
          className="absolute left-0 top-0"
        >
          <path
            ref={path}
            d={geo.d}
            fill="none"
            stroke="var(--color-candy)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      )}
      {!reduce && (
        <span
          ref={tip}
          className="absolute left-0 top-0 opacity-0 transition-opacity duration-300 will-change-transform"
        >
          <span className="absolute -left-[5px] -top-[5px] block h-[10px] w-[10px] rounded-full bg-candy" />
          <span className="absolute -left-[11px] -top-[11px] block h-[22px] w-[22px] rounded-full border border-candy/60 [animation:tip_1.8s_ease-in-out_infinite]" />
        </span>
      )}
    </div>
  );
}
