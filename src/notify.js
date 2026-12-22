// Appointment confirmations, reminders, payment receipts & review requests.
//
// Messages are queued in the `messages` table and delivered by a background
// scheduler. Providers are plain HTTPS APIs (no SDKs, keeping zero deps):
//   email → Resend  (settings: resend_api_key, notif_from_email)
//   sms   → chosen via `sms_provider`: clicksend | telnyx | twilio
//           clicksend → clicksend_username, clicksend_api_key, clicksend_from
//           telnyx    → telnyx_api_key, telnyx_from, telnyx_profile_id
//           twilio    → twilio_sid, twilio_token, twilio_from
// With no provider configured a message is marked `skipped` (never lost
// silently — the Messages page shows exactly what happened).
//
// SMS costs real money per message, so it is gated behind
// `sms_notifications_enabled` (default off) in addition to having a provider
// configured — a business opts in deliberately.
import crypto from 'node:crypto';
import { db, getSetting, setSetting, replyToAddress, publicUrl, emailSender } from './db.js';
import { forEachTenant, isMuted } from './tenant.js';
import { pushToOwner, pushConfigured } from './push.js';
import { renderEmail } from './email-html.js';
import { invoiceTotals, formatAbn } from './invoice-math.js';
import { trialEmailAllowed, trialEmailSent } from './trial.js';

// Overridable so the test suite can stand a local server in front of a
// provider and exercise the real network path — the same seam src/stripe.js
// already has. Production never sets these.
const RESEND_API = () => process.env.RESEND_API_BASE || 'https://api.resend.com';
const CLICKSEND_API = () => process.env.CLICKSEND_API_BASE || 'https://rest.clicksend.com/v3';

function money(cents) {
  const currency = getSetting('currency', '$') || '$';
  return `${currency}${((Number(cents) || 0) / 100).toFixed(2)}`;
}

const METHOD_LABELS = { card: 'Card', square: 'Square', cash: 'Cash', transfer: 'Bank transfer', other: 'Other', stripe: 'Card' };
const methodLabel = (m) => METHOD_LABELS[m] || (m ? m.charAt(0).toUpperCase() + m.slice(1) : '');

const fmtTime = (min) => {
  let h = Math.floor(min / 60), m = min % 60;
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
};
const fmtDate = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('en-US', {
  weekday: 'long', month: 'long', day: 'numeric',
});

// ── Receipts ───────────────────────────────────────────────────────────────
//
// A receipt is something a client files, forwards to an employer, or claims
// GST on — so it reads like a printed one: what it is and its number, the
// date, who it is for and from, each line with its price, the totals, and what
// was paid. With an ABN and a tax rate it is titled "Tax invoice".

