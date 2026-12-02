/** A lever balanced on its pivot: the fulcrum. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path d="M3 13.5 29 9.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 12.2 22.5 27h-13Z" fill="currentColor" />
      <circle cx="6.5" cy="9" r="2.6" fill="currentColor" />
    </svg>
  );
}

/** FULCRUM, wide and heavy, PHYSIO · NEW FARM beneath, the lever beside. */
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
  const mark = tone === "dark" ? "text-ink" : "text-silk";
  return (
    <span
      className={`inline-flex items-center gap-[0.4em] whitespace-nowrap leading-none ${ink} ${className}`}
      style={{ fontSize: size * 0.56 }}
    >
      <Mark className={`h-[1.55em] w-auto shrink-0 ${mark}`} />
      <span className="flex flex-col items-start">
        <span className="text-[1.3em] font-[800] uppercase leading-[0.85] tracking-[-0.02em] [font-stretch:125%]">
          Fulcrum
        </span>
        <span className="mt-[0.42em] text-[0.4em] font-semibold uppercase tracking-[0.34em] opacity-75">
          Physio · New Farm
        </span>
      </span>
    </span>
  );
}
