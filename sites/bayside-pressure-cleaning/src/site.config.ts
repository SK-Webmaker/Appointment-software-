/**
 * ALL content for Bayside Pressure Cleaning lives in this file. Change a line
 * here and the whole site follows — no component holds a fact of its own.
 *
 * Bayside Pressure Cleaning is a real business. Everything below comes from
 * their own website, flyer and Google reviews (baysidepressurecleaning.com.au):
 * nothing is invented. Photos are their own jobs (public/images/CREDITS.md).
 */
import type { FlowStep } from "@/booking/types";

export const SITE = {
  name: "Bayside Pressure Cleaning",
  shortName: "Bayside",
  owner: "Lucas",
  role: "Pressure cleaning & soft washing",
  area: "Mentone",
  city: "Melbourne",
  region: "VIC",
  tagline: "Restore your property today.",
  phone: "0488 448 111",
  phoneHref: "tel:+61488448111",
  smsHref: "sms:+61488448111",
  email: "baysidepressurecleaning@hotmail.com",
  hours: "7 am – 6 pm",
  days: "Weekdays & weekends",
  url: "https://bayside-pressure-cleaning-mentone.lovable.app",
  maps: "https://maps.google.com/maps?cid=13401399234086104949",
  facebook: "https://www.facebook.com/730933806767460",
  instagram: "https://www.instagram.com/baysidepressurecleaning_/",
  rating: "5.0",
  reviewCount: 23,
  years: 10,
  refPrefix: "BP",
  storeKey: "bayside.quote.v1",
} as const;

/** Bookings 7 am – 6 pm, any day of the week. */
export const OPEN: Record<number, readonly [number, number] | null> = {
  0: [7, 18],
  1: [7, 18],
  2: [7, 18],
  3: [7, 18],
  4: [7, 18],
  5: [7, 18],
  6: [7, 18],
};
export const TIMES = [7, 9, 11, 13, 15] as const;

export const HOURS = [
  { days: "Hours", time: "7 am – 6 pm" },
  { days: "Bookings", time: "Flexible, weekdays & weekends" },
] as const;

export const CHAPTERS = [
  { id: "results", label: "Results", nav: true },
  { id: "services", label: "Services", nav: true },
  { id: "work", label: "Recent work", nav: false },
  { id: "about", label: "About", nav: false },
  { id: "know", label: "Good to know", nav: true },
  { id: "reviews", label: "Reviews", nav: true },
  { id: "quote", label: "Free quote", nav: false },
] as const;

/* --------------------------------------------------------------- services */
export const SERVICES = [
  {
    id: "driveways",
    name: "Driveways & concrete",
    tags: ["Concrete", "Exposed aggregate", "Paths", "Oil stains"],
    text: "Concrete, exposed aggregate and pathways. We lift the dirt, grime, oil stains, mould, moss, algae and lichen that build up over time.",
    image: "path",
    alt: "A clean concrete path running between a lawn and a garden bed",
  },
  {
    id: "pavers",
    name: "Pavers, tiles & timber",
    tags: ["Pavers", "Tiles", "Timber", "Re-sanding", "Sealing"],
    text: "Restoration for pavers, tiles and timber, with paver re-sanding and concrete and paver sealing to finish the job.",
    image: "sandstone",
    alt: "Clean sandstone pavers beside a pool and a glass fence",
  },
  {
    id: "pergola",
    name: "Pergolas & gutters",
    tags: ["Pergola roofs", "Frames", "Gutters"],
    text: "Pergola roofs, frames and gutters, cleared and washed down.",
    image: "pergola",
    alt: "A cream pergola roof over a back garden, freshly washed",
  },
  {
    id: "house",
    name: "House soft washing & windows",
    tags: ["Walls", "Cladding", "Render", "Eaves", "Garage doors", "Windows"],
    text: "Walls, cladding, render, eaves, garage doors and façades, washed at low pressure so nothing is damaged. Plus streak-free windows.",
    image: "weatherboard",
    alt: "Cream weatherboards along the side of a house, washed clean",
  },
  {
    id: "garden",
    name: "Hedges, lawns & general cleaning",
    tags: ["Hedge trimming", "Lawn mowing", "General clean-ups"],
    text: "Hedge trimming, lawn mowing and general property cleaning, so the whole property is tidy, not just the hard surfaces.",
    image: "lawn",
    alt: "A clean concrete path beside a freshly mown lawn",
  },
  {
    id: "presale",
    name: "Pre-sale & rental cleans",
    tags: ["Before photos", "Before inspections", "End of lease"],
    text: "One of the most cost-effective ways to lift a property's presentation before a sale or a new lease — agents often recommend it.",
    image: "house",
    alt: "A renovated weatherboard home with a clean front path at dusk",
  },
  {
    id: "commercial",
    name: "Commercial & body corporate",
    tags: ["Shared driveways", "Common areas", "Paths"],
    text: "Shared driveways, paths and common areas, done respectfully around tenants and residents.",
    image: "sidepath",
    alt: "A long side path between white walls, freshly cleaned",
  },
] as const;
export type ServiceId = (typeof SERVICES)[number]["id"];

