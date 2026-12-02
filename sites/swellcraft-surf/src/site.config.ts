/**
 * ALL content for Swellcraft lives in this file. Change a line here and the
 * whole site follows — no component holds a fact of its own.
 *
 * Swellcraft is a CONCEPT surf school: the name, coaches, prices, times and
 * phone number are made up to show what a surf school website can do. The
 * phone number is from the range the ACMA sets aside for fiction, so it can
 * never ring a real person. The beaches are real places; what we say about
 * them is general. Photos: Unsplash (public/images/CREDITS.md).
 */
import type { FlowStep } from "@/booking/types";

export const SITE = {
  name: "Swellcraft Surf School",
  shortName: "Swellcraft",
  role: "Surf school",
  area: "Lennox Head",
  city: "NSW North Coast",
  region: "NSW",
  street: "Seven Mile Beach",
  tagline: "Stand up on your first morning.",
  phone: "(02) 5550 0157",
  phoneHref: "tel:+61255500157",
  email: "waves@swellcraft.example",
  est: "2011",
  url: "https://swellcraft-surf.lovable.app",
  concept:
    "Swellcraft is a concept surf school, made to show what a surf school website can do. No lesson is booked.",
  refPrefix: "SC",
  storeKey: "swellcraft.lesson.v1",
} as const;

/** Lessons run every day, dawn to mid-afternoon. */
export const OPEN: Record<number, readonly [number, number] | null> = {
  0: [6, 16],
  1: [6, 16],
  2: [6, 16],
  3: [6, 16],
  4: [6, 16],
  5: [6, 16],
  6: [6, 16],
};

export const HOURS = [
  { days: "Every day", time: "Lessons 6 am – 3 pm" },
  { days: "The shed", time: "Open from 5.45 am" },
  { days: "School holidays", time: "Kids' camps, 9 am – 12 pm" },
  { days: "Too big or too flat?", time: "We reschedule, free" },
] as const;

export const TIMES = [6, 7.5, 9, 10.5, 12, 13.5] as const;

export const CHAPTERS = [
  { id: "lessons", label: "Lessons" },
  { id: "breaks", label: "Where we surf" },
  { id: "day", label: "Your morning" },
  { id: "book", label: "Book" },
] as const;

/* ---------------------------------------------------------------- lessons */
export const LESSONS = [
  {
    id: "group",
    name: "Learn to surf",
    who: "Never surfed, or not for years",
    length: "2 hours",
    price: "$75",
    text: "Groups of six with two coaches. Soft boards, waist-deep water, and most people stand up on the day.",
    image: "runners",
    alt: "A group running into the shallows with soft boards",
  },
  {
    id: "private",
    name: "Private lesson",
    who: "Nervous, or want to go faster",
    length: "90 minutes",
    price: "$160",
    text: "One coach, just you (or you and a friend). We go at your pace and film you so you can see what to change.",
    image: "surfer",
    alt: "A surfer riding a breaking wave in a black wetsuit",
  },
  {
    id: "improver",
    name: "Improvers",
    who: "Standing up, ready for green waves",
    length: "2 hours",
    price: "$95",
    text: "Out the back with a coach: paddling, picking waves, turning along the face, and surf etiquette.",
    image: "lineup",
    alt: "Surfers waiting in a turquoise lineup, seen from above",
  },
  {
    id: "kids",
    name: "Grommets",
    who: "Kids 8 to 14",
    length: "90 minutes",
    price: "$65",
    text: "Small groups, lots of safety, lots of fun. Parents can watch from the sand or join in.",
    image: "shore",
    alt: "White water rolling up a shallow, sandy beach",
  },
] as const;
export type LessonId = (typeof LESSONS)[number]["id"];

/** The lesson finder: three questions, one answer. */
export const QUIZ = [
  {
    q: "Have you surfed before?",
    options: [
      { label: "Never", score: { group: 3, private: 2, kids: 1 } },
      { label: "A few times", score: { group: 2, private: 2, improver: 1 } },
      { label: "I can stand up", score: { improver: 3, private: 1 } },
    ],
  },
  {
    q: "Who's coming?",
    options: [
      { label: "Just me", score: { private: 2, group: 1, improver: 1 } },
      { label: "Friends or family", score: { group: 2, improver: 1 } },
      { label: "Kids under 15", score: { kids: 4 } },
    ],
  },
  {
    q: "How do you feel in the water?",
    options: [
      { label: "Nervous", score: { private: 3, kids: 1 } },
      { label: "Fine in the shallows", score: { group: 2, kids: 1 } },
      { label: "Confident", score: { improver: 2, group: 1 } },
    ],
  },
] as const;

