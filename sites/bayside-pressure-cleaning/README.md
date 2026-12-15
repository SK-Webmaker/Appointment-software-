# Bayside Pressure Cleaning — website uplift

A rebuild of [baysidepressurecleaning.com.au](https://baysidepressurecleaning.com.au)
for Bayside Pressure Cleaning (Lucas, Mentone VIC): their own content and
photos, made into a premium, animated one-page site built around one call
to action: **get a free quote**.

Live: https://bayside-pressure-cleaning-mentone.lovable.app

## What's on the page

1. **Opening scene** — one of their real jobs. Scroll and a line of clean
   water sweeps across a grimy tiled path to reveal the same path after
   the clean. "Restore your property today." Free quote + call.
2. **Results** — a job caught mid-clean, two before-and-afters that flip
   themselves and can be flipped back, and the numbers (5.0 from 23
   Google reviews, 10+ years, 100% satisfaction guarantee).
3. **Services** — all seven, each with "Quote this" (opens the quote with
   that service already chosen).
4. **Recent work** — a pinned sideways reel of their photos, ending on
   pre-sale cleans.
5. **About** — Lucas, the guarantee in his words, and their promises.
6. **Good to know** — kerb appeal / safety / protection, pressure vs soft
   wash (with gauges), how often (12–18 months) and their FAQ. Short.
7. **Reviews** — three Google reviews, word for word.
8. **Free quote** — one-tap service chips, call / text / email, hours,
   and every suburb they list.

The free quote is always one tap away: header button, the floating bar
(a spinning surface cleaner on desktop; Call + Get a free quote on
phones), every service, the pre-sale card and the footer.

## The quote form

Three short steps (service → property & timing → details). It ends with
the request written out and two buttons: **Send by email** (opens their
email, everything filled in) and **Send by text**, so customers can attach
photos. To go fully live, point `confirm()` in `BookingSheet.tsx` at a form
service (Formspree, Resend, etc.) instead.

## Facts

Everything in `src/site.config.ts` comes from the business's own site,
flyer and Google reviews. Nothing is invented. Reviews are quoted
verbatim; truncated reviews from their widget are not used.

## Run

```
bun install
bun run dev
```

Checks (against a build): `node test/qa.cjs`, `SITE=bp node test/audit.cjs`,
`node test/a11y-overlays.cjs`, `node test/hydration.cjs`,
`node test/menu-focus.cjs`, `node test/imgq.cjs`, `MODE=desktop|phone node test/smooth.cjs`.
