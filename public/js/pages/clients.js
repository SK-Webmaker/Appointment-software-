// Clients: searchable list, add/edit, detail drawer, CSV import wizard + export.
import { api } from '../api.js';
import {
  esc, icon, money, fmtDate, fmtTime, openModal, confirmDialog, toast,
  initials, avatarColor, statusChip, downloadText, copyText, starsHtml,
} from '../ui.js';
import { runImportWizard } from '../import.js';
import { openSafetyModal, safetyFlagHtml } from '../safety.js';

// Sort + filter are applied in the browser on the already-fetched list, so
// they're instant and stack on top of the server-side search. Kept module-
// level so the choice survives a search-triggered redraw.
let sortBy = 'name';
let showBy = 'all';

const SORTS = {
  name:   { label: 'Name (A–Z)',   cmp: (a, b) => fullName(a).localeCompare(fullName(b)) },
  visits: { label: 'Most visits',  cmp: (a, b) => b.visit_count - a.visit_count || fullName(a).localeCompare(fullName(b)) },
  recent: { label: 'Recent visit', cmp: (a, b) => (b.last_visit || '').localeCompare(a.last_visit || '') || fullName(a).localeCompare(fullName(b)) },
  billed: { label: 'Top billed',   cmp: (a, b) => b.total_paid_cents - a.total_paid_cents || fullName(a).localeCompare(fullName(b)) },
};
const SHOWS = {
  all:      { label: 'All clients',        keep: () => true },
  new:      { label: 'New (no visits)',    keep: (c) => !c.last_visit },
  regulars: { label: 'Regulars (3+)',      keep: (c) => c.visit_count >= 3 },
  upcoming: { label: 'Has a booking',      keep: (c) => c.upcoming_count > 0 },
};

const fullName = (c) => `${c.first_name} ${c.last_name}`.trim().toLowerCase();

export async function renderClients(container, params) {
  const q = params?.get('q') || '';
  await drawList(container, q);
  // "Open" on a settings panel names one person, so it should land on them.
  // Without this it dropped the visitor on the full list to go and find the
  // client themselves — the button did something, just not what it said.
  const id = Number(params?.get('id'));
  if (id) openClientDetail(id, () => drawList(container, q));
}