/* ----------------------------------------------------------------- breaks */
export const BREAKS = [
  {
    name: "Seven Mile Beach",
    level: "Where most lessons happen",
    text: "A long, open beach break with sandbanks that give soft, slow waves on the inside — ideal for first stand-ups.",
    image: "aerial",
    alt: "Lines of white water peeling across a turquoise sandbank, from above",
  },
  {
    name: "Boulder Beach",
    level: "Improvers, when it's small",
    text: "A quieter corner with a bit more shape. We take improvers here on smaller days.",
    image: "rocks",
    alt: "Waves wrapping around dark rocks into a sandy cove, from above",
  },
  {
    name: "Sharpes Beach",
    level: "When the wind's wrong at home",
    text: "A short drive south. When the wind turns, we move the lesson and you ride with us.",
    image: "peak",
    alt: "A peaking wave seen from above over deep blue water",
  },
  {
    name: "Lennox Point",
    level: "For later — experienced surfers only",
    text: "The famous right-hand point. Not for lessons; something to work towards and watch from the headland.",
    image: "lines",
    alt: "Clean lines of swell marching in towards the shore",
  },
] as const;

/* ---------------------------------------------------------------- the day */
export const DAY = [
  { time: "6:45", title: "Meet at the shed", text: "Grab a wetsuit and a soft board in your size. Sunscreen's on us." },
  { time: "7:00", title: "On the sand", text: "Warm up, how to read a rip, and the pop-up — ten times on the sand before you try it on a wave." },
  { time: "7:20", title: "In the water", text: "Ninety minutes in waist-deep water, two coaches in with you, pushing you into waves." },
  { time: "8:50", title: "Photos and coffee", text: "We send you the photos the coach took, and the coffee van's usually at the car park." },
] as const;

export const FAQ = [
  { q: "Do I need to bring anything?", a: "Swimmers, a towel and a water bottle. Boards, wetsuits, rashies and sunscreen are included." },
  { q: "Do I need to be a strong swimmer?", a: "You should be comfortable in the water, but lessons are in waist-deep water with two coaches in with you." },
  { q: "What if the surf's too big or too flat?", a: "We'll text you the night before and move your lesson, free, or refund it if you can't make another time." },
  { q: "How old do kids need to be?", a: "Eight and up for Grommets. Younger kids can do a private lesson with a parent in the water." },
] as const;

/* ------------------------------------------------------------ booking flow */
export const BOOKING = {
  eyebrow: "Swellcraft · Book a lesson",
  title: ["Your", "lesson"],
  done: ["See you", "out there."],
  barIdle: { title: "Surf school · Lennox Head", line: "Book a lesson" },
  barStarted: "Your lesson",
  cta: "Book a lesson",
  confirm: "Book it",
  calendarTitle: "Surf lesson with Swellcraft",
  calendarNote: "Meet at the shed 15 minutes early. Bring swimmers, a towel and water.",
  location: "Swellcraft, Seven Mile Beach, Lennox Head NSW",
  durationMin: 120,
  doneNote:
    "We'll text you the night before with the surf forecast. If it's too big or too flat, we'll move your lesson for free.",
} as const;

export const FLOW: readonly FlowStep[] = [
  {
    kind: "choose",
    id: "lesson",
    label: "Lesson",
    title: "Which lesson?",
    groups: [
      {
        key: "lesson",
        label: "Lesson",
        columns: 1,
        options: LESSONS.map((l) => ({ id: l.id, label: l.name, note: l.who, meta: `${l.length} · ${l.price}` })),
      },
    ],
  },
  {
    kind: "choose",
    id: "people",
    label: "People",
    title: "How many of you?",
    groups: [
      {
        key: "people",
        label: "People",
        columns: 3,
        options: ["1", "2", "3", "4", "5", "6"].map((n) => ({ id: n, label: n === "1" ? "Just me" : `${n} people` })),
      },
    ],
  },
  { kind: "when", id: "when", label: "When", title: "Pick a morning", intro: "Early sessions have the cleanest waves and the fewest people." },
  {
    kind: "details",
    id: "details",
    label: "Details",
    title: "Your details",
    email: true,
    notes: { label: "Anything we should know?", placeholder: "Heights for wetsuits, nerves, injuries…" },
  },
];

export const NAV_TONE: "dark" | "light" = "light";
