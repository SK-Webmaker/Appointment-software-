import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { useRef, type ElementType } from "react";
import { useReducedMotionSafe } from "@/lib/motion";

/**
 * A statement that lights up word by word as you read down the page: each
 * word starts dim and comes up to full strength in turn, driven by the
 * scroll. Screen readers get the sentence once. Reduced motion: fully lit.
 */
export function Lit({
  text,
  as = "p",
  className = "",
  dim = 0.16,
}: {
  text: string;
  as?: ElementType;
  className?: string;
  dim?: number;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const words = text.split(" ");
  const Tag = as;
  return (
    <Tag ref={ref} className={className}>
      <span className="sr-only">{text}</span>
      {words.map((w, i) => (
        <Word
          key={i}
          p={scrollYProgress}
          range={[i / words.length, (i + 1) / words.length]}
          dim={dim}
          still={reduce}
        >
          {w}
        </Word>
      ))}
    </Tag>
  );
}

function Word({
  p,
  range,
  dim,
  still,
  children,
}: {
  p: MotionValue<number>;
  range: [number, number];
  dim: number;
  still: boolean;
  children: string;
}) {
  const o = useTransform(p, range, [dim, 1]);
  return (
    <motion.span aria-hidden="true" className="inline-block" style={still ? {} : { opacity: o }}>
      {children}
      {" "}
    </motion.span>
  );
}
