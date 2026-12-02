/**
 * ALL content for Fulcrum Physio lives in this file. Change a line here and
 * the whole site follows — no component holds a fact of its own.
 *
 * Fulcrum is a CONCEPT business: the name, physios, prices, hours and phone
 * number are made up to show what a clinic website can do. The phone number
 * is from the range the ACMA sets aside for fiction, so it can never ring a
 * real person. Nothing here is medical advice. Photos: Unsplash
 * (public/images/CREDITS.md) — the people pictured are not staff or patients.
 */
import type { FlowStep } from "@/booking/types";

export const SITE = {
  name: "Fulcrum Physio",
  shortName: "Fulcrum",
  role: "Sports & spinal physiotherapy",
  area: "New Farm",
  city: "Brisbane",
  region: "QLD",
  street: "Brunswick St",
  tagline: "Move the way you used to.",
  phone: "(07) 5550 0163",
  phoneHref: "tel:+61755500163",
  email: "hello@fulcrum.example",
  est: "2014",
  url: "https://fulcrum-physio.lovable.app",
  concept:
    "Fulcrum Physio is a concept business, made to show what a clinic website can do. No appointment is booked and nothing here is medical advice.",
  refPrefix: "FP",
  storeKey: "fulcrum.visit.v1",
} as const;

export const OPEN: Record<number, readonly [number, number] | null> = {
  0: null,
  1: [6.5, 19],
  2: [6.5, 19],
  3: [6.5, 19],
  4: [6.5, 19],
  5: [6.5, 17],
  6: [7, 12],
};

export const HOURS = [
  { days: "Mon – Thu", time: "6:30 am – 7 pm" },
  { days: "Friday", time: "6:30 am – 5 pm" },
  { days: "Saturday", time: "7 am – 12 pm" },
  { days: "Sunday", time: "Closed" },
] as const;

export const TIMES = [6.5, 7.5, 8.5, 9.5, 11, 12.5, 14, 15.5, 16.5, 17.5, 18] as const;

/** The recovery journey: the page's chapters, and the dial's stops. */
export const CHAPTERS = [
  { id: "where", label: "Where it hurts", stage: "Assess" },
  { id: "road", label: "The road back", stage: "Treat" },
  { id: "services", label: "Services", stage: "Strengthen" },
  { id: "clinic", label: "The clinic", stage: "Return" },
  { id: "book", label: "Book", stage: "Book" },
] as const;

/* --------------------------------------------------------------- body map */
export const AREAS = [
  {
    id: "neck",
    label: "Neck",
    x: 50,
    y: 15.5,
    common: ["Desk neck and stiffness", "Headaches that start at the base of the skull", "Whiplash"],
    first: "We check how your neck and upper back move, test the nerves into your arms, and leave you with two or three exercises for your desk.",
    sessions: "3–5 sessions",
    image: "exam",
    alt: "A physio's hands examining a patient's arm and shoulder",
  },
  {
    id: "shoulder",
    label: "Shoulder",
    x: 33,
    y: 20,
    common: ["Rotator cuff strains", "Frozen shoulder", "Pain lifting overhead"],
    first: "We measure your range in every direction, find which movements hurt, and start strengthening the muscles that hold the joint steady.",
    sessions: "4–8 sessions",
    image: "weights",
    alt: "A physio guiding a patient's arm through a light dumbbell exercise",
  },
  {
    id: "back",
    label: "Lower back",
    x: 50,
    y: 40,
    common: ["Lower back pain and spasm", "Sciatica down the leg", "Stiffness after sitting"],
    first: "We work out what's irritated and what calms it, ease the pain with hands-on treatment, and show you how to move without guarding.",
    sessions: "3–6 sessions",
    image: "treat",
    alt: "A physio treating a patient's back on the table",
  },
  {
    id: "hip",
    label: "Hip",
    x: 41,
    y: 47.7,
    common: ["Hip pain when running", "Glute tendon pain", "Groin strains"],
    first: "We test your hip's strength and control on one leg, check your running or walking, and give you a loading plan.",
    sessions: "4–8 sessions",
    image: "squat",
    alt: "A woman squatting with a barbell in a bright gym",
  },
  {
    id: "knee",
    label: "Knee",
    x: 40,
    y: 69.6,
    common: ["Runner's knee", "ACL and meniscus rehab", "Knee pain on stairs"],
    first: "We test the ligaments and how your knee tracks, look at you squat and step, and map out the return to the sport you love.",
    sessions: "4–10 sessions",
    image: "strength",
    alt: "An athlete squatting with a barbell, knees tracking over toes",
  },
  {
    id: "ankle",
    label: "Ankle & foot",
    x: 59,
    y: 90.5,
    common: ["Rolled ankles", "Achilles pain", "Plantar heel pain"],
    first: "We check your balance, calf strength and how you push off, and tape or brace if it helps you keep training.",
    sessions: "3–6 sessions",
    image: "road",
    alt: "A runner mid-stride on a quiet road",
  },
] as const;
export type AreaId = (typeof AREAS)[number]["id"];

