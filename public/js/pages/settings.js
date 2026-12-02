// Settings: business profile, hours, billing defaults, notifications,
// payments/deposits, locations, booking link, password.
import { api } from '../api.js';
import { esc, icon, toast, timeOptions, setCurrency, confirmDialog, openModal, openExternal, shareLink, copyText, shrinkPhoto } from '../ui.js';
import { refreshKaiStatus } from '../kai-chat.js';
import { state, refreshLookups } from '../app.js';
import { openSmsSetup } from './sms-setup.js';
import { guardLocked } from '../trial.js';
import { videoCard, wireVideos } from '../video.js';
import { SCHEMES } from '../schemes.js';
import { parseDayRules } from '../hours.js';
import { mountSmsCredit } from '../sms-credit.js';
import { mountAutomations } from '../automations.js';
import { inApp, signedIn as nativeSignedIn, updateAvailable } from '../native.js';

// Secret keys are never sent to the browser — the API returns a `<key>_set`
// flag instead. These render the "already saved" affordance.
const keySaved = (set) => (set === '1'
  ? ' <span style="color:var(--green);font-weight:600;font-size:11px">● saved</span>' : '');
const keyPlaceholder = (set, empty) => (set === '1' ? '•••••••••• (leave blank to keep)' : empty);

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The next date on or after today that falls on weekday `dow` (0=Sun). */
function nextWeekday(dow) {
  const d = new Date();
  d.setDate(d.getDate() + (((dow - d.getDay()) % 7) + 7) % 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * One row per weekday: open or closed, how often it runs, and whether it keeps
 * its own hours. Replaces the old on/off day chips — a day that runs every
 * second week can't be expressed as a single toggle.
 */
function weekRulesHtml(s) {
  const open = String(s.open_days ?? '0,1,2,3,4,5,6').split(',').map(Number);
  const rules = parseDayRules(s.day_rules);
  const usualOpen = Number(s.open_min || 480);
  const usualClose = Number(s.close_min || 1200);

  return DAY_NAMES.map((name, dow) => {
    const isOpen = open.includes(dow);
    const rule = rules[dow] || {};
    const every = isOpen ? (rule.every_weeks || 1) : 0;   // 0 = closed
    const custom = rule.open_min !== undefined;
    const anchor = rule.anchor || nextWeekday(dow);
    return `
      <div class="wk-row${isOpen ? '' : ' off'}" data-day="${dow}">
        <div class="wk-name">${name}</div>
        <select class="wk-freq nice-select" data-freq aria-label="${name} availability">
          <option value="0" ${every === 0 ? 'selected' : ''}>Closed</option>
          <option value="1" ${every === 1 ? 'selected' : ''}>Every week</option>
          <option value="2" ${every === 2 ? 'selected' : ''}>Every 2nd week</option>
          <option value="3" ${every === 3 ? 'selected' : ''}>Every 3rd week</option>
          <option value="4" ${every === 4 ? 'selected' : ''}>Every 4th week</option>
        </select>
        <div class="wk-extra" ${every === 0 ? 'hidden' : ''}>
          <label class="wk-when" ${every > 1 ? '' : 'hidden'}>
            <span>Starting</span>
            <input type="date" data-anchor value="${esc(anchor)}" aria-label="${name} start date">
          </label>
          <div class="wk-hours">
            <label class="wk-custom">
              <input type="checkbox" class="chk" data-custom ${custom ? 'checked' : ''}>
              <span>Own hours</span>
            </label>
            <div class="wk-times" ${custom ? '' : 'hidden'}>
              <select data-open class="nice-select" aria-label="${name} opening time">${timeOptions(custom ? rule.open_min : usualOpen, { from: 0, to: 1410, step: 30 })}</select>
              <span class="wk-to">to</span>
              <select data-close class="nice-select" aria-label="${name} closing time">${timeOptions(custom ? rule.close_min : usualClose, { from: 30, to: 1440, step: 30 })}</select>
            </div>
          </div>
        </div>
      </div>`;
  }).join('');
}

/** Read the week rows back into `open_days` + `day_rules`. */
function readWeekRules(container) {
  const days = [];
  const rules = {};
  for (const row of container.querySelectorAll('#week-rules .wk-row')) {
    const dow = Number(row.dataset.day);
    const every = Number(row.querySelector('[data-freq]').value);
    if (!every) continue;                       // closed — no day, no rule
    days.push(dow);
    const rule = {};
    if (every > 1) {
      rule.every_weeks = every;
      rule.anchor = row.querySelector('[data-anchor]').value || nextWeekday(dow);
    }
    if (row.querySelector('[data-custom]').checked) {
      const open = Number(row.querySelector('[data-open]').value);
      const close = Number(row.querySelector('[data-close]').value);
      if (close <= open) return { error: `${DAY_NAMES[dow]} closes before it opens` };
      rule.open_min = open;
      rule.close_min = close;
    }
    if (Object.keys(rule).length) rules[dow] = rule;
  }
  if (!days.length) return { error: 'Pick at least one open day' };
  return { open_days: days.join(','), day_rules: JSON.stringify(rules) };
}


/**
 * What the booking page is ACTUALLY showing right now.
 *
 * Not `settings.page_show_*`, which is unset until the first save. Several of
 * these sections default to ON, so reading the raw values drew six unticked
 * boxes over a page that was showing five sections — and because the save
 * writes every box explicitly, an owner changing one thing switched off four
 * they had never touched.
 *
 * The answer comes from the booking page's own endpoint, so the tick cannot
 * disagree with the page. A business whose booking page is switched off has no
 * page to ask, and falls back to the stored values.
 *
 * It also carries `empty` — the sections the owner has asked for that have
 * nothing behind them yet. A tick is the owner's choice and stays ticked; the
 * row says "nothing to show yet" rather than the box quietly disagreeing with
 * the page, which is what a barber with no phone number saw.
 */
async function livePageSections(s) {
  try {
    const r = await fetch('/api/public/info');
    if (r.ok) {
      const p = (await r.json()).page_sections;
      if (p) return p;
    }
  } catch { /* fall through */ }
  return {
    about: s.page_show_about === '1', contact: s.page_show_contact === '1',
    location: s.page_show_location === '1', map: s.page_show_map === '1',
    hours: s.page_show_hours === '1', reviews: s.page_show_reviews === '1',
    empty: [],
  };
}

/** Why a section the owner asked for is not on the page yet. */
const NOTHING_YET = {
  about: 'Nothing to show yet — write a line or two below.',
  contact: 'Nothing to show yet — add a phone number in Business profile.',
  location: 'Nothing to show yet — add your address in Business profile.',
  map: 'Nothing to show yet — add your address in Business profile.',
  hours: 'Nothing to show yet — set your opening hours.',
  reviews: 'Nothing to show yet — it appears once a client has left a review.',
};

/**
 * Settings in seven rooms instead of one long corridor.
 *
 * Twenty-odd cards on one page meant an owner looking for "reminders" scrolled
 * past hours, branding and billing to find it, and on a phone never did. Each
 * card now belongs to a section with a name an owner would use; the tabs show
 * one section at a time, and "Find a setting" searches all of them. Every card
 * keeps its own Save — nothing about how a setting is stored changed.
 */
export const SETTINGS_GROUPS = [
  { id: 'business', label: 'Business', icon: 'note', say: 'Who you are, when you are open, and where.', secs: ['profile', 'hours', 'locations'] },
  { id: 'booking', label: 'Online booking', icon: 'globe', say: 'What clients see and can do on your booking page.', secs: ['howbook', 'brand', 'page', 'terms', 'consult', 'requests', 'waitlist'] },
  { id: 'messages', label: 'Messages', icon: 'mail', say: 'Confirmations, reminders, texts and automatic messages to your clients.', secs: ['notif', 'sms', 'marketing'] },
  { id: 'payments', label: 'Payments', icon: 'card', say: 'Taking money online and at the counter, and how invoices look.', secs: ['payments', 'poscard', 'billing'] },
  { id: 'policies', label: 'Policies', icon: 'shield', say: 'No-show rules, patch tests and consent.', secs: ['noshow', 'safety'] },
  { id: 'app', label: 'App & Kai', icon: 'phone', say: 'What your phone tells you, and Kai, your assistant.', secs: ['apppush', 'kai'] },
  { id: 'account', label: 'Account & data', icon: 'lock', say: 'Your sign-in, backups and protection.', secs: ['account', 'backup', 'edge'] },
];
const GROUP_OF = Object.fromEntries(SETTINGS_GROUPS.flatMap((g) => g.secs.map((sec) => [sec, g.id])));
const GROUP_KEY = 'kairo_settings_group';

/** "3 minutes ago", from the server's UTC "YYYY-MM-DD HH:MM:SS". */
function ago(sqlTime) {
  if (!sqlTime) return '';
  const then = new Date(`${String(sqlTime).replace(' ', 'T')}Z`).getTime();
  const s = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/**
 * The phones signed in as this person, each with whether its alerts are
 * arriving: when Apple last took one for it, and in plain words what went
 * wrong if it refused. Plus the button that proves it, end to end.
 */
/**
 * Inside the app, what THIS iPhone says about notifications, in words an owner
 * can act on. The app reports it (window.kairoPush): what the iPhone allows,
 * whether the phone registered with Kairo, and Apple's reason if it refused.
 * An app from before it could report (version 2 and earlier) is the build that
 * was signed without the push entitlement, and says so.
 */
function thisPhoneNote(hasPhones, store = {}) {
  if (!inApp()) return '';
  const p = window.kairoPush || {};
  const v = Number(window.kairoNative?.version || 0);
  const bad = (msg) => `<div class="push-this bad">${icon('alert', 15)}<span>${msg}</span></div>`;
  const tryAgain = '<button type="button" class="btn small" id="push-this-retry">Try again</button>';
  // The App Store page, where Apple's own Update button is. Only once the App
  // Store really has a newer Kairo: before that the page would say "Open".
  const update = store.url && updateAvailable(store.version)
    ? ` <a class="btn primary small" href="${esc(store.url)}" target="_blank" rel="noopener noreferrer">Update Kairo</a>`
    : '';
  const meanwhile = update
    ? 'Tap Update Kairo, then open Kairo again: this phone signs itself in.'
    : "The update is with Apple now. When it's out, an Update button appears here, and iPhones with automatic updates get it by themselves.";
  if (p.error) {
    return /aps-environment|entitlement/i.test(p.error)
      ? bad(`This version of the Kairo app can't receive notifications. ${meanwhile}${update} <span class="pt-why">Apple said: ${esc(p.error)}</span>`)
      : bad(`This iPhone couldn't turn notifications on. Apple said: ${esc(p.error)} ${tryAgain}`);
  }
  if (p.permission === 'denied') {
    return bad(`Notifications are switched off for Kairo on this iPhone. Turn them on in the iPhone's Settings → Kairo → Notifications, then come back and press ${tryAgain}`);
  }
  if (p.registered) return '';
  if (v < 3 && !hasPhones) {
    return bad(`This version of the Kairo app can't turn notifications on: it was built without Apple's permission for them. ${meanwhile} Until then, new bookings and cancellations are emailed to you, so nothing is missed.${update}`);
  }
  if (!hasPhones) return bad(`This iPhone hasn't signed in for notifications yet. ${tryAgain}`);
  return '';
}

function mountPushPhones(container, store) {
  const box = container.querySelector('#push-phones');
  if (!box) return;
  const draw = async () => {
    let r;
    try { r = await api.get('/api/app/devices'); } catch { box.innerHTML = ''; return; }
    const note = thisPhoneNote(r.devices.length > 0, store);
    if (!r.devices.length) {
      box.innerHTML = note || '<div class="hint">No phone is signed in as you yet. Open the Kairo app on your phone, sign in, and allow notifications when it asks.</div>';
      wireRetry();
      return;
    }
    box.innerHTML = note + r.devices.map((d) => `
      <div class="push-phone ${d.problem ? 'bad' : ''}">
        <span class="pp-ic">${icon('phone', 16)}</span>
        <span class="pp-text"><b>${esc(d.name)}</b>
          <span>${d.problem ? esc(d.problem)
            : d.last_push_at ? `Last notification ${esc(ago(d.last_push_at))}`
              : `Signed in ${esc(ago(d.signed_in_at))} · no notification yet`}</span></span>
        <button type="button" class="btn small" data-forget="${d.id}" aria-label="Remove ${esc(d.name)}">Remove</button>
      </div>`).join('');
    wireRetry();
    box.querySelectorAll('[data-forget]').forEach((b) => {
      b.onclick = async () => {
        const ok = await confirmDialog('Remove this phone?', 'It stops getting notifications until somebody signs in to Kairo on it again.', { okText: 'Remove' });
        if (!ok) return;
        try { await api.del(`/api/app/devices/${b.dataset.forget}`); toast('Phone removed'); } catch (e) { toast(e.message, 'err'); }
        draw();
      };
    });
  };
  // "Try again" asks the app to go through it all again: permission, Apple's
  // token, and signing this phone in to Kairo.
  const wireRetry = () => {
    const b = box.querySelector('#push-this-retry');
    if (b) b.onclick = () => { b.disabled = true; nativeSignedIn(); setTimeout(draw, 4000); };
  };
  // The app reports as it learns, so the card redraws when it does.
  if (window.kairoPushRedraw) window.removeEventListener('kairo-push', window.kairoPushRedraw);
  window.kairoPushRedraw = () => { if (box.isConnected) draw(); };
  window.addEventListener('kairo-push', window.kairoPushRedraw);
  draw();
  const test = container.querySelector('#push-test');
  const say = container.querySelector('#push-test-say');
  if (test) test.onclick = async () => {
    test.disabled = true;
    say.textContent = 'Sending…';
    try {
      const r = await api.post('/api/app/push/test', {});
      say.textContent = `Sent to ${r.sent} phone${r.sent === 1 ? '' : 's'}. Check your lock screen.`;
    } catch (e) {
      say.textContent = e.message;
    }
    test.disabled = false;
    draw();
  };
}

export async function renderSettings(container, params) {
  const s = state.settings;
  const live = await livePageSections(s);
  // Whether push works on this server, and how many phones are actually signed
  // in. Asked rather than stored: "is there a phone" is a fact about the world
  // and a settings row would be a copy of it that goes stale the moment
  // somebody signs out. Never fatal - the card is honest about not knowing.
  const [appConfig, kai] = await Promise.all([
    api.get('/api/app/config').catch(() => null),
    api.get('/api/kai/status').catch(() => null),
  ]);
  const push = appConfig ? appConfig.push : null;
  const appStore = (appConfig && appConfig.app_store_url) || '';
  // The link the owner copies into their Instagram bio. It has to be the
  // business's real address, not whatever they happen to have typed into the
  // address bar — an owner signed in at the raw hosting URL would otherwise
  // copy that one out to every customer, and it would work, which is what
  // makes it so easy to miss.
  const bookingUrl = `${s.public_url_effective || location.origin}/book`;

  // Is that link still the free hosting address the service was born with?
  //
  // This is the one setting that gets copied out of Kairo and into places
  // nobody can edit later — an Instagram bio, a shopfront QR code, 400 printed
  // cards. And because the raw link *works perfectly*, nothing ever complains.
  // The server decides (it knows the hosting hostnames); the only judgement
  // made here is to stay quiet on a developer's machine with nothing set up
  // yet, which is not a business handing anybody a link.
  const onLocalhost = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
  const rawLink = s.public_url_is_raw === '1' && !(onLocalhost && !s.public_url_effective);

  // Texts: are they set up, and are they on? Until they are set up, the card
  // is the guided setup and its video; the switch and the raw keys are folded
  // away, because an owner who has never heard of ClickSend needs one button.
  const keyIn = (k) => s[k] === '1' || s[k] === true;
  const smsReady = s.sms_provider === 'telnyx' ? keyIn('telnyx_api_key_set')
    : s.sms_provider === 'twilio' ? keyIn('twilio_token_set')
      : Boolean(s.clicksend_username) && keyIn('clicksend_api_key_set');
  const smsLive = smsReady && s.sms_notifications_enabled === '1';
  const smsVideoCard = () => videoCard('sms', { id: 'sms-video', title: 'Watch it done first', sub: 'One minute, on the real ClickSend pages.' });
  const smsSwitch = `
          <label class="opt-out sms-switch">
            <input type="checkbox" name="sms_notifications_enabled" ${s.sms_notifications_enabled === '1' ? 'checked' : ''} class="chk">
            <span><b>Send texts</b><span>Off stops every text straight away; emails carry on.</span></span>
          </label>`;

  // Hour options for the calendar view window ('' = auto).
  const calHourOpts = (cur, autoLabel, isEnd = false) => {
    const fmt = (min) => {
      if (min >= 1440) return '12:00 AM (midnight)';
      const h = Math.floor(min / 60), ap = h >= 12 ? 'PM' : 'AM';
      return `${(h % 12) || 12}:00 ${ap}`;
    };
    let opts = `<option value="" ${!cur ? 'selected' : ''}>${autoLabel}</option>`;
    for (let mn = isEnd ? 60 : 0; mn <= (isEnd ? 1440 : 1380); mn += 60) {
      opts += `<option value="${mn}" ${String(cur) === String(mn) ? 'selected' : ''}>${fmt(mn)}</option>`;
    }
    return opts;
  };

  // One row per customer notification type: an on/off toggle + a channel
  // picker (Email / SMS / Both) so the owner controls each type separately.
  const notifRow = (enKey, chanKey, label, hint) => {
    const chan = ['email', 'sms', 'both'].includes(s[chanKey]) ? s[chanKey] : 'email';
    return `<div class="notif-row">
      <label class="notif-toggle">
        <input type="checkbox" class="chk" name="${enKey}" ${s[enKey] === '1' ? 'checked' : ''}>
        <span>${label}</span>
      </label>
      <select name="${chanKey}" class="notif-chan" aria-label="${label} delivery channel">
        <option value="email" ${chan === 'email' ? 'selected' : ''}>Email</option>
        <option value="sms" ${chan === 'sms' ? 'selected' : ''}>SMS</option>
        <option value="both" ${chan === 'both' ? 'selected' : ''}>Email + SMS</option>
      </select>
    </div>${hint ? `<div class="hint notif-hint">${hint}</div>` : ''}`;
  };

  container.innerHTML = `
    <div class="page-head">
      <div class="ph-icon">${icon('settings', 20)}</div>
      <div><h1>Settings</h1><div class="ph-sub">Everything about how Kairo runs for your business</div></div>
    </div>
    <div class="set-nav">
      <div class="set-tabs" role="tablist" aria-label="Settings sections">
        ${SETTINGS_GROUPS.map((g) => `<button type="button" role="tab" class="set-tab" data-group="${g.id}" aria-selected="false">${icon(g.icon, 15)}<span>${g.label}</span></button>`).join('')}
      </div>
    </div>
    <div class="set-intro">
      <div><div class="set-intro-t" id="set-title"></div><div class="set-intro-s" id="set-say"></div></div>
      <label class="set-search">${icon('search', 15)}
        <input type="search" id="set-q" placeholder="Find a setting" autocomplete="off" aria-label="Find a setting"></label>
    </div>
    <div class="settings-grid">
      <div class="card" data-sec="profile">
        <div class="card-title">Business profile</div>
        <div class="card-sub" style="margin-bottom:16px">Shown on your booking page and invoices</div>
        <form id="set-profile" style="display:flex;flex-direction:column;gap:13px">
          <div class="field"><label>Business name</label><input name="business_name" value="${esc(s.business_name || '')}"></div>
          <div class="form-grid">
            <div class="field"><label>Phone</label><input name="business_phone" value="${esc(s.business_phone || '')}"></div>
            <div class="field"><label>Email</label><input name="business_email" value="${esc(s.business_email || '')}"></div>
          </div>
          <div class="field"><label>Address</label><input name="business_address" value="${esc(s.business_address || '')}"></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save profile</button>
        </form>
      </div>

      <div class="card" data-sec="hours">
        <div class="card-title">Hours &amp; booking</div>
        <div class="card-sub" style="margin-bottom:16px">Controls the calendar grid and online booking slots</div>
        <form id="set-hours" style="display:flex;flex-direction:column;gap:13px">
          <div class="form-grid">
            <div class="field"><label>Opens</label>
              <select name="open_min">${timeOptions(Number(s.open_min || 480), { from: 240, to: 780, step: 30 })}</select></div>
            <div class="field"><label>Closes</label>
              <select name="close_min">${timeOptions(Number(s.close_min || 1200), { from: 780, to: 1440, step: 30 })}</select></div>
          </div>
          <div class="field"><label>Your week</label>
            <div class="week-rules" id="week-rules">${weekRulesHtml(s)}</div>
            <div class="hint">Set each day to closed, weekly, or <b>every 2nd/3rd/4th week</b>, so you can open every second Sunday with its own hours. Closed days and off weeks never appear on the customer booking page; you can still add a walk-in from the calendar.</div></div>
          <div class="form-grid">
            <div class="field"><label>Online booking slot interval</label>
              <select name="slot_interval">${[10, 15, 20, 30, 60].map((v) => `<option value="${v}" ${Number(s.slot_interval) === v ? 'selected' : ''}>${v} minutes</option>`).join('')}</select></div>
            <div class="field"><label>Minimum booking notice</label>
              <select name="booking_lead_min">${[
                [0, 'None, up to the last minute'], [15, '15 minutes ahead'], [30, '30 minutes ahead'],
                [60, '1 hour ahead'], [120, '2 hours ahead'], [240, '4 hours ahead'], [1440, '1 day ahead'],
              ].map(([v, lbl]) => `<option value="${v}" ${Number(s.booking_lead_min || 0) === v ? 'selected' : ''}>${lbl}</option>`).join('')}</select>
              <div class="hint">How far ahead a customer must book. Past times are never shown regardless.</div></div>
          </div>
          <div class="form-grid">
            <div class="field"><label>Calendar starts at</label>
              <select name="cal_start_min" class="nice-select">${calHourOpts(s.cal_start_min, 'Auto (2h before open)')}</select></div>
            <div class="field"><label>Calendar ends at</label>
              <select name="cal_end_min" class="nice-select">${calHourOpts(s.cal_end_min, 'Auto (2h after close)', true)}</select></div>
          </div>
          <div class="hint" style="margin-top:-4px">How much of the day your calendar shows and scrolls through. Set it wider to slot in early or late walk-ins. Appointments outside this window still always show.</div>
          <div class="form-grid">
            <div class="field"><label>Customers can book up to</label>
              <select name="booking_horizon_days" class="nice-select">${[30, 60, 90, 120, 180, 365]
                .map((d) => `<option value="${d}" ${Number(s.booking_horizon_days || 90) === d ? 'selected' : ''}>${d >= 365 ? '1 year' : `${d / 30} months`} ahead</option>`).join('')}</select>
              <div class="hint">How far into the future your booking page offers dates.</div></div>
            <div class="field"><label>Customers can cancel until</label>
              <select name="cancel_window_hours" class="nice-select">${[
                ['off', 'No online cancelling'], ['0', 'Any time before'], ['2', '2 hours before'],
                ['6', '6 hours before'], ['12', '12 hours before'], ['24', '24 hours before'], ['48', '2 days before'],
              ].map(([v, lbl]) => {
                const cur = s.client_cancel_enabled === '0' ? 'off' : String(Number(s.cancel_window_hours ?? 12));
                return `<option value="${v}" ${cur === v ? 'selected' : ''}>${lbl}</option>`;
              }).join('')}</select>
              <div class="hint">Their confirmation and reminder carry a cancel link. Inside this window it stops working and they are asked to call, so you always get notice.</div></div>
          </div>
          <div class="field"><label>Usual rebooking gap</label>
            <select name="rebook_weeks_default" class="nice-select">${[2, 3, 4, 5, 6, 8, 10, 12]
              .map((w) => `<option value="${w}" ${Number(s.rebook_weeks_default || 4) === w ? 'selected' : ''}>${w} weeks</option>`).join('')}</select>
            <div class="hint">What <b>Rebook</b> suggests when you book a client's next visit from the calendar. You can still change it each time.</div></div>
          <div class="field"><label>Time zone</label>
            <input name="business_tz" value="${esc(s.business_tz || '')}" placeholder="${esc(Intl.DateTimeFormat().resolvedOptions().timeZone || 'e.g. Australia/Melbourne')}">
            <div class="hint">Auto-detected from your device. It keeps the booking page showing the right upcoming times. Only change it if your salon is in a different zone to you.</div></div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;font-weight:500;color:var(--text-2);cursor:pointer">
              <input type="checkbox" name="booking_enabled" ${s.booking_enabled === '1' ? 'checked' : ''} class="chk">
              Accept online bookings</label></div>
          <div class="field"><label>Your booking link</label>
            <div class="copy-row">
              <input readonly value="${esc(bookingUrl)}" id="book-url">
              <button type="button" class="btn" id="copy-url">${icon('link')} Copy</button>
            </div>
            <div class="link-actions">
              <button type="button" class="btn small" id="open-url">${icon('external')} Open in browser</button>
              <button type="button" class="btn small" id="share-url" hidden>${icon('share')} Share</button>
            </div>
            ${rawLink ? `
            <div class="starter-nag" id="raw-link-nag">
              ${icon('link', 16)}
              <div>
                <b>This isn't your proper web address yet.</b>
                ${s.public_url_effective
                  ? `It's the temporary one your system was built on. It works — which is exactly why it's easy to
                     miss — but it isn't your business's name, and once it's in your Instagram bio and on your
                     cards it's very hard to take back.`
                  : `No address has been set, so Kairo is showing whatever you happen to be signed in at. That can
                     change, and any link you hand out now may stop working.`}
                <div class="starter-nag-actions">
                  ${s.public_url_from_env === '1'
                    ? '<span class="hint" style="margin:0">Ask whoever set your system up to point it at your own domain.</span>'
                    : '<button class="btn" type="button" id="fix-raw-link">Set your web address</button>'}
                </div>
              </div>
            </div>` : `
            <div class="live-note">${icon('check', 15)}
              <div><b>This link never changes.</b> Add a service, change a price or close a day and the same link
                shows it the moment you save. You never have to re-post it or send anyone a new one.</div></div>`}
            <div class="hint">Put it in your Instagram bio, Google profile and WhatsApp auto-reply. It opens in Safari
              or Chrome, so you keep your place in Kairo.</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save hours</button>
        </form>
      </div>

      <div class="card" data-sec="requests">
        <div class="card-title">Special requests</div>
        <div class="card-sub" style="margin-bottom:16px">A panel under your booking form for the
          customer your diary can't serve — someone who wants a Sunday, a later time, or who wants
          to check something before they book. Without it that person closes the tab and you never
          find out they were there.</div>
        <form id="set-requests" style="display:flex;flex-direction:column;gap:13px">
          <label class="opt-out">
            <input type="checkbox" class="chk" name="enquiries_enabled" ${(s.enquiries_enabled ?? '1') === '1' ? 'checked' : ''}>
            <span><b>Let customers send a request from my booking page</b>
              <span>They tell you what they're after; it lands on your dashboard and pings your phone.
                Nothing is booked and nothing is sent to them automatically.</span></span>
          </label>
          <div class="field"><label>What the panel says</label>
            <textarea name="enquiries_note" rows="2" maxlength="300"
              placeholder="Tell us what you're after — a different day, a later time, or anything you want to check first — and we'll see what we can do.">${esc(s.enquiries_note || '')}</textarea>
            <div class="hint">Leave it empty to use the wording above. The heading stays
              <b>"Can't find a time that works?"</b> either way.</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save requests</button>
        </form>
        <div class="hint" style="margin-top:12px">Different from the <b>waitlist</b> below: that one
          messages people automatically when a day they wanted frees up, and only for days you already
          open. This one reaches you, about anything, and you reply yourself.</div>
      </div>

      <div class="card" data-sec="howbook">
        <div class="card-title">How clients book</div>
        <div class="card-sub" style="margin-bottom:16px">How your booking page takes bookings. Change it any
          time; your link stays the same.</div>
        ${(() => {
    const mode = s.consult_mode === '1' ? 'consult' : (s.approve_bookings === '1' ? 'approve' : 'instant');
    const opt = (value, title, say) => `
          <label class="pay-opt ${mode === value ? 'sel' : ''}">
            <input type="radio" name="book_mode" value="${value}" ${mode === value ? 'checked' : ''}>
            <span><b>${title}</b><br><span class="cell-sub">${say}</span></span>
          </label>`;
    return `
        <form id="set-howbook" style="display:flex;flex-direction:column;gap:10px">
          ${opt('instant', 'Straight in',
    'Clients pick a service and a free time, and they\'re booked. Your phone gets a notification.')}
          ${opt('approve', 'They pick a time, you approve',
    'Your menu and free times stay on show. Clients choose a time and send a request; the time is held for them, your phone gets a notification, and you <b>accept or decline</b>. Nothing is booked until you accept, and they\'re told either way.')}
          ${opt('consult', 'They message you first',
    'No times on your booking page, just a button to message you. You book them yourself by sending a link (set up under <b>Consultation first</b> below).')}
          <div class="field" id="howbook-hold" ${mode === 'approve' ? '' : 'hidden'}><label>Hold a requested time for</label>
            <select name="request_expiry_hours" class="nice-select">${[
    [6, '6 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days'], [168, 'A week'],
  ].map(([v, lab]) => `<option value="${v}" ${Number(s.request_expiry_hours || 48) === v ? 'selected' : ''}>${lab}</option>`).join('')}</select>
            <div class="hint">If you haven't answered by then, the time is released and they're told, so nobody
              is left waiting. Requests show at the top of your dashboard and in your calendar.</div></div>
          <button class="btn primary" style="align-self:flex-start;margin-top:4px">${icon('check')} Save</button>
        </form>`;
  })()}
      </div>

      <div class="card" data-sec="consult">
        <div class="card-title">Consultation first</div>
        <div class="card-sub" style="margin-bottom:16px">For a business that wants to speak to every client
          before they get near the diary. Your booking page stops taking bookings and invites people to
          message you instead; you have the conversation, then send them a booking link for the exact
          service and time you agreed.</div>
        <form id="set-consult" style="display:flex;flex-direction:column;gap:13px">
          <label class="opt-out">
            <input type="checkbox" class="chk" name="consult_mode" ${s.consult_mode === '1' ? 'checked' : ''}>
            <span><b>Take bookings by consultation only</b>
              <span>Your booking page stops letting people pick their own slot. You book them yourself,
                by sending a link.</span></span>
          </label>
          <div class="field"><label>Where should people message you?</label>
            <select name="consult_channel" class="nice-select">${[
    ['instagram', 'Instagram'], ['whatsapp', 'WhatsApp'], ['facebook', 'Facebook Messenger'],
    ['phone', 'Phone'], ['email', 'Email'], ['other', 'Somewhere else'],
  ].map(([v, lab]) => `<option value="${v}" ${(s.consult_channel || 'instagram') === v ? 'selected' : ''}>${lab}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Your handle, number or link</label>
            <input name="consult_handle" value="${esc(s.consult_handle || '')}" placeholder="@yoursalon">
            <div class="hint">An Instagram handle, a mobile number, or a full web address — whichever suits
              the channel above. This becomes the button on your booking page.</div></div>
          <div class="field"><label>What your page says</label>
            <textarea name="consult_note" rows="3" maxlength="600"
              placeholder="We like a quick chat before every appointment so we can get your colour and timing right.">${esc(s.consult_note || '')}</textarea>
            <div class="hint">Left empty, we use a sensible default. Say it in your own words if you'd rather.</div></div>

          <div class="card-title" style="margin-top:6px;font-size:14px">Booking links</div>
          <div class="field"><label>How they pay</label>
            <select name="invite_pay" class="nice-select">${[
    ['link', 'My own payment link — I check the money myself'],
    ['checkout', 'Card on the page (Stripe or Square)'],
    ['none', 'No payment — they pay on the day'],
  ].map(([v, lab]) => `<option value="${v}" ${(s.invite_pay || 'link') === v ? 'selected' : ''}>${lab}</option>`).join('')}</select>
            <div class="hint">
              ${(s.invite_pay || 'link') === 'link'
    ? `A payment link can't tell Kairo when it's been paid — nothing comes back from Stripe or PayPal to
                   say so. Your client taps <b>I've paid</b>, we hold their slot and send the alert to your phone,
                   and <b>the booking is made when you confirm it</b>. It is the one honest way to do it without
                   connecting a card processor.`
    : (s.invite_pay === 'checkout'
      ? `Kairo takes the payment and confirms the booking by itself — no checking, nothing for you to do.
                   Needs Stripe or Square connected under <b>Payments</b>.`
      : `They just confirm the time and pay you on the day.`)}
            </div></div>
          ${(s.invite_pay || 'link') === 'link' ? `
          <div class="field"><label>Your payment link</label>
            <input name="pos_payment_link" value="${esc(s.pos_payment_link || '')}"
              placeholder="https://buy.stripe.com/… or paypal.me/…">
            <div class="hint">A Stripe Payment Link, Square Online link or PayPal.me address. This is the
              same link the till uses.${!String(s.pos_payment_link || '').trim()
    ? ' <b>Without one, booking links can\'t ask for money at all.</b>' : ''}</div></div>` : ''}
          ${(s.invite_pay || 'link') === 'link' ? `
          <div class="field"><label>Who confirms the booking</label>
            <select name="invite_confirm" class="nice-select">
              <option value="auto" ${(s.invite_confirm || 'auto') === 'auto' ? 'selected' : ''}>
                The client — as soon as they say they've paid</option>
              <option value="owner" ${s.invite_confirm === 'owner' ? 'selected' : ''}>
                Me — after I've checked the money arrived</option>
            </select>
            <div class="hint">${(s.invite_confirm || 'auto') === 'auto'
    ? `Their confirmation goes out the moment they tap <b>I've paid</b>, so a booking link feels like
       a booking rather than a form. They can't tap it until they've opened your payment link — which
       stops somebody ticking the box without going near it — but <b>it is still their word</b>.
       If a booking matters more than the deposit, that's the right trade. If it doesn't, switch this.`
    : `Nothing is booked until you tap <b>Confirm &amp; book</b>. You get a notification on your phone
       the moment somebody says they've paid, their slot stays held, and their page tells them plainly
       that it isn't booked yet. Safer, but it needs you.`}</div></div>` : ''}
          <div class="field"><label>Hold a slot for</label>
            <select name="invite_expiry_hours" class="nice-select">${[
    [6, '6 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days'], [168, 'A week'],
  ].map(([v, lab]) => `<option value="${v}" ${Number(s.invite_expiry_hours || 48) === v ? 'selected' : ''}>${lab}</option>`).join('')}</select>
            <div class="hint">A link nobody answers releases its time automatically, so one forgotten
              conversation can't sit on a Saturday afternoon for a month.</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save consultation settings</button>
        </form>
      </div>

      <div class="card" data-sec="page">
        <div class="card-title">What your booking page shows</div>
        <div class="card-sub" style="margin-bottom:16px">Below the booking form, your page can carry an
          About, Contact, Location and Reviews section, with a bar at the top that follows the customer
          as they scroll. Turn off anything you have nothing to put in — an empty section looks worse
          than a missing one.</div>
        <form id="set-page" style="display:flex;flex-direction:column;gap:11px">
          ${[
    ['page_show_about', 'about', 'About', 'A few lines about the business, below.'],
    ['page_show_contact', 'contact', 'Contact', 'Your phone number, tappable.'],
    ['page_show_location', 'location', 'Location', 'Your address, with a link to directions.'],
    ['page_show_map', 'map', 'A "Get directions" button', 'Opens the address in their own map app.'],
    ['page_show_hours', 'hours', 'Opening hours', 'The week, from the hours you already set.'],
    ['page_show_reviews', 'reviews', 'Reviews', 'Off unless you turn it on. Shows your rating out of five and how the scores are spread — all of them, including any bad ones.'],
    // Ticked from what the page is showing, not from the stored key — see
    // livePageSections. The two differ on any business that has never saved
    // this card, which is every business until it does.
  ].map(([key, id, label, hint]) => {
    const nothingYet = (live.empty || []).includes(id);
    return `
            <label class="opt-out${nothingYet ? ' waiting' : ''}">
              <input type="checkbox" class="chk" name="${key}" ${live[id] ? 'checked' : ''}>
              <span><b>${label}</b><span>${nothingYet ? NOTHING_YET[id] : hint}</span></span>
            </label>`;
  }).join('')}
          <div class="field"><label>About text</label>
            <textarea name="page_about_text" rows="4" maxlength="1200"
              placeholder="What you do, who you do it for, and anything somebody deciding whether to book should know.">${esc(s.page_about_text || '')}</textarea>
            <div class="hint">Shown under About. Left empty, your tagline is used instead.</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save page sections</button>
        </form>
      </div>

      <div class="card" data-sec="terms">
        <div class="card-title">Terms &amp; conditions</div>
        <div class="card-sub" style="margin-bottom:16px">Your own terms, in your own words: deposits, lateness,
          cancellations, aftercare, anything clients should know before they book. A
          <b>Terms &amp; conditions</b> link shows on your booking page as soon as there's something here.</div>
        <form id="set-terms" style="display:flex;flex-direction:column;gap:12px">
          <div class="field"><label>Your terms &amp; conditions</label>
            <textarea name="page_terms" rows="9" maxlength="12000"
              placeholder="e.g.&#10;- A $20 deposit secures your booking and comes off your final price.&#10;- Please arrive with clean lashes, no mascara.&#10;- More than 15 minutes late may mean a shorter service or a new booking.&#10;- Cancellations need 24 hours' notice.">${esc(s.page_terms || '')}</textarea>
            <div class="hint">Plain text. Start a new line for each point.</div></div>
          <label class="opt-out">
            <input type="checkbox" class="chk" name="page_terms_required" ${s.page_terms_required === '1' ? 'checked' : ''}>
            <span><b>Clients must tick "I agree" before booking</b><span>Off: the page says "By booking, you agree to our
              terms". On: they tick a box, and the booking can't go through without it.</span></span>
          </label>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <button class="btn primary">${icon('check')} Save terms</button>
            <a class="btn" href="/book" target="_blank" rel="noopener noreferrer">See your booking page ↗</a>
          </div>
        </form>
      </div>

      <div class="card" data-sec="brand">
        <div class="card-title">Booking page appearance</div>
        <div class="card-sub" style="margin-bottom:16px">Make the customer booking page match the business's brand.
          logo, colour and light/dark style. <a href="/book" target="_blank" rel="noopener noreferrer">Open the booking page ↗</a> to preview.</div>
        <form id="set-brand" style="display:flex;flex-direction:column;gap:13px">
          <div class="field"><label>Colour scheme</label>
            <div id="brand-schemes" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:9px">
              ${Object.entries(SCHEMES).map(([id, sc]) => {
                const active = (s.brand_scheme || (s.brand_theme === 'light' ? 'daylight' : 'midnight')) === id;
                return `
                <button type="button" data-scheme="${id}" aria-pressed="${active}"
                  style="display:flex;flex-direction:column;gap:0;overflow:hidden;text-align:left;border-radius:10px;padding:0;cursor:pointer;
                         border:2px solid ${active ? 'var(--accent)' : 'var(--border)'}">
                  <span style="display:block;height:34px;background:${sc.bg};position:relative">
                    <span style="position:absolute;left:8px;top:8px;right:26px;height:7px;border-radius:4px;background:${sc.panel2}"></span>
                    <span style="position:absolute;left:8px;top:20px;width:38px;height:7px;border-radius:4px;background:${sc.panel3}"></span>
                  </span>
                  <span style="display:block;padding:6px 9px;font-size:11.5px;font-weight:600;background:var(--panel-2);color:var(--text-2)">${sc.label}</span>
                </button>`;
              }).join('')}
            </div>
            <input type="hidden" name="brand_scheme" value="${esc(s.brand_scheme || (s.brand_theme === 'light' ? 'daylight' : 'midnight'))}">
            <div class="hint">The whole booking page takes this scheme (background, cards and text); your brand colour below is used for buttons and highlights on top of it.</div></div>
          <div class="field"><label>Font style</label>
            <select name="brand_font">
              <option value="modern" ${s.brand_font !== 'classic' && s.brand_font !== 'rounded' ? 'selected' : ''}>Modern (clean sans)</option>
              <option value="classic" ${s.brand_font === 'classic' ? 'selected' : ''}>Classic (elegant serif)</option>
              <option value="rounded" ${s.brand_font === 'rounded' ? 'selected' : ''}>Rounded (friendly)</option>
            </select></div>
          <div class="field"><label>Brand colour</label>
            <div class="color-row" id="brand-swatches">
              ${['#38bdf8', '#d55181', '#a855f7', '#f59e0b', '#10b981', '#e11d48', '#c2874a'].map((c) =>
                `<button type="button" class="color-dot${(s.brand_accent || '#38bdf8').toLowerCase() === c ? ' is-on' : ''}" data-c="${c}" style="--dot:${c}" aria-label="Brand colour ${esc(c)}"></button>`).join('')}
              <input type="color" class="color-pick" name="brand_accent" value="${esc(/^#[0-9a-fA-F]{6}$/.test(s.brand_accent || '') ? s.brand_accent : '#38bdf8')}" title="Custom colour">
            </div>
            <div class="hint">Buttons, highlights and time slots on the booking page use this colour.</div></div>
          <div class="field"><label>Logo (optional)</label>
            <div style="display:flex;gap:10px;align-items:center">
              <img id="brand-logo-preview" src="${s.brand_logo && s.brand_logo.startsWith('data:image/') ? esc(s.brand_logo) : ''}"
                alt="" style="height:44px;max-width:140px;object-fit:contain;border-radius:8px;border:1px solid var(--border);
                background:var(--bg-raise);padding:4px;${s.brand_logo ? '' : 'display:none'}">
              <button type="button" class="btn small" id="brand-logo-pick">${icon('upload')} Upload logo</button>
              <button type="button" class="btn small danger" id="brand-logo-clear" style="${s.brand_logo ? '' : 'display:none'}">Remove</button>
              <input type="file" id="brand-logo-file" accept="image/png,image/jpeg,image/svg+xml,image/webp" style="display:none">
            </div>
            <div class="hint">PNG/JPG/SVG, up to ~250 KB. Shown at the top of the booking page.</div></div>
          <div class="field"><label>Cover photo (optional)</label>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <img id="brand-cover-preview" src="${s.brand_cover && s.brand_cover.startsWith('data:image/') ? esc(s.brand_cover) : ''}"
                alt="" style="height:56px;max-width:180px;object-fit:cover;border-radius:8px;border:1px solid var(--border);${s.brand_cover ? '' : 'display:none'}">
              <button type="button" class="btn small" id="brand-cover-pick">${icon('upload')} Upload cover</button>
              <button type="button" class="btn small danger" id="brand-cover-clear" style="${s.brand_cover ? '' : 'display:none'}">Remove</button>
              <input type="file" id="brand-cover-file" accept="image/png,image/jpeg,image/webp" style="display:none">
            </div>
            <div class="hint">A wide banner (a shot of your space or work) across the top of the booking page. Up to ~600 KB.</div></div>
          <div class="field"><label>Gallery of your work (up to 4 photos)</label>
            <div class="gal-edit" id="brand-gallery-list"></div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px">
              <button type="button" class="btn small" id="brand-gallery-add">${icon('upload')} Add photos</button>
              <input type="file" id="brand-gallery-file" accept="image/*" multiple style="display:none">
            </div>
            <div class="hint">Shown in a row above your services on the booking page; clients tap one to see it
              big. To show a photo next to a particular service, add it to that service under <b>Services</b>.</div></div>
          <div class="field"><label>Welcome line (optional)</label>
            <input name="brand_tagline" value="${esc(s.brand_tagline || '')}" placeholder="e.g. Colour, cuts & care in the heart of town" maxlength="120"></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save appearance</button>
        </form>
      </div>

      <div class="card" data-sec="billing">
        <div class="card-title">Invoices &amp; receipts</div>
        <div class="card-sub" style="margin-bottom:16px">Applied to new invoices, and printed on every receipt</div>
        <form id="set-billing" style="display:flex;flex-direction:column;gap:13px">
          <div class="form-grid">
            <div class="field"><label>Currency symbol</label><input name="currency" value="${esc(s.currency || '$')}" maxlength="4"></div>
            <div class="field"><label>Tax rate %</label><input name="tax_rate" type="number" step="0.1" min="0" value="${esc(s.tax_rate || '0')}"></div>
            <div class="field"><label>Invoice prefix</label><input name="invoice_prefix" value="${esc(s.invoice_prefix || 'INV-')}"></div>
            <div class="field"><label>Due after (days)</label><input name="invoice_due_days" type="number" min="0" value="${esc(s.invoice_due_days || '7')}"></div>
          </div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;font-weight:500;color:var(--text-2);cursor:pointer">
              <input type="checkbox" name="prices_include_tax" ${s.prices_include_tax !== '0' ? 'checked' : ''} class="chk">
              My prices include GST</label>
            <div class="hint">In Australia a price shown to a client has to include GST, so leave this on: a $150 colour is $150 on the invoice, and the receipt says $13.64 of it was GST. Turn it off only if you quote prices before GST, as some businesses do to other businesses.</div></div>
          <div class="field"><label>ABN (optional)</label><input name="business_abn" inputmode="numeric" value="${esc(s.business_abn || '')}" placeholder="12 345 678 901" maxlength="30">
            <div class="hint">Printed on every receipt and invoice. With an ABN and a tax rate, receipts are titled <b>Tax invoice</b> and show the GST, which is what a client needs to claim it.</div></div>
          <div class="field"><label>Invoice footer</label><input name="invoice_footer" value="${esc(s.invoice_footer || '')}"></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save billing</button>
        </form>
      </div>

      <div class="card" data-sec="notif">
        <div class="card-title">Notifications</div>
        <div class="card-sub" style="margin-bottom:16px">What Kairo sends your clients for you — confirmations,
          reminders, receipts and review requests. Email is included and free; texts go through your own
          ClickSend account once SMS is on. Every message sent is listed on the
          <a href="#/messages">Messages</a> page.</div>
        <form id="set-notif" style="display:flex;flex-direction:column;gap:13px">
          <div>
            <div class="notif-head"><span>Customer notification</span><span>Send by</span></div>
            ${notifRow('confirm_enabled', 'chan_confirmation', 'Booking confirmations', 'Sent the moment a booking is made.')}
            ${notifRow('reminders_enabled', 'chan_reminder', 'Appointment reminders', 'Sent a set number of hours before the visit.')}
            ${notifRow('receipts_enabled', 'chan_receipt', 'Payment receipts', 'Sent the moment a payment or deposit is recorded.')}
            ${notifRow('review_requests_enabled', 'chan_review_request', 'Review requests', 'Sent after a visit is marked Completed.')}
            <div class="hint" style="margin-top:8px">Choose Email, SMS, or both for each. <b>Texts only go out once they're set up</b> in the Text messages card. Until then everything goes by email, so nothing is billed by accident.</div>
          </div>
          <div class="field" data-sec-anchor="confirm-note"><label>Add a note to every booking confirmation (optional)</label>
            <textarea name="confirm_note" rows="3" maxlength="600"
              placeholder="e.g. Please arrive with clean lashes, no mascara. Running late? Text me on 0400 000 000.">${esc(s.confirm_note || '')}</textarea>
            <div class="hint">Shown in every confirmation, under the booking details, whether they booked online or you booked them in.
              To add a message to just one booking, write it when you book them in.</div></div>
          <label style="display:flex;align-items:center;gap:8px;font-weight:600;color:var(--text-2);cursor:pointer;margin-top:4px">
            <input type="checkbox" name="owner_notify_enabled" ${s.owner_notify_enabled === '1' ? 'checked' : ''} class="chk">
            Email me when a customer books online</label>
          <div class="form-grid">
            <div class="field"><label>Remind clients this many hours before</label>
              <select name="reminder_hours">${[2, 4, 12, 24, 48].map((h) => `<option value="${h}" ${Number(s.reminder_hours) === h ? 'selected' : ''}>${h} hours</option>`).join('')}</select></div>
            <div class="field"><label>Ask for a review this many hours after</label>
              <select name="review_delay_hours">${[0, 1, 2, 4, 24].map((h) => `<option value="${h}" ${Number(s.review_delay_hours) === h ? 'selected' : ''}>${h === 0 ? 'Immediately' : `${h} hour${h > 1 ? 's' : ''}`}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Google review link (optional)</label>
            <input name="google_review_url" value="${esc(s.google_review_url || '')}" placeholder="https://g.page/r/…/review">
            <div class="hint">Clients who rate you 4-5★ get a one-tap link to also post this on Google.</div></div>
          <div class="field"><label>Your website address</label>
            <input name="public_url" value="${esc(s.public_url_from_env === '1' ? s.public_url_effective : (s.public_url || ''))}"
              placeholder="${esc(location.origin)}" ${s.public_url_from_env === '1' ? 'disabled' : ''}>
            <div class="hint">${s.public_url_from_env === '1'
              ? `Set on the server, so it can't be changed here — that's deliberate, because every cancel link,
                 review link and QR code is built from it. Ask whoever set your system up to change it.`
              : `Every cancel link, review link and QR code in your messages is built from this.
                 Auto-filled during setup — only change it if you move to a custom domain.`}</div></div>
          <div class="field"><label>Resend API key (email)${keySaved(s.resend_api_key_set)}</label>
            <input name="resend_api_key" type="password" value="" placeholder="${keyPlaceholder(s.resend_api_key_set, 're_…')}" autocomplete="off"></div>
          <div class="field"><label>From email (verified in Resend)</label>
            <input name="notif_from_email" value="${esc(s.notif_from_email || '')}" placeholder="bookings@yourdomain.com"></div>
          <div class="field"><label>Replies go to</label>
            <input name="notif_reply_to" value="${esc(s.notif_reply_to || '')}" placeholder="${esc(s.business_email || 'you@yourbusiness.com')}">
            <div class="hint">Messages are <i>sent</i> from an address that can't receive mail, so without this a client
              who hits Reply — "can I move to 3?" — just gets a bounce and you never hear about it.
              ${s.reply_to_invalid === '1'
                ? `<b style="color:var(--amber)">That doesn't look like an email address</b>, so it's being ignored.
                   ${s.reply_to_effective ? `Replies are going to <b>${esc(s.reply_to_effective)}</b> instead.` : 'Replies bounce.'}`
                : s.reply_to_effective
                  ? `Right now replies go to <b>${esc(s.reply_to_effective)}</b>.`
                  : '<b style="color:var(--amber)">Right now replies bounce.</b> Add an address here, or set your business email above.'}</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save notifications</button>
        </form>
      </div>

      <div class="card" data-sec="apppush">
        <div class="card-title">Phone notifications</div>
        <div class="card-sub" style="margin-bottom:16px">What the Kairo app on your phone wakes you
          for. These are <b>free</b> and instant — they don't cost a text or an email, and they go to
          every phone signed into your account. ${!push
    ? ''
    : !push.available
      ? 'Push isn\'t switched on for this server yet, so these are saved but nothing will arrive.'
      : push.devices > 0
        ? `<b>${push.devices} phone${push.devices === 1 ? '' : 's'} signed in.</b>`
        : inApp()
          // Already in the app: what this phone needs is in the note below.
          ? '<b>No phone is signed in yet.</b>'
          : appStore
          ? `<b>No phone is signed in yet</b> — <a href="${esc(appStore)}" target="_blank" rel="noopener noreferrer">get Kairo from the App Store</a> and sign in, and these start working.`
          : '<b>No phone is signed in yet</b> — install Kairo on your phone and sign in, and these start working.'}</div>
        ${push && push.available ? `
        <div class="push-phones" id="push-phones" aria-live="polite"><div class="hint">Checking your phones…</div></div>
        <div class="push-test-row">
          <button type="button" class="btn" id="push-test">${icon('send', 14)} Send a test notification</button>
          <span class="hint" id="push-test-say">Goes to every phone signed in as you.</span>
        </div>` : ''}
        <form id="set-apppush" style="display:flex;flex-direction:column;gap:11px">
          ${[
    ['push_new_booking', 'When somebody books', 'The one that earns the app its place on your home screen — you find out from your own book, not from an email tonight.', '1'],
    ['push_cancellation', 'When somebody cancels', 'A free slot you hear about tonight is a slot you can still sell. One you hear about in the morning is gone.', '1'],
    ['push_payment_check', 'When a booking link says it has been paid', 'Only matters if you confirm payments yourself. Tells you there is money to check and somebody waiting on you.', '1'],
    ['push_daily_summary', 'A summary each morning', 'How many appointments today and when the first one is. Silent on a day with nothing in it.', '0'],
    ['push_enquiry', 'When somebody sends a special request', 'They asked for a time you don\'t offer and are waiting on an answer. The sooner you see it, the more likely they still book.', '1'],
    ['push_payment_received', 'When a client pays online', 'A deposit or a full payment made on your booking page, the moment it lands.', '1'],
    ['push_review', 'When a client leaves a review', 'The stars and what they wrote. A low one is worth a call while the visit is still fresh.', '1'],
  ].map(([key, label, hint, dflt]) => `
            <label class="opt-out">
              <input type="checkbox" class="chk" name="${key}" ${(s[key] ?? dflt) === '1' ? 'checked' : ''}>
              <span><b>${label}</b><span>${hint}</span></span>
            </label>`).join('')}
          <div class="field" id="summary-hour-field" ${(s.push_daily_summary || '0') === '1' ? '' : 'hidden'}>
            <label>Send the morning summary at</label>
            <select name="push_summary_hour" class="nice-select">${
  Array.from({ length: 24 }, (_, h) => h).map((h) => `<option value="${h}" ${
    Number(s.push_summary_hour || 7) === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select>
            <div class="hint">Your salon's own time.</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save phone notifications</button>
        </form>
        <div class="hint" style="margin-top:12px">Always sent, whatever is ticked: a new sign-in to your
          account, and texts stopping because your SMS credit ran out. Reminders to <b>clients</b> are
          separate — those are the email and SMS settings below, and they go to the customer, not to you.</div>
      </div>

      ${kai && kai.server ? `
      <div class="card" data-sec="kai">
        <div class="card-title">Kai, the AI assistant</div>
        <div class="card-sub" style="margin-bottom:16px">Kai does things in your book when you ask in plain
          words. It runs on Claude, made by Anthropic, and each person is asked before their first chat.
          Switch it off here and nobody in this business can use it.</div>
        <form id="set-kai" style="display:flex;flex-direction:column;gap:11px">
          <label class="opt-out">
            <input type="checkbox" class="chk" name="kai_enabled" ${kai.salon_enabled ? 'checked' : ''}>
            <span><b>Allow Kai in this business</b><span>Off means Kai only offers its built-in shortcuts and nothing is sent to Anthropic.</span></span>
          </label>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save</button>
        </form>
      </div>` : ''}

      <div class="card" data-sec="sms">
        <div class="card-title">Text messages</div>
        ${smsReady ? `
        <!-- Credit is prepaid: when it runs out, texts simply stop. The number
             lives here, next to the switch that spends it. -->
        <div id="sms-credit" class="sms-credit is-loading">
          <div class="sc-main"><span class="sc-amount">·····</span>
            <span class="sc-sub">checking your ClickSend balance…</span></div>
        </div>` : ''}
        <div class="card-sub" style="margin-bottom:16px">${smsLive
    ? `Texts are <b>on</b>. The messages set to <b>SMS</b> or <b>Email + SMS</b> above go by text as
          well. You pay ClickSend directly, a few cents a text — Kairo adds nothing.`
    : `Reminders by <b>text</b> as well as email — the surest way to stop no-shows. Texts go through
          your own ClickSend account: you pay them a few cents a text and Kairo adds nothing. Off until
          you set it up, so nothing is ever billed by accident.`}</div>
        <!-- The guided path, first and on its own. An owner who has never heard
             of ClickSend should never have to guess where a username and an API
             key come from — or find out three weeks later, from a client, that
             no reminder ever arrived. -->
        <div class="sms-start">
          ${smsLive ? '' : smsVideoCard()}
          <div class="sms-start-go">
            <button type="button" class="btn primary ss-launch" id="sms-guided">
              ${icon('send', 14)} ${smsLive && s.clicksend_api_key_set ? 'Change text messages' : 'Set up text messages'}</button>
            <span class="hint">${smsLive ? 'Change what is texted, or send another test.'
    : 'Four steps, about five minutes. Texts switch on at the end, once a test reaches your phone.'}</span>
          </div>
        </div>
        <form id="set-sms" style="display:flex;flex-direction:column;gap:13px;margin-top:16px">
          ${smsReady ? smsSwitch : ''}
          <details class="ss-manual sms-advanced">
            <summary>${smsReady ? 'Advanced: provider, keys and sender name' : 'Advanced: enter the details yourself, or use another provider'}</summary>
            <div style="display:flex;flex-direction:column;gap:13px">
          ${smsReady ? '' : smsSwitch}
          <div class="field"><label>SMS provider</label>
            <select name="sms_provider" id="sms-provider">
              <option value="clicksend" ${(s.sms_provider || 'clicksend') === 'clicksend' ? 'selected' : ''}>ClickSend · simplest setup, great for Australia</option>
              <option value="telnyx" ${s.sms_provider === 'telnyx' ? 'selected' : ''}>Telnyx · cheapest per message, more setup</option>
              <option value="twilio" ${s.sms_provider === 'twilio' ? 'selected' : ''}>Twilio · widely used, has monthly number fees</option>
            </select>
            <div class="hint" id="sms-provider-hint"></div>
          </div>

          <div class="sms-fields" data-provider="clicksend">
            <div class="form-grid">
              <div class="field"><label>ClickSend username</label>
                <input name="clicksend_username" value="${esc(s.clicksend_username || '')}" placeholder="your ClickSend login" autocomplete="off"></div>
              <div class="field"><label>ClickSend API key${keySaved(s.clicksend_api_key_set)}</label>
                <input name="clicksend_api_key" type="password" value="" placeholder="${keyPlaceholder(s.clicksend_api_key_set, 'from ClickSend dashboard')}" autocomplete="off"></div>
            </div>
            <div class="field"><label>Sender name or number (optional)</label>
              <input name="clicksend_from" value="${esc(s.clicksend_from || '')}" placeholder="e.g. LuxeHair (business name) or +61…">
              <div class="hint">Two ways to do this. A <b>business-name sender</b> ("LuxeHair") looks best but has to be
                registered first: in ClickSend go to <b>Sender IDs → Manage Senders → Alpha Tags</b>, tap <b>+ Add</b>
                and apply with your ABN, then approve the email ACMA sends you (it usually clears within a day). Until it's approved, texts show as "Unverified". A
                <b>phone number</b> works straight away but shows a number rather than your name. Leave blank for a
                shared number.</div></div>
            ${s.clicksend_starter_active === '1' && s.clicksend_starter_dismissed !== '1' ? `
            <div class="starter-nag" id="starter-nag">
              ${icon('phone', 16)}
              <div>
                <b>You're texting from our starter number.</b>
                It was set up so your messages worked from day one — but it isn't yours, and your clients can't reply to it
                or save it as your number. Add your own sender in ClickSend, then put it in the box above.
                <div class="starter-nag-actions">
                  <a class="btn" href="https://dashboard.clicksend.com/account/senderIds" target="_blank" rel="noreferrer">${icon('external', 14)} Open ClickSend</a>
                  <button class="btn ghost" type="button" id="starter-dismiss">Not now</button>
                </div>
              </div>
            </div>` : ''}
          </div>

          <div class="sms-fields" data-provider="telnyx">
            <div class="field"><label>Telnyx API key${keySaved(s.telnyx_api_key_set)}</label>
              <input name="telnyx_api_key" type="password" value="" placeholder="${keyPlaceholder(s.telnyx_api_key_set, 'KEY…')}" autocomplete="off"></div>
            <div class="form-grid">
              <div class="field"><label>Sender number or ID</label>
                <input name="telnyx_from" value="${esc(s.telnyx_from || '')}" placeholder="+61… or LuxeHair"></div>
              <div class="field"><label>Messaging profile ID (optional)</label>
                <input name="telnyx_profile_id" value="${esc(s.telnyx_profile_id || '')}" placeholder="from Telnyx portal"></div>
            </div>
          </div>

          <div class="sms-fields" data-provider="twilio">
            <div class="form-grid">
              <div class="field"><label>Twilio Account SID</label>
                <input name="twilio_sid" value="${esc(s.twilio_sid || '')}" placeholder="AC…" autocomplete="off"></div>
              <div class="field"><label>Twilio Auth Token${keySaved(s.twilio_token_set)}</label>
                <input name="twilio_token" type="password" value="" placeholder="${keyPlaceholder(s.twilio_token_set, '')}" autocomplete="off"></div>
            </div>
            <div class="field"><label>Twilio phone number (sender)</label>
              <input name="twilio_from" value="${esc(s.twilio_from || '')}" placeholder="+15551234567"></div>
          </div>

          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save SMS settings</button>
            </div>
          </details>
          ${smsReady ? `<button class="btn" style="align-self:flex-start">${icon('check')} Save</button>` : ''}
        </form>

        <!-- The login for topping up credit on ClickSend's own site. Kept
             here, by the balance, because it is needed every few months and
             forgotten in between. Its own form, never part of the one above.
             Only once ClickSend is connected: before that there is no login. -->
        ${smsReady ? `<form class="cs-login" id="cs-login" autocomplete="off">
          <div class="cs-login-head">${icon('lock', 15)} <b>Your ClickSend login</b></div>
          <div class="hint">For topping up credit on the ClickSend website. Save it here so you don't have to
            remember it — only the business owner can see it, and Kairo never uses it to sign in anywhere.</div>
          <div class="form-grid">
            <div class="field"><label for="cs-login-user">Email or username</label>
              <input id="cs-login-user" autocomplete="off" spellcheck="false" placeholder="the email you log in to ClickSend with"></div>
            <div class="field"><label for="cs-login-pass">Password</label>
              <div class="cs-pass">
                <input id="cs-login-pass" type="password" autocomplete="new-password" spellcheck="false" placeholder="your ClickSend password">
                <button type="button" class="btn ghost" id="cs-login-show">Show</button>
                <button type="button" class="btn ghost" id="cs-login-copy" title="Copy the password">${icon('link', 14)} Copy</button>
              </div></div>
          </div>
          <div class="cs-login-actions">
            <button class="btn primary">${icon('check')} Save login</button>
            <a class="btn" href="https://dashboard.clicksend.com/" target="_blank" rel="noreferrer">${icon('external', 14)} Top up on ClickSend</a>
            <span class="hint" id="cs-login-state"></span>
          </div>
        </form>` : ''}
      </div>

      <div class="card" data-sec="poscard">
        <div class="card-title">In-person card payments (Point of Sale)</div>
        <div class="card-sub" style="margin-bottom:16px">How you take card payments at the counter. Cash and other methods
          are always available too.</div>
        <form id="set-poscard" style="display:flex;flex-direction:column;gap:10px">
          <label class="pay-opt ${(s.pos_card_method || 'stripe') === 'stripe' ? 'sel' : ''}">
            <input type="radio" name="pos_card_method" value="stripe" ${(s.pos_card_method || 'stripe') === 'stripe' ? 'checked' : ''}>
            <span><b>Stripe</b><br><span class="cell-sub">Kairo creates a secure pay link the customer completes on their phone
              (card, Apple&nbsp;Pay, Google&nbsp;Pay). Marks itself paid automatically. Uses the Stripe key below.</span></span>
          </label>
          <label class="pay-opt ${s.pos_card_method === 'square' ? 'sel' : ''}">
            <input type="radio" name="pos_card_method" value="square" ${s.pos_card_method === 'square' ? 'checked' : ''}>
            <span><b>Square</b><br><span class="cell-sub">Charge on your own Square reader / app the way you already do, then tap
              <b>Paid</b> in Kairo. No key or Square login needed. The bill is tracked here, the card is taken on Square.</span></span>
          </label>
          <button class="btn primary" style="align-self:flex-start;margin-top:4px">${icon('check')} Save card method</button>
        </form>
      </div>

      <div class="card" data-sec="payments">
        <div class="card-title">Taking payments online</div>
        <div class="card-sub" style="margin-bottom:16px">Connect <b>Stripe</b> or <b>Square</b> — whichever you
          already use. The money goes straight into your own account: Kairo never holds it and takes no
          commission. Customers can pay for every service they booked in one payment.</div>
        <form id="set-payments" style="display:flex;flex-direction:column;gap:13px">
          <div class="form-grid">
            <div class="field"><label>Who processes the card</label>
              <select name="pay_provider">
                <option value="stripe" ${s.pay_provider !== 'square' ? 'selected' : ''}>Stripe</option>
                <option value="square" ${s.pay_provider === 'square' ? 'selected' : ''}>Square</option>
              </select></div>
            <div class="field"><label>What customers are asked for</label>
              <select name="pay_mode">
                <option value="none" ${s.pay_mode === 'none' ? 'selected' : ''}>Nothing — pay in person</option>
                <option value="deposit" ${(s.pay_mode || 'deposit') === 'deposit' ? 'selected' : ''}>A deposit</option>
                <option value="choice" ${s.pay_mode === 'choice' ? 'selected' : ''}>Their choice — pay now or in person</option>
                <option value="full" ${s.pay_mode === 'full' ? 'selected' : ''}>The full amount, up front</option>
              </select>
              <div class="hint">"Their choice" is what most shops want: card for the people who prefer it,
                cash at the counter for the people who don't.</div></div>
          </div>
          <div class="field"><label>Stripe secret key${keySaved(s.stripe_secret_key_set)}</label>
            <input name="stripe_secret_key" type="password" value="" placeholder="${keyPlaceholder(s.stripe_secret_key_set, 'sk_live_… (or sk_test_… to try it)')}" autocomplete="off">
            <div class="hint">From <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noreferrer">Stripe → Developers → API keys</a>.</div></div>
          <div class="form-grid">
            <div class="field"><label>Square access token${keySaved(s.square_access_token_set)}</label>
              <input name="square_access_token" type="password" value="" placeholder="${keyPlaceholder(s.square_access_token_set, 'EAAA…')}" autocomplete="off">
              <div class="hint">Square Developer → your application → Production access token.</div></div>
            <div class="field"><label>Square location ID</label>
              <input name="square_location_id" value="${esc(s.square_location_id || '')}" placeholder="L1A2B3C4D5E6F" autocomplete="off">
              <div class="hint">Square Dashboard → Locations.</div></div>
          </div>
          <div class="form-grid">
            <div class="field"><label>Deposit</label>
              <select name="deposit_type">
                <option value="none" ${s.deposit_type === 'none' ? 'selected' : ''}>No deposit</option>
                <option value="fixed" ${s.deposit_type === 'fixed' ? 'selected' : ''}>Fixed amount</option>
                <option value="percent" ${s.deposit_type === 'percent' ? 'selected' : ''}>% of service price</option>
              </select></div>
            <div class="field"><label>Amount (${esc(s.currency || '$')} or %)</label>
              <input name="deposit_value" type="number" min="0" step="0.5" value="${esc(s.deposit_value || '20')}"></div>
          </div>
          <div class="field"><label>Currency code (for Stripe)</label>
            <input name="currency_code" value="${esc(s.currency_code || 'usd')}" maxlength="3" placeholder="usd">
            <div class="hint">3-letter ISO code: usd, gbp, eur, aud, cad…</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save payments</button>
        </form>
      </div>

      <div class="card" data-sec="waitlist">
        <div class="card-title">Waitlist &amp; automatic filling</div>
        <div class="card-sub" style="margin-bottom:16px">A cancellation is money you already earned and
          handed back — and the client who cancelled wanted that time, so somebody else probably does too.
          Let customers put their name down, and Kairo can offer a freed slot the moment it happens.</div>
        <div id="wl-status" class="backup-status is-loading">Checking…</div>
        <form id="set-waitlist" style="display:flex;flex-direction:column;gap:13px;margin-top:14px">
          <label style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:1px solid var(--border);border-radius:11px;cursor:pointer">
            <input type="checkbox" name="waitlist_enabled" ${s.waitlist_enabled === '1' ? 'checked' : ''} class="chk">
            <span><b>Let customers join a waitlist</b><span class="co-hint">Adds "put me on the waitlist" to your
              booking page when their time isn't free. Nothing is sent — the list just builds up.</span></span>
          </label>
          <label style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:1px solid var(--border);border-radius:11px;cursor:pointer">
            <input type="checkbox" name="waitlist_autofill" ${s.waitlist_autofill === '1' ? 'checked' : ''} class="chk">
            <span><b>Offer a cancelled slot automatically</b><span class="co-hint">The one thing Kairo does without
              asking you first — because a Saturday that frees up at 8pm on Thursday is worth far more than the same
              slot offered on Friday lunchtime, and you'll be cutting hair. Off unless you turn it on.</span></span>
          </label>
          <div class="form-grid">
            <div class="field"><label>Send offers by</label>
              <select name="waitlist_channel" class="nice-select">
                ${[['email', 'Email — free'], ['sms', 'SMS — costs credit, but gets read'], ['both', 'Email + SMS']]
                  .map(([v, l]) => `<option value="${v}" ${(s.waitlist_channel || 'email') === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select></div>
            <div class="field"><label>How many people per slot</label>
              <select name="waitlist_max_offers" class="nice-select">
                ${[1, 3, 5, 10].map((n) => `<option value="${n}" ${String(s.waitlist_max_offers || '5') === String(n) ? 'selected' : ''}>${n === 1 ? 'Just the first' : `First ${n}`}</option>`).join('')}
              </select>
              <div class="hint">First to book gets it. Nobody else is told it's gone.</div></div>
          </div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save waitlist</button>
        </form>
      </div>

      <div class="card" data-sec="noshow">
        <div class="card-title">No-shows</div>
        <div class="card-sub" style="margin-bottom:16px">A no-show is the one loss you can't recover —
          the slot is gone and there's nothing to sell in its place. <b>Everything here is off until you
          set a number</b>, and you can always overrule it for any one client on their own record.</div>
        <form id="set-noshow" style="display:flex;flex-direction:column;gap:13px">
          <label style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:1px solid var(--border);border-radius:11px;cursor:pointer">
            <input type="checkbox" name="confirm_requests_enabled" ${s.confirm_requests_enabled === '1' ? 'checked' : ''} class="chk">
            <span><b>Ask clients to confirm</b><span class="co-hint">Turns the reminder into a question with
              one tap either way. A yes makes them far more likely to turn up; a no arrives while you can
              still sell the slot. Costs nothing — it's the same message.</span></span>
          </label>
          <div class="form-grid">
            <div class="field"><label>Ask for a deposit after</label>
              <select name="noshow_deposit_after" class="nice-select">
                ${[0, 1, 2, 3, 4].map((n) => `<option value="${n}" ${String(s.noshow_deposit_after || '0') === String(n) ? 'selected' : ''}>${n === 0 ? 'Never' : `${n} no-show${n === 1 ? '' : 's'}`}</option>`).join('')}
              </select>
              <div class="hint">Counted over the last 90 days. Needs Stripe set up in Payments.</div></div>
            <div class="field"><label>Stop online booking after</label>
              <select name="noshow_block_after" class="nice-select">
                ${[0, 2, 3, 4, 5].map((n) => `<option value="${n}" ${String(s.noshow_block_after || '0') === String(n) ? 'selected' : ''}>${n === 0 ? 'Never' : `${n} no-shows`}</option>`).join('')}
              </select>
              <div class="hint">Counted over the last 180 days. They're asked to call you instead —
                never told a number.</div></div>
            <div class="field span2"><label>Always take a deposit on bookings over</label>
              <div style="display:flex;align-items:center;gap:8px">
                <span style="color:var(--muted)">${esc(s.currency || '$')}</span>
                <input name="deposit_over_dollars" type="number" min="0" step="1" style="max-width:120px"
                  value="${s.deposit_over_cents ? Math.round(Number(s.deposit_over_cents) / 100) : ''}"
                  placeholder="0 = off">
              </div>
              <div class="hint">Nothing to do with no-shows — this one protects a four-hour appointment
                whoever books it.</div></div>
          </div>
          <button class="btn primary" type="submit" style="align-self:flex-start">${icon('check')} Save no-show rules</button>
        </form>
        <div id="flagged" class="flagged is-loading" style="margin-top:18px">Checking…</div>
      </div>

      <div class="card" data-sec="safety">
        <div class="card-title">Patch tests &amp; consent</div>
        <div class="card-sub" style="margin-bottom:16px">You set what each service needs on the service
          itself — this is where you say how patch tests work across the salon. <b>Nothing here does
          anything until a service asks for one.</b> Kairo keeps the records; it never decides whether a
          treatment is safe.</div>
        <form id="set-safety" style="display:flex;flex-direction:column;gap:13px">
          <div class="form-grid">
            <div class="field"><label>The service you book patch tests as</label>
              <select name="patch_service_id" class="nice-select" id="patch-service">
                <option value="">Not set — clients are asked to call</option>
              </select>
              <div class="hint">Usually free and ten minutes. Without one, a client who needs a test is
                told to ring you instead of being offered a time.</div></div>
            <div class="field"><label>Must be done at least</label>
              <select name="patch_lead_hours" class="nice-select">
                ${[24, 48, 72].map((n) => `<option value="${n}" ${String(s.patch_lead_hours || '48') === String(n) ? 'selected' : ''}>${n} hours before</option>`).join('')}
              </select>
              <div class="hint">48 hours is what the instructions on a box of colour say.</div></div>
            <div class="field"><label>A patch test lasts</label>
              <select name="patch_valid_months" class="nice-select">
                ${[3, 6, 12, 24].map((n) => `<option value="${n}" ${String(s.patch_valid_months || '6') === String(n) ? 'selected' : ''}>${n} months</option>`).join('')}
              </select>
              <div class="hint">The default. Any service can ask for something different.</div></div>
          </div>
          <button class="btn primary" type="submit" style="align-self:flex-start">${icon('check')} Save</button>
        </form>
        <div id="safety-status" class="flagged is-loading" style="margin-top:18px">Checking…</div>
      </div>

      <div class="card" data-sec="marketing">
        <div class="card-title">Marketing automations</div>
        <div class="card-sub" style="margin-bottom:16px">Kairo can message clients on its own, based on
          their own visit rhythm rather than a blanket rule. <b>Everything here is off until you turn it
          on</b>, nothing sends without a cap, and everything it sends appears in Messages like any other
          message. Open one to see exactly who it would reach before you switch it on.</div>
        <div id="auto-list" class="auto-list is-loading">Loading…</div>
      </div>

      <div class="card" data-sec="backup">
        <div class="card-title">Backups</div>
        <div class="card-sub" style="margin-bottom:16px">Your whole business — every client, appointment,
          invoice and payment — lives in one file. If the machine it sits on is ever lost, this is what
          gets it back. A copy is emailed to you so it isn't stored next to the original.</div>
        <div id="backup-status" class="backup-status is-loading">Checking…</div>
        <form id="set-backup" style="display:flex;flex-direction:column;gap:13px;margin-top:14px">
          <label style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:1px solid var(--border);border-radius:11px;cursor:pointer">
            <input type="checkbox" name="backup_email_enabled" ${s.backup_email_enabled !== '0' ? 'checked' : ''} class="chk">
            <span><b>Email me a backup automatically</b><span class="co-hint">Sent to your business email as a small compressed file. Either this or choosing “Never” below turns it off.</span></span>
          </label>
          <div class="form-grid">
            <div class="field"><label>How often</label>
              <select name="backup_frequency" class="nice-select">
                ${[['daily', 'Every day'], ['weekly', 'Every week'], ['fortnightly', 'Every fortnight'],
                   ['monthly', 'Every month'], ['bimonthly', 'Every second month'], ['off', 'Never — I’ll download them myself']]
                  .map(([v, l]) => `<option value="${v}" ${(s.backup_frequency || 'weekly') === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select></div>
            <div class="field"><label>Send to</label>
              <input name="backup_email_to" value="${esc(s.backup_email_to || '')}" placeholder="${esc(s.business_email || 'your business email')}"></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" type="submit">${icon('check')} Save</button>
            <button class="btn" type="button" id="backup-now">${icon('send')} Send one now</button>
            <button class="btn" type="button" id="backup-download">${icon('download')} Download a copy</button>
          </div>
        </form>
      </div>

      ${s.operator_mode !== '1' ? '' : `
      <div class="card" data-sec="edge">
        <div class="card-title">Cloudflare protection</div>
        <div class="card-sub" style="margin-bottom:16px">Optional. If your booking link runs through Cloudflare,
          these two settings make that protection actually count. Leave them alone and nothing changes —
          Kairo's own limits and checks are on either way.</div>

        <div class="edge-block">
          <div class="edge-head">
            <b>Only accept traffic through Cloudflare</b>
            <span id="edge-mode-pill" class="pill">…</span>
          </div>
          <div class="card-sub" style="margin:6px 0 12px">Cloudflare filters bad traffic, but the address underneath
            stays reachable — anyone who finds it walks straight past the filtering. This makes Kairo refuse
            anything that didn't come through Cloudflare.</div>
          <div id="edge-status" class="backup-status is-loading">Checking…</div>
          <div id="edge-secret-out"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:13px">
            <button class="btn" type="button" id="edge-secret">${icon('shield')} <span>Generate the secret</span></button>
            <button class="btn" type="button" id="edge-monitor">${icon('eye')} Watch only</button>
            <button class="btn" type="button" id="edge-enforce">${icon('lock')} Turn the lock on</button>
            <button class="btn" type="button" id="edge-off">Turn it off</button>
          </div>
        </div>

        <form id="set-turnstile" class="edge-block" style="display:flex;flex-direction:column;gap:13px;margin-top:16px">
          <div class="edge-head"><b>"I'm not a robot" check on the booking page</b></div>
          <div class="card-sub" style="margin:-4px 0 2px">Your booking page has no login by design, so anything that
            finds it can create appointments. This puts Cloudflare's Turnstile check on the form — most customers
            never have to touch it. Create a free widget at Cloudflare → Turnstile and paste both keys here.</div>
          <label style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:1px solid var(--border);border-radius:11px;cursor:pointer">
            <input type="checkbox" name="turnstile_enabled" ${s.turnstile_enabled === '1' ? 'checked' : ''} class="chk">
            <span><b>Check visitors before taking a booking</b><span class="co-hint">Only takes effect once both keys below are saved.</span></span>
          </label>
          <div class="field"><label>Site key</label>
            <input name="turnstile_site_key" value="${esc(s.turnstile_site_key || '')}" placeholder="0x4AAAAAAA…">
            <div class="hint">The public half. Safe to be seen.</div></div>
          <div class="field"><label>Secret key</label>
            <input name="turnstile_secret_key" type="password" autocomplete="new-password"
              placeholder="${s.turnstile_secret_key_set ? 'Saved — leave blank to keep it' : '0x4AAAAAAA…'}">
            <div class="hint">Stored write-only. Type <b>__clear__</b> to remove it.</div></div>
          <button class="btn primary" style="align-self:flex-start">${icon('check')} Save check</button>
        </form>
      </div>`}

      <div class="card" data-sec="locations">
        <div class="card-title">Locations</div>
        <div class="card-sub" style="margin-bottom:16px">Running more than one branch? Each team member belongs to a location;
          the calendar and booking page get a location picker automatically.</div>
        <div id="loc-list">
          ${state.locations.map((l) => `
            <div class="list-item">
              <span class="st-icon tint-cyan" style="width:28px;height:28px">${icon('globe')}</span>
              <div style="flex:1"><div class="cell-main">${esc(l.name)}</div>
                <div class="cell-sub">${esc(l.address || '')}${l.phone ? ` · ${esc(l.phone)}` : ''}</div></div>
              <button class="icon-btn" data-edit-loc="${l.id}">${icon('edit')}</button>
            </div>`).join('')}
        </div>
        <button class="btn" id="loc-add" style="margin-top:12px">${icon('plus')} Add location</button>
      </div>

      <div class="card" data-sec="account">
        <div class="card-title">Your account</div>
        <div class="card-sub" style="margin-bottom:16px">Signed in as ${esc(state.user.email)}</div>
        <div class="hint" style="margin-bottom:14px">Your own name, password, email verification and plan live on your
          Account page. This page is for the business itself.</div>
        <a class="btn" href="#/account">${icon('user')} Open your account</a>
        ${state.user.email_verified ? '' : `
        <div style="border-top:1px solid var(--border);margin-top:20px;padding-top:16px">
          <div class="card-title" style="font-size:13.5px">Guided setup</div>
          <div class="card-sub" style="margin-bottom:12px">Re-run the step-by-step setup wizard to adjust your details, hours and branding.</div>
          <button class="btn" id="rerun-setup">${icon('zap')} Re-run setup wizard</button>
          <button class="btn" id="rerun-tour">${icon('grid')} Show me around again</button>
        </div>
        ${state.demoResetAllowed ? `
        <div style="border-top:1px solid var(--border);margin-top:20px;padding-top:16px">
          <div class="card-title" style="font-size:13.5px">Demo data</div>
          <div class="card-sub" style="margin-bottom:12px">Wipe everything and restore the sample dataset. Useful before a sales demo.</div>
          <button class="btn danger" id="reset-demo">${icon('zap')} Reset to demo data</button>
        </div>` : ''}`}
      </div>
    </div>`;

  const saveSettings = async (form, fields) => {
    const fd = new FormData(form);
    const payload = {};
    for (const f of fields) {
      const el = form.elements[f];
      // Unchecked checkboxes are absent from FormData; checked ones report
      // "on" — normalize every checkbox field to the '1'/'0' the API expects.
      payload[f] = el?.type === 'checkbox' ? (el.checked ? '1' : '0') : (fd.get(f) ?? '');
    }
    state.settings = await api.put('/api/settings', payload);
    setCurrency(state.settings.currency);
    toast('Settings saved');
  };

  container.querySelector('#set-requests')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, ['enquiries_enabled', 'enquiries_note']);
  });
  container.querySelector('#set-apppush')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, ['push_new_booking', 'push_cancellation', 'push_payment_check',
      'push_daily_summary', 'push_summary_hour', 'push_enquiry', 'push_payment_received', 'push_review']);
  });
  mountPushPhones(container, { url: appStore, version: (appConfig && appConfig.app_store_version) || '' });
  container.querySelector('#set-kai')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings(e.target, ['kai_enabled']);
    refreshKaiStatus(); // so the Kai button opens the right Kai straight away
  });
  // The hour only matters if the summary is on, so it appears with it.
  container.querySelector('#set-apppush')?.addEventListener('change', (e) => {
    if (e.target.name !== 'push_daily_summary') return;
    const field = container.querySelector('#summary-hour-field');
    if (field) field.hidden = !e.target.checked;
  });
  wireVideos(container);
  container.querySelector('#sms-guided')?.addEventListener('click', () => {
    if (guardLocked('sms')) return;
    openSmsSetup({ onDone: () => renderSettings(container, params) });
  });
  container.querySelector('#set-howbook')?.addEventListener('change', (e) => {
    if (e.target.name !== 'book_mode') return;
    const form = e.currentTarget;
    form.querySelectorAll('.pay-opt').forEach((l) => l.classList.toggle('sel', l.querySelector('input').checked));
    form.querySelector('#howbook-hold').hidden = e.target.value !== 'approve';
  });
  container.querySelector('#set-howbook')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    // One choice, two stored switches. "They message you first" closes the
    // booking page altogether, so it is the only one that touches consult_mode.
    const mode = e.target.querySelector('input[name="book_mode"]:checked')?.value || 'instant';
    state.settings = await api.put('/api/settings', {
      approve_bookings: mode === 'approve' ? '1' : '0',
      consult_mode: mode === 'consult' ? '1' : '0',
      request_expiry_hours: e.target.elements.request_expiry_hours.value,
    });
    toast(mode === 'approve' ? 'Saved. New bookings will wait for your OK.' : 'Settings saved');
    // The Consultation card below shows the same switch, so it is redrawn too.
    renderSettings(container, params);
  });
  container.querySelector('#set-consult').addEventListener('submit', async (e) => {
    e.preventDefault();
    // pos_payment_link only appears on this form under the 'link' route, so it
    // is saved only when it is actually on screen — listing it unconditionally
    // would blank the till's link every time this card is saved under another.
    const fields = ['consult_mode', 'consult_channel', 'consult_handle', 'consult_note',
      'invite_pay', 'invite_expiry_hours'];
    if (e.target.elements.invite_confirm) fields.push('invite_confirm');
    if (e.target.elements.pos_payment_link) fields.push('pos_payment_link');
    await saveSettings(e.target, fields);
    // The hint under "How they pay" and the payment-link field both depend on
    // the route, so the card is redrawn rather than left describing the old one.
    renderSettings(container, params);
  });
  container.querySelector('#set-profile').addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, ['business_name', 'business_phone', 'business_email', 'business_address']);
  });
  // Each weekday row reveals only the controls its own answer needs: a start
  // date once it repeats, times once it keeps its own hours.
  const weekRules = container.querySelector('#week-rules');
  weekRules.addEventListener('change', (e) => {
    const row = e.target.closest('.wk-row');
    if (!row) return;
    if (e.target.matches('[data-freq]')) {
      const every = Number(e.target.value);
      row.classList.toggle('off', every === 0);
      row.querySelector('.wk-extra').hidden = every === 0;
      row.querySelector('.wk-when').hidden = every <= 1;
    }
    if (e.target.matches('[data-custom]')) {
      row.querySelector('.wk-times').hidden = !e.target.checked;
    }
  });
  container.querySelector('#set-hours').addEventListener('submit', async (e) => {
    e.preventDefault();
    const week = readWeekRules(container);
    if (week.error) { toast(week.error, 'err'); return; }
    const fd = new FormData(e.target);
    state.settings = await api.put('/api/settings', {
      open_min: fd.get('open_min'), close_min: fd.get('close_min'),
      slot_interval: fd.get('slot_interval'),
      booking_lead_min: fd.get('booking_lead_min'),
      rebook_weeks_default: fd.get('rebook_weeks_default'),
      booking_horizon_days: fd.get('booking_horizon_days'),
      // One control on screen, two settings underneath: "no online cancelling"
      // is the switch, anything else is the notice period.
      client_cancel_enabled: fd.get('cancel_window_hours') === 'off' ? '0' : '1',
      ...(fd.get('cancel_window_hours') === 'off' ? {} : { cancel_window_hours: fd.get('cancel_window_hours') }),
      cal_start_min: fd.get('cal_start_min') || '',
      cal_end_min: fd.get('cal_end_min') || '',
      business_tz: String(fd.get('business_tz') || '').trim(),
      booking_enabled: e.target.elements.booking_enabled.checked ? '1' : '0',
      open_days: week.open_days,
      day_rules: week.day_rules,
    });
    // The server snaps each repeating day's start date onto its own weekday, so
    // redraw the rows from what was actually stored.
    weekRules.innerHTML = weekRulesHtml(state.settings);
    toast('Hours saved');
  });
  container.querySelector('#set-billing').addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, ['currency', 'tax_rate', 'prices_include_tax', 'invoice_prefix', 'invoice_due_days', 'invoice_footer', 'business_abn']);
  });
  // booking page appearance
  let brandLogo = s.brand_logo || '';
  let brandCover = s.brand_cover || '';
  // Up to four photos of the business's work, shown above the services.
  let brandGallery = (() => {
    try { const a = JSON.parse(s.brand_gallery || '[]'); return Array.isArray(a) ? a.filter((x) => /^data:image\//.test(x)).slice(0, 4) : []; }
    catch { return []; }
  })();
  // What the booking page carries below the form. Checkboxes save as '1'/'0'
  // rather than presence, so turning one OFF is a value the server stores —
  // an unchecked box that simply is not submitted would read as "unchanged".
  container.querySelector('#set-terms')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.elements.page_terms_required.checked && !f.elements.page_terms.value.trim()) {
      toast('Write your terms first, then switch on "must tick I agree"', 'err');
      return;
    }
    await saveSettings(f, ['page_terms', 'page_terms_required']);
  });

  container.querySelector('#set-page')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const flag = (k) => (e.target.querySelector(`[name="${k}"]`).checked ? '1' : '0');
    try {
      await api.put('/api/settings', {
        page_show_about: flag('page_show_about'),
        page_show_contact: flag('page_show_contact'),
        page_show_location: flag('page_show_location'),
        page_show_map: flag('page_show_map'),
        page_show_hours: flag('page_show_hours'),
        page_show_reviews: flag('page_show_reviews'),
        page_about_text: String(f.get('page_about_text') || '').slice(0, 1200),
      });
      toast('Saved. Open your booking page to see it.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });

  const brandForm = container.querySelector('#set-brand');

  container.querySelector('#brand-schemes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-scheme]');
    if (!b) return;
    brandForm.querySelector('[name=brand_scheme]').value = b.dataset.scheme;
    container.querySelectorAll('#brand-schemes [data-scheme]').forEach((x) => {
      const on = x === b;
      x.setAttribute('aria-pressed', String(on));
      x.style.borderColor = on ? 'var(--accent)' : 'var(--border)';
    });
  });


  container.querySelector('#brand-swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    brandForm.querySelector('[name=brand_accent]').value = b.dataset.c;
    container.querySelectorAll('#brand-swatches [data-c]').forEach((x) =>
      x.classList.toggle('is-on', x.dataset.c === b.dataset.c));
  });

  const readImage = (file, maxKb) => new Promise((resolve, reject) => {
    if (file.size > maxKb * 1024) { reject(new Error(`Image must be under ${maxKb} KB. Try a smaller one.`)); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });

  // logo
  const logoFile = container.querySelector('#brand-logo-file');
  container.querySelector('#brand-logo-pick').onclick = () => logoFile.click();
  logoFile.addEventListener('change', async () => {
    if (!logoFile.files[0]) return;
    try {
      brandLogo = await readImage(logoFile.files[0], 250);
      const prev = container.querySelector('#brand-logo-preview');
      prev.src = brandLogo; prev.style.display = '';
      container.querySelector('#brand-logo-clear').style.display = '';
    } catch (err) { toast(err.message, 'err'); }
  });
  container.querySelector('#brand-logo-clear').onclick = (e) => {
    brandLogo = '';
    container.querySelector('#brand-logo-preview').style.display = 'none';
    e.target.style.display = 'none';
  };

  // cover
  const coverFile = container.querySelector('#brand-cover-file');
  container.querySelector('#brand-cover-pick').onclick = () => coverFile.click();
  coverFile.addEventListener('change', async () => {
    if (!coverFile.files[0]) return;
    try {
      brandCover = await readImage(coverFile.files[0], 600);
      const prev = container.querySelector('#brand-cover-preview');
      prev.src = brandCover; prev.style.display = '';
      container.querySelector('#brand-cover-clear').style.display = '';
    } catch (err) { toast(err.message, 'err'); }
  });
  container.querySelector('#brand-cover-clear').onclick = (e) => {
    brandCover = '';
    container.querySelector('#brand-cover-preview').style.display = 'none';
    e.target.style.display = 'none';
  };

  const galList = container.querySelector('#brand-gallery-list');
  const drawGallery = () => {
    galList.innerHTML = brandGallery.map((src, i) => `
      <div class="gal-item"><img src="${esc(src)}" alt="">
        <button type="button" class="gal-x" data-gal-x="${i}" aria-label="Remove this photo">${icon('x', 12)}</button></div>`).join('');
    container.querySelector('#brand-gallery-add').hidden = brandGallery.length >= 4;
  };
  drawGallery();
  galList.addEventListener('click', (e) => {
    const x = e.target.closest('[data-gal-x]');
    if (!x) return;
    brandGallery.splice(Number(x.dataset.galX), 1);
    drawGallery();
  });
  const galFile = container.querySelector('#brand-gallery-file');
  container.querySelector('#brand-gallery-add').onclick = () => galFile.click();
  galFile.addEventListener('change', async () => {
    for (const f of [...galFile.files].slice(0, 4 - brandGallery.length)) {
      try { brandGallery.push(await shrinkPhoto(f, 1000)); } catch (err) { toast(err.message, 'err'); }
    }
    galFile.value = '';
    drawGallery();
    toast('Photo added. Save appearance to put it on your booking page.');
  });

  brandForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(brandForm);
    try {
      const schemeId = fd.get('brand_scheme') || 'midnight';
      state.settings = await api.put('/api/settings', {
        brand_scheme: schemeId,
        brand_theme: (SCHEMES[schemeId]?.mode === 'light') ? 'light' : 'dark', // back-compat
        brand_font: fd.get('brand_font'),
        brand_accent: fd.get('brand_accent'),
        brand_tagline: fd.get('brand_tagline'),
        brand_logo: brandLogo,
        brand_cover: brandCover,
        brand_gallery: JSON.stringify(brandGallery),
      });
      toast('Booking page updated. Open it to see the new look.');
    } catch (err) {
      toast(err.message.includes('large') ? 'Those images are too large together. Remove one or use smaller files.' : err.message, 'err');
    }
  });

  container.querySelector('#set-notif').addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, [
      'confirm_enabled', 'confirm_note', 'reminders_enabled', 'receipts_enabled', 'review_requests_enabled',
      'chan_confirmation', 'chan_reminder', 'chan_receipt', 'chan_review_request',
      'owner_notify_enabled',
      'reminder_hours', 'review_delay_hours', 'google_review_url', 'public_url',
      'resend_api_key', 'notif_from_email',
    ]);
  });
  // Show only the selected provider's credential fields.
  const smsProvider = container.querySelector('#sms-provider');
  const SMS_HINTS = {
    clicksend: 'Australian, pay-as-you-go, no monthly fee (~6¢/text). Sign up at clicksend.com, top up, paste your username + API key.',
    telnyx: 'Cheapest per text (~2–4¢) but onboarding needs KYC + sender registration. Best if you\'re comfortable with a developer console.',
    twilio: 'Reliable and global, but pricier for Australia and rents you a number monthly. Paste your SID, auth token and Twilio number.',
  };
  const syncSmsFields = () => {
    const p = smsProvider.value;
    container.querySelectorAll('.sms-fields').forEach((el) => {
      el.style.display = el.dataset.provider === p ? '' : 'none';
    });
    container.querySelector('#sms-provider-hint').textContent = SMS_HINTS[p] || '';
  };
  smsProvider.addEventListener('change', () => { syncSmsFields(); loadCredit(); });
  syncSmsFields();

  // --- SMS credit ----------------------------------------------------------
  // Prepaid credit is the one thing that stops texts without warning, so it is
  // shown where the owner turns SMS on, and refreshed when they save new keys.
  const autoEl = container.querySelector('#auto-list');
  if (autoEl) mountAutomations(autoEl, api);

  const creditEl = container.querySelector('#sms-credit');
  const loadCredit = (refresh = false) => creditEl && mountSmsCredit(creditEl, api, { refresh });
  creditEl?.addEventListener('click', (e) => {
    if (e.target.closest('[data-credit-refresh]')) loadCredit(true);
  });
  loadCredit();

  // The owner's ClickSend login. The password is never put into the page until
  // Show or Copy asks for it, so a screen left open shows dots, not the secret.
  const csForm = container.querySelector('#cs-login');
  if (csForm) {
    const user = csForm.querySelector('#cs-login-user');
    const pass = csForm.querySelector('#cs-login-pass');
    const stateEl = csForm.querySelector('#cs-login-state');
    let saved = false;
    let revealed = false;
    const shown = (has) => {
      saved = has;
      pass.placeholder = has ? '•••••••• (saved — press Show to see it)' : 'your ClickSend password';
    };
    api.get('/api/sms/login').then((r) => { user.value = r.username || ''; shown(r.password_set); })
      .catch(() => { csForm.hidden = true; });   // not the owner: nothing to show
    const reveal = async () => {
      if (!revealed && saved && !pass.value) {
        pass.value = (await api.post('/api/sms/login/reveal', {})).password || '';
        revealed = true;
      }
      return pass.value;
    };
    csForm.querySelector('#cs-login-show').addEventListener('click', async (e) => {
      try {
        if (pass.type === 'password') { await reveal(); pass.type = 'text'; e.currentTarget.textContent = 'Hide'; }
        else { pass.type = 'password'; e.currentTarget.textContent = 'Show'; }
      } catch (err) { toast(err.message); }
    });
    csForm.querySelector('#cs-login-copy').addEventListener('click', async () => {
      try {
        const v = await reveal();
        if (!v) { toast('No password saved yet'); return; }
        toast(await copyText(v) ? 'Password copied' : 'Could not copy — press Show and copy it by hand');
      } catch (err) { toast(err.message || 'Could not copy'); }
    });
    csForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api.put('/api/sms/login', { username: user.value.trim(), password: revealed ? (pass.value || '__clear__') : pass.value });
        shown(r.password_set);
        pass.value = ''; pass.type = 'password'; revealed = false;
        csForm.querySelector('#cs-login-show').textContent = 'Show';
        stateEl.textContent = 'Saved';
        toast('ClickSend login saved');
      } catch (err) { toast(err.message); }
    });
  }

  // The starter-sender nag. Dismissing hides it; changing the sender retires it
  // for good, because the flag is derived from comparing the two — there is no
  // stored "resolved" state to go stale.
  const starterNag = container.querySelector('#starter-nag');
  if (starterNag) {
    container.querySelector('#starter-dismiss').onclick = async () => {
      starterNag.remove();
      try { await api.put('/api/settings', { clicksend_starter_dismissed: '1' }); } catch { /* cosmetic */ }
    };
  }

  container.querySelector('#set-sms').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings(e.target, [
      'sms_notifications_enabled', 'sms_provider',
      'clicksend_username', 'clicksend_api_key', 'clicksend_from',
      'telnyx_api_key', 'telnyx_from', 'telnyx_profile_id',
      'twilio_sid', 'twilio_token', 'twilio_from',
    ]);
    loadCredit(true);   // new keys → new account → re-read rather than show the old one
    // Putting their own sender in is what resolves the nag, so re-draw rather
    // than leave a banner up that is no longer true. saveSettings has already
    // refreshed state.settings, so the redraw reflects the server's answer.
    if (starterNag && state.settings.clicksend_starter_active !== '1') renderSettings(container);
  });
  // The tour can always be taken again — an owner who skipped it on day one
  // often wants it in week two, and hunting for a hidden setting is not how
  // they will find it.
  const tourBtn = container.querySelector('#rerun-tour');
  if (tourBtn) {
    tourBtn.onclick = async () => {
      const { runTour } = await import('../tour.js');
      location.hash = '#/dashboard';
      setTimeout(() => runTour({ force: true }), 600);
    };
  }

  // --- Waitlist ------------------------------------------------------------
  // The status line matters more than the switches: an owner who turned
  // auto-fill on months ago should be able to see at a glance whether it has
  // ever actually done anything.
  const wlEl = container.querySelector('#wl-status');
  const paintWaitlist = (d) => {
    if (!d) { wlEl.className = 'backup-status is-warn'; wlEl.textContent = "Couldn't read the waitlist."; return; }
    const { waiting, offered, offers_sent_30d: sent } = d.stats;
    if (!d.enabled) {
      wlEl.className = 'backup-status is-loading';
      wlEl.innerHTML = `${icon('clock', 15)} <span><b>Off.</b> Customers can't join a waitlist yet, so there
        is nobody to offer a cancelled slot to.</span>`;
      return;
    }
    if (!waiting && !offered) {
      wlEl.className = 'backup-status is-loading';
      wlEl.innerHTML = `${icon('users', 15)} <span><b>On, and nobody has joined yet.</b> The option shows on
        your booking page when the time someone wants isn't free.</span>`;
      return;
    }
    wlEl.className = 'backup-status is-ok';
    wlEl.innerHTML = `${icon('check', 15)} <span><b>${waiting} waiting</b>${offered ? `, ${offered} already offered something` : ''}.
      ${d.autofill
        ? `${sent} offer${sent === 1 ? '' : 's'} sent in the last 30 days.`
        : '<b>Automatic offers are off</b> — the list is building, but nothing goes out.'}</span>`;
  };
  const loadWaitlist = async () => { try { paintWaitlist(await api.get('/api/waitlist')); } catch { paintWaitlist(null); } };
  loadWaitlist();

  container.querySelector('#set-waitlist').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings(e.target, ['waitlist_enabled', 'waitlist_autofill', 'waitlist_channel', 'waitlist_max_offers']);
    loadWaitlist();
  });

  // --- No-shows ------------------------------------------------------------
  // The list of who is currently flagged is the important half of this panel.
  // A rule nobody can see the effect of is a rule nobody trusts, and an owner
  // who cannot answer "why is Kairo asking Sarah for a deposit" turns the whole
  // thing off rather than find out.
  const flaggedEl = container.querySelector('#flagged');
  const paintFlagged = (data) => {
    if (!data) { flaggedEl.className = 'flagged is-loading'; flaggedEl.textContent = 'Checking…'; return; }
    flaggedEl.className = 'flagged';
    const on = data.settings.deposit_after || data.settings.block_after || data.settings.deposit_over_cents;
    if (!data.clients.length) {
      flaggedEl.innerHTML = `<div class="fl-empty">${icon('check', 14)}
        <span>${on
          ? 'Nobody is affected by these rules at the moment.'
          : 'No rules are switched on, so nobody is affected.'}</span></div>`;
      return;
    }
    flaggedEl.innerHTML = `
      <div class="fl-head">${data.clients.length} client${data.clients.length === 1 ? '' : 's'} affected right now</div>
      ${data.clients.map((c) => `
        <div class="fl-row">
          <span class="fl-who">
            <b>${esc(`${c.first_name} ${c.last_name || ''}`.trim())}</b>
            <span>${esc(c.state.reason || 'Set by you')}</span>
          </span>
          <span class="chip ${c.state.blocked ? 's-no_show' : 'chip-warn'}">
            ${c.state.blocked ? 'Phone only' : 'Deposit'}</span>
          <a class="btn small" href="#/clients?id=${c.id}">Open</a>
        </div>`).join('')}
      <div class="fl-note">Overrule any of these on the client's own record — you can mark somebody
        trusted so they're never asked, whatever the count says.</div>`;
  };
  const loadFlagged = () => api.get('/api/booking-rules').then(paintFlagged).catch(() => {
    flaggedEl.className = 'flagged';
    flaggedEl.innerHTML = '<div class="fl-empty">Couldn\'t load this just now.</div>';
  });
  loadFlagged();

  container.querySelector('#set-noshow').addEventListener('submit', async (e) => {
    e.preventDefault();
    // Entered in dollars because that is how an owner thinks about a deposit
    // threshold; stored in cents because that is how everything else here is.
    const dollars = Number(e.target.querySelector('[name=deposit_over_dollars]').value) || 0;
    await api.put('/api/settings', {
      confirm_requests_enabled: e.target.querySelector('[name=confirm_requests_enabled]').checked ? '1' : '0',
      noshow_deposit_after: e.target.querySelector('[name=noshow_deposit_after]').value,
      noshow_block_after: e.target.querySelector('[name=noshow_block_after]').value,
      deposit_over_cents: String(Math.max(0, Math.round(dollars * 100))),
    });
    toast('Saved', 'ok');
    loadFlagged();
  });

  // --- Patch tests & consent -----------------------------------------------
  // Two things the owner cannot see anywhere else: whether the gate can
  // actually offer a booking (it can't without a patch-test service, and it
  // fails at the worst possible moment — while a client is trying to book), and
  // who is about to turn up with a test that has run out.
  const safetyEl = container.querySelector('#safety-status');
  const patchSelect = container.querySelector('#patch-service');
  const paintSafety = (d) => {
    if (!d) { safetyEl.className = 'flagged'; safetyEl.innerHTML = '<div class="fl-empty">Couldn\'t load this just now.</div>'; return; }
    safetyEl.className = 'flagged';
    const gated = (d.requirements || []).filter((r) => r.active);
    if (!gated.length) {
      safetyEl.innerHTML = `<div class="fl-empty">${icon('check', 14)}
        <span>No service asks for a patch test or written consent, so none of this is doing anything.
        Set it on the service itself.</span></div>`;
      return;
    }
    const rows = (d.expiring || []);
    safetyEl.innerHTML = `
      ${d.patch_service_missing ? `
        <div class="fl-head" style="color:var(--red)">No patch-test service set</div>
        <div class="fl-note">${gated.filter((r) => r.kind === 'patch_test').map((r) => esc(r.service_name)).join(', ')}
          needs a patch test, but there's nothing to book it as — so clients are told to ring you.
          Add a short free service and pick it above.</div>` : ''}
      <div class="fl-head">${gated.length} requirement${gated.length === 1 ? '' : 's'} in place</div>
      ${gated.map((r) => `
        <div class="fl-row">
          <span class="fl-who"><b>${esc(r.service_name)}</b>
            <span>${r.kind === 'patch_test' ? `Patch test, valid ${r.valid_months} months` : 'Written consent'}</span></span>
        </div>`).join('')}
      ${rows.length ? `
        <div class="fl-head" style="margin-top:14px">${rows.length} booked appointment${rows.length === 1 ? '' : 's'} with a lapsed patch test</div>
        ${rows.slice(0, 12).map((e) => `
          <div class="fl-row">
            <span class="fl-who"><b>${esc(e.client_name || 'Client')}</b>
              <span>${esc(e.service_name)} on ${esc(e.date)} · test expired ${esc(e.expires_on)}</span></span>
            <a class="btn small" href="#/clients?id=${e.client_id}">Open</a>
          </div>`).join('')}
        <div class="fl-note">Switch on "Patch test running out" in the automations below to have Kairo
          ask them. Anyone who's opted out of messages won't be texted — they're listed here so you can
          call them instead.</div>` : `
        <div class="fl-note">Nobody booked in has a patch test that's run out.</div>`}
      <div class="fl-note">Photos are capped at ${Math.round((d.photo_max_bytes || 0) / 1024)} KB each and
        shrunk in the browser first. Your whole business file is currently
        ${((d.db_bytes || 0) / 1024 / 1024).toFixed(1)} MB of the 1 GB disk.</div>`;
  };
  const loadSafety = () => api.get('/api/safety/overview').then((d) => {
    // The picker is built from the live service list, so a service that has
    // been archived cannot go on sitting in this setting unnoticed.
    api.get('/api/services').then((list) => {
      patchSelect.innerHTML = '<option value="">Not set — clients are asked to call</option>'
        + list.map((sv) => `<option value="${sv.id}" ${String(d.settings.patch_service_id) === String(sv.id) ? 'selected' : ''}>${esc(sv.name)} · ${sv.duration_min} min</option>`).join('');
    }).catch(() => { /* the rest of the panel still works */ });
    paintSafety(d);
  }).catch(() => paintSafety(null));
  loadSafety();

  container.querySelector('#set-safety').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings(e.target, ['patch_service_id', 'patch_lead_hours', 'patch_valid_months']);
    loadSafety();
  });

  // --- Backups -------------------------------------------------------------
  // The status line is the whole point of the panel: a backup that quietly
  // stopped working months ago is worse than none, because it is believed.
  const backupEl = container.querySelector('#backup-status');
  const paintBackup = (st) => {
    if (!st) { backupEl.className = 'backup-status is-loading'; backupEl.textContent = 'Checking…'; return; }
    const when = st.last_at
      ? new Date(st.last_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
      : null;
    const size = st.last_bytes ? ` · ${(st.last_bytes / 1024).toFixed(0)} KB` : '';
    if (!when) {
      backupEl.className = 'backup-status is-warn';
      backupEl.innerHTML = `${icon('alert', 15)} <span><b>No backup has been sent yet.</b>
        Send one now to prove the whole path works before you rely on it.</span>`;
      return;
    }
    backupEl.className = `backup-status ${st.last_ok ? 'is-ok' : 'is-warn'}`;
    backupEl.innerHTML = st.last_ok
      ? `${icon('check', 15)} <span><b>Last backup ${esc(when)}</b>${esc(size)} — ${esc(st.last_detail || '')}</span>`
      : `${icon('alert', 15)} <span><b>Last attempt failed (${esc(when)})</b> — ${esc(st.last_detail || '')}</span>`;
  };
  const loadBackup = async () => { try { paintBackup(await api.get('/api/backup/status')); } catch { paintBackup(null); } };
  loadBackup();

  container.querySelector('#set-backup').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings(e.target, ['backup_email_enabled', 'backup_frequency', 'backup_email_to']);
    loadBackup();
  });
  container.querySelector('#backup-now').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const was = btn.innerHTML;
    btn.innerHTML = 'Sending…';
    try {
      const res = await api.post('/api/backup/email', {});
      toast(res.ok ? res.detail : res.detail, res.ok ? 'ok' : 'err', { ms: res.ok ? 5000 : 9000 });
      paintBackup(res.status);
    } catch (err) { toast(err.message, 'err'); }
    btn.disabled = false; btn.innerHTML = was;
  };
  container.querySelector('#backup-download').onclick = () => {
    // A plain navigation, so the browser's own download handles it — this is a
    // multi-megabyte file and should never be held in memory to be re-emitted.
    window.location.href = '/api/backup/download';
  };

  // --- Cloudflare ----------------------------------------------------------
  // The whole panel is written around one hazard: turning the lock on while
  // Cloudflare isn't forwarding the header shuts the owner out of this screen.
  // So the state is always shown, the counter is the evidence, and the server
  // refuses Enforce unless the request asking for it already came through.
  // Operator-only. The card is not rendered for a business owner, so none of
  // this may assume its elements exist — reaching for them unguarded threw and
  // took the whole Settings page down with it.
  if (container.querySelector('#edge-status')) {
    const edgeEl = container.querySelector('#edge-status');
    const edgePill = container.querySelector('#edge-mode-pill');
    const edgeOut = container.querySelector('#edge-secret-out');
    const MODE_LABEL = { off: 'Off', monitor: 'Watching', enforce: 'On' };

    const paintEdge = (st) => {
      if (!st) {
        edgePill.textContent = '—';
        edgeEl.className = 'backup-status is-warn';
        edgeEl.textContent = "Couldn't read the current state.";
        return;
      }
      const o = st.origin;
      edgePill.textContent = MODE_LABEL[o.mode] || o.mode;
      edgePill.className = `pill ${o.mode === 'enforce' ? 'ok' : o.mode === 'monitor' ? 'warn' : ''}`;
      container.querySelector('#edge-secret').querySelector('span').textContent =
        o.secret_set ? 'Generate a new secret' : 'Generate the secret';

      const seen = o.direct_count
        ? `<b>${o.direct_count} request${o.direct_count === 1 ? '' : 's'}</b> reached Kairo without going through Cloudflare`
          + (o.direct_last_path ? ` (last: <code>${esc(o.direct_last_path)}</code>)` : '')
        : 'Nothing has reached Kairo directly since the count started';

      if (o.forced_by_env) {
        edgeEl.className = 'backup-status is-warn';
        edgeEl.innerHTML = `${icon('alert', 15)} <span><b>Overridden on the server.</b>
          KAIRO_ORIGIN_LOCK is set in this service's environment, so it wins over anything chosen here.</span>`;
        return;
      }
      if (!o.secret_set) {
        edgeEl.className = 'backup-status is-loading';
        edgeEl.innerHTML = `${icon('shield', 15)} <span><b>Not set up.</b> Generate the secret below, put it into
          Cloudflare as a request header, then come back and switch this to <b>Watch only</b>.</span>`;
        return;
      }
      if (o.mode === 'off') {
        edgeEl.className = 'backup-status is-loading';
        edgeEl.innerHTML = `${icon('shield', 15)} <span><b>Secret ready, lock off.</b> ${seen}. Switch to
          <b>Watch only</b> to start checking without blocking anything.</span>`;
        return;
      }
      if (o.mode === 'monitor') {
        edgeEl.className = `backup-status ${o.direct_count ? 'is-warn' : 'is-ok'}`;
        edgeEl.innerHTML = `${icon(o.direct_count ? 'alert' : 'check', 15)} <span><b>Watching, not blocking.</b> ${seen}.
          ${o.direct_count
            ? 'Fix the Cloudflare rule first — turning the lock on now would block that traffic too.'
            : 'That is what you want to see before turning the lock on.'}</span>`;
        return;
      }
      edgeEl.className = 'backup-status is-ok';
      edgeEl.innerHTML = `${icon('lock', 15)} <span><b>Lock on.</b> Anything that doesn't come through Cloudflare
        is refused. ${seen} — those were turned away.</span>`;
    };

    const loadEdge = async () => { try { paintEdge(await api.get('/api/edge/status')); } catch { paintEdge(null); } };
    loadEdge();

    const setLock = async (mode) => {
      try {
        paintEdge({ origin: await api.post('/api/edge/lock-mode', { mode }), turnstile: {} });
        toast(mode === 'off' ? 'Lock turned off' : mode === 'monitor' ? 'Watching — nothing is being blocked' : 'Lock on', 'ok');
        loadEdge();
      } catch (err) { toast(err.message, 'err', { ms: 11000 }); }
    };
    container.querySelector('#edge-off').onclick = () => setLock('off');
    container.querySelector('#edge-monitor').onclick = () => setLock('monitor');
    container.querySelector('#edge-enforce').onclick = () => setLock('enforce');

    container.querySelector('#edge-secret').onclick = async () => {
      const ok = await confirmDialog('Generate a new secret?',
        'The old one stops working straight away. Cloudflare has to be updated with the new value, '
        + 'or its traffic will start arriving unrecognised.',
        { okText: 'Generate' });
      if (!ok) return;
      try {
        const res = await api.post('/api/edge/origin-secret', {});
        // Shown once, in full, because it has to be pasted into Cloudflare — and
        // never readable again afterwards.
        edgeOut.innerHTML = `
          <div class="edge-secret">
            <div class="card-sub" style="margin-bottom:8px"><b>Copy this now — it isn't shown again.</b>
              In Cloudflare: <b>Rules → Transform Rules → Modify Request Header → Create rule</b>,
              apply to all incoming requests, and set a static header:</div>
            <div class="kv"><span>Header name</span><code>${esc(res.header)}</code></div>
            <div class="kv"><span>Value</span><code>${esc(res.secret)}</code></div>
            ${res.stepped_down ? `<div class="hint" style="margin-top:8px">The lock was moved back to
              <b>Watch only</b> so the old value can't shut you out while you update Cloudflare.</div>` : ''}
          </div>`;
        loadEdge();
      } catch (err) { toast(err.message, 'err'); }
    };

    container.querySelector('#set-turnstile').addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveSettings(e.target, ['turnstile_enabled', 'turnstile_site_key', 'turnstile_secret_key']);
      loadEdge();
    });

  }

  container.querySelector('#set-payments').addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, ['stripe_secret_key', 'deposit_type', 'deposit_value', 'currency_code',
      'pay_provider', 'pay_mode', 'square_access_token', 'square_location_id']);
  });
  const posCardForm = container.querySelector('#set-poscard');
  posCardForm.addEventListener('change', () => {
    posCardForm.querySelectorAll('.pay-opt').forEach((l) => l.classList.toggle('sel', l.querySelector('input').checked));
  });
  posCardForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings(e.target, ['pos_card_method']);
  });
  const openLocationModal = (loc = null) => {
    const m = openModal({
      title: loc ? 'Edit location' : 'Add location',
      body: `
        <form id="loc-form" class="form-grid">
          <div class="field span2"><label>Name *</label><input name="name" required value="${esc(loc?.name || '')}" placeholder="Downtown branch"></div>
          <div class="field"><label>Address</label><input name="address" value="${esc(loc?.address || '')}"></div>
          <div class="field"><label>Phone</label><input name="phone" value="${esc(loc?.phone || '')}"></div>
        </form>`,
      footer: `
        ${loc ? `<button class="btn danger" id="loc-del">${icon('trash')} Remove</button>` : ''}
        <div class="spacer"></div>
        <button class="btn primary" id="loc-save">${icon('check')} ${loc ? 'Save' : 'Add'}</button>`,
    });
    m.querySelector('#loc-save').onclick = async () => {
      const fd = new FormData(m.querySelector('#loc-form'));
      if (!String(fd.get('name') || '').trim()) { toast('Location name is required', 'err'); return; }
      const payload = { name: fd.get('name'), address: fd.get('address'), phone: fd.get('phone'), active: true };
      try {
        if (loc) await api.put(`/api/locations/${loc.id}`, payload);
        else await api.post('/api/locations', payload);
        toast(loc ? 'Location updated' : 'Location added');
        m.close(); await refreshLookups(); renderSettings(container);
      } catch (err) { toast(err.message, 'err'); }
    };
    if (loc) {
      m.querySelector('#loc-del').onclick = async () => {
        const ok = await confirmDialog('Remove location', `Remove <b>${esc(loc.name)}</b>? Locations with team members assigned are deactivated instead.`, { danger: true, okText: 'Remove' });
        if (!ok) return;
        try {
          await api.del(`/api/locations/${loc.id}`);
          toast('Location removed');
          m.close(); await refreshLookups(); renderSettings(container);
        } catch (err) { toast(err.message, 'err'); }
      };
    }
  };
  container.querySelector('#loc-add').onclick = () => openLocationModal();
  container.querySelectorAll('[data-edit-loc]').forEach((b) => {
    b.onclick = () => openLocationModal(state.locations.find((l) => l.id === Number(b.dataset.editLoc)));
  });
  container.querySelector('#copy-url').onclick = async () => {
    const field = container.querySelector('#book-url');
    if (await copyText(field.value)) toast('Booking link copied');
    else { field.select(); toast('Could not copy automatically — the link is selected, press copy', 'err'); }
  };
  container.querySelector('#open-url').onclick = () => openExternal(container.querySelector('#book-url').value);
  // Only offered where there is a share sheet to offer — on a desktop it would
  // be a second Copy button wearing a different name.
  const shareBtn = container.querySelector('#share-url');
  if (navigator.share) {
    shareBtn.hidden = false;
    shareBtn.onclick = async () => {
      const how = await shareLink(container.querySelector('#book-url').value, `Book with ${state.settings.business_name || 'us'}`);
      if (how === 'copied') toast('Booking link copied');
      else if (how === 'failed') toast('Could not share that link', 'err');
    };
  }
  // The nag only appears when the address is wrong, and only carries a button
  // when the owner is actually allowed to change it — so both of these are
  // conditional, and neither may be assumed present.
  const fixRaw = container.querySelector('#fix-raw-link');
  if (fixRaw) fixRaw.onclick = () => {
    // Take them to the field rather than explaining where it is. It lives in a
    // different card further down the page, which is precisely why nobody
    // finds it on their own.
    const field = container.querySelector('[name="public_url"]');
    if (!field) return;
    field.scrollIntoView({ behavior: 'smooth', block: 'center' });
    field.focus();
    field.select?.();
  };
  // Guided-setup + demo-reset controls only exist before the owner verifies
  // their email (a real, verified business has no need to wipe & reseed).
  const rerunBtn = container.querySelector('#rerun-setup');
  if (rerunBtn) rerunBtn.onclick = async () => {
    const { runSetupWizard } = await import('../wizard.js');
    runSetupWizard({ firstRun: false, settings: state.settings, user: state.user, onDone: () => { location.hash = '#/settings'; location.reload(); } });
  };
  const resetBtn = container.querySelector('#reset-demo');
  if (resetBtn) resetBtn.onclick = async () => {
    const ok = await confirmDialog('Reset to demo data',
      'This <b>deletes all clients, appointments, services and invoices</b> and restores the sample dataset. This cannot be undone.',
      { danger: true, okText: 'Wipe & reseed' });
    if (!ok) return;
    await api.post('/api/settings/reset-demo');
    toast('Demo data restored');
    location.hash = '#/dashboard';
    location.reload();
  };

  setupGroups(container, params);
  revealSection(container, params?.get('open'));
  // Straight from the dashboard's "Set up texts" — open the walkthrough itself
  // rather than a page of settings to find it on.
  if (params?.get('setup') === 'texts') {
    if (guardLocked('sms')) return;
    openSmsSetup({ onDone: () => renderSettings(container, new URLSearchParams('open=sms')) });
  }
}

/**
 * Land on the card somebody asked for, rather than the top of sixteen of them.
 *
 * Kai navigates here with ?open=<section> — "where do I change my logo" should
 * put the Booking page card in front of you, not a settings screen you then
 * have to search by eye. The flash is what makes it obvious WHICH card was
 * meant, since scrolling alone leaves an owner guessing whether the thing they
 * wanted is the one at the top of the viewport or the one under it.
 */
function revealSection(container, sec) {
  if (!sec) return;
  const card = container.querySelector(`.card[data-sec="${CSS.escape(sec)}"]`);
  if (!card) return;
  container.showSettingsGroup?.(card.dataset.group);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  card.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  card.classList.add('sec-found');
  setTimeout(() => card.classList.remove('sec-found'), 2400);
}

/**
 * The tabs and the search. Cards are tagged with their section once, then
 * shown or hidden; nothing is re-rendered, so a half-typed field in one
 * section is still there when the owner comes back to it.
 */
function setupGroups(container, params) {
  const grid = container.querySelector('.settings-grid');
  const cards = [...grid.children].filter((c) => c.matches('.card[data-sec]'));
  for (const c of cards) c.dataset.group = GROUP_OF[c.dataset.sec] || SETTINGS_GROUPS[0].id;
  // In each section, the order an owner would look for things — appearance
  // before policy, the everyday before the rare. Moving a node keeps its
  // listeners, so this is only an order, not a re-render.
  const rank = (c) => {
    const g = SETTINGS_GROUPS.findIndex((x) => x.id === c.dataset.group);
    const i = SETTINGS_GROUPS[g]?.secs.indexOf(c.dataset.sec) ?? 0;
    return g * 100 + (i < 0 ? 99 : i);
  };
  for (const c of [...cards].sort((a, b) => rank(a) - rank(b))) grid.appendChild(c);
  const tabs = [...container.querySelectorAll('.set-tab')];
  const title = container.querySelector('#set-title');
  const say = container.querySelector('#set-say');
  const q = container.querySelector('#set-q');
  let current = SETTINGS_GROUPS[0].id;

  const show = (gid) => {
    const g = SETTINGS_GROUPS.find((x) => x.id === gid) || SETTINGS_GROUPS[0];
    current = g.id;
    if (q.value) q.value = '';
    for (const c of cards) c.hidden = c.dataset.group !== g.id;
    // The tab's cards cascade in (their entrance replays as they reappear).
    cards.filter((c) => !c.hidden).forEach((c, i) => c.style.setProperty('--i', String(i)));
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.group === g.id));
    title.textContent = g.label;
    say.textContent = g.say;
    grid.classList.toggle('single', cards.filter((c) => !c.hidden).length === 1);
    container.querySelector(`.set-tab[data-group="${g.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    try { sessionStorage.setItem(GROUP_KEY, g.id); } catch { /* private mode */ }
  };
  container.showSettingsGroup = show;

  const intro = container.querySelector('.set-intro');
  const nav = container.querySelector('.set-nav');
  for (const t of tabs) {
    t.addEventListener('click', () => {
      show(t.dataset.group);
      // Back to the top of the section if the owner had scrolled down it, so
      // its title is not left hidden under the tabs.
      const scroller = container.closest('.content');
      const gap = intro.getBoundingClientRect().top - nav.getBoundingClientRect().bottom;
      if (scroller && gap < 8) scroller.scrollTop += gap - 8;
    });
  }
  q.addEventListener('input', () => {
    const term = q.value.trim().toLowerCase();
    if (!term) { show(current); return; }
    let n = 0;
    for (const c of cards) {
      const hit = c.textContent.toLowerCase().includes(term);
      c.hidden = !hit;
      if (hit) n += 1;
    }
    for (const t of tabs) t.setAttribute('aria-selected', 'false');
    title.textContent = n ? `${n} section${n === 1 ? '' : 's'} mention “${q.value.trim()}”` : `Nothing mentions “${q.value.trim()}”`;
    say.textContent = n ? 'Clear the search to go back to the tabs.' : 'Try another word — “reminder”, “logo”, “deposit”, “hours”.';
    grid.classList.toggle('single', n === 1);
  });

  const asked = params?.get('open');
  let start = asked && GROUP_OF[asked];
  if (!start) { try { start = sessionStorage.getItem(GROUP_KEY); } catch { /* private mode */ } }
  show(start || SETTINGS_GROUPS[0].id);
}
