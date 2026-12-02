/** A wave curling over on itself. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path
        d="M3 24c4-1 6-4 7-9 1.3-6.2 6-10 11.5-10C26.6 5 30 8.4 30 12.5c0 3.6-2.7 6.3-6 6.3-2.6 0-4.5-1.8-4.5-4.2 0-1.9 1.4-3.3 3.1-3.3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M2 28.5c3 0 3-1.6 6-1.6s3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** SWELLCRAFT, tall and condensed, SURF SCHOOL · LENNOX HEAD beneath, the wave beside. */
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
      <Mark className={`h-[1.65em] w-auto shrink-0 ${mark}`} />
      <span className="flex flex-col items-start">
        <span className="font-display text-[1.6em] font-[850] uppercase leading-[0.8] tracking-[0.01em]">
          Swellcraft
        </span>
        <span className="mt-[0.42em] text-[0.4em] font-bold uppercase tracking-[0.32em] opacity-75">
          Surf school · Lennox Head
        </span>
      </span>
    </span>
  );
}
