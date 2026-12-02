# Hearthwood (concept)

A one-page site for a **made-up** wood-fired restaurant on Henry St,
Fremantle — a showcase of what a restaurant website can do. The business,
menu, prices, hours and phone are fictional (phone from the ACMA fiction
range). Photos: Unsplash (`public/images/CREDITS.md`); the dishes were
cooked by other kitchens and illustrate the menu.

Sparks rise off the fire the whole way down the page (`Embers.tsx`, CSS only).

- **Opening** — a 0–100 curtain, then the glowing mouth of the wood oven in a
  dark room, its light breathing. Scroll and you walk into it: the camera
  pushes through the mouth into the flames until fire fills the screen, and
  "One fire. Six courses. Every night but Monday." rises out of it.
- **The fire** — a statement lit word by word as you read, with the grill,
  the flames, the logs and the pass drifting round it at different depths.
- **Tasting menu** — a pinned sideways reel of six plates, each in its own
  round with its numeral huge behind it; the last panel books the tasting.
- **À la carte** — the menu as printed, with a dish drifting in its frame.
- **The room** — the dining room opens from a rounded card to the full
  screen as you walk in; the chef's counter and the hours over it.
- **Book** — the button, the prices, FAQs; then a giant wordmark.

## Booking

`src/site.config.ts` → `FLOW` (guests → menu and occasion → night and time →
details, with email and allergies). Simulated diary in `src/lib/slots.ts`.
The confirmation gives a reference and an `.ics`, and says it's a concept.

## Quality gates

As in the playbook, with `SITE=hw` for `test/audit.cjs`.

## Lovable (no credits spent)

Lovable project `17f5bc07-3cbe-4270-8c53-6408b7b09789`, synced with
`sync-lovable.sh` (one normal commit, never a force-push).
