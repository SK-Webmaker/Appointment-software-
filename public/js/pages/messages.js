// Messages: every confirmation & reminder Kairo queued, sent, skipped or
// failed — with retry. The truth log that makes notifications trustworthy.
import { api } from '../api.js';
import { esc, icon, fmtDate, fmtTime, money, openModal, toast } from '../ui.js';
import { state } from '../app.js';
import { mountSmsCredit } from '../sms-credit.js';

let filter = '';

/** Marketing kinds, in the words the owner turned them on with. */
const EARNED_LABEL = {
  gap_offer: 'Gap offers', rebook_nudge: 'Rebooking nudges', broadcast: 'Broadcasts',
  due_back: 'Due back soon', lapsed_winback: 'Win-backs', first_visit: 'After a first visit',
  abandoned_booking: 'Unfinished bookings', birthday: 'Birthdays',
  no_future_booking: 'Left without rebooking',
  winback_offer: 'Kai win-backs', birthday_offer: 'Kai birthdays', promo: 'Kai promos',
};

/**
 * What the messages actually brought in.
 *
 * Only bookings carrying the token from a specific message — never "they booked
 * sometime after we texted", which is the number every marketing tool quotes
 * and none of them can defend. It is a smaller number than the competition
 * shows, and it is the true one, which is the point.
 */
function earnedHtml(att) {
  if (!att || !att.bookings) return '';
  const rows = att.by_kind.filter((r) => r.bookings);
  return `
    <div class="card earned">
      <div class="earned-head">
        ${icon('trendUp', 15)}
        <b>${money(att.revenue_cents)}</b> from ${att.bookings} booking${att.bookings === 1 ? '' : 's'}
        <span class="cell-sub">traced to a message you sent, last 90 days</span>
      </div>
      <div class="earned-kinds">
        ${rows.map((r) => `
          <span class="earned-kind">
            ${esc(EARNED_LABEL[r.kind] || r.kind)}
            <b>${money(r.revenue_cents)}</b>
            <span class="cell-sub">${r.bookings} booked</span>
          </span>`).join('')}
      </div>
    </div>`;
}

