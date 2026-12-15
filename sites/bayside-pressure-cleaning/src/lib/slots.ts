import { OPEN, SITE, TIMES } from "@/site.config";

/**
 * The diary, simulated. Which times are free is derived from the date (never
 * random), so the page behaves like the real thing without a server and
 * shows the same diary to everyone. Swap these for calls to the real booking
 * system to go live.
 */

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};
export const dayLabel = (
  iso: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
) => parseDay(iso).toLocaleDateString("en-AU", opts);

/** 13.5 → "1:30 pm" */
export function timeLabel(t: number) {
  const h = Math.floor(t);
  const m = Math.round((t - h) * 60);
  return `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ""} ${h < 12 ? "am" : "pm"}`;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The next `n` calendar days, marked closed where the business is. */
export function openDays(n = 10, now = new Date()) {
  const out: { iso: string; closed: boolean }[] = [];
  for (let i = 0; out.length < n && i < 28; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    out.push({ iso: isoDay(d), closed: !OPEN[d.getDay()] || freeTimes(isoDay(d), now).length === 0 });
  }
  return out;
}

/** Start times still free on a day (today's must be at least two hours out). */
export function freeTimes(day: string, now = new Date()) {
  const hours = OPEN[parseDay(day).getDay()];
  if (!hours) return [];
  const today = day === isoDay(now);
  const t = now.getHours() + now.getMinutes() / 60;
  return TIMES.filter(
    (x) =>
      x >= hours[0] &&
      x < hours[1] &&
      (!today || x >= t + 2) &&
      hash(`${SITE.refPrefix}|${day}|${x}`) % 100 >= 34,
  );
}

/** "Open now · until 7 pm" or when it next opens. */
export function openStatus(now = new Date()) {
  const h = OPEN[now.getDay()];
  const t = now.getHours() + now.getMinutes() / 60;
  if (h && t >= h[0] && t < h[1]) return { open: true, text: `Open now · until ${timeLabel(h[1])}` };
  for (let i = 1; i < 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const o = OPEN[d.getDay()];
    if (o)
      return {
        open: false,
        text: `Opens ${i === 1 ? "tomorrow" : d.toLocaleDateString("en-AU", { weekday: "long" })} ${timeLabel(o[0])}`,
      };
  }
  return { open: false, text: "" };
}

export function icsFor({
  ref,
  title,
  day,
  from,
  minutes,
  location,
  description,
}: {
  ref: string;
  title: string;
  day: string;
  from: number;
  minutes: number;
  location: string;
  description: string;
}) {
  const d = day.replace(/-/g, "");
  const at = (t: number) => `${d}T${pad(Math.floor(t))}${pad(Math.round((t % 1) * 60))}00`;
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const host = new URL(SITE.url).hostname;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${SITE.name}//Bookings//EN`,
    "BEGIN:VEVENT",
    `UID:${ref}@${host}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${at(from)}`,
    `DTEND:${at(from + minutes / 60)}`,
    `SUMMARY:${title}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function downloadFile(name: string, text: string, type = "text/calendar") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function makeRef(prefix: string, seed: string) {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let h = hash(seed + Date.now());
  let out = "";
  for (let i = 0; i < 5; i++) {
    out += abc[h % abc.length];
    h = Math.floor(h / abc.length) || hash(out + i);
  }
  return `${prefix}-${out}`;
}

export const validPhone = (s: string) => /^(\+?61|0)[2-478]\d{8}$/.test(s.replace(/[\s()-]/g, ""));
export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
