// Small UI helpers.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Line icons (lucide paths), 16px, 1.5 stroke, colored by the surrounding text.
const svg = (path) => `<svg class="i" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
export const ICON = { x: svg('<path d="M18 6 6 18M6 6l12 12"/>'), check: svg('<path d="M20 6 9 17l-5-5"/>'), up: svg('<path d="m18 15-6-6-6 6"/>'), down: svg('<path d="m6 9 6 6 6-6"/>') };
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
export function fmtDay(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : ''; }

export function badge(text, kind = '') { return `<span class="badge ${kind}">${esc(text)}</span>`; }
export function statusBadge(status) {
  const k = { 'Approved': 'ok', 'In progress': 'info', 'Failed': 'bad', 'On hold': 'warn', 'Cancelled': 'muted' }[status] || '';
  return badge(status, k);
}
export function sevBadge(sev) {
  return badge({ critical: 'Critical', major: 'Major', minor: 'Minor', info: 'Info' }[sev] || sev, { critical: 'bad', major: 'warn', minor: 'muted', info: 'muted' }[sev]);
}

let toastTimer;
export function toast(msg, kind = 'ok') {
  let t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, kind === 'bad' ? 7000 : 3500);
}

export function modal(html, { wide = false, onClose } = {}) {
  closeModal();
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><button class="modal-x" data-act="close-modal" aria-label="Close">${ICON.x}</button>${html}</div>`;
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) closeModal(); });
  wrap._onClose = onClose;
  document.body.appendChild(wrap);
  return wrap.querySelector('.modal');
}
export function closeModal() {
  const m = $('.modal-wrap');
  if (m) { m._onClose?.(); m.remove(); }
}

// In-page replacement for window.prompt/confirm (browser dialogs block the page).
export function ask({ title, body = '', fields = [], okText = 'OK', danger = false }) {
  return new Promise(resolve => {
    const m = modal(`<h3>${esc(title)}</h3>${body ? `<p>${body}</p>` : ''}
      <form class="ask-form">${fields.map(f => `<label class="field">${esc(f.label)}
        ${f.type === 'textarea' ? `<textarea name="${f.name}" rows="3" ${f.required ? 'required' : ''}>${esc(f.value || '')}</textarea>`
        : f.type === 'select' ? `<select name="${f.name}">${f.options.map(o => `<option ${o === f.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
          : `<input name="${f.name}" value="${esc(f.value || '')}" ${f.required ? 'required' : ''}>`}</label>`).join('')}
      <div class="row end"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}">${esc(okText)}</button></div></form>`,
    { onClose: () => resolve(null) });
    const form = m.querySelector('form');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const out = Object.fromEntries(new FormData(form).entries());
      m.closest('.modal-wrap')._onClose = null;
      closeModal();
      resolve(out);
    });
    (form.querySelector('input,textarea,select') || form.querySelector('button.primary,button.danger'))?.focus();
  });
}

export function download(name, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function pickFiles({ accept = '', multiple = false } = {}) {
  return new Promise(resolve => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.addEventListener('change', () => resolve([...i.files]));
    i.click();
  });
}

export const safeName = s => String(s).replace(/[^\p{L}\p{N} ._-]+/gu, '_').slice(0, 120);

export const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* unavailable */ } },
};

export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
