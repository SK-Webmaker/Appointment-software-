/** A crescent moon with a needle-fine star: the night the bird is named for. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path
        d="M20.5 3.2A13 13 0 1 0 28.8 22 10.4 10.4 0 0 1 20.5 3.2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M24 7.5v5M21.5 10h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** "Nightjar" in Instrument Serif italic, TATTOO · COLLINGWOOD beneath, the moon beside. */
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
  return (
    <span
      className={`inline-flex items-center gap-[0.36em] whitespace-nowrap leading-none ${ink} ${className}`}
      style={{ fontSize: size * 0.56 }}
    >
      <Mark className="h-[1.6em] w-auto shrink-0 text-rose" />
      <span className="flex flex-col items-start">
        <span className="font-display text-[1.55em] italic leading-[0.8] tracking-[-0.01em]">
          Nightjar
        </span>
        <span className="mt-[0.4em] text-[0.4em] font-semibold uppercase tracking-[0.38em] opacity-80">
          Tattoo · Collingwood
        </span>
      </span>
    </span>
  );
}
