// Renders an auto-compare result.
import { esc, sevBadge, badge } from './ui.js';

export function summaryChips(sum) {
  return `<span class="chips">${sum.critical ? badge(`${sum.critical} critical`, 'bad') : ''}${sum.major ? badge(`${sum.major} major`, 'warn') : ''}${sum.minor ? badge(`${sum.minor} minor`, 'muted') : ''}${!sum.critical && !sum.major ? badge('No critical/major findings', 'ok') : ''}</span>`;
}

function diffView(segments) {
  if (!segments) return '<p class="muted">Load the validated template to see a word-by-word comparison.</p>';
  const changed = segments.some(s => s.t !== 'eq');
  if (!changed) return '<p class="ok-text">The agreement text matches the validated template word for word (with the test values filled in).</p>';
  const html = segments.map(s => {
    if (s.t === 'del') return `<del title="In the validated template, missing from the agreement">${esc(s.text)}</del>`;
    if (s.t === 'ins') return `<ins title="In the agreement, not in the validated template">${esc(s.text)}</ins>`;
    const t = s.text;
    if (t.length > 360) return `<span class="eq">${esc(t.slice(0, 160))} <span class="gap">… ${Math.round((t.length - 320) / 6)} matching words …</span> ${esc(t.slice(-160))}</span>`;
    return `<span class="eq">${esc(t)}</span>`;
  }).join(' ');
  return `<p class="muted small">Legend: <del>validated template text missing from the agreement</del> <ins>agreement text not in the template</ins>. Matching text is shortened.</p><div class="diff">${html}</div>`;
}

export function renderCompareReport(res, { title = 'Auto-compare report', meta = '' } = {}) {
  const f = res.findings;
  const occ = res.occurrences.map(o => `<tr class="${o.value && o.count === 0 ? 'row-bad' : (o.expected != null && o.count !== o.expected && o.expected > 0 ? 'row-warn' : '')}">
      <td>${esc(o.label)}</td><td><code>${esc(o.value || '—')}</code></td><td class="num">${o.count}</td><td class="num">${o.expected ?? '—'}</td>
      <td>${o.contexts.length ? `<details><summary>Read ${o.contexts.length} in context</summary>${o.contexts.map(c => `<div class="ctx">${highlight(c, o.value)}</div>`).join('')}</details>` : ''}</td></tr>`).join('');
  return `<div class="report">
    <h3>${esc(title)}</h3>
    ${meta ? `<p class="muted">${meta}</p>` : ''}
    <div class="row">${res.status === 'pass' ? badge('PASS', 'ok big') : badge('FAIL', 'bad big')} ${summaryChips(res.summary)} ${res.usedTemplate ? '' : badge('No validated template loaded: wrong-attribute detection limited', 'warn')}</div>
    <h4>Findings</h4>
    ${f.length ? `<table class="tbl findings"><thead><tr><th>Severity</th><th>Check</th><th>Finding</th><th>Where</th></tr></thead><tbody>
      ${f.map(x => `<tr><td>${sevBadge(x.severity)}</td><td>${esc(x.category)}</td><td>${esc(x.message)}</td><td class="ctxcell">${esc(x.context)}</td></tr>`).join('')}</tbody></table>` : '<p>No findings.</p>'}
    <h4>Every place each value prints</h4>
    <p class="muted small">Read each name in context. A name sitting under the wrong label is the error that slipped through last season. "Template" is how many times the validated template expects the value.</p>
    <table class="tbl"><thead><tr><th>Field</th><th>Test value</th><th class="num">Found</th><th class="num">Template</th><th></th></tr></thead><tbody>${occ}</tbody></table>
    <h4>Agreement vs validated template</h4>
    ${diffView(res.segments)}
  </div>`;
}

function highlight(ctx, value) {
  if (!value) return esc(ctx);
  const e = esc(ctx);
  const v = esc(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return e.replace(new RegExp(v, 'gi'), m => `<mark>${m}</mark>`);
}
