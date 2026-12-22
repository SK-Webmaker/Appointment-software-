// "Give feedback": one box, straight to a person at Kairo (src/feedback.js).
import { api } from './api.js';
import { esc, openModal, toast } from './ui.js';
import { inApp } from './native.js';
import { state } from './app.js';

// What they had typed, kept if the window is closed by accident (a tap beside
// it is enough) and cleared once it has really been sent.
let draft = '';

export function openFeedback() {
  // Only the page's name. The rest of the address can carry a client's.
  const page = (location.hash.match(/^#\/?([a-z-]+)/) || [])[1] || 'dashboard';
  const m = openModal({
    title: 'Give feedback',
    body: `
      <form id="feedback-form">
        <div class="field">
          <label for="feedback-text">What should we improve, fix or add?</label>
          <textarea id="feedback-text" rows="6" maxlength="4000" required
            placeholder="Anything at all. Good or bad, it helps.">${esc(draft)}</textarea>
          <div class="hint">This goes to the people who make Kairo, with your name, business and the page you're on.
            If we have a question, we'll reply to ${esc(state.user?.email || 'your email')}.</div>
        </div>
        <div class="login-error" id="feedback-error" role="alert"></div>
      </form>`,
    footer: `<div class="spacer"></div>
      <button type="button" class="btn" data-cancel>Cancel</button>
      <button type="submit" form="feedback-form" class="btn primary" data-send>Send feedback</button>`,
  });
  const text = m.querySelector('#feedback-text');
  const send = m.querySelector('[data-send]');
  const err = m.querySelector('#feedback-error');
  const sync = () => { draft = text.value; send.disabled = !draft.trim(); };
  text.addEventListener('input', sync);
  sync();
  text.focus();
  m.querySelector('[data-cancel]').onclick = () => m.close();

  m.querySelector('#feedback-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    err.textContent = '';
    send.disabled = true;
    text.readOnly = true;
    send.textContent = 'Sending…';
    try {
      await api.post('/api/feedback', { message: text.value, page, in_app: inApp() });
      draft = '';
      m.close();
      toast('Feedback sent. Thank you.');
    } catch (e2) {
      err.textContent = e2.message;
      text.readOnly = false;
      send.disabled = false;
      send.textContent = 'Send feedback';
    }
  });
}
