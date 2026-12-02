import type { ReactNode } from "react";
import { Reveal } from "./Reveal";
import { SplitText } from "./fx/SplitText";

/** A chapter's heading block: a numbered label, the heading, and an optional line under it. */
export function SectionHead({
  id,
  label,
  title,
  accent = [],
  intro,
  light = false,
  className = "",
  children,
}: {
  id: string;
  label: string;
  title: string;
  /** words of the title to set in italic vermilion */
  accent?: string[];
  intro?: ReactNode;
  light?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between ${className}`}>
      <div>
        <Reveal>
          <p className={`eyebrow ${light ? "text-silk" : ""}`}>{label}</p>
        </Reveal>
        <SplitText
          as="h2"
          id={id}
          text={title}
          accent={accent}
          accentClass={`italic ${light ? "text-silk" : "text-rose"}`}
          className={`mt-3 max-w-[16ch] text-[clamp(44px,8.4vw,104px)] leading-[0.92] ${light ? "text-ivory" : "text-ink"}`}
        />
        {intro && (
          <Reveal delay={0.1}>
            <p
              className={`mt-6 max-w-[52ch] text-[17px] leading-relaxed ${light ? "text-pearl" : "text-ash"}`}
            >
              {intro}
            </p>
          </Reveal>
        )}
      </div>
      {children}
    </div>
  );
}
