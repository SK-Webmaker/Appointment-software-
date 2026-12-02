import { animate, useInView } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useReducedMotionSafe } from "@/lib/motion";

/** A number that counts up from zero the first time it comes into view. */
export function Counter({
  to,
  duration = 1.6,
  format = (n: number) => String(Math.round(n)),
  className = "",
}: {
  to: number;
  duration?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotionSafe();
  const [v, setV] = useState(to);
  useEffect(() => {
    if (!inView || reduce) {
      setV(to);
      return undefined;
    }
    const c = animate(0, to, { duration, ease: [0.22, 1, 0.36, 1], onUpdate: setV });
    return () => c.stop();
  }, [inView, reduce, to, duration]);
  return (
    // the final value, invisible, holds the width so nothing around it moves
    <span ref={ref} className={`inline-grid tabular-nums ${className}`}>
      <span className="invisible col-start-1 row-start-1" aria-hidden="true">
        {format(to)}
      </span>
      <span className="col-start-1 row-start-1 text-left">{format(v)}</span>
    </span>
  );
}
