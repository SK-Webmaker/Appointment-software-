Spokehouse Cycle Workshop — a CONCEPT site for a made-up bike servicing workshop on Sydney Road, Brunswick (Melbourne). Not a real business.

- All content lives in src/site.config.ts. Phone numbers are fiction-range (03) 5550 xxxx, the email is .example, and the footer and booking confirmation say it's a concept. Never add reviews, ratings, awards or claims about real customers.
- Photos are free Unsplash photos (public/images, see CREDITS.md). Never add AI images or Unsplash+ photos.
- One call to action: Book a service (BookingSheet, opened by any button via useBooking().openSheet()). It ends on a booking ticket with an .ics "Add to calendar"; nothing is sent. To make it real, post the booking to a form service or booking system in BookingSheet.confirm().
- Colours and fonts are tokens in src/styles.css (@theme): graphite neutrals with one hi-vis orange accent (#ff6a2b on dark, rust #b23a0b for text on light). Sofia Sans Extra Condensed for headings, Schibsted Grotesk for text, Martian Mono for small labels.
- Keep motion respectful of prefers-reduced-motion, animate only transform/opacity, and keep tap targets ≥ 44px.