const longDate = (d = new Date()) => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const stampDate = (stamp) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(stamp || ''));
  return m ? longDate(new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00`)) : longDate();
};
const taxLabel = (rate) => {
  const code = String(getSetting('currency_code', 'aud') || '').toLowerCase();
  return `${['aud', 'nzd'].includes(code) ? 'GST' : 'Tax'} (${Number(rate)}%)`;
};
const issuedBy = () => {
  const biz = getSetting('business_name', '');
  const abn = formatAbn(getSetting('business_abn', ''));
  return abn ? `${biz} · ABN ${abn}` : biz;
};
const bookingRef = (id) => `BK-${String(id).padStart(5, '0')}`;

/** The receipt for one payment against an invoice, with everything paid so far. */
export function invoiceReceipt(invoiceId, amountCents, method) {
  const inv = db.prepare(
    `SELECT i.*, TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')) AS client_name
     FROM invoices i LEFT JOIN clients c ON c.id = i.client_id WHERE i.id = ?`
  ).get(invoiceId);
  if (!inv) return null;
  const items = db.prepare('SELECT description, qty, unit_cents FROM invoice_items WHERE invoice_id = ? ORDER BY id').all(invoiceId);
  const pays = db.prepare('SELECT amount_cents, paid_at FROM payments WHERE invoice_id = ? ORDER BY paid_at, id').all(invoiceId);
  const t = invoiceTotals({
    subtotal_cents: items.reduce((n, it) => n + Math.round(it.qty * it.unit_cents), 0),
    discount_cents: inv.discount_cents || 0,
    tax_rate: Number(inv.tax_rate) || 0,
    tax_inclusive: inv.tax_inclusive,
    paid_cents: pays.reduce((n, p) => n + p.amount_cents, 0),
  });
  const earlier = Math.max(0, t.paid_cents - amountCents);
  const owing = Math.max(0, t.balance_cents);
  return {
    title: getSetting('business_abn', '').trim() && t.tax_cents > 0 ? 'Tax invoice' : 'Receipt',
    number: inv.number,
    paid: owing <= 0,
    meta: [['Date', stampDate(pays.at(-1)?.paid_at)], ['Billed to', inv.client_name], ['From', issuedBy()]],
    lines: items.map((it) => ({
      label: it.description || 'Item',
      sub: it.qty !== 1 ? `${it.qty} × ${money(it.unit_cents)}` : '',
      amount: money(Math.round(it.qty * it.unit_cents)),
    })),
    // GST inside the prices is said under the total, the way an Australian
    // tax invoice reads; GST added on top is a line that adds up to it.
    totals: t.tax_inclusive ? [
      ...(t.discount_cents ? [['Subtotal', money(t.subtotal_cents)], ['Discount', `−${money(t.discount_cents)}`]] : []),
      ['Total', money(t.total_cents), 'strong'],
      ...(t.tax_cents ? [[`Includes ${taxLabel(t.tax_rate)}`, money(t.tax_cents)]] : []),
    ] : [
      ...(t.discount_cents || t.tax_cents ? [['Subtotal', money(t.subtotal_cents)]] : []),
      ...(t.discount_cents ? [['Discount', `−${money(t.discount_cents)}`]] : []),
      ...(t.tax_cents ? [[taxLabel(t.tax_rate), money(t.tax_cents)]] : []),
      ['Total', money(t.total_cents), 'strong'],
    ],
    payments: [
      ...(earlier ? [['Paid earlier', money(earlier)]] : []),
      [`Paid · ${methodLabel(method)}`, money(amountCents)],
      owing > 0 ? ['Still to pay', money(owing), 'due'] : ['Balance', 'Paid in full', 'good'],
    ],
  };
}

/**
 * The receipt for money taken online at booking: a deposit, or the whole
 * booking paid up front. Which one is decided by the amount, because the same
 * return from checkout serves both.
 */
export function onlineReceipt(a, amountCents) {
  const services = db.prepare(
    `SELECT sv.name, sv.price_cents FROM appointment_services aps JOIN services sv ON sv.id = aps.service_id
     WHERE aps.appointment_id = ? ORDER BY aps.sort_order, aps.id`
  ).all(a.id);
  const total = services.reduce((n, s) => n + (s.price_cents || 0), 0);
  const full = total > 0 && amountCents >= total;
  const when = `${fmtDate(a.date)} at ${fmtTime(a.start_min)}${a.staff_name ? ` with ${a.staff_name}` : ''}`;
  const name = [a.first_name, a.client_last].filter(Boolean).join(' ');
  return {
    full,
    receipt: {
      title: full ? 'Receipt' : 'Deposit receipt',
      number: bookingRef(a.id),
      paid: true,
      meta: [['Date', longDate()], ['Billed to', name], ['From', issuedBy()]],
      lines: full
        ? services.map((s, i) => ({ label: s.name, sub: i === 0 ? when : '', amount: money(s.price_cents) }))
        : [{ label: `Deposit · ${a.service_name || 'Appointment'}`, sub: when, amount: money(amountCents) }],
      totals: [['Total', money(amountCents), 'strong']],
      payments: full
        ? [['Paid · Card, online', money(amountCents)], ['Balance', 'Paid in full', 'good']]
        : [['Paid · Card, online', money(amountCents)],
          total > amountCents ? ['Left to pay on the day', money(total - amountCents)] : ['On the day', 'Comes off your total', 'good']],
    },
  };
}

/** Local timestamp 'YYYY-MM-DD HH:MM' (string compare == time compare). */
function localStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function apptContext(apptId) {
  const a = db.prepare(
    `SELECT a.*, c.first_name, c.last_name AS client_last,
            c.email AS client_email, c.phone AS client_phone,
            s.name AS staff_name, sv.name AS service_name
     FROM appointments a
     LEFT JOIN clients c ON c.id = a.client_id
     LEFT JOIN staff s ON s.id = a.staff_id
     LEFT JOIN services sv ON sv.id = a.service_id
     WHERE a.id = ?`
  ).get(apptId);
  if (a) {
    // Combined label for multi-service bookings ("Colour + Blow Dry"); falls
    // back to the single primary service name.
    const names = db.prepare(
      `SELECT sv.name FROM appointment_services aps JOIN services sv ON sv.id = aps.service_id
       WHERE aps.appointment_id = ? ORDER BY aps.sort_order, aps.id`
    ).all(apptId).map((r) => r.name);
    if (names.length) a.service_name = names.join(' + ');
  }
  return a;
}

/**
 * Which channels a given message KIND should go out on, honouring the
 * per-type preference (Settings → Messages → Notifications: Email / SMS / Both) while
 * still gating SMS behind the master "Also send SMS" switch. If the preferred
 * channel isn't available (e.g. SMS chosen but the client has no phone, or SMS
 * is off), it falls back to whatever the client CAN receive so the message is
 * never silently dropped.
 */
function channelsFor(kind, email, phone, override = '') {
  // `override` is the owner picking a channel for this one message — "text her,
  // she never reads email" — which beats the standing setting for its kind.
  const saved = getSetting(`chan_${kind}`, 'email');
  const wanted = ['email', 'sms', 'both'].includes(override) ? override : saved;
  const pref = ['email', 'sms', 'both'].includes(wanted) ? wanted : 'email';
  const smsReady = Boolean(phone) && getSetting('sms_notifications_enabled', '0') === '1';
  const out = [];
  if (pref !== 'sms' && email) out.push(['email', email]);
  if (pref !== 'email' && smsReady) out.push(['sms', phone]);
  if (!out.length) { // preferred channel unavailable → fall back so it still sends
    if (email) out.push(['email', email]);
    else if (smsReady) out.push(['sms', phone]);
  }
  return out;
}

/** "12 hours" / "1 hour" / "2 days" — reads naturally in a sentence. */
function hoursLabel(h) {
  if (h >= 48 && h % 24 === 0) return `${h / 24} days`;
  if (h === 24) return '24 hours';
  return `${h} hour${h === 1 ? '' : 's'}`;
}

/**
 * The client's own cancel link for an appointment, minting the token on first
 * use. Empty when self-cancellation is switched off, which is what keeps the
 * link out of the message copy entirely rather than sending a dead one.
 */
export function cancelUrlFor(apptId, existingToken = '') {
  if (getSetting('client_cancel_enabled', '1') !== '1') return '';
  let token = existingToken;
  if (!token) {
    token = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE appointments SET cancel_token = ? WHERE id = ?').run(token, apptId);
  }
  const origin = publicUrl();
  return origin ? `${origin}/cancel/${token}` : `/cancel/${token}`;
}

// Builds {subject, body (plain text — used for SMS and as the email text
// fallback), html (branded email layout)} for every message kind.
function buildCopy(kind, a, extra = {}) {
  const biz = getSetting('business_name', 'us');
  const phone = getSetting('business_phone', '');
  const phoneLine = phone ? ` · ${phone}` : '';
  const when = a.date ? `${fmtDate(a.date)} at ${fmtTime(a.start_min)}` : '';
  const what = a.service_name || 'your appointment';
  const who = a.staff_name ? ` with ${a.staff_name}` : '';
  const name = a.first_name || 'there';
  const visitDetails = [
    ['Service', a.service_name || ''],
    ['With', a.staff_name || ''],
    ['When', when],
    ['Where', getSetting('business_address', '')],
  ];

  // Self-cancellation link + the notice period, so the deadline is stated
  // wherever a client might look for it rather than only on the booking page.
  const cancelUrl = extra.cancelUrl || '';
  const windowHrs = Number(getSetting('cancel_window_hours', '12')) || 0;
  const noticeText = windowHrs
    ? `You can cancel online up to ${hoursLabel(windowHrs)} before your appointment. After that, please call${phone ? ` us on ${phone}` : ''} so we can fill the slot.`
    : 'You can cancel online any time before your appointment.';

  if (kind === 'confirmation') {
    // Two optional notes in the owner's words: one typed for this booking
    // ("can't wait to see you, bring your inspo pics!"), and the standing one
    // every confirmation carries (Settings → Messages: "please come with clean
    // lashes, no mascara"). The personal one goes first.
    const personal = String(extra.message || '').trim().slice(0, 600);
    const standing = String(getSetting('confirm_note', '') || '').trim().slice(0, 600);
    const notes = [
      personal && { title: `A message from ${biz}`, text: personal },
      standing && { title: 'Before your appointment', text: standing },
    ].filter(Boolean);
    return {
      subject: `Booking confirmed: ${what} on ${fmtDate(a.date)}`,
      body: `Hi ${name},\n\nYou're booked for ${what}${who} on ${when}.`
        + notes.map((n) => `\n\n${n.text}`).join('')
        + (cancelUrl ? `\n\nNeed to cancel? ${cancelUrl}\n${noticeText}` : '')
        + `\n\nSee you soon!\n${biz}${phoneLine}`,
      html: renderEmail({
        heading: 'Your booking is confirmed',
        greeting: `Hi ${name},`,
        paragraphs: ['Your appointment is locked in. Here are the details:'],
        details: visitDetails,
        notes,
        ...(cancelUrl ? { cta: { label: 'Cancel this appointment', url: cancelUrl } } : {}),
        footNote: cancelUrl
          ? noticeText
          : (phone ? `Need to change it? Call us on ${phone}.` : ''),
      }),
    };
  }
  if (kind === 'reminder') {
    // The reminder is the one message worth turning into a question.
    //
    // "Here is your appointment" gets read and forgotten. "Are you still
    // coming?" gets answered, and an answer either way is worth money: a yes
    // makes the no-show less likely, and a no arrives while the slot can still
    // be sold. So when confirmations are on, the ask is the headline and the
    // cancel link stops being the only thing to click.
    const asking = extra.confirmRequested && cancelUrl;
    if (asking) {
      return {
        subject: `Still on for ${fmtDate(a.date)}? — ${what}`,
        body: `Hi ${name},\n\nYou're booked for ${what}${who} on ${when}.`
          + `\n\nJust tap to let us know either way: ${cancelUrl}`
          + `\n\nIf you can't make it, the same link cancels it and frees the time for somebody else.`
          + `\n\n${biz}${phoneLine}`,
        html: renderEmail({
          heading: 'Are we still seeing you?',
          greeting: `Hi ${name},`,
          paragraphs: ['One tap either way, and we\'ll know where we stand:'],
          details: visitDetails,
          cta: { label: "Yes, I'll be there", url: cancelUrl },
          footNote: `Can't make it? The same link cancels it. ${noticeText}`,
        }),
      };
    }
    return {
      subject: `Reminder: ${what} on ${fmtDate(a.date)}`,
      body: `Hi ${name},\n\nA friendly reminder about ${what}${who} on ${when}.`
        + (cancelUrl ? `\n\nCan't make it? ${cancelUrl}\n${noticeText}` : `\n\nNeed to change it? Call us on ${phone || 'our usual number'}.`)
        + `\n\n${biz}`,
      html: renderEmail({
        heading: 'See you soon!',
        greeting: `Hi ${name},`,
        paragraphs: ['A friendly reminder about your upcoming visit:'],
        details: visitDetails,
        ...(cancelUrl ? { cta: { label: "Can't make it? Cancel here", url: cancelUrl } } : {}),
        footNote: cancelUrl ? noticeText : (phone ? `Running late or need to reschedule? Call us on ${phone}.` : ''),
      }),
    };
  }
  if (kind === 'reschedule') {
    // The old time is the whole point of this message: a client who only reads
    // the new one can't tell whether anything actually moved, and will still
    // turn up when they always did.
    const wasWhen = extra.fromDate
      ? `${fmtDate(extra.fromDate)} at ${fmtTime(extra.fromStart)}`
      : 'its previous time';
    return {
      subject: `Moved: ${what} is now ${fmtDate(a.date)} at ${fmtTime(a.start_min)}`,
      body: `Hi ${name},\n\nWe've moved your appointment.\n\nWas: ${wasWhen}\nNow: ${when}\n\n${what}${who}.`
        + (cancelUrl ? `\n\nIf the new time doesn't suit, you can cancel here: ${cancelUrl}\n${noticeText}` : '')
        + (phone ? `\n\nAny trouble, call us on ${phone}.` : '')
        + `\n\n${biz}`,
      html: renderEmail({
        heading: 'Your appointment has moved',
        greeting: `Hi ${name},`,
        paragraphs: [`This was booked for <b>${wasWhen}</b>. It's now at the time below — everything else is the same.`],
        details: visitDetails,
        ...(cancelUrl ? { cta: { label: "New time doesn't suit? Cancel here", url: cancelUrl } } : {}),
        footNote: phone ? `Need a different time instead? Call us on ${phone} and we'll sort it.` : noticeText,
      }),
    };
  }
  if (kind === 'cancellation') {
    const byClient = extra.by === 'client';
    return {
      subject: `Cancelled: ${what} on ${fmtDate(a.date)}`,
      body: `Hi ${name},\n\n${byClient ? 'Your appointment has been cancelled as requested' : `We've had to cancel your appointment`}: ${what}${who} on ${when}.\n\n`
        + `You haven't been charged.${phone ? ` To rebook, call us on ${phone}.` : ' Book again any time.'}\n\n${biz}`,
      html: renderEmail({
        heading: 'Your appointment is cancelled',
        greeting: `Hi ${name},`,
        paragraphs: [byClient
          ? "That's done. Your appointment has been cancelled and the time released."
          : "We're sorry, we've had to cancel this appointment. Nothing has been charged."],
        details: visitDetails,
        ...(extra.bookUrl ? { cta: { label: 'Book another time', url: extra.bookUrl } } : {}),
        footNote: phone ? `Want a different time? Call us on ${phone} and we'll sort it.` : '',
      }),
    };
  }
  if (kind === 'owner_cancellation') {
    const clientName = [a.first_name, a.client_last].filter(Boolean).join(' ') || 'A client';
    const contact = [a.client_phone, a.client_email].filter(Boolean).join(' · ');
    const byClient = extra.by === 'client';
    return {
      subject: `Cancelled: ${clientName}, ${what} on ${fmtDate(a.date)}`,
      body: `${byClient ? `${clientName} cancelled online` : 'Appointment cancelled'}\n\n${what}${who}\n${when}${contact ? `\nContact: ${contact}` : ''}\n\nThe slot is free again and back on your booking page.\n${biz}`,
      html: renderEmail({
        heading: byClient ? 'A client cancelled' : 'Appointment cancelled',
        paragraphs: [byClient
          ? `${clientName} cancelled this appointment online. The slot is free again and already back on your booking page.`
          : 'This appointment has been cancelled. The slot is free again and already back on your booking page.'],
        details: [
          ['Customer', clientName],
          ['Contact', contact],
          ['Service', a.service_name || ''],
          ['With', a.staff_name || ''],
          ['Was booked for', when],
        ],
        footNote: 'It stays on your calendar marked Cancelled, so the history is intact.',
      }),
    };
  }
  if (kind === 'receipt') {
    if (extra.isDeposit) {
      const { full, receipt } = onlineReceipt(a, extra.amountCents);
      return full ? {
        subject: `Receipt ${receipt.number}: ${money(extra.amountCents)} paid · ${biz}`,
        body: `Hi ${name},\n\nThank you — your ${what}${who} on ${when} is paid in full (${money(extra.amountCents)}). Receipt ${receipt.number}.\n\nSee you soon!\n${biz}${phoneLine}`,
        html: renderEmail({
          heading: 'Paid in full, thank you',
          greeting: `Hi ${name},`,
          paragraphs: ['Your booking is paid and confirmed. Here is your receipt — there is nothing to pay on the day.'],
          receipt,
          footNote: 'Questions about this receipt? Just reply to this email.',
        }),
      } : {
        subject: `Deposit receipt ${receipt.number}: ${money(extra.amountCents)} · ${biz}`,
        body: `Hi ${name},\n\nWe've received your ${money(extra.amountCents)} deposit for ${what}${who} on ${when}. It comes off your total when you visit. Receipt ${receipt.number}.\n\nSee you soon!\n${biz}${phoneLine}`,
        html: renderEmail({
          heading: 'Deposit received',
          greeting: `Hi ${name},`,
          paragraphs: ['Your deposit is in and your appointment is secured. It comes off your total on the day.'],
          receipt,
          footNote: 'Questions about this receipt? Just reply to this email.',
        }),
      };
    }
    const paidInFull = !(extra.balanceCents > 0);
    const receipt = extra.invoiceId ? invoiceReceipt(extra.invoiceId, extra.amountCents, extra.method) : null;
    return {
      subject: `${[receipt?.title === 'Tax invoice' ? 'Tax invoice' : 'Receipt', a.invoiceNumber].filter(Boolean).join(' ')}: ${money(extra.amountCents)} paid · ${biz}`,
      body: `Hi ${name},\n\nThis confirms your payment of ${money(extra.amountCents)} (${methodLabel(extra.method)}) for ${what}${who}.${paidInFull ? '\nPaid in full. Thank you!' : `\nRemaining balance: ${money(extra.balanceCents)}`}\n\n${biz}${phoneLine}`,
      html: renderEmail({
        heading: paidInFull ? 'Paid in full, thank you' : 'Payment received',
        greeting: `Hi ${name},`,
        paragraphs: [paidInFull ? 'Thanks for coming in. Here is your receipt for your records.' : 'Thank you for your payment. Here is your receipt, with what is still to pay.'],
        ...(receipt ? { receipt } : {
          details: [
            ['Amount paid', money(extra.amountCents)],
            ['Method', methodLabel(extra.method)],
            ['Invoice', a.invoiceNumber || ''],
            paidInFull ? ['Balance', 'Paid in full'] : ['Balance remaining', money(extra.balanceCents)],
          ],
        }),
        footNote: 'Questions about this receipt? Just reply to this email.',
      }),
    };
  }
  if (kind === 'owner_new_booking' && extra.movedFrom) {
    // A client moving their own booking is one event, not a cancellation and a
    // new booking: it says where it went and where it was.
    const clientName = [a.first_name, a.client_last].filter(Boolean).join(' ') || 'A client';
    const contact = [a.client_phone, a.client_email].filter(Boolean).join(' · ');
    const was = `${fmtDate(extra.movedFrom.date)} at ${fmtTime(extra.movedFrom.start_min)}`;
    return {
      subject: `Moved: ${clientName}, ${what} to ${fmtDate(a.date)}`,
      body: `${clientName} moved their booking online\n\n${what}${who}\nNow: ${when}\nWas: ${was}${contact ? `\nContact: ${contact}` : ''}\n\nYour calendar already shows the new time.\n${biz}`,
      html: renderEmail({
        heading: 'A client moved their booking',
        paragraphs: [`${clientName} moved their appointment online. Your calendar already shows the new time:`],
        details: [
          ['Customer', clientName],
          ['Contact', contact],
          ['Service', a.service_name || ''],
          ['With', a.staff_name || ''],
          ['Now', when],
          ['Was', was],
        ],
        footNote: 'You get these because new-booking alerts are on (Settings → Messages → Notifications).',
      }),
    };
  }
  if (kind === 'owner_new_booking') {
    const clientName = [a.first_name, a.client_last].filter(Boolean).join(' ') || 'A new client';
    const contact = [a.client_phone, a.client_email].filter(Boolean).join(' · ');
    return {
      subject: `New booking: ${clientName}, ${what} on ${fmtDate(a.date)}`,
      body: `New online booking\n\n${clientName}\n${what}${who}\n${when}${contact ? `\nContact: ${contact}` : ''}\n\nIt's already on your calendar.\n${biz}`,
      html: renderEmail({
        heading: 'New booking received',
        paragraphs: [`${clientName} just booked online. It's already on your calendar:`],
        details: [
          ['Customer', clientName],
          ['Contact', contact],
          ['Service', a.service_name || ''],
          ['With', a.staff_name || ''],
          ['When', when],
        ],
        footNote: 'You get these because new-booking alerts are on (Settings → Messages → Notifications).',
      }),
    };
  }
  if (kind === 'review_request') {
    // The second ask, two days on, for somebody who never opened the first.
    // Shorter and apologetic rather than louder — the first one worked or it
    // did not, and repeating it at volume is how a salon gets muted. There is
    // never a third.
    if (extra.chase) {
      return {
        subject: `One quick thing — how was ${what}?`,
        body: `Hi ${name},\n\nSorry to ask twice. If you have half a minute, we'd really value a rating:\n${extra.reviewUrl}`
          + `\n\nAnd if not, no bother at all — thanks for coming in.\n\n${biz}`,
        html: renderEmail({
          heading: 'Half a minute?',
          greeting: `Hi ${name},`,
          paragraphs: [`Sorry to ask twice. If you have a moment we'd really value a rating on ${what} — and if not, no bother at all.`],
          cta: { label: 'Rate your visit', url: extra.reviewUrl },
        }),
      };
    }
    return {
      subject: `How was your visit to ${biz}?`,
      body: `Hi ${name},\n\nThanks for visiting ${biz} for ${what}${who}. We'd love to hear how it went. It takes 30 seconds:\n${extra.reviewUrl}\n\n${biz}`,
      html: renderEmail({
        heading: 'How did we do?',
        greeting: `Hi ${name},`,
        paragraphs: [`Thanks for visiting us for ${what}${who}. Your feedback takes 30 seconds and means a lot to a small business.`],
        cta: { label: 'Rate your visit', url: extra.reviewUrl },
      }),
    };
  }
  return { subject: '', body: '', html: '' };
}

