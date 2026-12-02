# Project knowledge — Hearthwood (concept)

## What this is
A one-page site for a fictional wood-fired restaurant in Fremantle, made to showcase what a restaurant website can do. It must keep saying it's a concept. No backend: the reservation diary is simulated in `src/lib/slots.ts`; every fact, price, dish and booking option lives in `src/site.config.ts` (booking steps are the `FLOW` array; the tasting menu is `COURSES`).

## Do not change without being asked
- **The journey:** curtain → hero (walk into the oven, fire fills the screen) → The fire (statement lit word by word, layered photos) → Tasting menu (pinned sideways reel, `#courses`) → À la carte → The room (photo opens to full screen) → Book → giant wordmark footer.
- **The embers** (`Embers.tsx`): a fixed layer of CSS sparks rising the length of the page; off under reduced motion.
- **Motion rules:** transforms and opacity only; reduced motion keeps scroll-driven scenes, drops anything that moves by itself; Lenis on desktop only; modals call `lockScroll()`.
- **Photos:** Unsplash (free licence), credited in `public/images/CREDITS.md`. No AI images.
- The phone number stays in the ACMA fiction range and email on `.example` while this is a concept.
