# Spokehouse Cycle Workshop — concept site

A concept one-page site for a made-up bike servicing and repair workshop
on Sydney Road, Brunswick (Melbourne), built to the studio playbook
(`../PLAYBOOK.md`). One call to action: **book a service**.

Live: https://spokehouse-cycles.lovable.app

> Spokehouse is not a real business. The phone number is in the ACMA
> fiction range, the email is `.example`, there are no reviews, and the
> booking ends on a ticket without sending anything.

## What's on the page

1. **Opening scene** — a bicycle wheel is laced spoke by spoke as you
   scroll (32 spokes, three-cross, in a wheelbuilder's order), trued to
   0.2 mm, then opens like an aperture onto the workshop photo.
   "Bikes, put right." Then "In by 9. Out by 5."
2. **The board** — four fixed-price services ($49 / $129 / $229 / $399)
   with what each includes and how long it takes; the tune-up is lit up.
   Small jobs as a chalkboard price list.
3. **Is it due?** — tick what the bike is doing; each tick explains
   itself and the card beside it recommends a service, on a four-step
   scale, with a button to book that one.
4. **How it works** — four job tickets that stack as you scroll.
5. **On the stand** — a pinned sideways reel of work, each photo tagged
   with a ticket number and the one number that mattered, ending on an
   open ticket: "Your bike, next."
6. **The workshop** — who they are (lit word by word), a whole bike laid
   out in parts, three numbers, and the house rules.
7. **Book in** — the next free drop-off worked out live ("Take this
   slot"), one-tap service chips, address, hours and FAQ.

Booking is always one tap away: header, floating bar (a rolling wheel on
desktop; Call + Book a service on phones), every price card, the
checker, the reel's last card and the footer.

## The booking

Four steps from `FLOW` in `src/site.config.ts`: service → bike →
drop-off morning (Tue–Sat, 8–9 am, real calendar) → details. It ends on
a ticket with a reference and **Add to calendar** (.ics). To make it
real, post the booking to a booking system or form service from
`confirm()` in `src/components/BookingSheet.tsx`.

## Run

```
bun install
bun run dev
```

Checks (against a build): `node test/qa.cjs`, `SITE=sh node test/audit.cjs`,
`node test/a11y-overlays.cjs`, `node test/hydration.cjs`,
`node test/menu-focus.cjs`, `node test/imgq.cjs`, `MODE=desktop|phone node test/smooth.cjs`.
