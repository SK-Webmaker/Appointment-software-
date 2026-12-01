// Booking requests, from the owner's side. docs/15-approve-bookings.md
//
// "They pick a time, you approve": a client chose a time on the booking page,
// the time is held, and it is waiting on one tap. That makes these the most
// urgent thing on the dashboard — a person is waiting for a yes — so the card
// sits at the very top, and every request carries what the owner needs to
// decide without opening anything else: who, what, when, whether anything else
// is in the diary then, and the two buttons.
import { api, ApiError } from '../api.js';
import { esc, icon, money, fmtDate, fmtTime, openModal, toast } from '../ui.js';

/** "2 hours ago" — how long somebody has been waiting for an answer. */
function waitedFor(createdAt) {
  if (!createdAt) return '';
  const then = new Date(String(createdAt).replace(' ', 'T') + 'Z').getTime();
  if (!Number.isFinite(then)) return '';
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

const fullName = (r) => [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Someone';

/** The one question the owner is asking before they tap Accept. */
function clashHtml(r) {
  if (!r.clashes?.length) {
    return `<div class="breq-ok">${icon('check', 13)} Nothing else in your diary at this time</div>`;
  }
  return `<div class="breq-clash">${icon('alert', 13)} Clashes with ${r.clashes.map((c) =>
    `<b>${esc(c.label)}</b> (${fmtTime(c.start_min)} – ${fmtTime(c.end_min)})`).join(', ')}</div>`;
}

function contactLinks(r) {
  const out = [];
  if (r.phone) {
    const tel = String(r.phone).replace(/[^0-9+]/g, '');
    out.push(`<a class="btn small" href="tel:${esc(tel)}">${icon('phone', 13)} Call</a>`);
    out.push(`<a class="btn small" href="sms:${esc(tel)}">${icon('send', 13)} Text</a>`);
  }
  if (r.email) out.push(`<a class="btn small" href="mailto:${esc(r.email)}">${icon('mail', 13)} Email</a>`);
  return out.join('');
}

function rowHtml(r) {
  const tag = r.known
    ? `client · ${r.known.visits} visit${r.known.visits === 1 ? '' : 's'}`
    : 'new client';
  return `
    <div class="breq" data-id="${r.id}">
      <div class="breq-top">
        <div class="breq-who">${esc(fullName(r))} <span class="enq-tag">${esc(tag)}</span></div>
        <div class="enq-when">${esc(waitedFor(r.created_at))}</div>
      </div>
      <div class="breq-when">${icon('calendar', 13)} <b>${fmtDate(r.date)}</b> · ${fmtTime(r.start_min)} – ${fmtTime(r.end_min)}${r.staff_name ? ` · with ${esc(r.staff_name)}` : ''}</div>
      <div class="breq-what">${esc(r.service)}${r.price_cents ? ` · ${money(r.price_cents)}` : ''}</div>
      ${r.patch ? `<div class="breq-note">Patch test held too: ${fmtDate(r.patch.date)} at ${fmtTime(r.patch.start_min)}</div>` : ''}
      ${r.notes ? `<div class="breq-note">“${esc(r.notes)}”</div>` : ''}
      <div class="enq-contact">${[r.phone, r.email].filter(Boolean).map(esc).join(' · ')}</div>
      ${clashHtml(r)}
      <div class="breq-acts">
        <button class="btn small primary" data-accept="${r.id}">${icon('check', 13)} Accept</button>
        <button class="btn small" data-decline="${r.id}">Decline</button>
        <span class="breq-gap"></span>
        ${contactLinks(r)}
      </div>
    </div>`;
}

async function accept(r, onChange) {
  try {
    await api.post(`/api/booking-requests/${r.id}/accept`, {});
    toast(`Booked. ${r.first_name || 'They'} ${r.first_name ? 'has' : 'have'} been sent a confirmation.`);
  } catch (err) {
    toast(err instanceof ApiError ? err.message : 'Could not accept it. Please try again.', 'err', { ms: 7000 });
  }
  onChange?.();
}

/** Decline, with room for a line in the owner's own words. */
function decline(r, onChange) {
  const m = openModal({
    title: `Decline ${fullName(r)}'s request`,
    body: `
      <div style="color:var(--text-2);font-size:13.5px;margin-bottom:12px">
        ${esc(r.service)} · ${fmtDate(r.date)} at ${fmtTime(r.start_min)}.
        They'll be told you can't do that time, with a link to pick another.</div>
      <div class="field"><label>Add a note (optional)</label>
        <textarea id="breq-note" rows="3" maxlength="600"
          placeholder="e.g. I'm booked out that morning, could you do 2pm instead?"></textarea></div>`,
    footer: `<button class="btn" data-cancel>Keep it</button>
      <button class="btn primary" data-go>Decline and tell them</button>`,
  });
  m.querySelector('[data-cancel]').onclick = () => m.close();
  m.querySelector('[data-go]').onclick = async () => {
    const note = m.querySelector('#breq-note').value.trim();
    try {
      await api.post(`/api/booking-requests/${r.id}/decline`, { note });
      toast(`Declined. ${r.first_name || 'They'} ${r.first_name ? 'has' : 'have'} been told.`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not decline it. Please try again.', 'err');
    }
    m.close();
    onChange?.();
  };
}

function wire(root, list, onChange) {
  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-accept]');
    if (a) {
      const r = list.find((x) => x.id === Number(a.dataset.accept));
      if (!r) return;
      a.disabled = true;
      accept(r, onChange);
      return;
    }
    const d = e.target.closest('[data-decline]');
    if (d) {
      const r = list.find((x) => x.id === Number(d.dataset.decline));
      if (r) decline(r, onChange);
    }
  });
}