async function drawList(container, q = '') {
  const clients = await api.get(`/api/clients${q ? `?q=${encodeURIComponent(q)}` : ''}`);

  const optionsFor = (map, current) => Object.entries(map)
    .map(([k, v]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${v.label}</option>`).join('');

  // How many of these people are not real. Said out loud, because the one
  // thing worse than sample data is sample data an owner has started to trust.
  const demo = clients.filter((c) => c.is_demo).length;

  container.innerHTML = `
    <div class="page-head">
      <div class="ph-icon">${icon('users', 20)}</div>
      <div><h1>Clients</h1><div class="ph-sub" id="cl-count">${clients.length} client${clients.length === 1 ? '' : 's'} in your book${
  demo ? ` · ${demo} of them samples` : ''}</div></div>
      <div class="ph-actions">
        <button class="btn" id="cl-merge">${icon('link')} Merge duplicates</button>
        <button class="btn" id="cl-contacts">${icon('phone')} Update contacts</button>
        <button class="btn" id="cl-import">${icon('upload')} Import</button>
        <button class="btn" id="cl-export">${icon('download')} Export</button>
        <button class="btn primary" id="cl-new">${icon('plus')} New client</button>
      </div>
    </div>
    ${demo ? `
      <div class="demo-banner">
        ${icon('alert', 16)}
        <div><b>${demo} of these are examples, not real people.</b>
          Kairo ships with a sample salon so the screens are not empty while you look around.
          They are never messaged and they are not counted as real clients — but they are in your
          reports until you take them out.</div>
        <button class="btn" id="cl-demo-clear">${icon('trash', 13)} Remove the samples</button>
      </div>` : ''}
    <div class="toolbar" style="gap:10px;flex-wrap:wrap">
      <div class="search-box" style="flex:0 1 320px">${icon('search')}
        <input id="cl-search" placeholder="Search name, email or phone…" value="${esc(q)}"></div>
      <label class="filter-select">${icon('filter', 14)}
        <select id="cl-show">${optionsFor(SHOWS, showBy)}</select></label>
      <label class="filter-select">${icon('sort', 14)}
        <select id="cl-sort">${optionsFor(SORTS, sortBy)}</select></label>
    </div>
    <div class="card" style="padding:0">
      <div class="table-wrap">
        <table class="data reflow">
          <thead><tr>
            <th>Client</th><th>Contact</th><th class="num">Visits</th>
            <th>Last visit</th><th class="num">Total billed</th><th></th>
          </tr></thead>
          <tbody id="cl-rows"></tbody>
        </table>
      </div>
    </div>`;

  const renderRows = () => {
    const view = clients.filter(SHOWS[showBy].keep).sort(SORTS[sortBy].cmp);
    container.querySelector('#cl-rows').innerHTML = view.length
      ? view.map(rowHtml).join('')
      : `<tr><td colspan="6"><div class="empty">${icon('users')}<div>No clients${
          q || showBy !== 'all' ? ' match your search or filter' : ' yet — add one or import a CSV'}.</div></div></td></tr>`;
    // The sample count belongs here rather than only in the template: this
    // line runs on every filter change and would otherwise quietly wipe it.
    container.querySelector('#cl-count').textContent =
      showBy === 'all' && !q
        ? `${clients.length} client${clients.length === 1 ? '' : 's'} in your book${
  demo ? ` · ${demo} of them samples` : ''}`
        : `${view.length} of ${clients.length} shown`;
  };
  renderRows();

  const search = container.querySelector('#cl-search');
  let debounce;
  search.addEventListener('input', () => {
    clearTimeout(debounce);
    // Caught rather than left to become an unhandled rejection: this fires
    // 250ms after the last keystroke, which is often after the owner has
    // already navigated somewhere else and the request has been abandoned.
    debounce = setTimeout(() => {
      drawList(container, search.value.trim()).catch(() => { /* they've moved on */ });
    }, 250);
  });
  search.focus();
  if (q) search.setSelectionRange(q.length, q.length);

  container.querySelector('#cl-show').addEventListener('change', (e) => { showBy = e.target.value; renderRows(); });
  container.querySelector('#cl-sort').addEventListener('change', (e) => { sortBy = e.target.value; renderRows(); });

  // Removing the samples deletes rows, so it asks — and it says what it will
  // NOT touch, because "remove the samples" from a system that also holds your
  // real clients is a sentence worth being sure about.
  const clearDemo = container.querySelector('#cl-demo-clear');
  if (clearDemo) {
    clearDemo.onclick = async () => {
      const yes = await confirmDialog('Remove the samples',
        `This deletes the ${demo} example client${demo === 1 ? '' : 's'} and the sample services, `
        + 'team and appointments that came with them. Anything you have added yourself stays exactly '
        + 'as it is. It cannot be undone.',
        { okText: 'Remove them', danger: true });
      if (!yes) return;
      try {
        await api.post('/api/demo/clear', {});
        toast('Samples removed — this is your business now', 'ok');
        const { refreshAll } = await import('../app.js');
        refreshAll().catch(() => { /* the list below is already redrawing */ });
        drawList(container, q);
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  container.querySelector('#cl-new').onclick = () => openClientModal({ onSaved: () => drawList(container, q) });
  container.querySelector('#cl-export').onclick = async () => {
    const res = await fetch('/api/clients/export', { credentials: 'same-origin' });
    downloadText('clients.csv', await res.text());
    toast('Client list exported');
  };
  container.querySelector('#cl-import').onclick = () => runImportWizard({
    kind: 'clients',
    onDone: () => drawList(container, q),
  });
  container.querySelector('#cl-contacts').onclick = () => runImportWizard({
    kind: 'contacts',
    onDone: () => drawList(container, q),
  });
  container.querySelector('#cl-merge').onclick = () => openMergeDuplicates(() => drawList(container, q));

  container.querySelector('#cl-rows').addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-id]');
    if (!row) return;
    if (e.target.closest('[data-edit]')) {
      const id = Number(row.dataset.id);
      api.get(`/api/clients/${id}`).then((c) => openClientModal({ client: c, onSaved: () => drawList(container, q) }));
      return;
    }
    openClientDetail(Number(row.dataset.id), () => drawList(container, q));
  });
}

/**
 * Where one client stands with online booking.
 *
 * Its own function because it is rendered twice: once when the record opens and
 * again the moment the owner overrules it. Sharing the markup is what stops the
 * screen saying "books by phone only" a second after the owner marked somebody
 * trusted — which is exactly the drift this whole feature is supposed to avoid.
 */
function ruleStateHtml(st) {
  if (!st) return '';
  const headline = st.blocked ? 'Books by phone only'
    : st.deposit_required ? 'Asked for a deposit'
    : st.override === 'trusted' ? 'Trusted — never asked for a deposit'
    : 'Books normally';
  const why = st.reason || (st.no_shows_180
    ? `${st.no_shows_180} no-show${st.no_shows_180 === 1 ? '' : 's'} in the last 180 days, under your limits`
    : 'Nothing on record');
  return `
    <div class="br-state ${st.blocked ? 'is-blocked' : st.deposit_required ? 'is-deposit' : ''}">
      <b>${esc(headline)}</b>
      <span>${esc(why)}</span>
    </div>`;
}

function rowHtml(c) {
  const name = `${c.first_name} ${c.last_name}`.trim();
  return `
    <tr data-id="${c.id}">
      <td class="rf-head"><div class="row-flex">
        <div class="avatar-sm" style="background:${esc(avatarColor(name))}">${esc(initials(name))}</div>
        <div><div class="cell-main">${esc(name)}${
  c.is_demo ? '<span class="demo-chip">Sample</span>' : ''}</div>
        ${c.notes ? `<div class="cell-sub">${esc(c.notes.slice(0, 48))}${c.notes.length > 48 ? '…' : ''}</div>` : ''}</div>
      </div></td>
      <td data-th="Contact"><div class="rf-val"><div>${esc(c.phone || '—')}</div><div class="cell-sub">${esc(c.email || '')}</div></div></td>
      <td data-th="Visits" class="num">${c.visit_count}</td>
      <td data-th="Last visit">${c.last_visit ? fmtDate(c.last_visit) : '<span class="text-muted">Never</span>'}</td>
      <td data-th="Total billed" class="num money">${money(c.total_paid_cents)}</td>
      <td class="num rf-action"><button class="icon-btn" data-edit title="Edit">${icon('edit')}</button></td>
    </tr>`;
}

// Find-and-merge duplicates. Each detected group lets the owner pick which
// record to keep; the rest merge into it (history moves over) and are removed.
async function openMergeDuplicates(onDone) {
  let groups = [];
  try { groups = (await api.get('/api/clients/duplicates')).groups || []; }
  catch (err) { toast(err.message, 'err'); return; }

  const m = openModal({
    title: 'Merge duplicate clients',
    wide: true,
    body: `<div id="merge-body">${groupsHtml(groups)}</div>`,
  });

  let changed = false;
  const bodyEl = m.querySelector('#merge-body');

  // Merge one group card into its selected keeper; returns true on success.
  const mergeCard = async (card) => {
    if (card.classList.contains('merge-done')) return false;
    const gi = card.dataset.g;
    const keepId = Number(card.querySelector(`input[name="keep-${gi}"]:checked`).value);
    const fromIds = [...card.querySelectorAll('.merge-row')].map((row) => Number(row.dataset.id)).filter((id) => id !== keepId);
    const keptName = card.querySelector('input:checked').dataset.name;
    try {
      await api.post(`/api/clients/${keepId}/merge`, { from_ids: fromIds });
      changed = true;
      card.classList.add('merge-done');
      card.innerHTML = `<div class="merge-ok">${icon('check')} Merged into <b>${esc(keptName)}</b></div>`;
      return true;
    } catch (err) { toast(err.message, 'err'); return false; }
  };

  const wireGroup = (card) => {
    const gi = card.dataset.g;
    card.querySelectorAll(`input[name="keep-${gi}"]`).forEach((r) => {
      r.addEventListener('change', () => {
        card.querySelectorAll('.merge-row').forEach((row) => row.classList.toggle('is-keep', row.querySelector('input').checked));
        card.querySelector('[data-merge-btn]').textContent = `Merge into ${card.querySelector('input:checked').dataset.name}`;
      });
    });
    card.querySelector('[data-merge-btn]').addEventListener('click', async (e) => {
      const fromCount = card.querySelectorAll('.merge-row').length - 1;
      const keptName = card.querySelector('input:checked').dataset.name;
      const ok = await confirmDialog(
        'Merge these clients?',
        `${fromCount} record${fromCount === 1 ? '' : 's'} will be merged into ${keptName}. Their appointments, invoices and history move over, then the duplicates are removed. This can't be undone.`,
        { okText: 'Merge', danger: true }
      );
      if (!ok) return;
      e.target.disabled = true;
      if (await mergeCard(card)) toast('Duplicates merged');
      else e.target.disabled = false;
    });
  };
  bodyEl.querySelectorAll('.merge-group').forEach(wireGroup);

  // Merge every set at once, each into its selected keeper.
  const mergeAllBtn = bodyEl.querySelector('#merge-all');
  mergeAllBtn?.addEventListener('click', async () => {
    const cards = [...bodyEl.querySelectorAll('.merge-group:not(.merge-done)')];
    if (!cards.length) return;
    const ok = await confirmDialog(
      'Merge all duplicate sets?',
      `${cards.length} set${cards.length === 1 ? '' : 's'} will each be merged into the highlighted “keep” record. History moves over and the duplicates are removed. This can't be undone.`,
      { okText: `Merge all ${cards.length}`, danger: true }
    );
    if (!ok) return;
    mergeAllBtn.disabled = true;
    mergeAllBtn.textContent = 'Merging…';
    let done = 0;
    for (const card of cards) { if (await mergeCard(card)) done++; }
    mergeAllBtn.remove();
    toast(done === cards.length ? `Merged all ${done} sets` : `Merged ${done} of ${cards.length} sets`);
  });

  // refresh the underlying list when the modal closes if anything merged
  const origClose = m.close;
  m.close = () => { origClose(); if (changed) onDone?.(); };
  m.querySelector('[data-close]')?.addEventListener('click', () => { if (changed) onDone?.(); });
}

