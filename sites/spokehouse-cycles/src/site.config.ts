/**
 * ALL content for Spokehouse Cycle Workshop lives in this file. Change a
 * line here and the whole site follows — no component holds a fact of its own.
 *
 * Spokehouse is a CONCEPT business, made to show what a trade website can
 * do: the workshop, prices and phone number are fiction ((03) 5550 is the
 * ACMA range kept for drama; the email uses .example). Photos are free
 * Unsplash photos (public/images/CREDITS.md).
 */
import type { FlowStep } from "@/booking/types";

export const SITE = {
  name: "Spokehouse Cycle Workshop",
  shortName: "Spokehouse",
  role: "Bike servicing & repairs",
  area: "Brunswick",
  street: "Sydney Road, Brunswick",
  city: "Melbourne",
  region: "VIC",
  postcode: "3056",
  tagline: "Bikes, put right.",
  phone: "(03) 5550 0174",
  phoneHref: "tel:+61355500174",
  email: "workshop@spokehouse.example",
  url: "https://spokehouse-cycles.lovable.app",
  refPrefix: "SH",
  storeKey: "spokehouse.booking.v1",
  concept:
    "Spokehouse is a concept business, made to show what a workshop website can do. No bikes are booked in and nothing is sent.",
} as const;

/** Open Tuesday to Saturday. Drop-offs are first thing in the morning. */
export const OPEN: Record<number, readonly [number, number] | null> = {
  0: null,
  1: null,
  2: [8, 18],
  3: [8, 18],
  4: [8, 18],
  5: [8, 18],
  6: [8, 14],
};
/** drop-off times */
export const TIMES = [8, 8.5, 9] as const;

export const HOURS = [
  { days: "Tue – Fri", time: "8 am – 6 pm" },
  { days: "Saturday", time: "8 am – 2 pm" },
  { days: "Sun & Mon", time: "Closed — out riding" },
] as const;

export const CHAPTERS = [
  { id: "menu", label: "Prices", nav: true },
  { id: "check", label: "Is it due?", nav: true },
  { id: "how", label: "How it works", nav: true },
  { id: "work", label: "On the stand", nav: false },
  { id: "shop", label: "The workshop", nav: true },
  { id: "book", label: "Book in", nav: false },
] as const;

/* ------------------------------------------------------------ the menu */
export const SERVICES = [
  {
    id: "safety",
    name: "Safety check",
    price: 49,
    time: "While you wait",
    spec: "30 min",
    text: "For a bike that mostly works and a ride coming up.",
    includes: [
      "Brakes adjusted",
      "Gears indexed",
      "Bolts torqued to spec",
      "Tyres to pressure",
      "Chain measured for wear",
    ],
  },
  {
    id: "tune",
    name: "Tune-up",
    price: 129,
    time: "In by 9, out by 5",
    spec: "Same day",
    popular: true,
    text: "The once-a-year service most bikes need.",
    includes: [
      "Everything in the safety check",
      "Drivetrain degreased & lubed",
      "Wheels trued in the frame",
      "Cables lubed & adjusted",
      "Headset & bottom bracket checked",
    ],
  },
  {
    id: "full",
    name: "Full service",
    price: 229,
    time: "Ready in 1–2 days",
    spec: "1–2 days",
    text: "For bikes ridden hard, every day, in all weather.",
    includes: [
      "Everything in the tune-up",
      "Drivetrain off & deep cleaned",
      "Wheels trued on the stand",
      "Hubs checked & adjusted",
      "New inner gear & brake cables",
    ],
  },
  {
    id: "overhaul",
    name: "Overhaul",
    price: 399,
    time: "Ready in 3–4 days",
    spec: "3–4 days",
    text: "Stripped to the bare frame and built back up.",
    includes: [
      "Everything in the full service",
      "Every bearing cleaned & regreased",
      "Frame cleaned & polished",
      "Rebuilt & torqued to spec",
      "Test-ridden before you get it",
    ],
  },
] as const;
export type ServiceId = (typeof SERVICES)[number]["id"];

