/**
 * The Spokehouse mark: a wheel under a roofline — a house for spokes. Drawn
 * in currentColor so it takes whatever colour it sits in.
 */
export function Mark({ className = "", spokes = 12 }: { className?: string; spokes?: number }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className} fill="none">
      <path
        d="M5 27 32 5l27 22"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="40" r="18" stroke="currentColor" strokeWidth="4.5" />
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        {Array.from({ length: spokes }, (_, i) => {
          const a = (i / spokes) * Math.PI * 2;
          // tangential lacing: each spoke leaves the hub flange offset from centre
          const off = (i % 2 ? 1 : -1) * 0.55;
          const hx = 32 + Math.cos(a + off) * 3.2;
          const hy = 40 + Math.sin(a + off) * 3.2;
          const rx = 32 + Math.cos(a) * 16;
          const ry = 40 + Math.sin(a) * 16;
          return <line key={i} x1={hx.toFixed(2)} y1={hy.toFixed(2)} x2={rx.toFixed(2)} y2={ry.toFixed(2)} />;
        })}
      </g>
      <circle cx="32" cy="40" r="3.6" fill="currentColor" />
    </svg>
  );
}

/** The mark, then SPOKEHOUSE with CYCLE WORKSHOP beneath. */
export function Wordmark({
  size = 34,
  tone = "dark",
  className = "",
}: {
  size?: number;
  tone?: "dark" | "light";
  className?: string;
}) {
  const ink = tone === "dark" ? "text-ink" : "text-ivory";
  const mark = tone === "dark" ? "text-rose" : "text-silk";
  return (
    <span
      className={`inline-flex items-center gap-[0.42em] whitespace-nowrap leading-none ${ink} ${className}`}
      style={{ fontSize: size * 0.56 }}
    >
      <Mark className={`h-[1.9em] w-auto shrink-0 ${mark}`} />
      <span className="flex flex-col items-start">
        <span className="font-display text-[1.62em] font-[850] uppercase leading-[0.8] tracking-[0.01em]">
          Spokehouse
        </span>
        <span className="mt-[0.32em] font-mono text-[0.46em] font-medium uppercase tracking-[0.14em] opacity-80">
          Cycle workshop
        </span>
      </span>
    </span>
  );
}
