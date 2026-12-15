/* =========================================================
   utils.js: small shared helpers (no app logic here).
   ========================================================= */

/** Unique id for records. */
export function uid(prefix = '') {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

/** Escape text for safe insertion into HTML. Use for ANY user-entered value. */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Current time as "HH:MM" in a given time zone (e.g. the meeting's). */
export function nowIn(timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
  const get = t => parts.find(p => p.type === t).value;
  return `${get('hour')}:${get('minute')}`;
}

/** "2026-12-10" → "Thursday, December 10, 2026" */
export function fmtDate(iso, opts = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', opts);
}
export function fmtDateShort(iso) {
  return fmtDate(iso, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "14:05" → "2:05 PM" */
export function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ampm}`;
}

/* ---------- Time zones ---------- */

export const ZONES = {
  'America/New_York': 'Eastern',
  'America/Chicago': 'Central',
  'America/Denver': 'Mountain',
  'America/Los_Angeles': 'Pacific',
};

/** Converts a wall-clock date+time in a time zone to a real Date (UTC instant). */
export function zonedToDate(dateISO, hhmm, timeZone) {
  const [y, mo, d] = dateISO.split('-').map(Number);
  const [h, mi] = (hhmm || '00:00').split(':').map(Number);
  // Start by guessing the time is UTC, then correct by the zone's offset (twice, for DST edges).
  let ts = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const offset = tzOffsetMinutes(new Date(ts), timeZone);
    ts = Date.UTC(y, mo - 1, d, h, mi) - offset * 60000;
  }
  return new Date(ts);
}
function tzOffsetMinutes(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).reduce((o, p) => (o[p.type] = p.value, o), {});
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return Math.round((asUTC - date.getTime()) / 60000);
}

/** Formats an instant in a zone: "2:00 PM ET" style. */
export function timeIn(date, timeZone, label) {
  const t = date.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  return label ? `${t} ${label}` : t;
}
/** Date (weekday, month day) of the instant in a zone (can differ from ET date for late meetings). */
export function dateIn(date, timeZone) {
  return date.toLocaleDateString('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

/* ---------- DOM helpers ---------- */

// Line icons (lucide paths), 16px, 1.5 stroke, colored by the surrounding text.
const svg = (path) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
export const ICON = { x: svg('<path d="M18 6 6 18M6 6l12 12"/>'), check: svg('<path d="M20 6 9 17l-5-5"/>') };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Show a short message in the bottom-right corner. */
export function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3000);
}

/**
 * Opens a modal dialog.
 *   body: HTML string
 *   onSave(formEl) → return false to keep the modal open
 * Returns a function that closes it.
 */
export function modal({ title, body, saveLabel = 'Save', onSave, wide = false, hideSave = false, onOpen }) {
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="modal-backdrop">
      <form class="modal ${wide ? 'wide' : ''}" novalidate>
        <div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="btn ghost sm" data-close aria-label="Close">${ICON.x}</button></div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">
          <button type="button" class="btn" data-close>${hideSave ? 'Close' : 'Cancel'}</button>
          ${hideSave ? '' : `<button type="submit" class="btn primary">${esc(saveLabel)}</button>`}
        </div>
      </form>
    </div>`;
  const form = $('form', root);
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $$('[data-close]', root).forEach(b => b.onclick = close);
  form.onsubmit = async e => {
    e.preventDefault();
    if (onSave && (await onSave(form)) === false) return;
    close();
  };
  const first = $('input, select, textarea', form);
  if (first) first.focus();
  if (onOpen) onOpen(form, close);
  return close;
}

export function confirmDialog(message, confirmLabel = 'Delete') {
  return new Promise(resolve => {
    let answered = false;
    modal({
      title: 'Please confirm',
      body: `<p>${esc(message)}</p>`,
      saveLabel: confirmLabel,
      onSave: () => { answered = true; resolve(true); },
    });
    // Resolve false if closed without confirming
    const obs = new MutationObserver(() => {
      if (!$('#modal-root').children.length) { obs.disconnect(); if (!answered) resolve(false); }
    });
    obs.observe($('#modal-root'), { childList: true });
  });
}

/** Reads all named inputs of a form into an object (checkboxes → boolean). */
export function formData(form) {
  const out = {};
  $$('[name]', form).forEach(el => {
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'number') out[el.name] = el.value === '' ? null : Number(el.value);
    else if (el.multiple) out[el.name] = [...el.selectedOptions].map(o => o.value);
    else out[el.name] = el.value.trim();
  });
  return out;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); }
  catch { toast('Could not copy. Select the text and copy it manually.', 'error'); }
}

/** Copies rich HTML (for pasting a formatted email into Outlook) with plain-text fallback. */
export async function copyRich(html, text) {
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    })]);
    toast('Copied. Paste it into a new Outlook email.');
  } catch { copyText(text); }
}

export function maskTin(tin) {
  if (!tin) return '';
  const digits = tin.replace(/\D/g, '');
  return '•••••' + digits.slice(-4);
}

export function pct(n, d) { return d ? Math.round((n / d) * 100) : 0; }