function groupsHtml(groups) {
  if (!groups.length) {
    return `<div class="empty" style="padding:30px 10px">${icon('check')}
      <div>No duplicates found — your client book is clean.</div></div>`;
  }
  return `
    <div class="merge-allbar">
      <div class="cell-sub" style="flex:1;min-width:0">We found ${groups.length} possible duplicate ${groups.length === 1 ? 'set' : 'sets'}
        (clients sharing an email, phone or name). Pick the record to keep in each; the rest merge into it.</div>
      ${groups.length > 1 ? `<button class="btn primary" id="merge-all" style="flex:0 0 auto">${icon('link')} Merge all ${groups.length}</button>` : ''}
    </div>
    ${groups.map((g, gi) => {
      const keepId = g[0].id; // richest record suggested
      return `<div class="card merge-group" data-g="${gi}" style="margin-bottom:12px">
        ${g.map((c) => {
          const name = `${c.first_name} ${c.last_name}`.trim() || '—';
          return `<label class="merge-row${c.id === keepId ? ' is-keep' : ''}" data-id="${c.id}">
            <input type="radio" name="keep-${gi}" value="${c.id}" data-name="${esc(name)}" ${c.id === keepId ? 'checked' : ''}>
            <div class="avatar-sm" style="background:${esc(avatarColor(name))}">${esc(initials(name))}</div>
            <div class="merge-info">
              <div class="cell-main">${esc(name)}</div>
              <div class="cell-sub">${esc(c.email || 'no email')} · ${esc(c.phone || 'no phone')}</div>
              <div class="cell-sub">${c.visit_count} visit${c.visit_count === 1 ? '' : 's'} · ${money(c.total_paid_cents)} paid</div>
            </div>
            <span class="merge-keep-tag">Keep</span>
          </label>`;
        }).join('')}
        <button class="btn primary" data-merge-btn style="margin-top:12px;width:100%;justify-content:center">Merge into ${esc(`${g[0].first_name} ${g[0].last_name}`.trim() || '—')}</button>
      </div>`;
    }).join('')}`;
}

