/**
 * ALL content for Hearthwood lives in this file. Change a line here and the
 * whole site follows — no component holds a fact of its own.
 *
 * Hearthwood is a CONCEPT restaurant: the name, menu, prices, hours and phone
 * number are made up to show what a restaurant website can do. The phone
 * number is from the range the ACMA sets aside for fiction, so it can never
 * ring a real person. Photos: Unsplash (public/images/CREDITS.md) — the
 * dishes were cooked by other kitchens and illustrate the menu.
 */
import type { FlowStep } from "@/booking/types";

export const SITE = {
  name: "Hearthwood",
  shortName: "Hearthwood",
  role: "Wood-fired dining",
  area: "Fremantle",
  city: "Perth",
  region: "WA",
  street: "Henry St",
  tagline: "Everything here touches the fire.",
  phone: "(08) 5550 0142",
  phoneHref: "tel:+61855500142",
  email: "table@hearthwood.example",
  est: "2019",
  url: "https://hearthwood-fremantle.lovable.app",
  concept:
    "Hearthwood is a concept restaurant, made to show what a restaurant website can do. No table is booked.",
  refPrefix: "HW",
  storeKey: "hearthwood.table.v1",
} as const;

export const OPEN: Record<number, readonly [number, number] | null> = {
  0: [12, 21.5],
  1: null,
  2: null,
  3: [17, 22],
  4: [17, 22],
  5: [17, 23],
  6: [17, 23],
};

export const HOURS = [
  { days: "Wed – Thu", time: "Dinner from 5 pm" },
  { days: "Fri – Sat", time: "Dinner from 5 pm, late kitchen" },
  { days: "Sunday", time: "Long lunch from 12, dinner till 9.30" },
  { days: "Mon – Tue", time: "Closed — the fire rests" },
] as const;

export const TIMES = [12, 12.5, 13, 13.5, 17.5, 18, 18.5, 19, 19.5, 20, 20.5, 21] as const;

export const CHAPTERS = [
  { id: "fire", label: "The fire" },
  { id: "courses", label: "Tasting menu" },
  { id: "menu", label: "À la carte" },
  { id: "room", label: "The room" },
  { id: "book", label: "Book" },
] as const;

/* ----------------------------------------------------------- the tasting */
export const COURSES = [
  {
    n: "I",
    name: "Bread",
    dish: "Sourdough from the oven, smoked butter",
    note: "Three days of proving, ten minutes in the fire.",
    image: "bread",
    alt: "A scored sourdough loaf on a dark cloth",
  },
  {
    n: "II",
    name: "Raw",
    dish: "Albany oysters, finger lime, a single flower",
    note: "Opened to order, served on ice from the cool room.",
    image: "oysters",
    alt: "Fresh oysters on crushed ice with a purple flower",
  },
  {
    n: "III",
    name: "Garden",
    dish: "Figs, burnt honey, rocket and walnut",
    note: "The honey caramelised in a pan pushed into the coals.",
    image: "figs",
    alt: "Halved figs with rocket and walnuts on dark plates",
  },
  {
    n: "IV",
    name: "Ember",
    dish: "Ember-roasted pumpkin, brown butter, sage",
    note: "Buried in the ash for an hour; it comes out like custard.",
    image: "ember",
    pos: "50% 88%",
    alt: "A chef in whites holding out a bowl of golden, roasted vegetables",
  },
  {
    n: "V",
    name: "Fire",
    dish: "Dry-aged beef, bone marrow jus, herbs",
    note: "Ironbark coals, turned by hand, rested by the oven door.",
    image: "beef",
    alt: "A seared piece of beef under fresh herbs, with a dark jus",
  },
  {
    n: "VI",
    name: "Smoke",
    dish: "Quince, rose and smoked cream",
    note: "Poached overnight in the cooling oven.",
    image: "sweet",
    alt: "A small dessert shaped like a rose on a wooden board",
  },
] as const;

