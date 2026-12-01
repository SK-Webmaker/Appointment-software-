# They pick a time, you approve

A third way to take bookings, between "straight in" and "consultation first".

## Where this came from

A beauty business on her free trial. She wants clients to see her menu and her
free times and pick one, but she wants to accept or decline each booking before
it is real, and to check it against everything else on her calendar first.
That is how the app she used before worked.

Kairo had two answers, and neither was hers:

    Straight in           client picks a time → booked → owner told
    Consultation first    client messages → owner books them by link (no menu, no times)
    What she wanted       client picks a time → time held → owner accepts or declines → client told

She turned on consultation-first to get the approval step, lost her menu, and
asked whether she could have it back.

## Switching it on

**Settings → Online booking → How clients book.** One choice, three options:

- **Straight in**: the default, unchanged.
- **They pick a time, you approve**: this feature.
- **They message you first**: consultation-first (docs/09-consultation-first.md).

Saving sets two stored switches, `approve_bookings` and `consult_mode`, so the
three options can never contradict each other. If both are somehow on,
consultation-first wins, because it closes the booking page and there is
nothing to approve. **Hold a requested time for** (`request_expiry_hours`,
default 48) appears under the approve option.

## What the client sees

The booking page is the normal page: menu, team, free times, details, consent
wording, patch-test step. Three things change:

- A note above their details: the business confirms every booking, and their
  time is held.
- No payment step. There is nothing to pay for until the business says yes.
- The button says **Send booking request**, and the screen after it says
  **Request sent!**, with what they asked for and "Not booked yet".

They get a "request received" message straight away, on the same channels a
booking confirmation would use. When the business answers, they get either
the ordinary booking confirmation and reminder, or a "we can't do that time"
message with the owner's note and a link to pick another time. If nobody
answers in time, they are told that too, once.

## What the owner gets

- **A phone notification**, "Booking request: Ava would like Cut & Finish on
  …", under the same switch as new bookings. If no phone receives it, an email
  goes to the business address instead.
- **A bar above every page**, "1 booking request waiting for your OK", with
  **Answer**, which jumps to the card.
- **A card at the top of the dashboard** for each request: who (new client or
  how many visits), when, with whom, the service and price, their notes and
  contact details, and the answer to "does this clash with anything?". That
  covers other appointments and blocked time, including busy time from their
  Google Calendar. Then **Accept** and **Decline**, plus Call, Text and Email.
- **The request in the calendar**, a dashed block where it would go. Tap it
  to answer.

Decline asks for an optional note ("could you do 2pm instead?"), which goes to
the client word for word.

## How it is built

A request is a row in `booking_requests`, not an appointment. That is the same
choice consultation invites made: an appointment that might not be real leaks
into counts, reminders, reports and the diary, and every one of those would
then have to learn to ignore it. Only an accepted request has an appointment
behind it.

- **The time is held.** `freeSlotsFor` treats a waiting request, and the patch
  test it needs, exactly like a time block. A second person cannot ask for the
  same time. The owner booking over it by hand is warned (overridable, like
  every other conflict).
- **Every check runs when they ask**, while the client is on the page to
  answer it: the slot, opening days, client booking rules, the safety gate,
  consent wording and patch-test timing. The validated booking is stored as
  the request's `payload`.
- **Accept runs the same code**. `placeOnlineBooking()` is what the public
  booking route calls; Accept calls it again with the stored payload. So an
  accepted request is the booking it would have been: client record, consent
  record, patch test, referral credit, attribution, confirmation and reminder.
  It differs in three ways only: no minimum-notice rule (the owner is saying
  yes knowingly), no online payment (nobody is on a checkout page), and no
  owner "new booking" alert (they just made it).
- **No client record until Accept.** A declined request leaves nobody in the
  client list.
- **One answer, once.** Accept and Decline both claim the row (`pending` →
  `deciding`) before acting, so a double tap or two devices cannot book twice.
  An Accept that fails (something else now in the diary, consent wording
  changed) puts the request back to waiting and says why, in the owner's
  terms.
- **Expiry.** On the minute tick, and before the list is read, a request past
  its hold or past its own time is retired, its time released, and the client
  told once.

## Deliberately not done

- **Deposits on requests.** A request takes no payment. Asking for money for
  something the business has not agreed to is the wrong way round. Deposits
  still apply to every booking that goes straight in.
- **Editing a request.** The owner accepts or declines it. To offer a
  different time, decline with a note, or book them yourself from the calendar.

Tests: `test/booking-requests.test.js`.