/* ---------------------------------------------------------------- results */
export const PAIRS = [
  {
    id: "pool",
    title: "Pool surrounds",
    before: "pool-before",
    after: "pool-after",
    alt: "Pavers along a pool",
    w: 1252,
    h: 2524,
  },
  {
    id: "wall",
    title: "Rendered wall",
    before: "wall-before",
    after: "wall-after",
    alt: "A two-storey rendered wall behind palms",
    w: 4284,
    h: 5712,
  },
] as const;

export const STATS = [
  { value: 5, decimals: 1, suffix: "", label: `Google rating, from ${SITE.reviewCount} reviews`, star: true },
  { value: SITE.years, decimals: 0, suffix: "+", label: "Years on residential, commercial & industrial jobs" },
  { value: 100, decimals: 0, suffix: "%", label: "Satisfaction guarantee" },
] as const;

/* ------------------------------------------------------------ recent work */
export const WORK = [
  { image: "gable", title: "Driveway & garage door", alt: "A cream paved driveway in front of a white gabled garage" },
  { image: "pergola", title: "Pergola", place: "Mentone", alt: "A cream pergola roof over a back garden" },
  { image: "verandah", title: "Verandah tiles", alt: "Wet charcoal tiles under a verandah, just washed" },
  { image: "sandstone", title: "Pool surrounds", alt: "Sandstone pavers along a pool behind a glass fence" },
  { image: "eaves", title: "Eaves & gutters", alt: "Clean white eaves and gutters above a brick wall" },
  { image: "path", title: "Concrete path", place: "Mentone", alt: "A clean concrete path between a lawn and garden" },
  { image: "weatherboard", title: "Weatherboards", alt: "Cream weatherboards along the side of a house" },
  { image: "gate", title: "Gate & side entry", alt: "A white timber gate over dark, freshly washed tiles" },
] as const;

/* ---------------------------------------------------------- good to know */
export const WHY_CLEAN = [
  { icon: "home", title: "Kerb appeal", text: "Clean surfaces make the whole property look cared for — and first impressions count." },
  { icon: "steps", title: "Safety", text: "Algae and mould make paths and driveways slippery. Removing them makes them safer underfoot." },
  { icon: "shield", title: "Protection", text: "Regular cleaning extends the life of your surfaces, with fewer repairs down the track." },
] as const;

export const METHODS = [
  {
    id: "high",
    name: "Pressure cleaning",
    level: 0.86,
    for: "Concrete, exposed aggregate, pavers, driveways and paths",
    text: "Hard surfaces can take higher pressure to lift ground-in dirt, stains and growth.",
  },
  {
    id: "soft",
    name: "Soft washing",
    level: 0.26,
    for: "Walls, render, cladding, eaves and painted surfaces",
    text: "House exteriors and painted surfaces get a lower-pressure soft wash, so nothing gets damaged.",
  },
] as const;

export const FAQ = [
  {
    q: "Is pressure cleaning safe for every surface?",
    a: "Yes, when the right method is used. Concrete and paving can handle higher pressure; house exteriors and painted surfaces get a lower-pressure soft wash.",
  },
  {
    q: "How often should it be done?",
    a: "Every 12 to 18 months for most properties. Shaded areas, or spots near trees and gardens, may need it more often.",
  },
  {
    q: "Does it remove mould and algae?",
    a: "Yes. Pressure cleaning removes mould, moss and algae, and treatments help slow them growing back.",
  },
  {
    q: "Can it increase my property's value?",
    a: "No one can promise that, but it lifts kerb appeal and how buyers see the property — which is why agents recommend it before a sale.",
  },
  {
    q: "Why hire a professional?",
    a: "Commercial-grade equipment and the right method for each surface get a better result, with less risk of damage.",
  },
  {
    q: "What does a quote cost?",
    a: "Nothing. Quotes are free and there's no obligation.",
  },
] as const;

