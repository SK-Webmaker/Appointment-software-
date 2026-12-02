# Nightjar Tattoo (concept)

A one-page site for a **made-up** custom tattoo studio on Smith St,
Collingwood (Melbourne) — a showcase of what a studio website can do. The
business, artists, prices, hours and phone are fictional (phone from the ACMA
fiction range). Photos: Unsplash (`public/images/CREDITS.md`); they show real
tattoo work by other people, used to illustrate the styles.

Built from what this year's award winners do (Awwwards Site of the Year 2025
Lando Norris, Sites of the Day Casa Momo and White Desert): one element that
runs through the whole page, a hero you fly into, statements that light up
word by word, layered parallax, a giant wordmark to finish.

The page, top to bottom:
- **Opening** — a 0–100 curtain, then the studio's name drawn on in outline
  like a stencil, with the work waiting inside a small round lens ringed with
  stitches. Scroll and you fly through the letters as the lens opens until
  the studio fills the screen; the promise comes up over it.
- **The ink line** — one vermilion line runs the length of the page. It
  travels down the margin and, at every chapter break, swings across like a
  stitch; it draws itself as you scroll, with a glowing needle tip riding at
  your reading point (`InkLine.tsx`).
- **Studio** — one statement that lights up word by word, with photos of the
  room scattered round it at different depths, then four numbers counting up.
- **Styles** — six huge style names under a speed-reactive marquee. On a
  desktop, the photo of the style you're over follows the pointer and leans
  with its speed; "Start" opens the booking with that style and its artist.
- **Artists** — a pinned sideways reel of the three artists (work, not faces),
  each with "Book with …".
- **Process** — four stacking cards: consult, drawing, session, healing.
- **Aftercare** — drag through the first 30 days; a ring fills and the advice
  changes with each stage.
- **Book** — the consult button, prices, hours, address, FAQs.
- **Footer** — the name once more, enormous.

## Booking

`src/site.config.ts` → `FLOW` describes the steps as data (style → size and
placement → artist → consult time → details); `BookingSheet.tsx`, the
floating bar and the tests all read it. The diary is simulated in
`src/lib/slots.ts` (deterministic, no server). The confirmation gives a
reference and an `.ics`, and says it's a concept.

## Quality gates

`NITRO_PRESET=node_server bun run build`, serve `.output/server/index.mjs`,
then with `TARGET=http://localhost:PORT/`: `node test/qa.cjs`,
`SITE=nj node test/audit.cjs`, `node test/a11y-overlays.cjs`,
`node test/hydration.cjs`, `node test/menu-focus.cjs`, `node test/imgq.cjs`,
`MODE=desktop node test/smooth.cjs`, `MODE=phone node test/smooth.cjs`.

## Lovable (no credits spent)

Lovable project `0c8522c3-766b-4435-a626-b4026125a572`, synced from this
folder with `sync-lovable.sh` (one normal commit, never a force-push).