const insMessage = () => db.prepare(
  `INSERT INTO messages (appointment_id, client_id, channel, kind, to_addr, subject, body, html, status, send_after)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`
);

/**
 * Queue confirmation (sent immediately) and reminder (sent N hours before
 * start) for an appointment, on every channel the client can receive.
 */
export function queueAppointmentMessages(apptId, { confirmation = true, reminder = true, channels = '', message = '' } = {}) {
  const a = apptContext(apptId);
  if (!a || !a.client_id) return;
  if (!['booked', 'confirmed'].includes(a.status)) return;

  const now = localStamp();
  const ins = insMessage();
  // One link per appointment, reused by the confirmation and the reminder so a
  // client can cancel from whichever message they still have.
  const cancelUrl = cancelUrlFor(a.id, a.cancel_token);

  if (confirmation && getSetting('confirm_enabled', '1') === '1') {
    const copy = buildCopy('confirmation', a, { cancelUrl, message });
    for (const [channel, to] of channelsFor('confirmation', a.client_email, a.client_phone, channels)) {
      ins.run(a.id, a.client_id, channel, 'confirmation', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);
    }
  }

  if (reminder && getSetting('reminders_enabled', '1') === '1') {
    const hours = Number(getSetting('reminder_hours', '24')) || 24;
    const start = new Date(`${a.date}T00:00:00`);
    start.setMinutes(a.start_min - hours * 60);
    const sendAfter = localStamp(start);
    if (sendAfter > now) { // don't remind about appointments that are (nearly) now
      // Off by default. Asking a question changes what the salon is saying to
      // its clients, and that is the owner's decision, not a default somebody
      // discovers after it has gone out to two hundred people.
      const copy = buildCopy('reminder', a, {
        cancelUrl,
        confirmRequested: getSetting('confirm_requests_enabled', '0') === '1',
      });
      for (const [channel, to] of channelsFor('reminder', a.client_email, a.client_phone)) {
        ins.run(a.id, a.client_id, channel, 'reminder', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', sendAfter);
      }
    }
  }
}

/**
 * The owner pressing "Send reminder" on a booking: the same reminder the
 * schedule sends, going out now on the channel they picked. It doesn't
 * replace the scheduled one. Returns how many messages were queued.
 */
export function queueReminderNow(apptId, { channels = '' } = {}) {
  const a = apptContext(apptId);
  if (!a || !a.client_id) return 0;
  const cancelUrl = cancelUrlFor(a.id, a.cancel_token);
  const copy = buildCopy('reminder', a, {
    cancelUrl,
    confirmRequested: getSetting('confirm_requests_enabled', '0') === '1',
  });
  const ins = insMessage();
  const now = localStamp();
  let sent = 0;
  for (const [channel, to] of channelsFor('reminder', a.client_email, a.client_phone, channels)) {
    ins.run(a.id, a.client_id, channel, 'reminder', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);
    sent++;
  }
  return sent;
}

/**
 * Alert the business owner by email the moment a customer books online.
 * Goes to the business's own email address (Settings → business email),
 * always by email (never SMS — no per-text cost for an internal alert).
 * Off if `owner_notify_enabled` is '0' or no business email is set. Only the
 * public booking route calls this — staff bookings don't alert the owner,
 * they made them.
 */
export function queueOwnerNotification(apptId, { movedFrom = null } = {}) {
  if (getSetting('owner_notify_enabled', '1') !== '1') return;
  const to = getSetting('business_email', '');
  if (!to) return;
  const a = apptContext(apptId);
  if (!a) return;

  const copy = buildCopy('owner_new_booking', a, { movedFrom });
  insMessage().run(a.id, a.client_id || null, 'email', 'owner_new_booking', to, copy.subject, copy.body, copy.html, localStamp());
}

// ── Booking requests: they pick a time, you approve ─────────────────────────
// docs/15-approve-bookings.md. A request has no appointment behind it until the
// owner accepts it, so these read the request row rather than apptContext().
// Accept itself sends nothing from here: the booking it creates gets the same
// confirmation and reminder as every other booking.

function requestContext(r) {
  const ids = String(r.service_ids || '').split(',').map(Number).filter(Boolean);
  const rows = ids.length
    ? db.prepare(`SELECT id, name FROM services WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    : [];
  const names = new Map(rows.map((x) => [x.id, x.name]));
  return {
    service: ids.map((i) => names.get(i)).filter(Boolean).join(' + ') || 'your appointment',
    staff: db.prepare('SELECT name FROM staff WHERE id = ?').get(r.staff_id)?.name || '',
    when: `${fmtDate(r.date)} at ${fmtTime(r.start_min)}`,
  };
}

function requestCopy(kind, r, { bookUrl = '' } = {}) {
  const c = requestContext(r);
  const biz = getSetting('business_name', 'us');
  const phone = getSetting('business_phone', '');
  const phoneLine = phone ? ` · ${phone}` : '';
  const name = r.first_name || 'there';
  const who = c.staff ? ` with ${c.staff}` : '';
  const details = [['Service', c.service], ['With', c.staff], ['When', c.when]];
  if (kind === 'request_received') {
    return {
      subject: `Request received: ${c.service} on ${fmtDate(r.date)}`,
      body: `Hi ${name},\n\nThanks! Your request for ${c.service}${who} on ${c.when} is with ${biz}.`
        + ' Your time is held while they confirm it, and we\'ll message you as soon as they do.'
        + `\n\nIt isn't booked until then.\n\n${biz}${phoneLine}`,
      html: renderEmail({
        heading: 'Request received',
        greeting: `Hi ${name},`,
        paragraphs: [
          `Thanks! Your request is with ${biz}. Your time is held while they confirm it, and we'll message you as soon as they do.`,
          "It isn't booked until then.",
        ],
        details,
      }),
    };
  }
  if (kind === 'request_declined') {
    const note = String(r.decline_note || '').trim();
    return {
      subject: `About your request for ${fmtDate(r.date)}`,
      body: `Hi ${name},\n\nSorry, ${biz} can't do ${c.service} on ${c.when}.`
        + (note ? `\n\n"${note}"` : '')
        + (bookUrl ? `\n\nYou're welcome to pick another time: ${bookUrl}` : '')
        + `\n\n${biz}${phoneLine}`,
      html: renderEmail({
        heading: "We can't do that time",
        greeting: `Hi ${name},`,
        paragraphs: [
          `Sorry, ${biz} can't do ${c.service} on ${c.when}.`,
          ...(note ? [`"${note}"`] : []),
          ...(bookUrl ? ["You're welcome to pick another time."] : []),
        ],
        ...(bookUrl ? { cta: { label: 'Pick another time', url: bookUrl } } : {}),
      }),
    };
  }
  // request_expired
  return {
    subject: `About your request for ${fmtDate(r.date)}`,
    body: `Hi ${name},\n\nSorry, ${biz} wasn't able to confirm ${c.service} on ${c.when} in time, so that time has been released.`
      + (bookUrl ? `\n\nYou're welcome to pick another time: ${bookUrl}` : '')
      + `\n\n${biz}${phoneLine}`,
    html: renderEmail({
      heading: "We couldn't confirm in time",
      greeting: `Hi ${name},`,
      paragraphs: [
        `Sorry, ${biz} wasn't able to confirm ${c.service} on ${c.when} in time, so that time has been released.`,
        ...(bookUrl ? ["You're welcome to pick another time."] : []),
      ],
      ...(bookUrl ? { cta: { label: 'Pick another time', url: bookUrl } } : {}),
    }),
  };
}