export function openClientModal({ client = null, onSaved } = {}) {
  const c = client;
  const m = openModal({
    title: c ? 'Edit client' : 'New client',
    body: `
      <form id="client-form" class="form-grid">
        <div class="field"><label>First name *</label><input name="first_name" required value="${esc(c?.first_name || '')}"></div>
        <div class="field"><label>Last name</label><input name="last_name" value="${esc(c?.last_name || '')}"></div>
        <div class="field"><label>Phone</label><input name="phone" value="${esc(c?.phone || '')}"></div>
        <div class="field"><label>Email</label><input name="email" type="email" value="${esc(c?.email || '')}"></div>
        <div class="field"><label>Birthday <span class="co-hint" style="display:inline">month then day, no year</span></label>
          <input name="birthday" placeholder="07-14 for 14 July" maxlength="5" inputmode="numeric"
                 pattern="(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])"
                 value="${esc(c?.birthday || '')}"></div>
        <div class="field span2"><label>Notes</label><textarea name="notes" placeholder="Preferences, allergies, colour formulas…">${esc(c?.notes || '')}</textarea></div>
      </form>`,
    footer: `
      ${c ? `<button class="btn danger" id="client-delete">${icon('trash')} Delete</button>` : ''}
      <div class="spacer"></div>
      <button class="btn primary" id="client-save">${icon('check')} ${c ? 'Save changes' : 'Add client'}</button>`,
  });

  m.querySelector('#client-save').onclick = async () => {
    const fd = new FormData(m.querySelector('#client-form'));
    const payload = Object.fromEntries(fd.entries());
    if (!payload.first_name.trim()) { toast('First name is required', 'err'); return; }
    try {
      if (c) await api.put(`/api/clients/${c.id}`, payload);
      else await api.post('/api/clients', payload);
      toast(c ? 'Client updated' : 'Client added');
      m.close(); onSaved?.();
    } catch (err) { toast(err.message, 'err'); }
  };
  if (c) {
    m.querySelector('#client-delete').onclick = async () => {
      const ok = await confirmDialog('Delete client', `Remove <b>${esc(c.first_name)} ${esc(c.last_name)}</b>? Their appointments stay on the calendar without a client attached.`, { danger: true, okText: 'Delete client' });
      if (!ok) return;
      await api.del(`/api/clients/${c.id}`);
      toast('Client deleted');
      m.close(); onSaved?.();
    };
  }
}

