/**
 * ALL content for Nightjar Tattoo lives in this file. Change a line here and
 * the whole site follows — no component holds a fact of its own.
 *
 * Nightjar is a CONCEPT business: the name, artists, prices, hours and phone
 * number are made up to show what a studio website can do. The phone number
 * is from the range the ACMA sets aside for fiction, so it can never ring a
 * real person. Photos: Unsplash (public/images/CREDITS.md) — they show real
 * tattoo work by other people, used to illustrate the styles.
 */
import type { FlowStep } from "@/booking/types";

export const SITE = {
  name: "Nightjar Tattoo",
  shortName: "Nightjar",
  role: "Custom tattoo studio",
  area: "Collingwood",
  city: "Melbourne",
  region: "VIC",
  street: "Smith St",
  tagline: "Drawn for you. Built to last.",
  phone: "(03) 5550 0174",
  phoneHref: "tel:+61355500174",
  email: "hello@nightjar.example",
  est: "2016",
  url: "https://nightjar-tattoo.lovable.app",
  concept:
    "Nightjar Tattoo is a concept business, made to show what a studio website can do. No consult is booked and no deposit is taken.",
  refPrefix: "NJ",
  storeKey: "nightjar.request.v1",
} as const;

/** Studio hours (0 = Sunday). Consults are booked inside these. */
export const OPEN: Record<number, readonly [number, number] | null> = {
  0: null,
  1: null,
  2: [11, 19],
  3: [11, 19],
  4: [11, 21],
  5: [11, 19],
  6: [10, 18],
};

export const HOURS = [
  { days: "Tue – Fri", time: "11 am – 7 pm" },
  { days: "Thursday late", time: "until 9 pm" },
  { days: "Saturday", time: "10 am – 6 pm" },
  { days: "Sun – Mon", time: "Drawing days, closed" },
] as const;

/** Consult start times (24 h, decimals for half hours). */
export const TIMES = [11, 12, 13.5, 15, 16.5, 18, 19.5] as const;

/** The page's chapters, in order — nav, footer and booking bar read this. */
export const CHAPTERS = [
  { id: "studio", label: "Studio" },
  { id: "styles", label: "Styles" },
  { id: "artists", label: "Artists" },
  { id: "process", label: "Process" },
  { id: "aftercare", label: "Aftercare" },
  { id: "book", label: "Book" },
] as const;

/* ------------------------------------------------------------------ styles */
export const STYLES = [
  {
    id: "fineline",
    name: "Fine line",
    image: "fineline",
    alt: "A small single-needle tattoo on the side of a hand",
    note: "Single-needle linework, small scripts and delicate botanicals.",
    artist: "wren",
  },
  {
    id: "blackwork",
    name: "Blackwork",
    image: "blackwork",
    alt: "A forearm covered in bold black eyes and shading",
    note: "Bold black, dotwork shading and graphic pattern.",
    artist: "teo",
  },
  {
    id: "traditional",
    name: "Traditional",
    image: "traditional",
    alt: "A traditional tattoo of a skull in a hat with a 'fortune and glory' banner",
    note: "Heavy outlines, a tight palette, made to read from across a room.",
    artist: "ines",
  },
  {
    id: "japanese",
    name: "Japanese",
    image: "japanese",
    alt: "A colour dragon tattoo wrapping a forearm",
    note: "Dragons, koi and waves, planned to flow with the body.",
    artist: "ines",
  },
  {
    id: "lettering",
    name: "Lettering",
    image: "lettering",
    alt: "Flowing script lettering along a forearm",
    note: "Scripts and numbers, hand-drawn rather than typed out.",
    artist: "wren",
  },
  {
    id: "floral",
    name: "Floral",
    image: "floral",
    alt: "A soft black and grey floral sleeve on an arm",
    note: "Peonies, natives and vines in soft black and grey.",
    artist: "teo",
  },
] as const;
export type StyleId = (typeof STYLES)[number]["id"];

/* ----------------------------------------------------------------- artists */
export const ARTISTS = [
  {
    id: "wren",
    name: "Wren Halloway",
    specialty: "Fine line & lettering",
    image: "hands",
    alt: "Gloved hands guiding a tattoo machine along a forearm",
    since: "2016",
    books: "Booking for February",
    line: "Small, quiet pieces that age well. If it can be done with one needle, Wren will find the way.",
  },
  {
    id: "teo",
    name: "Teo Marchetti",
    specialty: "Blackwork & floral",
    image: "armwork",
    alt: "A dark close-up of a blackwork design being tattooed onto an arm",
    since: "2018",
    books: "Booking for March",
    line: "Big black shapes and soft grey petals. Teo draws every piece freehand onto the skin first.",
  },
  {
    id: "ines",
    name: "Ines Okafor",
    specialty: "Traditional & Japanese",
    image: "needle",
    alt: "A tattoo needle working colour into a forearm, lit low",
    since: "2019",
    books: "Two openings in January",
    line: "Bold lines, saturated colour, and a love of the old flash sheets. Sleeves are her favourite.",
  },
] as const;
export const artistOf = (id: string) => ARTISTS.find((a) => a.id === id);

/* ------------------------------------------------------------------ prices */
export const PRICES = [
  { label: "Shop minimum", value: "$180", note: "Small pieces up to about an hour." },
  { label: "Hourly", value: "$220", note: "Larger work, charged by the hour." },
  { label: "Day session", value: "$1,300", note: "Up to six hours, for sleeves and backs." },
  { label: "Deposit", value: "$100", note: "Holds your date; comes off the final price." },
] as const;