/* ---------------------------------------------------------- à la carte */
export const MENU = [
  {
    group: "From the oven",
    items: [
      { name: "Flatbread, garlic, rosemary oil", price: "14" },
      { name: "Burnt leeks, romesco, hazelnut", price: "22" },
      { name: "Clay-pot mussels, saffron, cider", price: "34" },
    ],
  },
  {
    group: "From the coals",
    items: [
      { name: "Half chicken, lemon, za'atar", price: "38" },
      { name: "Whole local snapper, green chilli", price: "52" },
      { name: "Dry-aged sirloin, 300 g", price: "64" },
    ],
  },
  {
    group: "To finish",
    items: [
      { name: "Wood-fired cheesecake", price: "18" },
      { name: "Chocolate, smoked salt, olive oil", price: "17" },
    ],
  },
] as const;

export const PRICES = [
  { label: "Tasting menu", value: "$135", note: "Six courses, the whole table." },
  { label: "Matched wines", value: "$85", note: "Mostly West Australian, all small makers." },
  { label: "Chef's counter", value: "$165", note: "Six seats facing the fire, tasting only." },
] as const;

export const FAQ = [
  { q: "Can you cater for allergies?", a: "Yes — tell us when you book and the kitchen will plan around it. Most of the tasting menu can be made vegetarian." },
  { q: "Do you take walk-ins?", a: "We keep the bar and two tables for walk-ins every night. Fridays and Saturdays, come early." },
  { q: "Is there a dress code?", a: "No. Come as you are; just bring an appetite." },
  { q: "What if we're running late?", a: "Call us. We hold tables for 15 minutes, longer if we can." },
] as const;

/* ------------------------------------------------------------ booking flow */
export const BOOKING = {
  eyebrow: "Hearthwood · Reservations",
  title: ["Your", "table"],
  done: ["See you", "soon."],
  barIdle: { title: "Wood-fired dining · Fremantle", line: "Book a table" },
  barStarted: "Your table",
  cta: "Book a table",
  confirm: "Book the table",
  calendarTitle: "Dinner at Hearthwood",
  calendarNote: "We hold tables for 15 minutes. Call if you're running late.",
  location: "Hearthwood, Henry St, Fremantle WA",
  durationMin: 150,
  doneNote:
    "We'll text you the day before to confirm. Tell us about any allergies and the kitchen will plan around them.",
} as const;

export const FLOW: readonly FlowStep[] = [
  {
    kind: "choose",
    id: "party",
    label: "Guests",
    title: "How many of you?",
    groups: [
      {
        key: "party",
        label: "Guests",
        columns: 4,
        options: ["1", "2", "3", "4", "5", "6", "7", "8"].map((n) => ({
          id: n,
          label: n,
        })),
      },
    ],
  },
  {
    kind: "choose",
    id: "dinner",
    label: "Dinner",
    title: "How would you like to eat?",
    groups: [
      {
        key: "menu",
        label: "Menu",
        columns: 1,
        options: [
          { id: "tasting", label: "Tasting menu", note: "Six courses for the table", meta: "$135 pp" },
          { id: "carte", label: "À la carte", note: "Order from the menu as you like" },
          { id: "counter", label: "Chef's counter", note: "Six seats facing the fire", meta: "$165 pp" },
        ],
      },
      {
        key: "occasion",
        label: "Occasion",
        columns: 2,
        options: [
          { id: "dinner", label: "Just dinner" },
          { id: "birthday", label: "Birthday" },
          { id: "anniversary", label: "Anniversary" },
          { id: "business", label: "Business" },
        ],
      },
    ],
  },
  { kind: "when", id: "when", label: "When", title: "Pick a night", intro: "Sunday lunch from 12; dinners from 5.30." },
  {
    kind: "details",
    id: "details",
    label: "Details",
    title: "Your details",
    email: true,
    notes: { label: "Allergies or requests", placeholder: "Allergies, a high chair, a quiet table…" },
  },
];

export const NAV_TONE: "dark" | "light" = "dark";
