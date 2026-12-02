# Swellcraft Surf School (concept)

A one-page site for a **made-up** surf school on Seven Mile Beach, Lennox
Head — a showcase of what a surf school website can do. The business,
coaches, prices, times and phone are fictional (phone from the ACMA fiction
range). The beaches are real places, described only in general terms.
Photos: Unsplash (`public/images/CREDITS.md`); the surfers pictured are not
its coaches or students.

A swell line runs along the bottom of the screen the whole way down, with a
little board riding it; scroll faster and the swell builds (`Swell.tsx`).

- **Opening** — a 0–100 curtain, then the view from inside the barrel of a
  wave, with a ring of words turning round the bright eye. Scroll and you ride
  through the tube: the camera pushes into the eye until it whites out, and you
  come out over open sea, where "Soft boards. Small waves. Two coaches in with
  you." rises up.
- **Lessons** — a three-question lesson finder that deals out the right lesson,
  ready to book; then all four lessons, tilting cards with prices.
- **Where we surf** — a pinned sideways reel of four beaches from above.
- **Your morning** — the first lesson hour by hour, as stacking cards.
- **Book** — the button, prices, hours and FAQs; then a giant wordmark.

## Booking

`src/site.config.ts` → `FLOW` (lesson → how many → morning and time →
details, with email and notes). Simulated diary in `src/lib/slots.ts`. The
confirmation gives a reference and an `.ics`, and says it's a concept.

## Quality gates

As in the playbook, with `SITE=sc` for `test/audit.cjs`.

## Lovable (no credits spent)

Lovable project `27ffd1ce-9f3f-4aea-a2ac-22ed6d560e56`, synced with
`sync-lovable.sh` (one normal commit, never a force-push).
