# Project knowledge — Swellcraft Surf School (concept)

## What this is
A one-page site for a fictional surf school in Lennox Head, made to showcase what a surf school website can do. It must keep saying it's a concept. No backend: the booking diary is simulated in `src/lib/slots.ts`; every fact, price, lesson and booking option lives in `src/site.config.ts` (booking steps are the `FLOW` array; the lesson finder is `QUIZ`).

## Do not change without being asked
- **The journey:** curtain → hero (ride through the barrel, white-out, out over open sea) → Lessons (lesson finder + lesson cards, `#lessons`) → Where we surf (pinned sideways reel, `#breaks`) → Your morning (stacking cards, `#day`) → Book → giant wordmark footer.
- **The swell line** (`Swell.tsx`): a fixed wave along the bottom of the screen with a board riding it; it builds with scroll speed and stops redrawing when idle; off under reduced motion.
- **Motion rules:** transforms and opacity only; reduced motion keeps scroll-driven scenes, drops anything that moves by itself; Lenis on desktop only; modals call `lockScroll()`.
- **Photos:** Unsplash (free licence), credited in `public/images/CREDITS.md`. No AI images.
- The phone number stays in the ACMA fiction range and email on `.example` while this is a concept.