async function openClientDetail(id, onChanged) {
  const [c, hist] = await Promise.all([api.get(`/api/clients/${id}`), api.get(`/api/clients/${id}/history`)]);
  const name = `${c.first_name} ${c.last_name}`.trim();

  const m = openModal({
    title: name,
    wide: true,
    body: `
      <div class="row-flex" style="gap:14px;margin-bottom:18px">
        <div class="avatar-sm" style="width:46px;height:46px;font-size:17px;background:${esc(avatarColor(name))}">${esc(initials(name))}</div>
        <div style="flex:1">
          <div style="display:flex;gap:14px;color:var(--text-2);font-size:13px;flex-wrap:wrap">
            ${c.phone ? `<span>${icon('phone', 13)} ${esc(c.phone)}</span>` : ''}
            ${c.email ? `<span>${icon('mail', 13)} ${esc(c.email)}</span>` : ''}
          </div>
          ${c.notes ? `<div class="cell-sub" style="margin-top:5px">${esc(c.notes)}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div class="mini-label">Lifetime paid</div>
          <div style="font-size:20px;font-weight:700" class="money">${money(c.total_paid_cents)}</div>
        </div>
      </div>
      <div id="cd-safety-flag"></div>
      <div class="mini-label" style="margin-bottom:6px">Upcoming</div>
      ${hist.upcoming.length ? hist.upcoming.map(upcomingLine).join('') : '<div class="cell-sub" style="padding:6px 0 2px">No upcoming appointments.</div>'}
      <div class="mini-label" style="margin:18px 0 8px">Visit history</div>
      ${historySummaryHtml(hist.summary)}
      <div id="vh-log"></div>
      ${c.invoices.length ? `
        <div class="mini-label" style="margin:16px 0 6px">Invoices</div>
        ${c.invoices.slice(0, 6).map((i) => `
          <a class="list-item" href="#/invoices?open=${i.id}" style="color:inherit" data-nav-away>
            <div style="flex:1"><span class="cell-main">${esc(i.number)}</span>
              <span class="cell-sub" style="margin-left:8px">${fmtDate(i.issue_date)}</span></div>
            ${statusChip(i.status)}
            <div class="money" style="width:90px;text-align:right;font-weight:600">${money(i.total_cents)}</div>
          </a>`).join('')}` : ''}
      ${c.booking_rule_state && (c.booking_rule_state.blocked || c.booking_rule_state.deposit_required
        || c.booking_rule_state.override || c.booking_rule_state.no_shows_180) ? `
        <div class="mini-label" style="margin:18px 0 6px">Online booking</div>
        <div id="cd-rule-state">${ruleStateHtml(c.booking_rule_state)}</div>
        <div class="seg br-seg" id="cd-rule">
          ${[['', 'Your rules'], ['trusted', 'Always trusted'], ['blocked', 'Phone only']]
            .map(([v, l]) => `<button type="button" data-rule="${v}" class="${(c.booking_rule_state.override || '') === v ? 'sel' : ''}">${l}</button>`).join('')}
        </div>
        <div class="co-hint" style="display:block;margin-top:6px">Your word beats the count, both ways.
          Marking somebody trusted means they're never asked for a deposit however many they've missed.</div>` : ''}

      <div class="mini-label" style="margin:18px 0 6px">Their referral link</div>
      <div class="ref-row">
        <input id="cd-ref" readonly value="Loading…">
        <button class="btn small" id="cd-ref-copy">${icon('link', 13)} Copy</button>
      </div>
      <div class="co-hint" style="display:block;margin-top:6px">Theirs for good. Anyone new who books
        through it is credited to ${esc(c.first_name)} — and the best moment to hand it over is at the
        counter, while they're pleased with you.</div>

      <div class="mini-label" style="margin:18px 0 6px">Marketing</div>
      <label class="opt-out">
        <input type="checkbox" class="chk" id="cd-optout" ${c.marketing_opt_out ? 'checked' : ''}>
        <span>
          <b>Don't send them offers</b>
          <span>Keeps them out of every campaign and off waitlist offers, permanently.
            Their confirmations, reminders and receipts still go — those are the appointment
            they booked, not marketing.</span>
        </span>
      </label>`,
    footer: `
      <button class="btn" id="cd-safety">${icon('alert')} Treatment record</button>
      <div class="spacer"></div>
      <button class="btn" id="cd-edit">${icon('edit')} Edit</button>
      <button class="btn primary" id="cd-book">${icon('plus')} Book appointment</button>`,
  });

  // Health information, fetched separately and shown only when there is
  // something to say. A recorded reaction or a lapsed test is the one thing that
  // must be visible without opening anything; everything else stays behind the
  // Treatment record button, where somebody has to mean it.
  api.get(`/api/clients/${c.id}/safety`).then((rec) => {
    const box = m.querySelector('#cd-safety-flag');
    if (box) box.innerHTML = safetyFlagHtml(rec);
  }).catch(() => { /* the record still opens; the button is right there */ });

  // Closed first, the way Edit does: one modal on screen at a time, so Escape
  // means one unambiguous thing.
  m.querySelector('#cd-safety').onclick = () => { m.close(); openSafetyModal({ client: c, onChanged }); };
  mountVisitLog(m.querySelector('#vh-log'), hist, () => m.close());

  m.querySelectorAll('[data-nav-away]').forEach((el) => el.addEventListener('click', () => m.close()));
  // Saved on the spot rather than behind an Edit → Save round trip. Somebody
  // has just said "stop sending me those" — honouring it should take one tap,
  // and it should not be possible to tick this and then forget to save.
  m.querySelector('#cd-optout').onchange = async (e) => {
    const box = e.currentTarget;
    try {
      await api.put(`/api/clients/${c.id}/marketing`, { opt_out: box.checked });
      toast(box.checked ? `${c.first_name} won't be sent offers` : `${c.first_name} can be sent offers again`);
      onChanged?.();
    } catch (err) {
      box.checked = !box.checked;   // it didn't happen, so don't show that it did
      toast(err.message, 'err');
    }
  };
  // Same reasoning as the opt-out above: this is a judgement about a person,
  // made in the moment, and it should be as easy to take back as to apply.
  m.querySelector('#cd-rule')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rule]');
    if (!b) return;
    const rule = b.dataset.rule;
    try {
      const res = await api.put(`/api/clients/${c.id}/booking-rule`, { rule });
      c.booking_rule_state = res.state;
      m.querySelectorAll('#cd-rule [data-rule]').forEach((x) => x.classList.toggle('sel', x.dataset.rule === rule));
      // Repainted from the server's answer, not from what was clicked: the
      // rules may say something the button does not, and the record has to show
      // what online booking will actually do.
      m.querySelector('#cd-rule-state').innerHTML = ruleStateHtml(res.state);
      toast(rule === 'trusted' ? `${c.first_name} is always trusted`
        : rule === 'blocked' ? `${c.first_name} books by phone only`
        : `${c.first_name} follows your usual rules`);
      onChanged?.();
    } catch (err) { toast(err.message, 'err'); }
  });

  // Fetched rather than rendered from the client record, because asking is what
  // mints the token — a client who is never given a link never has one to leak.
  const refBox = m.querySelector('#cd-ref');
  api.get(`/api/clients/${c.id}/referral`).then((r) => {
    refBox.value = r.link || 'Set your website address in Settings to get links';
    refBox.dataset.link = r.link || '';
  }).catch(() => { refBox.value = 'Could not load this just now'; });
  m.querySelector('#cd-ref-copy').onclick = async () => {
    const link = refBox.dataset.link;
    if (!link) { toast('Set your website address in Settings first', 'err'); return; }
    const done = await copyText(link);
    toast(done ? 'Link copied' : 'Copy it from the box above', done ? 'ok' : 'err');
  };

  m.querySelector('#cd-edit').onclick = () => { m.close(); openClientModal({ client: c, onSaved: onChanged }); };
  m.querySelector('#cd-book').onclick = async () => {
    m.close();
    const { openAppointmentModal } = await import('./calendar.js');
    openAppointmentModal({ onSaved: onChanged });
  };
}