/**
 * Tell the client where their request stands: received, declined, or not
 * answered in time. Same channels as a booking confirmation, so a business
 * that confirms by text tells people about their request by text too.
 */
export function queueRequestMessage(kind, r, { bookUrl = '' } = {}) {
  if (!r || !['request_received', 'request_declined', 'request_expired'].includes(kind)) return 0;
  const copy = requestCopy(kind, r, { bookUrl });
  const ins = insMessage();
  const now = localStamp();
  let n = 0;
  for (const [channel, to] of channelsFor('confirmation', r.email, r.phone)) {
    ins.run(null, r.client_id || null, channel, kind, to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);
    n++;
  }
  return n;
}

/**
 * The owner's inbox copy of a new request, for when their phone did not get
 * the alert. Always email, like the new-booking alert.
 */
export function queueOwnerRequestNotification(r, { appUrl = '' } = {}) {
  if (getSetting('owner_notify_enabled', '1') !== '1') return;
  const to = getSetting('business_email', '');
  if (!to || !r) return;
  const c = requestContext(r);
  const clientName = [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Someone';
  const contact = [r.phone, r.email].filter(Boolean).join(' · ');
  const subject = `Booking request: ${clientName}, ${c.service} on ${fmtDate(r.date)}`;
  const body = `New booking request\n\n${clientName}\n${c.service}${c.staff ? ` with ${c.staff}` : ''}\n${c.when}`
    + (contact ? `\nContact: ${contact}` : '')
    + (r.notes ? `\nNotes: ${r.notes}` : '')
    + `\n\nThe time is held for them. Accept or decline it in Kairo${appUrl ? `: ${appUrl}` : ''}.`
    + `\n${getSetting('business_name', '')}`;
  const html = renderEmail({
    heading: 'New booking request',
    paragraphs: [`${clientName} would like to book. The time is held for them until you accept or decline.`],
    details: [['Customer', clientName], ['Contact', contact], ['Service', c.service], ['With', c.staff], ['When', c.when],
      ...(r.notes ? [['Notes', r.notes]] : [])],
    ...(appUrl ? { cta: { label: 'Accept or decline', url: appUrl } } : {}),
    footNote: 'You get these because new-booking alerts are on (Settings → Messages → Notifications).',
  });
  insMessage().run(null, r.client_id || null, 'email', 'owner_booking_request', to, subject, body, html, localStamp());
}

/**
 * Queue a payment receipt (sent immediately) for whichever appointment an
 * invoice is linked to. amountCents is the amount of THIS payment;
 * balanceCents is what (if anything) remains owed after it.
 */
export function queueReceiptMessage(invoiceId, { amountCents, method, balanceCents }) {
  if (getSetting('receipts_enabled', '1') !== '1') return;
  const inv = db.prepare(
    `SELECT i.number, i.appointment_id, i.client_id,
            c.first_name, c.email AS client_email, c.phone AS client_phone
     FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.id = ?`
  ).get(invoiceId);
  if (!inv || !inv.client_id) return;

  // Reuse appointment context for service/staff naming when there is one;
  // walk-in / non-appointment invoices still get a receipt with less detail.
  const a = inv.appointment_id ? apptContext(inv.appointment_id) : null;
  const ctx = a || { first_name: inv.first_name, client_email: inv.client_email, client_phone: inv.client_phone, date: '', start_min: 0 };

  const channels = channelsFor('receipt', inv.client_email || ctx.client_email, inv.client_phone || ctx.client_phone);
  if (!channels.length) return;

  const copy = buildCopy('receipt', { ...ctx, invoiceNumber: inv.number }, { amountCents, method, balanceCents, invoiceId });
  const now = localStamp();
  const ins = insMessage();
  for (const [channel, to] of channels) {
    ins.run(inv.appointment_id || null, inv.client_id, channel, 'receipt', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);
  }
}

/** Queue a receipt for an online deposit (no invoice exists yet at booking time). */
export function queueDepositReceipt(apptId, amountCents) {
  if (getSetting('receipts_enabled', '1') !== '1') return;
  const a = apptContext(apptId);
  if (!a || !a.client_id) return;
  const channels = channelsFor('receipt', a.client_email, a.client_phone);
  if (!channels.length) return;

  const copy = buildCopy('receipt', a, { amountCents, isDeposit: true });
  const now = localStamp();
  const ins = insMessage();
  for (const [channel, to] of channels) {
    ins.run(a.id, a.client_id, channel, 'receipt', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);
  }
}

/**
 * Queue a review request for a just-completed appointment, sent
 * `review_delay_hours` after the visit (default 1h — not the instant they
 * stand up, but same-day while it's fresh). Generates a one-time review link
 * token if the appointment doesn't already have one.
 */
export function queueReviewRequest(apptId) {
  if (getSetting('review_requests_enabled', '1') !== '1') return;
  const a = apptContext(apptId);
  if (!a || !a.client_id || a.status !== 'completed') return;
  if (db.prepare('SELECT 1 FROM reviews WHERE appointment_id = ?').get(apptId)) return; // already reviewed

  const channels = channelsFor('review_request', a.client_email, a.client_phone);
  if (!channels.length) return;

  let token = a.review_token;
  if (!token) {
    token = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE appointments SET review_token = ? WHERE id = ?').run(token, apptId);
  }
  const origin = publicUrl();
  const reviewUrl = origin ? `${origin}/review/${token}` : `/review/${token}`;

  const delayHours = Number(getSetting('review_delay_hours', '1')) || 0;
  const sendAfter = localStamp(new Date(Date.now() + delayHours * 60 * 60 * 1000));

  const copy = buildCopy('review_request', a, { reviewUrl });
  const ins = insMessage();
  for (const [channel, to] of channels) {
    ins.run(a.id, a.client_id, channel, 'review_request', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', sendAfter);
  }
}

/**
 * The one follow-up, two days later, for people who never opened the first.
 *
 * One, and only for the ones who did not look. Asking again at volume is how a
 * salon gets muted, and asking somebody who already left a review is how it
 * gets a bad one. There is deliberately no third message and no setting to add
 * one — the answer to "the reminders aren't working" is better copy, not more
 * of them.
 *
 * Off until the owner switches it on, like everything else that speaks without
 * being asked.
 */
export function chaseReviews({ now = new Date() } = {}) {
  if (getSetting('review_requests_enabled', '1') !== '1') return { queued: 0, reason: 'off' };
  if (getSetting('review_chase_enabled', '0') !== '1') return { queued: 0, reason: 'off' };

  const due = db.prepare(
    `SELECT a.id FROM appointments a
      WHERE a.status = 'completed'
        AND a.review_token != ''
        AND a.review_opened_at = ''
        AND a.review_chased_at = ''
        AND NOT EXISTS (SELECT 1 FROM reviews rv WHERE rv.appointment_id = a.id)
        AND EXISTS (SELECT 1 FROM messages m
                     WHERE m.appointment_id = a.id AND m.kind = 'review_request' AND m.status = 'sent'
                       AND m.sent_at != '' AND m.sent_at <= datetime('now', '-2 days'))
      ORDER BY a.id LIMIT 50`
  ).all();

  const ins = insMessage();
  const sendAfter = localStamp(now);
  let queued = 0;
  for (const row of due) {
    const a = apptContext(row.id);
    if (!a || !a.client_id) continue;
    const channels = channelsFor('review_request', a.client_email, a.client_phone);
    if (!channels.length) continue;
    // Claimed before anything is queued, so a failure halfway costs one nudge
    // rather than sending the same person two.
    const claim = db.prepare(
      "UPDATE appointments SET review_chased_at = datetime('now') WHERE id = ? AND review_chased_at = ''"
    ).run(row.id);
    if (!claim.changes) continue;

    const origin = publicUrl();
    const reviewUrl = origin ? `${origin}/review/${a.review_token}` : `/review/${a.review_token}`;
    const copy = buildCopy('review_request', a, { reviewUrl, chase: true });
    for (const [channel, to] of channels) {
      ins.run(a.id, a.client_id, channel, 'review_request', to, copy.subject, copy.body,
        channel === 'email' ? copy.html : '', sendAfter);
    }
    queued++;
  }
  return { queued };
}

/**
 * Tell both sides an appointment is off — the client gets a confirmation that
 * it's really cancelled, the owner gets an alert so a freed slot never goes
 * unnoticed. Sent whoever cancelled, so neither side is ever left guessing.
 */
export function queueCancellationMessages(apptId, { by = 'owner', notifyClient = true, holdSeconds = 0, notifyOwner = true } = {}) {
  const a = apptContext(apptId);
  if (!a) return;
  const ins = insMessage();
  const now = localStamp();
  // The client's message can be held back for a moment so an undo can catch it.
  // The owner's own copy is never held — it is the record that it happened.
  const clientAfter = holdSeconds > 0 ? localStamp(new Date(Date.now() + holdSeconds * 1000)) : now;
  const origin = publicUrl();

  // → the client, unless the owner chose to tell them in person. A client who
  // cancelled themselves always gets the confirmation: they asked for it.
  if (notifyClient && a.client_id && getSetting('confirm_enabled', '1') === '1') {
    const copy = buildCopy('cancellation', a, { by, bookUrl: origin ? `${origin}/book` : '' });
    for (const [channel, to] of channelsFor('confirmation', a.client_email, a.client_phone)) {
      ins.run(a.id, a.client_id, channel, 'cancellation', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', clientAfter);
    }
  }

  // → the owner, by email only (an internal alert should never cost a text).
  // A client's cancellation goes to the owner's phone first, and the caller
  // asks for this email only if the phone did not get it.
  if (notifyOwner) queueOwnerCancellation(apptId, { by });
}

/** The owner's own record that an appointment is off. Email only; never a text. */
export function queueOwnerCancellation(apptId, { by = 'owner' } = {}) {
  const a = apptContext(apptId);
  if (!a) return;
  const ownerTo = getSetting('business_email', '');
  if (ownerTo && getSetting('owner_notify_enabled', '1') === '1') {
    const copy = buildCopy('owner_cancellation', a, { by });
    insMessage().run(a.id, a.client_id || null, 'email', 'owner_cancellation', ownerTo, copy.subject, copy.body, copy.html, localStamp());
  }
}

/** Drop queued messages for an appointment (cancelled / rescheduled). */
export function cancelQueuedMessages(apptId) {
  db.prepare(
    "UPDATE messages SET status = 'skipped', detail = 'Appointment changed or cancelled' WHERE appointment_id = ? AND status = 'queued'"
  ).run(apptId);
}

/** Re-queue reminders after a reschedule. */
export function requeueAppointmentMessages(apptId) {
  cancelQueuedMessages(apptId);
  queueAppointmentMessages(apptId, { confirmation: false, reminder: true });
}

/**
 * Tell the client their appointment has moved.
 *
 * Kept apart from the confirmation on purpose. Re-sending "you're booked for
 * Tuesday" to someone who already had Monday reads as a duplicate, not a
 * change — they skim it, see a booking they already knew about, and turn up on
 * Monday. This message leads with what it used to be.
 *
 * Call it AFTER requeueAppointmentMessages, which skips everything still
 * queued — otherwise this notice is swept away with the stale reminder.
 */
export function queueRescheduleMessage(apptId, { from = null, channels = '' } = {}) {
  const a = apptContext(apptId);
  if (!a || !a.client_id) return 0;
  if (!['booked', 'confirmed'].includes(a.status)) return 0;
  if (getSetting('confirm_enabled', '1') !== '1') return 0;

  const cancelUrl = cancelUrlFor(a.id, a.cancel_token);
  const copy = buildCopy('reschedule', a, {
    cancelUrl, fromDate: from?.date || '', fromStart: from?.start_min ?? 0,
  });
  const ins = insMessage();
  const now = localStamp();
  let sent = 0;
  for (const [channel, to] of channelsFor('confirmation', a.client_email, a.client_phone, channels)) {
    ins.run(a.id, a.client_id, channel, 'reschedule', to, copy.subject, copy.body, channel === 'email' ? copy.html : '', now);
    sent++;
  }
  return sent;
}

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------

/**
 * @param {Array} attachments  [{ filename, content: Buffer }] — used by the
 *   backup, which posts the salon's own database to the owner's inbox.
 */
/**
 * Is this a usable sending address?
 *
 * Deliberately strict rather than clever: the characters excluded here are the
 * ones that break the From header itself, and a trailing space is the single
 * most common way this gets saved wrong.
 */
export function looksLikeEmail(v) {
  return /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i.test(String(v || '').trim());
}

/**
 * Build the From header.
 *
 * The display name has to be quoted. "Cut & Colour (Kew)" and "Hair by Sha,
 * Camberwell" are ordinary salon names and both produce an invalid header
 * unquoted — the comma reads as an address separator, the parentheses as a
 * comment — and then every single email that business sends is rejected.
 */
export function fromHeader(name, address) {
  const addr = String(address || '').trim();
  const display = String(name || '').trim();
  if (!display) return addr;
  return `"${display.replace(/[\\"]/g, (ch) => `\\${ch}`)}" <${addr}>`;
}

// `sender`, `fromName` and `replyTo` are the salon's own unless a caller says
// otherwise. Only src/feedback.js does: its email is to Kairo, not to a client.
export async function sendEmail(to, subject, body, html = '', {
  attachments = [], sender = emailSender(), fromName = getSetting('business_name', 'Bookings'),
  replyTo = replyToAddress(), signal = undefined,
} = {}) {
  if (!sender) return { ok: false, skipped: true, detail: 'Email not configured (add a Resend API key + from address in Settings → Messages)' };
  const { key, from, shared } = sender;
  // Catch a malformed address here rather than letting Resend answer with a
  // 422 that names no setting and tells the owner nothing they can act on.
  if (!looksLikeEmail(from)) {
    return shared
      ? { ok: false, detail: `The platform's shared From address is not a valid email address: "${from}" (KAIRO_SHARED_FROM)` }
      : { ok: false, detail: `The From address in Settings → Messages is not a valid email address: "${from}"` };
  }
  // On the shared sender the reply-to is not a nicety. The From address is
  // Kairo's, so without one a client hitting Reply — "can I move to 3pm?" —
  // reaches Kairo's inbox instead of the salon's, and the salon never learns
  // the message existed. Provisioning always sets business_email, so this is
  // effectively always present; if it ever is not, say so on the message
  // rather than letting it fail silently.
  const misroutable = shared && !replyTo;
  const res = await fetch(`${RESEND_API()}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: fromHeader(fromName, from),
      to: [to],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      text: body,               // plain-text fallback for clients that prefer it
      ...(html ? { html } : {}), // branded layout for everyone else
      ...(attachments.length ? {
        attachments: attachments.map((a) => ({
          filename: a.filename,
          content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : String(a.content),
        })),
      } : {}),
    }),
    signal,
  });
  if (res.ok) {
    if (misroutable) return { ok: true, detail: 'Delivered via Resend — but no reply-to is set, so replies reach Kairo, not you. Add your email in Settings → Business.' };
    return { ok: true, detail: shared ? 'Delivered via Resend (Kairo sending address)' : 'Delivered via Resend' };
  }
  const err = await res.text().catch(() => '');
  return { ok: false, detail: `Resend ${res.status}: ${err.slice(0, 300)}` };
}

const SMS_NOT_CONFIGURED = (name, fields) =>
  ({ ok: false, skipped: true, detail: `SMS not configured (add ${name} ${fields} in Settings → Messages)` });

// Each sender returns { ok, skipped?, detail }. `skipped` means "not set up"
// (logged as skipped, not failed) so the Messages page shows exactly what
// happened. All three are plain HTTPS calls — no SDKs, keeping zero deps.

async function sendTwilio(to, body) {
  const sid = getSetting('twilio_sid');
  const token = getSetting('twilio_token');
  const from = getSetting('twilio_from');
  if (!sid || !token || !from) return SMS_NOT_CONFIGURED('Twilio', 'credentials');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  if (res.ok) return { ok: true, detail: 'Delivered via Twilio' };
  const err = await res.text().catch(() => '');
  return { ok: false, detail: `Twilio ${res.status}: ${err.slice(0, 300)}` };
}

/**
 * An Australian number the way ClickSend wants it: "+61412345678".
 *
 * Owners and clients type "0412 345 678", "(04) 1234 5678", "61412345678"; the
 * API asks for international format. Spaces, dashes, dots and brackets go; a
 * leading 0 or 61 becomes +61. Anything already starting with + is left alone
 * apart from the spaces, and anything else is passed through as typed for
 * ClickSend to judge — this is a tidy, not a validator.
 */
export function auNumber(raw) {
  const t = String(raw ?? '').trim().replace(/[\s().-]/g, '');
  if (t.startsWith('+')) return t;
  if (/^0[2-578]\d{8}$/.test(t)) return `+61${t.slice(1)}`;
  if (/^61[2-578]\d{8}$/.test(t)) return `+${t}`;
  return t;
}

async function sendClickSend(to, body) {
  const username = getSetting('clicksend_username');
  const apiKey = getSetting('clicksend_api_key');
  const from = getSetting('clicksend_from'); // optional sender ID (business name) / dedicated number
  if (!username || !apiKey) return SMS_NOT_CONFIGURED('ClickSend', 'username + API key');
  const message = { body, to: auNumber(to) };
  if (from) message.from = from;
  const res = await fetch(`${CLICKSEND_API()}/sms/send`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${username}:${apiKey}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages: [message] }),
  });
  const data = await res.json().catch(() => ({}));
  const msgStatus = data?.data?.messages?.[0]?.status;
  if (res.ok && data?.response_code === 'SUCCESS' && (!msgStatus || msgStatus === 'SUCCESS')) {
    // What that text actually cost. Remembered so the credit left can be
    // expressed as "about N messages" — a number an owner can act on, unlike
    // a bare dollar figure whose per-message rate they'd have to look up.
    const price = Number(data?.data?.total_price);
    if (Number.isFinite(price) && price > 0) setSetting('sms_last_price', String(price));
    return { ok: true, detail: `Delivered via ClickSend${data?.data?.total_price != null ? ` (cost ${data.data.total_price})` : ''}` };
  }
  // A request ClickSend accepted can still carry a message it refused
  // (INSUFFICIENT_CREDIT, say): that status is the reason, not "SUCCESS".
  const refused = msgStatus && msgStatus !== 'SUCCESS' ? msgStatus : '';
  return { ok: false, detail: `ClickSend: ${refused || data?.response_msg || `HTTP ${res.status}`}${refused && data?.response_msg && data.response_code !== 'SUCCESS' ? ` (${data.response_msg})` : ''}` };
}

/**
 * How much sending credit is left with the SMS provider.
 *
 * Texts are prepaid: the balance runs down with every reminder and confirmation
 * and then, one quiet morning, messages simply stop going out. Nothing in the
 * salon says why. Showing the balance where the owner already works turns that
 * into a number they can watch, and a top-up they make before it bites.
 *
 * Never throws — a provider being unreachable is a fact to report, not an error
 * that should take a settings page down with it.
 */
export async function smsBalance({ fetchImpl = fetch, username: user = null, apiKey: pass = null } = {}) {
  const provider = user ? 'clicksend' : getSetting('sms_provider', 'clicksend');
  const checked_at = new Date().toISOString();
  if (provider !== 'clicksend') {
    return { ok: false, provider, unsupported: true, checked_at,
      detail: `Kairo can only read the credit balance from ClickSend. Check your ${provider} dashboard.` };
  }

  // Credentials being checked at the moment they are pasted are passed in;
  // otherwise the stored ones are used.
  const username = user ?? getSetting('clicksend_username');
  const apiKey = pass ?? getSetting('clicksend_api_key');
  if (!username || !apiKey) {
    return { ok: false, provider, configured: false, checked_at,
      detail: 'Add your ClickSend username and API key in Settings → Messages.' };
  }

  let res;
  try {
    res = await fetchImpl(`${CLICKSEND_API()}/account`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${username}:${apiKey}`).toString('base64')}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });
  } catch (err) {
    return { ok: false, provider, configured: true, checked_at,
      detail: `Couldn't reach ClickSend (${String(err?.message || err).slice(0, 120)}).` };
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    return { ok: false, provider, configured: true, checked_at,
      detail: 'ClickSend refused those credentials. Check the username and API key in Settings → Messages.' };
  }
  const balance = Number(data?.data?.balance);
  if (!res.ok || !Number.isFinite(balance)) {
    return { ok: false, provider, configured: true, checked_at,
      detail: `ClickSend: ${data?.response_msg || `HTTP ${res.status}`}` };
  }

  // Currency comes back as an object; fall back gracefully if the shape moves.
  const cur = data?.data?.currency || {};
  const lastPrice = Number(getSetting('sms_last_price', ''));
  const perMessage = Number.isFinite(lastPrice) && lastPrice > 0 ? lastPrice : null;
  return {
    ok: true,
    provider,
    configured: true,
    balance,
    currency: cur.currency_name_short || '',
    symbol: cur.currency_prefix_d || '$',
    account: data?.data?.account_name || data?.data?.username || '',
    per_message: perMessage,
    // Deliberately rounded down: an owner should never be told they have more
    // messages left than they do.
    messages_left: perMessage ? Math.floor(balance / perMessage) : null,
    checked_at,
  };
}