/* ------------------------------------------------------------------ about */
export const ABOUT =
  "Bayside Pressure Cleaning is run by Lucas, a long-time Bayside local with over 10 years of experience across residential, commercial and industrial properties. No shortcuts, and no rushed work.";

export const GUARANTEE = "If you are not happy with the result, you do not pay. It is that straightforward.";

export const PROMISES = [
  "Fully insured",
  "Free, no-obligation quotes",
  "Commercial-grade equipment",
  "Friendly & reliable service",
  "Fully mobile",
  "Affordable, honest pricing",
  "Respectful of tenants, residents & shared spaces",
  "Clear communication",
] as const;

/* ---------------------------------------------------------------- reviews */
export const REVIEWS = [
  {
    name: "Luca B",
    text: "Lucas did an awesome job cleaning the outside of my home. It looks brand new! Super thorough, professional, and easy to deal with. Couldn't be happier with the result and would definitely recommend Lucas and his services!",
  },
  {
    name: "Selin H",
    text: "Absolutely wrapped with the service from Lucas at Bayside Pressure Cleaning! He was able to squeeze me in, kept me updated the whole time. He did a fast and thorough job. I really appreciated that he checked in along the way and made sure I was 100% happy before he left. Genuine, professional, and takes pride in his work, highly recommend!",
  },
  {
    name: "Dave",
    place: "Mentone",
    text: "Easy to deal with and Lucas did a great job — I would highly recommend Bayside Pressure Cleaning.",
  },
] as const;

/* ------------------------------------------------------------------ areas */
export const AREAS = [
  "Mentone", "Parkdale", "Mordialloc", "Aspendale", "Edithvale", "Chelsea", "Chelsea Heights",
  "Carrum", "Bonbeach", "Seaford", "Frankston", "Cheltenham", "Highett", "Moorabbin",
  "Bentleigh", "Bentleigh East", "Hampton", "Hampton East", "Sandringham", "Black Rock",
  "Beaumaris", "Brighton", "Brighton East", "Elwood", "St Kilda", "Carnegie", "Oakleigh",
  "Oakleigh South", "Clayton", "Heatherton", "Dingley Village", "Keysborough", "Braeside",
  "Patterson Lakes", "Springvale", "Glen Waverley", "Mount Waverley", "Chadstone", "Caulfield",
  "Elsternwick",
] as const;

/* -------------------------------------------------------------- the quote */
export const BOOKING = {
  eyebrow: "Bayside Pressure Cleaning · Free quote",
  title: ["Your free", "quote"],
  done: ["Nearly", "there."],
  barIdle: { title: "Free, no-obligation quotes", line: "Tell us what needs a clean" },
  barStarted: "Your quote",
  cta: "Get a free quote",
  short: "Free quote",
  confirm: "Review & send",
  doneNote:
    "Choose how to send it. Photos help with an accurate price — attach a couple of the area to your email or text.",
} as const;

export const FLOW: readonly FlowStep[] = [
  {
    kind: "choose",
    id: "service",
    label: "Service",
    title: "What needs a clean?",
    intro: "Pick the main job — you can add the rest in your notes.",
    groups: [
      {
        key: "service",
        label: "Service",
        columns: 1,
        options: [
          ...SERVICES.map((s) => ({ id: s.id, label: s.name, note: s.tags.slice(0, 3).join(" · ") })),
          { id: "several", label: "A few different things", note: "Tell us in your notes" },
        ],
      },
    ],
  },
  {
    kind: "choose",
    id: "property",
    label: "Property",
    title: "About the property",
    groups: [
      {
        key: "property",
        label: "Property",
        columns: 2,
        options: [
          { id: "house", label: "House" },
          { id: "unit", label: "Unit or townhouse" },
          { id: "commercial", label: "Commercial" },
          { id: "bodycorp", label: "Body corporate" },
        ],
      },
      {
        key: "timing",
        label: "Timing",
        columns: 1,
        options: [
          { id: "soon", label: "As soon as possible" },
          { id: "weeks", label: "In the next few weeks" },
          { id: "pricing", label: "Just pricing it up for now" },
        ],
      },
    ],
  },
  {
    kind: "details",
    id: "details",
    label: "Details",
    title: "Where should we send it?",
    email: true,
    suburb: true,
    notes: {
      label: "Anything else?",
      placeholder: "Rough size, stains or mould, access, a few things at once…",
    },
  },
];

export const NAV_TONE: "dark" | "light" = "dark";
