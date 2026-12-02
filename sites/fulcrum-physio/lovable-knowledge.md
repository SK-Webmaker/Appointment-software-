# Project knowledge — Fulcrum Physio (concept)

## What this is
A one-page site for a fictional sports and spinal physio clinic in New Farm, Brisbane, made to showcase what a clinic website can do. It must keep saying it's a concept and that nothing on it is medical advice. No backend: the diary and bookings are simulated in `src/lib/slots.ts`; every fact, price and booking option lives in `src/site.config.ts` (the booking steps are the `FLOW` array; body-map spots are `AREAS`).

## Do not change without being asked
- **The journey:** curtain → hero (runner with joint readouts; scroll pushes into the knee) → Where does it hurt (body map) → The road back (pinned sideways reel, `#road`) → Visits and prices → The clinic (statement lit word by word, layered photos, physios) → Book → giant wordmark footer.
- **The goniometer** (`Goniometer.tsx`): fixed dial that measures the page from 0° to 180° and names the stage. Chapter edges measured on load/resize only.
- **Motion rules:** transforms and opacity only; reduced motion keeps scroll-driven scenes, drops anything that moves by itself; Lenis on desktop only; modals call `lockScroll()`.
- **Photos:** Unsplash (free licence), credited in `public/images/CREDITS.md`. No AI images; no one pictured is presented as staff.
- The phone number stays in the ACMA fiction range and email on `.example` while this is a concept.
