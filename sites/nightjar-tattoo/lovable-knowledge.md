# Project knowledge — Nightjar Tattoo (concept)

## What this is
A one-page site for a fictional custom tattoo studio in Collingwood, Melbourne, made to showcase what a studio website can do. It must keep saying it's a concept. No backend: the diary and consult requests are simulated in `src/lib/slots.ts`; every fact, price and booking option lives in `src/site.config.ts` (the booking steps are the `FLOW` array).

## Do not change without being asked
- **The journey:** 0–100 curtain → hero (name drawn on as a stencil, the lens you fly into) → Studio (statement lit word by word, layered photos) → Styles (huge names, photo follows the pointer, "Start" pre-fills the booking) → Artists (pinned sideways reel, `#artists`) → Process (stacking cards) → Aftercare (30-day slider) → Book → giant wordmark footer.
- **The ink line** (`InkLine.tsx`): one path through every chapter after the hero, built from measured chapter edges on load/resize, drawn by scroll with a needle tip. Never read layout while scrolling.
- **Motion rules:** transforms and opacity only; reduced motion keeps the scroll-driven scenes but drops anything that moves by itself; Lenis on desktop only; modals call `lockScroll()`.
- **Photos:** Unsplash (free licence), credited in `public/images/CREDITS.md`, labelled as showing the styles by other artists. No AI images; no faces presented as Nightjar's artists.
- The phone number stays in the ACMA fiction range and email on `.example` while this is a concept.