// ── Visit history ───────────────────────────────────────────────────────────
// Every visit, what was done at it, who did it, what it cost and how it was
// paid. Read from /api/clients/:id/history, which uses the checkout when there
// is one and the services as booked when there isn't.
const STATE = {
  completed: ['Completed', 's-completed'],
  unmarked: ['Not checked out', 's-booked'],
  no_show: ['No-show', 's-no_show'],
  cancelled: ['Cancelled', 's-cancelled'],
};
const METHOD = { card: 'card', cash: 'cash', transfer: 'bank transfer', other: 'other', stripe: 'card online', online: 'card online' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function sinceText(date) {
  if (!date) return '';
  const d = Math.round((Date.now() - new Date(`${date}T12:00:00`).getTime()) / 86400000);
  if (d <= 0) return 'today';
  if (d < 14) return `${d} day${d === 1 ? '' : 's'} ago`;
  if (d < 70) return `${Math.round(d / 7)} weeks ago`;
  return `${Math.round(d / 30.4)} months ago`;
}
function everyText(days) {
  if (!days) return '';
  if (days < 11) return `every ${days} day${days === 1 ? '' : 's'}`;
  if (days < 63) return `every ${Math.round(days / 7)} week${Math.round(days / 7) === 1 ? '' : 's'}`;
  return `every ${Math.round(days / 30.4)} months`;
}

function historySummaryHtml(s) {
  if (!s.visits && !s.no_shows && !s.cancellations) {
    return '<div class="cell-sub" style="padding:6px 0 2px">No visits yet.</div>';
  }
  const tiles = [
    ['Visits', String(s.visits), s.first_visit ? `since ${fmtDate(s.first_visit)}` : ''],
    ['Last visit', s.last_visit ? fmtDate(s.last_visit) : 'Never', sinceText(s.last_visit)],
    ['Spent', money(s.spent_cents), s.visits ? `about ${money(s.average_cents)} a visit` : ''],
    ['Comes back', s.every_days ? everyText(s.every_days) : '—', s.usual_staff ? `usually with ${s.usual_staff}` : ''],
  ];
  const extra = [];
  if (s.top_services.length) extra.push(`Most had: ${s.top_services.map((t) => `${esc(t.name)} (${t.n})`).join(', ')}`);
  const flags = [];
  if (s.no_shows) flags.push(plural(s.no_shows, 'no-show'));
  if (s.cancellations) flags.push(`${plural(s.cancellations, 'cancellation')}${s.cancelled_by_client ? ` (${s.cancelled_by_client} by them)` : ''}`);
  if (s.unmarked) flags.push(`${s.unmarked} not checked out`);
  return `
    <div class="vh-tiles">${tiles.map(([l, v, sub]) => `
      <div class="vh-tile"><div class="mini-label">${l}</div><div class="vh-val">${esc(v)}</div>${sub ? `<div class="cell-sub">${esc(sub)}</div>` : ''}</div>`).join('')}</div>
    ${extra.length || flags.length ? `<div class="cell-sub vh-extra">${extra.join(' · ')}${extra.length && flags.length ? ' · ' : ''}${esc(flags.join(' · '))}</div>` : ''}`;
}

function visitHtml(v) {
  const d = new Date(`${v.date}T12:00:00`);
  const dateBox = `<div class="vh-date"><b>${d.getDate()}</b><span>${d.toLocaleString(undefined, { month: 'short' })}</span><small>${d.getFullYear()}</small></div>`;
  const paidLine = (inv) => {
    const how = inv.methods.map((x) => METHOD[x] || x).join(' + ');
    const bal = inv.total_cents - inv.paid_cents;
    return `<a class="vh-inv" href="#/invoices?open=${inv.id}" data-nav-away>${esc(inv.number)}</a>
      ${inv.paid_cents ? `Paid <b class="money">${money(inv.paid_cents)}</b>${how ? ` by ${esc(how)}` : ''}` : 'Not paid'}${bal > 0 ? ` · <span class="vh-owing">${money(bal)} owing</span>` : ''}`;
  };
  if (v.kind === 'sale') {
    const inv = v.invoices[0];
    return `<div class="vh-row" data-k="sale">${dateBox}<div class="vh-main">
      <div class="vh-title">Counter sale</div>
      ${inv.lines.map((l) => `<div class="vh-line"><span>${esc(l.name)}${l.qty !== 1 ? ` × ${l.qty}` : ''}</span><span class="money">${money(l.cents)}</span></div>`).join('')}
      <div class="vh-meta">${paidLine(inv)}</div></div></div>`;
  }
  const [label, cls] = STATE[v.state] || [v.state, ''];
  const charged = v.invoices.length;
  // What was done: the checkout's lines when there was one, else as booked.
  const doneLines = charged
    ? v.invoices.flatMap((i) => i.lines.filter((l) => !l.product)).map((l) => `<div class="vh-line"><span>${esc(l.name)}${l.qty !== 1 ? ` × ${l.qty}` : ''}</span><span class="money">${money(l.cents)}</span></div>`)
    : v.booked.map((b) => `<div class="vh-line"><span>${esc(b.name)}${b.minutes ? `<small> · ${b.minutes} min</small>` : ''}</span><span class="money">${b.cents == null ? '' : b.cents === 0 && !b.from ? 'Free' : `${b.from ? 'from ' : ''}${money(b.cents)}`}</span></div>`);
  const products = charged ? v.invoices.flatMap((i) => i.lines.filter((l) => l.product)) : [];
  const title = v.booked.map((b) => b.name).join(' + ');
  const cancelled = v.cancelled ? `<div class="vh-note">Cancelled${v.cancelled.by ? ` by ${v.cancelled.by === 'client' ? 'them' : 'you'}` : ''}${v.cancelled.at ? ` on ${fmtDate(String(v.cancelled.at).slice(0, 10))}` : ''}${v.cancelled.reason ? `: “${esc(v.cancelled.reason)}”` : ''}</div>` : '';
  return `<div class="vh-row" data-k="${v.state}">${dateBox}<div class="vh-main">
    <div class="vh-top"><div class="vh-title">${esc(title)}${v.patch_test ? ' <span class="vh-tag">patch test</span>' : ''}</div><span class="chip ${cls}"><span class="dot"></span>${label}</span></div>
    <div class="vh-meta">${d.toLocaleString(undefined, { weekday: 'short' })} · ${fmtTime(v.start_min)}–${fmtTime(v.end_min)}${v.staff ? ` · with ${esc(v.staff)}` : ''}${v.online ? ' · booked online' : ''}</div>
    ${v.state === 'cancelled' ? '' : doneLines.join('')}
    ${products.length ? `<div class="vh-sub">Also bought</div>${products.map((l) => `<div class="vh-line"><span>${esc(l.name)}${l.qty !== 1 ? ` × ${l.qty}` : ''}</span><span class="money">${money(l.cents)}</span></div>`).join('')}` : ''}
    ${!charged && v.state !== 'cancelled' && v.booked.some((b) => b.cents != null) ? '<div class="vh-hint">Prices as booked. Check out the visit to record what was paid.</div>' : ''}
    ${v.invoices.map((i) => `<div class="vh-meta">${paidLine(i)}</div>`).join('')}
    ${v.deposit_cents && !charged ? `<div class="vh-meta">Deposit paid: <b class="money">${money(v.deposit_cents)}</b></div>` : ''}
    ${v.notes ? `<div class="vh-note">“${esc(v.notes)}”</div>` : ''}
    ${cancelled}
    ${v.review ? `<div class="vh-meta">${starsHtml(v.review.rating, 13)}${v.review.comment ? ` <span class="vh-note" style="display:inline">“${esc(v.review.comment)}”</span>` : ''}</div>` : ''}
  </div></div>`;
}

function mountVisitLog(box, hist, closeModal) {
  if (!box) return;
  const all = hist.log;
  if (!all.length) { box.innerHTML = ''; return; }
  const counts = { all: all.length, visits: all.filter((v) => v.state === 'completed' || v.state === 'unmarked').length,
    no_show: all.filter((v) => v.state === 'no_show').length, cancelled: all.filter((v) => v.state === 'cancelled').length,
    sale: all.filter((v) => v.kind === 'sale').length };
  const filters = [['all', 'All'], ['visits', 'Visits'], ['no_show', 'No-shows'], ['cancelled', 'Cancelled'], ['sale', 'Counter sales']]
    .filter(([k]) => k === 'all' || counts[k]);
  let which = 'all'; let shown = 12;
  const keep = (v) => which === 'all' || (which === 'visits' ? (v.state === 'completed' || v.state === 'unmarked') : which === 'sale' ? v.kind === 'sale' : v.state === which);
  const draw = () => {
    const rows = all.filter(keep);
    let year = '';
    const html = rows.slice(0, shown).map((v) => {
      const y = v.date.slice(0, 4); const head = y !== year ? `<div class="vh-year">${y}</div>` : ''; year = y;
      return head + visitHtml(v);
    }).join('');
    box.innerHTML = `
      ${filters.length > 2 ? `<div class="seg vh-seg">${filters.map(([k, l]) => `<button type="button" data-f="${k}" class="${which === k ? 'active' : ''}">${l} <span>${counts[k]}</span></button>`).join('')}</div>` : ''}
      <div class="vh-list">${html || '<div class="cell-sub" style="padding:8px 0">Nothing here.</div>'}</div>
      ${rows.length > shown ? `<button type="button" class="btn small vh-more">Show all ${rows.length}</button>` : ''}`;
    box.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { which = b.dataset.f; shown = 12; draw(); }; });
    const more = box.querySelector('.vh-more'); if (more) more.onclick = () => { shown = Infinity; draw(); };
    box.querySelectorAll('[data-nav-away]').forEach((a) => a.addEventListener('click', () => closeModal()));
  };
  draw();
}

function upcomingLine(v) {
  return `
    <div class="list-item" style="cursor:default">
      <div style="flex:1">
        <div class="cell-main">${esc(v.booked.map((b) => b.name).join(' + '))}</div>
        <div class="cell-sub">${fmtDate(v.date)} · ${fmtTime(v.start_min)}${v.staff ? ` · with ${esc(v.staff)}` : ''}</div>
      </div>
      <span class="chip s-booked"><span class="dot"></span>Booked</span>
    </div>`;
}
