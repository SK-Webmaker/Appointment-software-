# Fulcrum Physio (concept)

A one-page site for a **made-up** sports and spinal physiotherapy clinic on
Brunswick St, New Farm (Brisbane) — a showcase of what a clinic website can
do. The business, physios, prices, hours and phone are fictional (phone from
the ACMA fiction range). Nothing on it is medical advice. Photos: Unsplash
(`public/images/CREDITS.md`); the people pictured are not staff or patients.

The page is one recovery journey — Assess, Treat, Strengthen, Return — and
a **goniometer** (the dial physios measure joint angles with) rides along the
corner the whole way, its arm swinging from 0° to 180° and naming the stage
you're in (`Goniometer.tsx`).

- **Opening** — a 0–100 curtain, then a runner mid-stride with assessment
  readouts pinned to the hip, knee and ankle, ticking like a live screen.
  Scroll and the camera pushes into the knee while its angle counts up, until
  "Every movement starts somewhere. We find where." comes up over it.
- **Where does it hurt?** — a line figure with the usual trouble spots: tap
  one for what it usually is, what the first session involves and how many
  visits it takes, then book with that area filled in.
- **The road back** — a pinned sideways reel of the four stages, each word
  stretched across its photo.
- **Visits and prices** — a speed-reactive marquee of body parts, tilting
  price cards, and the promises (no referral, health funds on the spot).
- **The clinic** — a statement that lights up word by word with photos
  drifting round it, the numbers counting up, and "Book with …" for each physio.
- **Book** — the button, prices, hours, address, FAQs; then a giant wordmark.

## Booking

`src/site.config.ts` → `FLOW` (area → visit → physio → time → details, with
email). The diary is simulated in `src/lib/slots.ts`. The confirmation gives
a reference and an `.ics`, and says it's a concept.

## Quality gates

As in the playbook, with `SITE=fp` for `test/audit.cjs`.

## Lovable (no credits spent)

Lovable project `2eb2fd1a-e5d8-41d3-b20e-7cc81a72eb83`, synced with
`sync-lovable.sh` (one normal commit, never a force-push).
