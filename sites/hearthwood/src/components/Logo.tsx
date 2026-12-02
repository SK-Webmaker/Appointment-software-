/** A single flame over a split log. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path
        d="M16 3c1.8 4.2 6.5 6.6 6.5 12.2A6.5 6.5 0 0 1 16 21.7a6.5 6.5 0 0 1-6.5-6.5c0-3 1.7-4.6 3-6 .3 2 1.3 3.2 2.6 3.7C14.4 9.5 15 6.2 16 3Z"
        fill="currentColor"
      />
      <path d="M5 26.5 27 23M5 23l22 3.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** "Hearthwood" in Bodoni italic, WOOD-FIRED · FREMANTLE beneath, the flame beside. */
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
      className={`inline-flex items-center gap-[0.36em] whitespace-nowrap leading-none ${ink} ${className}`}
      style={{ fontSize: size * 0.56 }}
    >
      <Mark className={`h-[1.6em] w-auto shrink-0 ${mark}`} />
      <span className="flex flex-col items-start">
        <span className="font-display text-[1.45em] font-medium italic leading-[0.82] tracking-[-0.02em]">
          Hearthwood
        </span>
        <span className="mt-[0.42em] text-[0.4em] font-semibold uppercase tracking-[0.36em] opacity-80">
          Wood-fired · Fremantle
        </span>
      </span>
    </span>
  );
}