/* ---------------------------------------------------------------- process */
export const PROCESS = [
  {
    title: "Consult",
    text: "Fifteen minutes in the studio or on video. Bring photos and ideas; we talk size, placement and what will age well.",
    meta: "Free",
  },
  {
    title: "Drawing",
    text: "Your artist draws it from scratch. You see it on the day, on paper and as a stencil on your skin, and we tweak it until it's right.",
    meta: "$100 deposit",
  },
  {
    title: "Session",
    text: "One artist, one chair, one client at a time. Breaks whenever you want them, and music you get a say in.",
    meta: "From $180",
  },
  {
    title: "Healing",
    text: "You leave with a care sheet and a second skin. Touch-ups in the first three months are free.",
    meta: "Free touch-ups",
  },
] as const;

/* -------------------------------------------------------------- aftercare */
export const HEAL = [
  {
    day: 0,
    title: "Day 1–3 · Fresh",
    text: "Leave the second skin on for three to five days. A little weeping under it is normal. Sleep in clean sheets.",
  },
  {
    day: 4,
    title: "Day 4–7 · Tight",
    text: "Peel the film off in a warm shower. Wash gently with unscented soap, pat dry, and use a thin layer of balm twice a day.",
  },
  {
    day: 8,
    title: "Day 8–14 · Flaking",
    text: "It will flake and itch. Don't pick or scratch — tap it instead. No swimming, no sunbaking.",
  },
  {
    day: 15,
    title: "Day 15–30 · Settling",
    text: "The shine goes and the colour settles. Sunscreen from now on, for life. Anything look patchy? Your touch-up is free.",
  },
] as const;

/* -------------------------------------------------------------------- FAQ */
export const FAQ = [
  {
    q: "Do you take walk-ins?",
    a: "Not usually — every piece is drawn for the person wearing it. Thursday nights we sometimes tattoo from our own flash sheets; we post those on the day.",
  },
  {
    q: "How old do I need to be?",
    a: "Eighteen, with photo ID on the day. There are no exceptions, even with a parent there.",
  },
  {
    q: "Can you cover up an old tattoo?",
    a: "Often, yes. Book a consult and bring a clear photo; we'll be honest about what will and won't work.",
  },
  {
    q: "What happens to my deposit if I need to move my date?",
    a: "Give us 72 hours' notice and it moves with you. Inside that, the deposit covers the drawing time already spent.",
  },
] as const;

/* ------------------------------------------------------------ booking flow */
export const BOOKING = {
  eyebrow: "Nightjar · Consult request",
  title: ["Your", "tattoo"],
  done: ["Request", "sent."],
  barIdle: { title: "Custom tattoo · Collingwood", line: "Book a free consult" },
  barStarted: "Your tattoo",
  cta: "Book a consult",
  confirm: "Send request",
  calendarTitle: "Tattoo consult at Nightjar",
  calendarNote: "A free 15-minute consult. Bring photos of your idea and where it's going.",
  location: "Nightjar Tattoo, Smith St, Collingwood VIC",
  durationMin: 15,
  doneNote:
    "We'll text you within a day to confirm your consult. The $100 deposit is only taken once your artist has drawn it.",
} as const;

const SIZE = [
  { id: "small", label: "Small", note: "Fits in your palm", meta: "1–2 hrs · from $180" },
  { id: "medium", label: "Medium", note: "About a hand-span", meta: "2–4 hrs · from $440" },
  { id: "large", label: "Large", note: "Half sleeve, thigh or back", meta: "Day sessions · $1,300" },
  { id: "unsure", label: "Not sure yet", note: "We'll work it out together" },
] as const;

const SPOT = [
  { id: "arm", label: "Arm" },
  { id: "leg", label: "Leg" },
  { id: "torso", label: "Chest or ribs" },
  { id: "back", label: "Back" },
  { id: "hand", label: "Hand or fingers" },
  { id: "other", label: "Somewhere else" },
] as const;

export const FLOW: readonly FlowStep[] = [
  {
    kind: "choose",
    id: "style",
    label: "Style",
    title: "What are you after?",
    groups: [
      {
        key: "style",
        label: "Style",
        columns: 2,
        options: [
          ...STYLES.map((s) => ({ id: s.id, label: s.name, note: s.note })),
          { id: "unsure", label: "Not sure", note: "Help me choose" },
        ],
      },
    ],
  },
  {
    kind: "choose",
    id: "size",
    label: "Size",
    title: "How big, and where?",
    groups: [
      { key: "size", label: "Size", columns: 2, options: SIZE },
      { key: "spot", label: "Placement", columns: 3, options: SPOT },
    ],
  },
  {
    kind: "choose",
    id: "artist",
    label: "Artist",
    title: "Who would you like?",
    groups: [
      {
        key: "artist",
        label: "Artist",
        columns: 1,
        options: [
          ...ARTISTS.map((a) => ({ id: a.id, label: a.name, note: a.specialty, meta: a.books })),
          { id: "any", label: "Whoever suits it best", note: "We'll match you to the right artist" },
        ],
      },
    ],
  },
  {
    kind: "when",
    id: "when",
    label: "Consult",
    title: "Pick a time for your consult",
    intro: "Fifteen minutes, free, in the studio or on video.",
  },
  {
    kind: "details",
    id: "details",
    label: "Details",
    title: "Your details",
    notes: { label: "Tell us the idea", placeholder: "What it is, what it means, any references…" },
  },
];

/** The header sits over dark chapters, so it's dark glass. */
export const NAV_TONE: "dark" | "light" = "dark";