export const EXTRAS = [
  { id: "puncture", name: "Puncture fix", price: "$20", note: "tube extra" },
  { id: "true", name: "Wheel true", price: "$30" },
  { id: "chain", name: "Chain & cassette fit", price: "$35" },
  { id: "tubeless", name: "Tubeless set-up", price: "$45", note: "per wheel" },
  { id: "bleed", name: "Hydraulic brake bleed", price: "$55", note: "per brake" },
  { id: "ebike", name: "E-bike service", price: "$189" },
  { id: "fit", name: "Bike fit", price: "$160", note: "90 min" },
  { id: "build", name: "Wheel build", price: "from $180" },
] as const;

/* ---------------------------------------------------------- is it due? */
export const CHECKS = [
  {
    id: "skip",
    q: "The chain skips or slips when you push hard",
    why: "A stretched chain has worn the teeth it runs on. Caught early, it's just a chain.",
    weight: 2,
  },
  {
    id: "brakes",
    q: "Brakes squeal, or the lever comes close to the bar",
    why: "Worn pads or cables that have stretched. It's the cheapest safety fix there is.",
    weight: 2,
  },
  {
    id: "gears",
    q: "Gears clatter or won't settle in a gear",
    why: "Usually cable stretch or a bent hanger — a ten-minute adjustment.",
    weight: 1,
  },
  {
    id: "creak",
    q: "A creak or click on every pedal stroke",
    why: "Often the bottom bracket or a dry bolt. It needs to come apart to find it.",
    weight: 2,
  },
  {
    id: "wobble",
    q: "A wheel wobbles past the brake or frame",
    why: "Spokes have lost tension. A true now saves a rim later.",
    weight: 1,
  },
  {
    id: "year",
    q: "It's been a year, or about 3,000 km, since its last service",
    why: "Grit wears everything slowly. A yearly service is cheaper than new parts.",
    weight: 2,
  },
  {
    id: "shed",
    q: "It's been sitting in the shed for a long time",
    why: "Grease dries out and tyres perish. Bikes need a proper wake-up.",
    weight: 3,
  },
] as const;

/** Points → the service we'd suggest. */
export function suggestFor(points: number): ServiceId {
  if (points === 0) return "safety";
  if (points <= 3) return "tune";
  if (points <= 6) return "full";
  return "overhaul";
}

/* --------------------------------------------------------- how it works */
export const STEPS = [
  {
    n: "01",
    title: "Book a morning",
    text: "Pick a drop-off here — it takes a minute. Walk-ins are fine for punctures.",
    image: "commute",
    alt: "A rider in a long coat cycling through the city",
  },
  {
    n: "02",
    title: "In by 9",
    text: "Bring it to the workshop on Sydney Road between 8 and 9, and tell us what it's doing.",
    image: "stand",
    alt: "A mechanic working on a bike clamped in a workstand, a wall of tools behind",
  },
  {
    n: "03",
    title: "A text before extras",
    text: "If it needs a part over $20, we text you a photo and a price first. Nothing goes on without a yes.",
    image: "hub",
    alt: "Hands holding a tool against a disc brake rotor on a rear wheel",
  },
  {
    n: "04",
    title: "Out by 5",
    text: "Tune-ups are ready the same day — clean, test-ridden, with the worn parts in a bag.",
    image: "river",
    alt: "A cyclist riding along a river path in the evening",
  },
] as const;

/* --------------------------------------------------------- on the stand */
export const WORK = [
  { image: "true", job: "Rear wheel, retrued", note: "0.2 mm lateral", alt: "A mechanic in an orange hoodie truing a wheel in a truing stand" },
  { image: "build", job: "Frame build-up", note: "Day 2 of 3", alt: "A mechanic bent over an orange road frame, fitting parts" },
  { image: "lamp", job: "Commuter, full service", note: "Chain: 0.75% worn", alt: "A mechanic with a work light inspecting a mountain bike's rear end" },
  { image: "wrench", job: "Steel tourer, headset", note: "Bearings regreased", alt: "A mechanic with a spanner working on a silver steel road bike" },
  { image: "bb", job: "Trail bike, bottom bracket", note: "The creak, found", alt: "Hands pressing a bottom bracket into a carbon mountain bike frame" },
  { image: "derailleur", job: "12-speed rear mech", note: "Indexed, all 12", alt: "Close-up of a rear derailleur and chain on a dark background" },
  { image: "stem", job: "Stem & bar swap", note: "5 Nm, every bolt", alt: "A mechanic in gloves fitting a stem to a bike's steerer" },
] as const;