// ── The salon's own number as the sender ───────────────────────────────────
//
// ClickSend calls this "own numbers": the business proves it holds the handset
// by typing a code, and from then on texts show that number and replies come
// back to it. No number to rent, no ABN, and nothing for ACMA to register —
// the register is about sender *names*, not numbers.
//
// It has to be re-proved once a year, which Kairo reminds them about rather
// than discovering the day the reminders stop.
const CLICKSEND = () => CLICKSEND_API();
const clickSendAuth = () =>
  `Basic ${Buffer.from(`${getSetting('clicksend_username')}:${getSetting('clicksend_api_key')}`).toString('base64')}`;

async function clickSend(method, path, body, { fetchImpl = fetch } = {}) {
  const res = await fetchImpl(CLICKSEND() + path, {
    method,
    headers: { Authorization: clickSendAuth(), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** Ask ClickSend to text a code to the salon's own number. */
export async function requestOwnNumberCode(number, label) {
  if (!getSetting('clicksend_username') || !getSetting('clicksend_api_key')) {
    return { ok: false, detail: 'Connect your ClickSend account first.' };
  }
  try {
    const r = await clickSend('POST', '/own-numbers/verifications', { phone_number: auNumber(number), label: String(label || '').slice(0, 200) });
    const id = r.data?.data?.id ?? r.data?.data?.verification_id ?? r.data?.id;
    if (!r.ok || !id) {
      return { ok: false, detail: `ClickSend: ${r.data?.response_msg || r.data?.error_message || `HTTP ${r.status}`}` };
    }
    return { ok: true, verification_id: String(id) };
  } catch (err) {
    return { ok: false, detail: `Couldn't reach ClickSend (${String(err.message).slice(0, 120)}).` };
  }
}

/** Hand the code back. ClickSend then treats that number as theirs to send from. */
export async function verifyOwnNumberCode(verificationId, code) {
  try {
    const r = await clickSend('PUT', `/own-numbers/verifications/${encodeURIComponent(verificationId)}/verify`, { verification_code: String(code) });
    if (!r.ok) return { ok: false, detail: `ClickSend: ${r.data?.response_msg || r.data?.error_message || `that code was not accepted`}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: `Couldn't reach ClickSend (${String(err.message).slice(0, 120)}).` };
  }
}

async function sendTelnyx(to, body) {
  const apiKey = getSetting('telnyx_api_key');
  const from = getSetting('telnyx_from');           // Telnyx number or alphanumeric sender ID
  const profileId = getSetting('telnyx_profile_id'); // optional messaging profile
  if (!apiKey || (!from && !profileId)) return SMS_NOT_CONFIGURED('Telnyx', 'API key + sender number/ID');
  const payload = { to, text: body };
  if (from) payload.from = from;
  if (profileId) payload.messaging_profile_id = profileId;
  const res = await fetch('https://api.telnyx.com/v2/messages', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data?.data?.id) return { ok: true, detail: 'Delivered via Telnyx' };
  const reason = data?.errors?.[0]?.detail || data?.errors?.[0]?.title || `HTTP ${res.status}`;
  return { ok: false, detail: `Telnyx: ${reason}` };
}

/** Dispatch to the SMS provider chosen in Settings (default ClickSend). */
async function sendSms(to, body) {
  const provider = getSetting('sms_provider', 'clicksend');
  if (provider === 'twilio') return sendTwilio(to, body);
  if (provider === 'telnyx') return sendTelnyx(to, body);
  return sendClickSend(to, body);
}

export async function deliverMessage(msg) {
  let result;
  if (isMuted()) {
    // A rehearsal copy of a real salon: everything works, nothing leaves.
    result = { ok: false, skipped: true, detail: 'Muted — this is a rehearsal copy; nothing is sent' };
  } else if (msg.channel === 'email' && !trialEmailAllowed()) {
    // A free trial's share of the shared sender is used up for today (src/trial.js).
    result = { ok: false, skipped: true, detail: "Free trial: today's email allowance is used up. Choosing a plan lifts it." };
  } else try {
    result = msg.channel === 'sms'
      ? await sendSms(msg.to_addr, msg.body)
      : await sendEmail(msg.to_addr, msg.subject, msg.body, msg.html || '');
  } catch (err) {
    result = { ok: false, detail: `Network error: ${err.message}` };
  }
  const status = result.ok ? 'sent' : result.skipped ? 'skipped' : 'failed';
  if (result.ok && msg.channel === 'email') trialEmailSent();
  db.prepare('UPDATE messages SET status = ?, detail = ?, sent_at = ? WHERE id = ?')
    .run(status, result.detail, result.ok ? localStamp() : '', msg.id);
  if (status === 'failed' && msg.channel === 'sms') textsStopped(result.detail).catch(() => {});
  return { ...result, status };
}

/**
 * Tell the owner's phone when texts have stopped for everybody, not just one
 * client: the credit has run out, or the provider no longer accepts the key.
 * Otherwise reminders stop in silence and the first the owner hears of it is
 * an empty chair.
 *
 * One number that cannot take a text is that client's problem and is not
 * sent here. At most once a day, and always on: it is not a preference, it
 * is the reminders being off.
 */
export const TEXTS_STOPPED_EVERY_MS = 24 * 60 * 60 * 1000;
export function textsStoppedReason(detail) {
  const d = String(detail || '');
  if (/INSUFFICIENT|insufficient|credit|balance/i.test(d)) return 'credit';
  if (/\b401\b|UNAUTHORI[SZ]ED|Invalid credentials|authenticat/i.test(d)) return 'key';
  return '';
}
async function textsStopped(detail) {
  const why = textsStoppedReason(detail);
  if (!why || !pushConfigured()) return { sent: 0, skipped: why ? 'not configured' : 'one client' };
  const last = Number(getSetting('push_texts_stopped_at', '0')) || 0;
  if (Date.now() - last < TEXTS_STOPPED_EVERY_MS) return { sent: 0, skipped: 'already told today' };
  setSetting('push_texts_stopped_at', String(Date.now()));
  const provider = { twilio: 'Twilio', telnyx: 'Telnyx' }[getSetting('sms_provider', 'clicksend')] || 'ClickSend';
  return pushToOwner({
    title: 'Texts have stopped',
    body: why === 'credit'
      ? `Your ${provider} credit has run out, so clients aren't getting text reminders. Top up in ${provider} and they start again.`
      : `${provider} no longer accepts your key, so clients aren't getting text reminders. Open Settings → Messages to fix it.`,
    threadId: 'account',
    collapseId: 'texts-stopped',
    data: { kind: 'texts_stopped' },
  });
}

/** Process everything due. Called by the scheduler and after queueing. */
export async function processQueue() {
  const due = db.prepare(
    "SELECT * FROM messages WHERE status = 'queued' AND send_after <= ? ORDER BY id LIMIT 25"
  ).all(localStamp());
  for (const msg of due) {
    await deliverMessage(msg);
  }
  return due.length;
}

let timer = null;
let onTick = null;

/**
 * @param {() => Promise<any>} tick  extra work to run each minute — the backup
 *   check. Injected rather than imported so notify.js does not depend on
 *   backup.js, which already depends on it.
 */
/** One minute's work, for every salon this process serves, each in its own context. */
export async function tickAll() {
  await forEachTenant(async (t) => {
    try {
      await processQueue();
    } catch (err) {
      console.error(`notify scheduler${t.slug ? ` [${t.slug}]` : ''}:`, err.message);
    }
    // Piggy-backed on the same minute tick rather than a second timer. It costs
    // one date comparison a minute and does nothing until a backup is due.
    try {
      await onTick?.();
    } catch (err) {
      console.error(`scheduler tick${t.slug ? ` [${t.slug}]` : ''}:`, err.message);
    }
  });
}

export function startScheduler({ tick = null } = {}) {
  onTick = tick;
  if (timer) return;
  timer = setInterval(() => { tickAll().catch((err) => console.error('scheduler:', err.message)); }, 60 * 1000);
  timer.unref?.();
  // deliver anything due at boot too
  tickAll().catch(() => {});
}
