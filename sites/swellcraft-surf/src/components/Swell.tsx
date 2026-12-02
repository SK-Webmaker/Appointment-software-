import { useEffect, useRef } from "react";
import { useReducedMotionSafe } from "@/lib/motion";

const N = 48;
const H = 34;

/**
 * The swell line: a wave along the bottom edge of the screen for the whole
 * page, with a little board riding it. Scroll and the swell rolls in;
 * scroll faster and it builds, then lies down again when you stop. One small
 * SVG redrawn per frame while it's moving, nothing else.
 */
export function Swell() {
  const path = useRef<SVGPathElement>(null);
  const fill = useRef<SVGPathElement>(null);
  const board = useRef<SVGGElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const reduce = useReducedMotionSafe();

  useEffect(() => {
    if (reduce) return undefined;
    let W = window.innerWidth;
    let phase = 0;
    let amp = 4;
    let lastY = window.scrollY;
    let vel = 0;
    let raf = 0;
    let idle = 0;
    const y = (x: number) =>
      H - 12 - Math.sin(x / W * Math.PI * 4 + phase) * amp - Math.sin(x / W * Math.PI * 9 - phase * 1.7) * amp * 0.3;
    const draw = () => {
      raf = 0;
      const sy = window.scrollY;
      const d = sy - lastY;
      lastY = sy;
      vel += (Math.abs(d) - vel) * 0.12;
      phase += d * 0.006 + 0.004;
      const target = Math.min(14, 3 + vel * 0.35);
      amp += (target - amp) * 0.08;
      let p = "";
      for (let i = 0; i <= N; i++) {
        const x = (i / N) * W;
        p += `${i ? "L" : "M"}${x.toFixed(1)} ${y(x).toFixed(1)}`;
      }
      path.current?.setAttribute("d", p);
      fill.current?.setAttribute("d", `${p}L${W} ${H}L0 ${H}Z`);
      // the board rides a third of the way across, tilted to the slope
      const bx = W * 0.3;
      const by = y(bx);
      const slope = (y(bx + 6) - y(bx - 6)) / 12;
      board.current?.setAttribute(
        "transform",
        `translate(${bx} ${by - 3}) rotate(${(Math.atan(slope) * 180) / Math.PI})`,
      );
      idle = Math.abs(d) < 0.5 && Math.abs(target - amp) < 0.1 ? idle + 1 : 0;
      if (idle < 30) raf = requestAnimationFrame(draw);
    };
    const kick = () => {
      idle = 0;
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const resize = () => {
      W = window.innerWidth;
      svg.current?.setAttribute("viewBox", `0 0 ${W} ${H}`);
      kick();
    };
    resize();
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", resize);
    };
  }, [reduce]);

  if (reduce) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[34px]" aria-hidden="true">
      <svg ref={svg} className="block h-full w-full" preserveAspectRatio="none">
        <path ref={fill} fill="var(--color-noir)" fillOpacity="0.18" />
        <path ref={path} fill="none" stroke="var(--color-candy)" strokeWidth="2.2" strokeLinejoin="round" />
        <g ref={board}>
          <path d="M-13 0c4-3.4 22-3.4 26 0-4 2.4-22 2.4-26 0Z" fill="var(--color-ivory)" stroke="var(--color-noir)" strokeWidth="1.2" />
          <path d="M-9 -0.2h16" stroke="var(--color-candy)" strokeWidth="1" />
        </g>
      </svg>
    </div>
  );
}
