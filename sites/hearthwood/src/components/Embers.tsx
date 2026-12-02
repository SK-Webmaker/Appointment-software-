import { useMemo, type CSSProperties } from "react";
import { useIntroDone } from "./fx/intro";
import { useReducedMotionSafe } from "@/lib/motion";

/**
 * Sparks rising off the fire, all the way down the page: a few dozen glowing
 * specks drift up from the bottom of the screen and burn out. Pure CSS
 * transforms on a fixed layer; nothing to do with the scroll, so it never
 * competes with it. Off under reduced motion.
 */
export function Embers({ count = 18 }: { count?: number }) {
  const intro = useIntroDone();
  const reduce = useReducedMotionSafe();
  const sparks = useMemo(() => {
    let s = 11;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: count }, () => ({
      left: rnd() * 100,
      size: 2 + rnd() * 3.5,
      dur: 7 + rnd() * 8,
      delay: -rnd() * 15,
      sway: 1.8 + rnd() * 2.4,
      dx: (rnd() - 0.5) * 18,
      hot: rnd() > 0.6,
    }));
  }, [count]);
  if (!intro || reduce) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[4] overflow-hidden" aria-hidden="true">
      {sparks.map((p, i) => (
        <span
          key={i}
          className="absolute bottom-[-10px] block will-change-transform"
          style={
            {
              left: `${p.left}%`,
              animation: `rise ${p.dur}s linear ${p.delay}s infinite`,
              "--dx": `${p.dx}vw`,
            } as CSSProperties
          }
        >
          <span
            className="block rounded-full"
            style={{
              width: p.size,
              height: p.size,
              background: p.hot ? "#ffd08a" : "var(--color-silk)",
              boxShadow: `0 0 ${p.size * 3}px ${p.size}px rgb(255 122 54 / 0.45)`,
              animation: `drift ${p.sway}s ease-in-out infinite alternate`,
            }}
          />
        </span>
      ))}
    </div>
  );
}
