/**
 * Bayside's own mark — the row of houses with Lucas and the wand — cut out
 * of their logo and used as a mask, so it takes whatever colour it sits in.
 */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block aspect-[600/295] bg-current ${className}`}
      style={{
        WebkitMaskImage: "url(/mark.png)",
        maskImage: "url(/mark.png)",
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

/** The mark, then BAYSIDE with PRESSURE CLEANING beneath — as on their logo. */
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
      className={`inline-flex items-center gap-[0.5em] whitespace-nowrap leading-none ${ink} ${className}`}
      style={{ fontSize: size * 0.56 }}
    >
      <Mark className={`h-[1.7em] w-auto shrink-0 ${mark}`} />
      <span className="flex flex-col items-start">
        <span className="wide font-display text-[1.36em] font-[850] uppercase leading-[0.82]">
          Bayside
        </span>
        <span className="mt-[0.34em] text-[0.5em] font-bold uppercase tracking-[0.26em] opacity-80">
          Pressure cleaning
        </span>
      </span>
    </span>
  );
}