/* -------------------------------------------------------------- the road */
export const ROAD = [
  {
    stage: "Assess",
    weeks: "Week 1",
    title: "Find where it starts",
    text: "Forty-five minutes, not fifteen. We test, measure and watch you move, then explain what's going on in plain words.",
    image: "assess",
    alt: "A physio's hands holding a patient's wrist during an assessment",
  },
  {
    stage: "Treat",
    weeks: "Weeks 1–3",
    title: "Settle it down",
    text: "Hands-on treatment, dry needling if it helps, and changes to your week so the pain stops flaring.",
    image: "treat",
    alt: "A physio working on a patient's back",
  },
  {
    stage: "Strengthen",
    weeks: "Weeks 3–8",
    title: "Build it back",
    text: "A programme you do at home or in our gym, getting heavier as you get stronger. Checked and changed every visit.",
    image: "strength",
    alt: "An athlete squatting with a barbell in a modern gym",
  },
  {
    stage: "Return",
    weeks: "When you're ready",
    title: "Back to what you love",
    text: "Running, lifting, the school run, the golf course. We test you against your goal, not a calendar.",
    image: "return",
    alt: "A runner sprinting on a track at sunset, long shadow behind",
  },
] as const;

/* -------------------------------------------------------------- services */
export const SERVICES = [
  { id: "initial", name: "Initial assessment", length: "45 min", price: "$105", note: "The full picture, a diagnosis in plain words, and a plan." },
  { id: "followup", name: "Follow-up", length: "30 min", price: "$90", note: "Treatment, progress checks and your programme moved on." },
  { id: "running", name: "Running assessment", length: "60 min", price: "$150", note: "Video gait analysis on the treadmill, strength tests and a plan." },
  { id: "pilates", name: "Clinical pilates", length: "55 min", price: "$38", note: "Reformer classes of four, run by a physio, matched to your injury." },
  { id: "massage", name: "Remedial massage", length: "45 min", price: "$95", note: "Deep tissue work by a physio who knows why it's tight." },
] as const;

export const TEAM = [
  { id: "maya", name: "Maya Chen", role: "Sports & running" },
  { id: "josh", name: "Josh Tamati", role: "Spines & desk bodies" },
  { id: "priya", name: "Priya Raman", role: "Pilates & women's health" },
] as const;

export const FAQ = [
  { q: "Do I need a referral?", a: "No. You can book straight in. If your GP has given you a Chronic Disease Management plan, bring it and we'll bill Medicare." },
  { q: "Can I claim on my health fund?", a: "Yes — we claim on the spot with your card, so you only pay the gap." },
  { q: "What should I wear?", a: "Something you can move in. For a knee or hip, shorts; for a shoulder or neck, a singlet. We have gowns if you forget." },
  { q: "What if I need to cancel?", a: "Give us 24 hours and there's no charge. Inside that, we charge half the visit unless we can fill your spot." },
] as const;

/* ------------------------------------------------------------ booking flow */
export const BOOKING = {
  eyebrow: "Fulcrum · Book a visit",
  title: ["Your", "visit"],
  done: ["You're", "booked."],
  barIdle: { title: "Physio in New Farm", line: "Book online · no referral needed" },
  barStarted: "Your visit",
  cta: "Book a visit",
  confirm: "Book it",
  calendarTitle: "Physio at Fulcrum",
  calendarNote: "Wear something you can move in. Bring any scans, and your health fund card.",
  location: "Fulcrum Physio, Brunswick St, New Farm QLD",
  durationMin: 45,
  doneNote:
    "We'll text a reminder the day before, with a form to fill in so your physio can read it first. Bring your health fund card.",
} as const;

export const FLOW: readonly FlowStep[] = [
  {
    kind: "choose",
    id: "where",
    label: "Where",
    title: "Where's the problem?",
    groups: [
      {
        key: "area",
        label: "Area",
        columns: 3,
        options: [
          ...AREAS.map((a) => ({ id: a.id, label: a.label })),
          { id: "unsure", label: "Not sure" },
        ],
      },
    ],
  },
  {
    kind: "choose",
    id: "visit",
    label: "Visit",
    title: "What kind of visit?",
    groups: [
      {
        key: "visit",
        label: "Visit",
        columns: 1,
        options: SERVICES.map((s) => ({ id: s.id, label: s.name, note: s.note, meta: `${s.length} · ${s.price}` })),
      },
    ],
  },
  {
    kind: "choose",
    id: "physio",
    label: "Physio",
    title: "Who would you like to see?",
    groups: [
      {
        key: "physio",
        label: "Physio",
        columns: 1,
        options: [
          { id: "any", label: "First available", note: "The soonest time with any of us" },
          ...TEAM.map((t) => ({ id: t.id, label: t.name, note: t.role })),
        ],
      },
    ],
  },
  { kind: "when", id: "when", label: "Time", title: "Pick a time", intro: "Early mornings and evenings go first." },
  {
    kind: "details",
    id: "details",
    label: "Details",
    title: "Your details",
    email: true,
    notes: { label: "Anything we should know?", placeholder: "How it happened, how long, what makes it worse…" },
  },
];

export const NAV_TONE: "dark" | "light" = "light";
