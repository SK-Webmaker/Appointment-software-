// Website enquiries for sites we build that have no booking system of their own.
// Replies go straight back to the client: the email's Reply-To is theirs.
//
// A client fills in the enquiry form on the business's website and presses
// Send. This texts the enquiry to the owner's phone (the channel they actually
// watch) and emails it as a backup. Before this, those sites only opened an
// Instagram chat with the message on the clipboard: if the client never pasted
// it, the owner never saw a thing, and nobody knew it had been lost.
//
// Where each site's enquiries go is configuration, not code, because this
// repository is public and an owner's mobile number is not:
//
//   KAIRO_SITE_ENQUIRY = {"<site>": {"name": "Oshi", "sms": "+614…",
//     "email": "…", "origins": ["https://example.com"]}}
import { sendSms, sendEmail } from './notify.js';

export function sites() {
  try {
    const v = JSON.parse(process.env.KAIRO_SITE_ENQUIRY || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

export function siteFor(key) {
  const s = sites()[String(key || '')];
  return s && typeof s === 'object' ? s : null;
}

/** The origin header back, if this site allows it; otherwise nothing. */
export function allowedOrigin(site, origin) {
  if (!site || !origin) return '';
  return (Array.isArray(site.origins) ? site.origins : []).includes(origin) ? origin : '';
}

const clean = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

/** Validate the form. Returns { error } or { enquiry }. */
export function parseEnquiry(b) {
  if (clean(b?.website, 200)) return { spam: true }; // the hidden field only a bot fills in
  const name = clean(b?.name, 80).replace(/\s+/g, ' ');
  // One "mobile or email" box on the form, or the two separately.
  const contact = clean(b?.contact, 120);
  let phone = clean(b?.phone, 30);
  let email = clean(b?.email, 120);
  if (contact) { if (contact.includes('@')) email = email || contact; else phone = phone || contact; }
  const message = clean(b?.message, 1500);
  if (!name) return { error: 'Please add your name.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'That email doesn’t look right.' };
  if (phone && (phone.match(/\d/g) || []).length < 8) return { error: 'That mobile number looks too short.' };
  if (!phone && !email) return { error: 'Please add your mobile or email so we can reply.' };
  if (!message) return { error: 'Please say what you’d like to book.' };
  return { enquiry: { name, phone, email, message } };
}

/** Text first (where the owner has a mobile), email as well. Ok if either one reached the owner. */
export async function deliver(site, e) {
  const reach = [e.phone && `Mobile: ${e.phone}`, e.email && `Email: ${e.email}`].filter(Boolean).join('\n');
  const body = `New website enquiry\nFrom: ${e.name}\n${reach}\n\n${e.message}`.slice(0, 1200);
  const replyHow = [e.phone, e.email].filter(Boolean).join(' or ');
  const [sms, mail] = await Promise.all([
    site.sms ? sendSms(String(site.sms), body) : { ok: false, skipped: true, detail: 'no phone set' },
    site.email ? sendEmail(String(site.email), `New website enquiry from ${e.name}`, `${body}\n\nReply to ${e.name} on ${replyHow}.`, '', e.email || '') : { ok: false, skipped: true, detail: 'no email set' },
  ]);
  return { ok: Boolean(sms.ok || mail.ok), sms, email: mail };
}