/**
 * The dashboard card. Drawn only when somebody is actually waiting: a card that
 * says "0 requests" every morning is one the owner stops seeing.
 */
export async function drawBookingRequests(slot, { onChange = null } = {}) {
  if (!slot) return;
  let data;
  try { data = await api.get('/api/booking-requests'); } catch { return; }
  const list = data?.requests || [];
  refreshRequestBanner(list.length);
  if (!list.length) { slot.innerHTML = ''; return; }
  slot.innerHTML = `
    <div class="card enq-card breq-card">
      <div class="enq-card-head">
        <span class="enq-card-icon">${icon('calendar', 18)}</span>
        <div style="min-width:0">
          <h2>${list.length} booking request${list.length === 1 ? '' : 's'} waiting for your OK</h2>
          <div class="enq-card-sub">Their times are held until you answer. They're told either way.</div>
        </div>
      </div>
      <div class="breq-list">${list.map(rowHtml).join('')}</div>
    </div>`;
  wire(slot.firstElementChild, list, onChange);
  // Arrived from the banner: bring the card into view rather than leaving it
  // under the setup checklist.
  let jump = false;
  try { jump = sessionStorage.getItem(JUMP_KEY) === '1'; sessionStorage.removeItem(JUMP_KEY); } catch { /* private mode */ }
  if (jump) slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── The bar above every page ────────────────────────────────────────────────
// The dashboard card can sit below the setup checklist on a phone, and the
// owner may be anywhere in the app when somebody asks. A request is a person
// waiting for a yes, so while one is waiting a slim bar says so on every page,
// one tap from the answer.
const JUMP_KEY = 'kairo_jump_requests';
let bannerEl = null;

function drawBanner(n) {
  if (!bannerEl) return;
  if (!n) { bannerEl.innerHTML = ''; return; }
  bannerEl.innerHTML = `
    <div class="req-banner" role="status">
      <span class="req-banner-icon">${icon('calendar', 15)}</span>
      <b>${n} booking request${n === 1 ? '' : 's'} waiting for your OK</b>
      <button class="btn small primary" type="button" data-answer>Answer</button>
    </div>`;
  bannerEl.querySelector('[data-answer]').onclick = () => {
    try { sessionStorage.setItem(JUMP_KEY, '1'); } catch { /* private mode */ }
    if (location.hash.startsWith('#/dashboard') || location.hash === '' || location.hash === '#/') {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      location.hash = '#/dashboard';
    }
  };
}

/** Redraw the bar with a count already in hand, or fetch it. */
export async function refreshRequestBanner(count = null) {
  if (!bannerEl) return;
  if (count !== null) { drawBanner(count); return; }
  try {
    const data = await api.get('/api/booking-requests');
    drawBanner(data?.pending_count || 0);
  } catch { /* the bar is a nicety; never let it break a page */ }
}

export function mountRequestBanner(el) {
  bannerEl = el || null;
  return refreshRequestBanner();
}

/** One request, opened from the calendar. */
export async function openBookingRequest(id, { onChange = null } = {}) {
  let data;
  try { data = await api.get('/api/booking-requests'); } catch { return; }
  const r = (data?.requests || []).find((x) => x.id === Number(id));
  if (!r) { toast('That request has already been answered'); onChange?.(); return; }
  const m = openModal({ title: 'Booking request', body: `<div class="breq-list">${rowHtml(r)}</div>` });
  // Decline opens its own dialog; close this one first rather than stack two.
  m.addEventListener('click', (e) => { if (e.target.closest('[data-decline]')) m.close(); }, true);
  wire(m, [r], () => { m.close(); onChange?.(); });
}