/* -------------------------------------------------------- the workshop */
export const SHOP =
  "No showroom floor and no upsell. Just a long bench, a wall of tools and two mechanics who would rather fix your bike than sell you a new one.";

export const STATS = [
  { value: 4, prefix: "", suffix: "", label: "Workstands on the bench" },
  { value: 20, prefix: "$", suffix: "", label: "The most we'll spend without asking you" },
  { value: 30, prefix: "", suffix: " days", label: "Of free tweaks after any service" },
] as const;

export const RULES = [
  "Fixed prices, on the board",
  "Nothing over $20 without your yes",
  "Old parts back in a bag",
  "Every bike test-ridden",
  "30 days of free tweaks",
  "Any bike: road, gravel, MTB, commuter, cargo, e-bike, kids'",
] as const;

export const FAQ = [
  {
    q: "Do I need to book?",
    a: "Booking holds a morning spot, so a tune-up is done the same day. Walk-ins are welcome for punctures and quick fixes.",
  },
  {
    q: "What if it needs parts?",
    a: "We text a photo and a price before fitting anything over $20. If you'd rather bring your own parts, that's fine too.",
  },
  {
    q: "Do you work on e-bikes?",
    a: "Yes — the bike side of any e-bike (brakes, gears, wheels, bearings), with the motor and battery checked on our diagnostic tool.",
  },
  {
    q: "Can I wait while you work?",
    a: "For a safety check, yes — there's coffee on the bench. Everything else is drop-off.",
  },
] as const;

/* ------------------------------------------------------------- booking */
export const BOOKING = {
  eyebrow: "Spokehouse · Book a service",
  title: ["Book your", "bike in"],
  done: ["You're", "booked in."],
  barIdle: { title: "Next drop-off", line: "Pick a service and a morning" },
  barStarted: "Your booking",
  cta: "Book a service",
  short: "Book in",
  confirm: "Book it in",
} as const;

export const BIKES = [
  { id: "road", label: "Road" },
  { id: "gravel", label: "Gravel or MTB" },
  { id: "commuter", label: "Commuter or hybrid" },
  { id: "ebike", label: "E-bike" },
  { id: "cargo", label: "Cargo" },
  { id: "kids", label: "Kids' bike" },
] as const;

export const FLOW: readonly FlowStep[] = [
  {
    kind: "choose",
    id: "service",
    label: "Service",
    title: "What does it need?",
    intro: "Not sure? Pick the tune-up — we'll tell you at drop-off if it needs more.",
    groups: [
      {
        key: "service",
        label: "Service",
        columns: 1,
        options: [
          ...SERVICES.map((s) => ({ id: s.id, label: s.name, note: s.time, meta: `$${s.price}` })),
          { id: "fix", label: "A specific fix", note: "Puncture, brakes, a noise — tell us in notes", meta: "from $20" },
        ],
      },
    ],
  },
  {
    kind: "choose",
    id: "bike",
    label: "Bike",
    title: "What are we working on?",
    groups: [{ key: "bike", label: "Bike", columns: 2, options: BIKES }],
  },
  {
    kind: "when",
    id: "when",
    label: "Drop-off",
    title: "When can you drop it in?",
    intro: "Drop-offs are 8 – 9 am. Tune-ups are ready by 5 (2 pm on Saturdays).",
  },
  {
    kind: "details",
    id: "details",
    label: "You",
    title: "Who's it for?",
    email: false,
    notes: {
      label: "What's it doing?",
      placeholder: "A creak at the front, brakes feel soft, the chain skips in top gear…",
    },
  },
];

export const NAV_TONE: "dark" | "light" = "dark";
