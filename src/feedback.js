// "Give feedback": what an owner thinks of Kairo, straight to Kairo's inbox.
//
// This is the one email a salon sends TO Kairo rather than to its own clients,
// so it goes out from Kairo's own sender whichever account the salon normally
// uses: it must not spend their Resend allowance or arrive looking like one of
// their client emails. Reply goes to the person who wrote it.
//
// Nothing is stored. Either the email went, or the owner is told it did not
// and their words are still in the box, so feedback is never quietly lost.
import { getSetting, publicUrl, replyToAddress, kairoSender, emailSender } from './db.js';
import { sendEmail, looksLikeEmail } from './notify.js';
import { renderEmail } from './email-html.js';
import { BASE_DOMAIN } from './tenant.js';
import { isTrial } from './trial.js';
import { VERSION } from './version.js';

/** The inbox a person at Kairo reads. KAIRO_SUPPORT_EMAIL moves it. */
export function supportEmail() {
  const v = String(process.env.KAIRO_SUPPORT_EMAIL || '').trim();
  return /^[^@\s"'<>]+@[^@\s"'<>]+\.[^@\s"'<>]+$/.test(v) ? v : `support@${BASE_DOMAIN}`;
}

export const FEEDBACK_MAX = 4000;

/** "iPhone app", "Windows browser": enough to go looking for a bug with. */
function deviceName(ua, inApp) {
  if (inApp) return 'Kairo iPhone app';
  const kinds = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']];
  const hit = kinds.find(([re]) => re.test(String(ua || '')));
  return hit ? `${hit[1]} browser` : '';
}

/** Email one piece of feedback to Kairo. Never throws; `ok` says whether it went. */
export async function sendFeedback({ message, page = '', inApp = false, userAgent = '', user }) {
  const business = getSetting('business_name', '') || 'A Kairo business';
  const from = looksLikeEmail(user.email) ? user.email : replyToAddress();
  const opening = message.replace(/\s+/g, ' ').slice(0, 60);
  const details = [
    ['Business', business],
    ['From', `${user.name} (${user.role})`],
    ['Email', from],
    ['Address', publicUrl()],
    ['Plan', isTrial() ? 'Free trial' : getSetting('plan_name', '')],
    ['Page', page],
    ['Using', deviceName(userAgent, inApp)],
    ['Version', `Kairo v${VERSION}`],
  ].filter(([, v]) => v);
  const howToReply = from ? `Reply to this email to answer ${user.name}.` : 'No email address on this account, so it cannot be replied to.';

  try {
    const r = await sendEmail(
      supportEmail(),
      `Feedback from ${business.replace(/\s+/g, ' ')}: ${opening}${message.length > 60 ? '…' : ''}`,
      `${message}\n\n${details.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${howToReply}`,
      renderEmail({ heading: 'Feedback on Kairo', notes: [{ text: message }], details, footNote: howToReply }),
      { sender: kairoSender() || emailSender(), fromName: 'Kairo feedback', replyTo: from, signal: AbortSignal.timeout(15000) },
    );
    return { ok: r.ok, detail: r.detail };
  } catch (err) {
    return { ok: false, detail: String(err?.message || err).slice(0, 200) };
  }
}
