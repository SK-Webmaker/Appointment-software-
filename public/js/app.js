// App shell: session check, login screen, sidebar navigation, hash router.
import { api, ApiError } from './api.js';
import { esc, icon, LOGO_SVG, toast, setCurrency, fmtDate, todayStr, initials } from './ui.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderCalendar } from './pages/calendar.js';
import { renderClients } from './pages/clients.js';
import { renderServices } from './pages/services.js';
import { renderInvoices } from './pages/invoices.js';
import { renderStaff } from './pages/staff.js';
import { renderSettings } from './pages/settings.js';
import { renderAccount } from './pages/account.js';
import { renderHelp } from './pages/help.js';
import { guideUrl, GUIDE_FOR_PAGE } from './help.js';
import { renderMessages } from './pages/messages.js';
import { renderReviews } from './pages/reviews.js';
import { renderGrowth } from './pages/growth.js';
import { renderPerformance } from './pages/performance.js';
import { renderMarketing } from './pages/marketing.js';
import { renderPos } from './pages/pos.js';
import { renderProducts } from './pages/products.js';
import { runSetupWizard } from './wizard.js';
import { mountIntro, adoptBootSplash } from './intro.js';
import { playIn, playEntrance, watchTabRedraws } from './motion.js';
import { lockZoom } from './nozoom.js';
import { enablePullToRefresh } from './pull-refresh.js';
import { mountKai, open as openKai } from './kai.js';
import { loadTrial, trialBannerHtml } from './trial.js';
import { mountChecklist } from './checklist.js';
import { openFeedback } from './feedback.js';
import { mountRequestBanner, refreshRequestBanner } from './pages/booking-requests.js';
import { signedIn as nativeSignedIn, signedOut as nativeSignedOut, inApp, updateAvailable } from './native.js';

export const state = {
  user: null,
  settings: {},
  version: '',
  staff: [],
  services: [],
  locations: [],
};

export async function refreshLookups() {
  [state.staff, state.services, state.locations] = await Promise.all([
    api.get('/api/staff'), api.get('/api/services'), api.get('/api/locations'),
  ]);
}

const ROUTES = {
  dashboard: { title: 'Dashboard', icon: 'grid', render: renderDashboard },
  pos: { title: 'Point of Sale', icon: 'card', render: renderPos },
  calendar: { title: 'Calendar', icon: 'calendar', render: renderCalendar },
  clients: { title: 'Clients', icon: 'users', render: renderClients },
  services: { title: 'Services', icon: 'tag', render: renderServices },
  products: { title: 'Products', icon: 'box', render: renderProducts },
  invoices: { title: 'Billing', icon: 'invoice', render: renderInvoices },
  messages: { title: 'Messages', icon: 'send', render: renderMessages },
  reviews: { title: 'Reviews', icon: 'star', render: renderReviews },
  performance: { title: 'Performance', icon: 'bar', render: renderPerformance },
  marketing: { title: 'Your week', icon: 'zap', render: renderMarketing },
  growth: { title: 'Growth', icon: 'trendUp', render: renderGrowth },
  staff: { title: 'Team', icon: 'badge', render: renderStaff },
  settings: { title: 'Settings', icon: 'settings', render: renderSettings },
  account: { title: 'Account', icon: 'user', render: renderAccount },
  help: { title: 'Help', icon: 'help', render: renderHelp },
};

const root = document.getElementById('app');
let pendingIntro = null; // set on login; reveal()ed once the workspace is rendered
let navSeq = 0;          // the newest page change; an older one finishing late leaves the screen alone

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [path, queryStr] = raw.split('?');
  return { page: path.split('/')[0] || 'dashboard', params: new URLSearchParams(queryStr || '') };
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