export async function renderMessages(container) {
  const messages = await api.get(`/api/messages${filter ? `?status=${filter}` : ''}`);
  // A quarter is long enough to have caught a rhythm and short enough that the
  // figure still describes how the salon is running now. Never fatal: a strip
  // that fails to load must not take the message log down with it.
  const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const att = await api.get(`/api/attribution?since=${since}`).catch(() => null);
  // Ask whether email actually sends, not whether this salon happens to hold a
  // key of its own. A salon sending through Kairo's account has no key here and
  // sends perfectly well — the same mistake the SMS check below already made
  // once, telling every ClickSend salon its texts were off.
  const configuredEmail = (state.settings.email_sending || 'none') !== 'none';
  // SMS is configured when the CHOSEN provider's own credentials are filled in.
  // Checking Twilio alone told every salon on ClickSend — the default — that its
  // texting wasn't set up, while the texts were going out perfectly well.
  const s = state.settings;
  const configuredSms = {
    clicksend: Boolean(s.clicksend_username && s.clicksend_api_key_set === '1' && s.clicksend_from),
    telnyx: Boolean(s.telnyx_api_key_set === '1' && s.telnyx_from),
    twilio: Boolean(s.twilio_sid && s.twilio_token_set === '1' && s.twilio_from),
  }[s.sms_provider || 'clicksend'] || false;

  // Marketing kinds included, so an automation's messages read as English in
  // the log rather than as the slug they are stored under.
  const KIND = {
    confirmation: 'Confirmation', reminder: 'Reminder', receipt: 'Receipt',
    reschedule: 'Time changed', cancellation: 'Cancellation',
    owner_cancellation: 'Cancellation alert',
    review_request: 'Review request', owner_new_booking: 'New booking alert', owner_booking_request: 'Booking request alert', request_received: 'Request received', request_declined: 'Request declined', request_expired: 'Request not confirmed', test: 'Test',
    ...EARNED_LABEL,
  };
  const STATUS_CHIP = {
    queued: '<span class="chip s-booked"><span class="dot"></span>Queued</span>',
    sent: '<span class="chip s-paid"><span class="dot"></span>Sent</span>',
    failed: '<span class="chip s-no_show"><span class="dot"></span>Failed</span>',
    skipped: '<span class="chip s-draft"><span class="dot"></span>Skipped</span>',
  };

  container.innerHTML = `
    <div class="page-head">
      <div class="ph-icon">${icon('send', 20)}</div>
      <div><h1>Messages</h1>
        <div class="ph-sub">Booking confirmations &amp; appointment reminders, sent automatically</div></div>
      <div class="ph-actions">
        <button class="btn" id="msg-test-email">${icon('mail')} Test email</button>
        <button class="btn" id="msg-test-sms">${icon('phone')} Test SMS</button>
      </div>
    </div>

    ${!configuredEmail && !configuredSms ? `
      <div class="insight" style="text-align:left;margin:0 0 16px">
        <b>Setup needed:</b> messages are being logged but not delivered yet.
        Check email sending and texts in
        <a href="#/settings?open=notif">Settings → Messages</a> — everything queued here will show
        exactly what happened.
      </div>` : ''}

    ${state.settings.sms_notifications_enabled === '1'
      ? '<div id="sms-credit" class="sms-credit is-loading"></div>' : ''}

    ${earnedHtml(att)}

    <div class="toolbar">
      <div class="seg" id="msg-filter">
        ${['', 'queued', 'sent', 'failed', 'skipped'].map((s) =>
          `<button data-status="${s}" class="${filter === s ? 'active' : ''}">${s === '' ? 'All' : s[0].toUpperCase() + s.slice(1)}</button>`).join('')}
      </div>
    </div>

    <div class="card" style="padding:0"><div class="table-wrap">
      <table class="data reflow msg-table">
        <thead><tr>
          <th>To</th><th>Type</th><th>Channel</th><th>Appointment</th><th>Led to</th><th>Send at</th><th>Status</th><th></th>
        </tr></thead>
        <tbody id="msg-rows">
          ${messages.length ? messages.map((m) => `
            <tr data-id="${m.id}">
              <td data-th="To" class="rf-head"><div class="cell-main">${esc(m.client_name || m.to_addr)}</div>
                  <div class="cell-sub">${esc(m.to_addr)}</div></td>
              <td data-th="Type">${esc(KIND[m.kind] || m.kind)}</td>
              <td data-th="Channel">${m.channel === 'sms' ? 'SMS' : 'Email'}</td>
              <td data-th="Appointment">${m.appt_date ? `${fmtDate(m.appt_date)} · ${fmtTime(m.appt_start)}` : '—'}</td>
              <td data-th="Led to">${m.led_to_bookings
                ? `<span class="led-to">${m.led_to_bookings === 1 ? 'booked' : `${m.led_to_bookings} booked`}${
                    m.led_to_cents ? ` · ${money(m.led_to_cents)}` : ''}</span>`
                : '<span class="cell-sub">—</span>'}</td>
              <td data-th="Send at" class="cell-sub">${esc(m.send_after || 'immediately')}</td>
              <td data-th="Status">${STATUS_CHIP[m.status] || esc(m.status)}</td>
              <td class="num rf-action">${m.status === 'failed' || m.status === 'skipped' ? `<button class="btn small" data-retry="${m.id}">Retry</button>` : ''}</td>
            </tr>`).join('') : `
            <tr><td colspan="8"><div class="empty">${icon('send')}<div>No messages yet — they appear here when appointments are booked.</div></div></td></tr>`}
        </tbody>
      </table>
    </div></div>`;

  // Texting is prepaid, so the balance belongs on the page where the owner
  // watches messages go out — not buried three taps deep in Settings.
  const creditEl = container.querySelector('#sms-credit');
  if (creditEl) {
    mountSmsCredit(creditEl, api);
    creditEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-credit-refresh]')) mountSmsCredit(creditEl, api, { refresh: true });
    });
  }

  container.querySelector('#msg-filter').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]');
    if (!b) return;
    filter = b.dataset.status;
    renderMessages(container);
  });

  container.querySelector('#msg-rows').addEventListener('click', async (e) => {
    const retry = e.target.closest('[data-retry]');
    if (retry) {
      e.stopPropagation();
      const res = await api.post(`/api/messages/${retry.dataset.retry}/retry`, {});
      toast(res.ok ? 'Message sent' : res.detail, res.ok ? 'ok' : 'err');
      renderMessages(container);
      return;
    }
    const row = e.target.closest('tr[data-id]');
    if (!row) return;
    const m = messages.find((x) => x.id === Number(row.dataset.id));
    if (!m) return;
    openModal({
      title: `${KIND[m.kind] || 'Message'} — ${m.channel.toUpperCase()}`,
      body: `
        <div class="cell-sub" style="margin-bottom:10px">To <b style="color:var(--text)">${esc(m.to_addr)}</b>
          ${m.detail ? `<br>Status: ${esc(m.detail)}` : ''}</div>
        ${m.subject ? `<div class="cell-main" style="margin-bottom:8px">${esc(m.subject)}</div>` : ''}
        <pre style="white-space:pre-wrap;font-family:inherit;background:var(--bg-raise);border:1px solid var(--border);border-radius:10px;padding:14px;font-size:13px;line-height:1.6">${esc(m.body)}</pre>`,
    });
  });

  const runTest = async (channel) => {
    try {
      const res = await api.post('/api/messages/test', { channel });
      toast(res.ok ? `Test ${channel} sent — check your inbox` : res.detail, res.ok ? 'ok' : 'err');
      renderMessages(container);
    } catch (err) { toast(err.message, 'err'); }
  };
  container.querySelector('#msg-test-email').onclick = () => runTest('email');
  container.querySelector('#msg-test-sms').onclick = () => runTest('sms');
}