function renderLogin() {
  document.title = 'Sign in — Kairo';
  // The built-in first-run account, spelled out — useful on a laptop, and
  // nothing any live salon should be advertising on its sign-in screen.
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  root.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <div class="brand">${LOGO_SVG}<div><div class="brand-name">Kairo</div></div></div>
        <div class="login-tag" id="login-tag">The booking OS for modern service businesses</div>
        <form id="login-form">
          <div class="field"><label>Email</label>
            <input name="email" type="email" required autocomplete="username" placeholder="you@business.com"></div>
          <div class="field"><label>Password</label>
            <input name="password" type="password" required autocomplete="current-password" placeholder="••••••••"></div>
          <div class="login-error" id="login-error"></div>
          <button class="btn primary" type="submit" style="justify-content:center">Sign in</button>
          <button class="login-link" type="button" id="login-forgot">Forgot password?</button>
        </form>
        <form id="forgot-form" hidden>
          <div class="field"><label>Email</label>
            <input name="email" type="email" required autocomplete="username" placeholder="you@business.com"></div>
          <div class="login-error" id="forgot-error"></div>
          <button class="btn primary" type="submit" style="justify-content:center">Send reset link</button>
          <div class="login-note" id="forgot-done" role="status" hidden></div>
          <div class="login-note">Reset links only go to an email you've confirmed in Account. Never confirmed yours?
            Contact Kairo support and we'll get you back in.</div>
          <button class="login-link" type="button" id="forgot-back">← Back to sign in</button>
        </form>
        ${local ? '<div class="login-demo">Demo workspace<br><code>admin@kairo.local</code> / <code>admin123</code></div>' : ''}
      </div>
    </div>`;
  const signIn = root.querySelector('#login-form');
  const forgot = root.querySelector('#forgot-form');
  const tag = root.querySelector('#login-tag');
  const TAG = tag.textContent;
  const openForgot = () => {
    signIn.hidden = true;
    forgot.hidden = false;
    tag.textContent = "Enter the email you sign in with and we'll send you a link to choose a new password.";
    forgot.email.value = signIn.email.value.trim();
    root.querySelector('#forgot-error').textContent = '';
    forgot.email.focus();
  };
  root.querySelector('#login-forgot').addEventListener('click', openForgot);
  root.querySelector('#forgot-back').addEventListener('click', () => {
    forgot.hidden = true;
    signIn.hidden = false;
    tag.textContent = TAG;
    if (location.hash === '#forgot') history.replaceState(null, '', location.pathname);
    signIn.email.focus();
  });
  forgot.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = root.querySelector('#forgot-error');
    const done = root.querySelector('#forgot-done');
    const btn = forgot.querySelector('button[type="submit"]');
    errEl.textContent = '';
    btn.disabled = true;
    try {
      const out = await api.post('/api/auth/forgot', { email: forgot.email.value.trim() });
      done.textContent = out.message;
      done.hidden = false;
      btn.hidden = true;
    } catch (err) {
      errEl.textContent = err.message;
    }
    btn.disabled = false;
  });
  // The reset page's "Send me a new link" lands here.
  if (location.hash === '#forgot') openForgot();

  signIn.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const errEl = root.querySelector('#login-error');
    errEl.textContent = '';
    try {
      await api.post('/api/auth/login', { email: fd.get('email'), password: fd.get('password') });
      // Cinematic brand intro doubles as the loading screen: it plays over
      // boot(), then splits open to reveal the loaded workspace.
      pendingIntro = mountIntro();
      await boot();
    } catch (err) {
      errEl.textContent = err.message;
      pendingIntro?.abort();
      pendingIntro = null;
    }
  });
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

function renderShell() {
  document.title = `Kairo — ${esc(state.settings.business_name || 'Booking OS')}`;
  // Home-screen ("Add to Home Screen") label defaults to the business name.
  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle && state.settings.business_name) appleTitle.setAttribute('content', state.settings.business_name);
  // Performance is the business's money and Your week is the owner's marketing
  // assistant, so only the owner sees them in the menu (the pages and their
  // APIs refuse anyone else as well).
  const owner = !state.user?.role || state.user.role === 'owner';
  const OWNER_ONLY = new Set(['performance', 'marketing']);
  // Your week is being rolled out salon by salon (src/marketing.js kaiWeekOn).
  const rolledOut = (k) => k !== 'marketing' || state.settings.kai_week_on === '1';
  const shown = (keys) => keys.filter((k) => (!OWNER_ONLY.has(k) || owner) && rolledOut(k));
  // Grouped by what the owner is trying to do, so the page they want is under
  // the word they would look for: today's work, the business itself, getting
  // more clients, then settings.
  const NAV_GROUPS = [
    ['Today', ['dashboard', 'calendar', 'pos', 'clients']],
    ['Business', ['services', 'products', 'invoices', 'staff']],
    ['Grow', ['marketing', 'messages', 'reviews', 'performance', 'growth']],
    ['Settings & help', ['settings', 'account', 'help']],
  ];
  const navHtml = (keys) => shown(keys).map((k) =>
    `<a class="nav-item" data-nav="${k}" href="#/${k}">${icon(ROUTES[k].icon)}<span>${ROUTES[k].title}</span></a>`
  ).join('');
  // Phones: the four places used all day sit under the thumb; everything else
  // is one tap away under More (the same menu as ☰).
  const TABS = [['dashboard', 'Home'], ['calendar', 'Calendar'], ['pos', 'Sale'], ['clients', 'Clients']];

  root.innerHTML = `
    <div class="app">
      <div class="nav-scrim" id="nav-scrim"></div>
      <aside class="sidebar">
        <div class="brand">${LOGO_SVG}
          <div><div class="brand-name">Kairo</div>
          <div class="brand-sub">${esc(state.settings.business_name || '')}</div></div>
          <button class="icon-btn nav-close" id="nav-close" title="Close menu" aria-label="Close menu">${icon('x')}</button>
        </div>
        <nav class="nav">
          ${NAV_GROUPS.map(([label, keys]) => `<div class="nav-label">${label}</div>${navHtml(keys)}`).join('')}
          <a class="nav-item" href="/book" target="_blank" rel="noopener noreferrer">${icon('globe')}<span>Booking page ↗</span></a>
        </nav>
        <div class="sidebar-foot">
          <div class="user-card">
            <a class="avatar" href="#/account" title="Your account">${esc(initials(state.user.name))}</a>
            <a class="u-id" href="#/account" title="Your account">
              <div class="u-name">${esc(state.user.name)}</div><div class="u-role">${esc(state.user.role)}</div></a>
            <button class="icon-btn" id="logout" title="Sign out">${icon('logout')}</button>
          </div>
          <div class="foot-line"><button type="button" id="give-feedback">Give feedback</button><span>Kairo v${esc(state.version || '')}</span></div>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn nav-toggle" id="nav-toggle" title="Menu" aria-label="Open menu">${icon('menu', 20)}</button>
          <div class="brand-mobile">${LOGO_SVG}<span>${esc(state.settings.business_name || 'Kairo')}</span></div>
          <button class="kai-open" id="kai-btn" title="Ask Kai">
            ${icon('zap', 15)}<span>Ask Kai</span><kbd>⌘K</kbd></button>
          <div class="topbar-right">
            <span class="topbar-date">${fmtDate(todayStr())}</span>
            <button class="btn primary" id="quick-new">${icon('plus')} <span class="btn-label">New appointment</span></button>
          </div>
        </header>
        ${state.settings.default_password_active === '1' ? `
        <div class="security-banner">
          ${icon('alert', 16)}
          <span><b>Change your password.</b> You're signed in with the default password — anyone who knows it can access your business. Set a new one in <a href="#/account">Account → Security</a>.</span>
        </div>` : state.settings.handover_password_active === '1' ? `
        <div class="security-banner">
          ${icon('alert', 16)}
          <span><b>Pick your own password.</b> You're still using the one you were sent when your system was set up —
            it's in an email, so it isn't private to you yet. Set your own in
            <a href="#/account">Account → Security</a>. Takes ten seconds.</span>
        </div>` : ''}
        <div id="trial-banner"></div>
        <div id="app-update"></div>
        <main class="content"><div id="req-banner"></div><div id="setup-checklist"></div><div class="page" id="page"></div></main>
      </div>
      <nav class="tabbar" aria-label="Main">
        ${TABS.map(([k, label]) => `<a class="tab-item" data-nav="${k}" href="#/${k}">${icon(ROUTES[k].icon, 21)}<span>${label}</span></a>`).join('')}
        <button type="button" class="tab-item" id="tab-more" aria-label="More pages">${icon('menu', 21)}<span>More</span></button>
      </nav>
    </div>`;

  // Phone nav drawer: the sidebar slides in over the content and closes on a
  // scrim tap, the ✕, or after picking a destination (desktop ignores all this).
  const appEl = root.querySelector('.app');
  const openNav = () => appEl.classList.add('nav-open');
  const closeNav = () => appEl.classList.remove('nav-open');
  root.querySelector('#nav-toggle').addEventListener('click', openNav);
  root.querySelector('#tab-more').addEventListener('click', openNav);
  watchTabRedraws(root.querySelector('#page'));
  root.querySelector('#nav-close').addEventListener('click', closeNav);
  root.querySelector('#nav-scrim').addEventListener('click', closeNav);
  root.querySelectorAll('.sidebar .nav-item').forEach((a) => a.addEventListener('click', closeNav));

  root.querySelector('#give-feedback').addEventListener('click', () => { closeNav(); openFeedback(); });
  root.querySelector('#logout').addEventListener('click', async () => {
    await api.post('/api/auth/logout');
    state.user = null;
    nativeSignedOut();   // the app forgets this phone's push token
    renderLogin();
  });
  root.querySelector('#quick-new').addEventListener('click', async () => {
    const { openAppointmentModal } = await import('./pages/calendar.js');
    openAppointmentModal({ onSaved: () => navigate() });
  });
  // The box this replaces said "Search clients, invoices…" and searched
  // neither — pressing Enter jumped to the clients page with a query string,
  // and that was all it ever did. Kai is what was supposed to be behind it.
  root.querySelector('#kai-btn').addEventListener('click', () => openKai());
  mountKai(root);
  // The free trial's countdown, and a lock on the Kai button while it runs.
  // What is left before this salon is really running. Hides itself for good
  // once every line is done, and never blocks the page while it loads. After
  // the trial is known, so a held-back step shows its lock from the start.
  loadTrial().then((t) => {
    const slot = root.querySelector('#trial-banner');
    if (slot) slot.innerHTML = trialBannerHtml();
    if (t.trial) root.querySelector('#kai-btn')?.classList.add('locked');
  }).finally(() => { mountChecklist(root.querySelector('#setup-checklist')).catch(() => {}); });
  // A client waiting on a yes (docs/15-approve-bookings.md), on every page.
  mountRequestBanner(root.querySelector('#req-banner')).catch(() => {});
  // Inside the iPhone app, an app older than the App Store's says so.
  mountAppUpdate(root.querySelector('#app-update')).catch(() => {});

  // Pull down at the top of any page to reload it. On a home-screen app there
  // is no address bar and so no reload button; this is the only way to ask for
  // fresh figures without closing the app.
  enablePullToRefresh(root.querySelector('.content'), () => refreshAll());
}

// "Later" puts the update off for a day on this phone, then it asks again.
const LATER_KEY = 'kairo_update_later';
const LATER_MS = 24 * 60 * 60 * 1000;

/**
 * Inside the app, when the App Store has a newer Kairo than this one: a strip
 * under the top bar with the button that opens Kairo's App Store page, where
 * Apple's own Update button is. In a browser, or on an app that is up to date,
 * nothing at all.
 */
async function mountAppUpdate(box) {
  if (!box || !inApp()) return;
  const c = await api.get('/api/app/config');
  if (!c.app_store_url || !updateAvailable(c.app_store_version)) return;
  try {
    if (Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < LATER_MS) return;
  } catch { /* no storage: it just asks every time */ }
  // The builds before 1.0.3 were signed without Apple's permission for
  // notifications, so for those the update is not a nicety.
  const noPush = Number(window.kairoNative?.version || 0) < 3;
  box.innerHTML = `
    <div class="update-banner" role="status">
      ${icon('download', 16)}
      <span class="ub-text">${noPush
    ? '<b>Update Kairo to get booking notifications on this phone.</b> This version can\'t show them. The update fixes it and keeps you signed in.'
    : `<b>A new version of Kairo is ready</b> (${esc(c.app_store_version)}).`}</span>
      <span class="ub-actions">
        <a class="btn primary small" href="${esc(c.app_store_url)}" target="_blank" rel="noopener noreferrer">Update</a>
        <button type="button" class="btn small ghost" id="update-later">Later</button>
      </span>
    </div>`;
  box.querySelector('#update-later').onclick = () => {
    try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch { /* it comes back next launch */ }
    box.innerHTML = '';
  };
}

/**
 * Everything a "give me the current state" gesture should bring back: the
 * settings and lookups the shell is drawn from, then the page itself. Ordered
 * so the page renders against fresh lookups rather than the old ones.
 */
export async function refreshAll() {
  try {
    const me = await api.get('/api/auth/me');
    state.user = me.user;
    state.settings = me.settings;
    state.version = me.version || '';
    // Only the demo workspace (or a laptop) may wipe itself; see /api/auth/me.
    state.demoResetAllowed = Boolean(me.demo_reset_allowed);
    setCurrency(state.settings.currency);
    nativeSignedIn();
    await refreshLookups();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) { renderLogin(); return; }
    // Offline or a blip: the page reload below reports it in context.
  }
  await navigate();
}

async function navigate() {
  const { page, params } = parseHash();
  refreshRequestBanner().catch(() => {});
  const route = ROUTES[page] || ROUTES.dashboard;
  root.querySelectorAll('.nav-item[data-nav], .tab-item[data-nav]').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === page);
  });
  // More lights up for any page that has no tab of its own.
  root.querySelector('#tab-more')?.classList.toggle('active', !root.querySelector(`.tab-item[data-nav="${page}"]`));
  const container = root.querySelector('#page');
  if (!container) return;
  const seq = ++navSeq;
  // The page being left dims while the next one loads, and only a slow load
  // says "Loading…" — a quick one goes straight from one view to the next.
  container.classList.remove('page-in');
  container.classList.add('page-out');
  const leaving = container.firstElementChild;
  const slow = setTimeout(() => {
    // Only while the old page is still up: once the new one has started to
    // draw, wiping it would cut it off from the elements it is filling in.
    if (seq !== navSeq) return;
    container.classList.remove('page-out');
    if (container.firstElementChild === leaving) container.innerHTML = '<div class="empty">Loading…</div>';
  }, 260);
  try {
    await route.render(container, params);
    addGuideLink(container, page);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) { clearTimeout(slow); renderLogin(); return; }
    console.error(err);
    container.innerHTML = `<div class="empty">${icon('alert')}<div>Something went wrong: ${esc(err.message)}</div></div>`;
  } finally {
    clearTimeout(slow);
  }
  if (seq !== navSeq) return;       // a later tap has already moved on
  container.classList.remove('page-out');
  root.querySelector('.content')?.scrollTo(0, 0);
  playIn(container);
}

/**
 * A quiet "Guide" link at the top right of each screen, straight to the part
 * of the guide that explains it. Added here rather than in every page, so a
 * new page gets one by being listed in GUIDE_FOR_PAGE and nothing else.
 */
function addGuideLink(container, page) {
  const head = container.querySelector('.page-head');
  const section = GUIDE_FOR_PAGE[page];
  if (!head || !section || head.querySelector('.ph-guide')) return;
  head.insertAdjacentHTML('beforeend', `<a class="ph-guide" href="${esc(guideUrl(section))}" target="_blank"
    rel="noopener noreferrer" title="How this screen works">${icon('help', 14)}<span>Guide</span></a>`);
}

async function boot() {
  // The static splash from index.html is already on screen; hold it until the
  // workspace (or the login screen) is really rendered, then fade it out.
  const splash = adoptBootSplash();
  try {
    const me = await api.get('/api/auth/me');
    state.user = me.user;
    state.settings = me.settings;
    state.version = me.version || '';
    // Only the demo workspace (or a laptop) may wipe itself; see /api/auth/me.
    state.demoResetAllowed = Boolean(me.demo_reset_allowed);
    setCurrency(state.settings.currency);
    // Inside the app this is where notifications are asked for: they are
    // signed in and about to see their own book, which is the only honest
    // moment to ask. In a browser it does nothing.
    nativeSignedIn();
    // First login on a fresh deployment → guided setup wizard before the app.
    if (state.settings.setup_complete !== '1') {
      root.innerHTML = '';
      runSetupWizard({
        firstRun: true,
        settings: state.settings,
        user: state.user,
        // A paying business starts empty; only a demo or a laptop has samples
        // to ask about.
        hasSamples: Boolean(me.has_demo_data),
        // The tour runs after the app has drawn itself, because it points at
        // real elements on the real page — there is nothing to highlight until
        // the dashboard exists.
        onDone: async ({ tour = false } = {}) => {
          await boot();
          if (!tour) return;
          const { runTour } = await import('./tour.js');
          setTimeout(() => runTour({ force: true }), 400);
        },
      });
      pendingIntro?.reveal();
      pendingIntro = null;
      splash.done();
      return;
    }
    await refreshLookups();
    // Self-heal the business time zone for installs made before this existed:
    // the owner's browser zone is the salon's zone, and it's what keeps the
    // booking page from offering times that have already passed today.
    if (!state.settings.business_tz) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) {
        try { state.settings = await api.put('/api/settings', { business_tz: tz }); } catch { /* non-fatal */ }
      }
    }
    renderShell();
    await navigate();
    // Opening the app with a saved sign-in: as the splash fades, the workspace
    // settles in behind it. After a sign-in the brand intro does that job.
    const entrance = pendingIntro ? null : () => playEntrance(root.querySelector('.app'));
    pendingIntro?.reveal();
    pendingIntro = null;
    splash.done(entrance);
  } catch (err) {
    pendingIntro?.abort();
    pendingIntro = null;
    if (err instanceof ApiError && err.status === 401) renderLogin();
    else if (err instanceof ApiError && err.status === 429) waitOutLimit(err);
    else {
      root.innerHTML = `<div class="empty" style="padding-top:80px">${icon('alert')}
        <div>Cannot reach the Kairo server: ${esc(err.message)}</div>
        <button class="btn primary" id="boot-retry" style="margin-top:16px">Try again</button></div>`;
      root.querySelector('#boot-retry').onclick = () => boot();
    }
    splash.done();
  }
}

/**
 * Rate-limited on the way in.
 *
 * This should be rare — it means something asked for far too much, far too
 * fast — but when it happens the owner is standing in their salon with a
 * client in the chair, and a dead-end error screen is the worst possible
 * answer. Count the wait down and let itself back in.
 */
const countdown = (n) => `${n} second${n === 1 ? '' : 's'}`;

function waitOutLimit(err) {
  let left = Math.max(1, Math.min(300, Number(err.data?.retry_after) || 60));
  const paint = () => {
    root.innerHTML = `<div class="empty" style="padding-top:80px">${icon('clock')}
      <div><b>Just a moment</b></div>
      <div style="margin-top:6px;max-width:34ch">Kairo is catching its breath. This screen will
        let you back in on its own in <b id="limit-left">${countdown(left)}</b>.</div>
      <button class="btn" id="limit-now" style="margin-top:16px">Try now</button></div>`;
    root.querySelector('#limit-now').onclick = () => { clearInterval(tick); boot(); };
  };
  paint();
  const tick = setInterval(() => {
    left -= 1;
    if (left <= 0) { clearInterval(tick); boot(); return; }
    const el = root.querySelector('#limit-left');
    if (el) el.textContent = countdown(left);
    else { clearInterval(tick); }   // something else took the screen — leave it alone
  }, 1000);
}

window.addEventListener('hashchange', () => { if (state.user) navigate(); });
lockZoom(); // fixed scale — the workspace runs as a home-screen app
boot();
