// Workflow list and editor: steps, roles, checklists, fields, placeholders and rules.
import { S, saveWorkflow, reloadWorkflows } from './state.js';
import { blankWorkflow, newItem, newStep, capItems, GENERATORS, uid, nowIso } from './model.js';
import { esc, toast, ask, pickFiles, fmtDay, download, ICON } from './ui.js';
import { extractFile } from './extract.js';

let wf = null;      // workflow being edited (a working copy)
let dirty = false;

export function workflowsListView() {
  const rows = S.workflows.filter(w => !w.archived).map(w => `<tr>
    <td><a href="#/workflow/${w.id}">${esc(w.name)}</a><div class="muted small">${esc(w.description || '')}</div></td>
    <td>${w.steps.length}</td><td>${w.steps.reduce((n, s) => n + s.checklist.length, 0)}</td>
    <td>${esc((w.variants || []).join(', '))}</td><td>${fmtDay(w.updatedAt)}</td>
    <td class="right"><button class="btn sm" data-act="wf-dup" data-id="${w.id}">Duplicate</button></td></tr>`).join('');
  const archived = S.workflows.filter(w => w.archived);
  return `<div class="page-head"><h2>Workflows</h2><div class="row"><button class="btn" data-act="wf-import">Import JSON</button><button class="btn primary" data-act="wf-new">New workflow</button></div></div>
    <p class="muted">A workflow is the test process for one type of template: its steps, who does each one, the checklist each person must complete, and the fields the auto-compare checks. Changing a workflow never changes runs that have already started.</p>
    <table class="tbl"><thead><tr><th>Workflow</th><th>Steps</th><th>Checklist items</th><th>Variants</th><th>Updated</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6">No workflows yet.</td></tr>'}</tbody></table>
    ${archived.length ? `<details class="mt"><summary>${archived.length} archived</summary><ul>${archived.map(w => `<li><a href="#/workflow/${w.id}">${esc(w.name)}</a></li>`).join('')}</ul></details>` : ''}`;
}

export function openWorkflow(id) {
  if (wf && wf.id === id && dirty) return;
  const src = S.workflows.find(w => w.id === id);
  wf = src ? structuredClone(src) : null;
  dirty = false;
}
export const workflowDirty = () => dirty;

const roleOptions = sel => [...new Set([...S.people.roles, sel].filter(Boolean))].map(r => `<option ${r === sel ? 'selected' : ''}>${esc(r)}</option>`).join('');
const peopleOptions = (role, sel) => `<option value="">Anyone with this role</option>` + S.people.people.filter(p => !role || p.roles.includes(role) || p.name === sel).map(p => `<option ${p.name === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const inp = (path, value, attrs = '') => `<input data-bind="${path}" value="${esc(value ?? '')}" ${attrs}>`;
const chk = (path, value, label) => `<label class="chk"><input type="checkbox" data-bind="${path}" ${value ? 'checked' : ''}> ${esc(label)}</label>`;

export function workflowEditorView() {
  if (!wf) return `<p>Workflow not found. <a href="#/workflows">Back to workflows</a></p>`;
  const fieldOpts = sel => wf.fields.map(f => `<option value="${esc(f.key)}" ${f.key === sel ? 'selected' : ''}>${esc(f.label)}</option>`).join('');
  const variantOpts = sel => ['all', ...(wf.variants || [])].map(v => `<option value="${esc(v)}" ${v === (sel || 'all') ? 'selected' : ''}>${v === 'all' ? 'All variants' : esc(v)}</option>`).join('');

  const steps = wf.steps.map((s, si) => `
    <div class="card step-edit">
      <div class="row between"><h4>Step ${si + 1}</h4>
        <div class="row"><button class="btn sm" data-act="step-up" data-i="${si}" ${si === 0 ? 'disabled' : ''} aria-label="Move up">${ICON.up}</button><button class="btn sm" data-act="step-down" data-i="${si}" ${si === wf.steps.length - 1 ? 'disabled' : ''} aria-label="Move down">${ICON.down}</button><button class="btn sm danger" data-act="step-del" data-i="${si}">Remove step</button></div></div>
      <div class="grid3">
        <label class="field">Step name ${inp(`steps.${si}.name`, s.name)}</label>
        <label class="field">Role <select data-bind="steps.${si}.role">${roleOptions(s.role)}</select></label>
        <label class="field">Assigned person <select data-bind="steps.${si}.assignee">${peopleOptions(s.role, s.assignee)}</select></label>
      </div>
      <label class="field">Instructions for this step <textarea data-bind="steps.${si}.instructions" rows="2">${esc(s.instructions)}</textarea></label>
      ${chk(`steps.${si}.autoCompare`, s.autoCompare, 'This step includes the auto-compare (upload each generated agreement)')}
      <table class="tbl compact mt"><thead><tr><th>#</th><th>Checklist item (each reviewer confirms it for every test case)</th><th>Applies to</th><th>Required</th><th>Evidence file</th><th></th></tr></thead><tbody>
      ${s.checklist.map((it, ii) => `<tr><td>${ii + 1}</td><td>${inp(`steps.${si}.checklist.${ii}.text`, it.text, 'class="wide"')}</td>
        <td><select data-bind="steps.${si}.checklist.${ii}.appliesTo">${variantOpts(it.appliesTo)}</select></td>
        <td class="c"><input type="checkbox" data-bind="steps.${si}.checklist.${ii}.required" ${it.required ? 'checked' : ''}></td>
        <td class="c"><input type="checkbox" data-bind="steps.${si}.checklist.${ii}.evidence" ${it.evidence ? 'checked' : ''}></td>
        <td class="nowrap"><button class="btn xs" data-act="item-up" data-s="${si}" data-i="${ii}" ${ii === 0 ? 'disabled' : ''} aria-label="Move up">${ICON.up}</button><button class="btn xs" data-act="item-del" data-s="${si}" data-i="${ii}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('')}
      </tbody></table>
      <div class="row"><button class="btn sm" data-act="item-add" data-s="${si}">+ Add item</button><button class="btn sm" data-act="item-cap" data-s="${si}">+ Insert CAP validation checklist</button>
        ${wf.steps.length > 1 ? `<button class="btn sm" data-act="item-copy" data-s="${si}">Copy items from another step…</button>` : ''}</div>
    </div>`).join('');

  const fields = wf.fields.map((f, i) => `<tr>
      <td>${inp(`fields.${i}.label`, f.label, 'class="wide"')}</td>
      <td>${inp(`fields.${i}.key`, f.key, 'class="mono" size="12"')}</td>
      <td>${inp(`fields.${i}.iaAttribute`, f.iaAttribute, 'class="mono"')}</td>
      <td><select data-bind="fields.${i}.generator">${GENERATORS.map(g => `<option ${g === f.generator ? 'selected' : ''}>${g}</option>`).join('')}</select></td>
      <td>${inp(`fields.${i}.options`, (f.options || []).join(' | '), 'data-type="pipelist" placeholder="value | value"')}</td>
      <td class="c"><input type="checkbox" data-bind="fields.${i}.mustAppear" ${f.mustAppear ? 'checked' : ''}></td>
      <td><button class="btn xs" data-act="field-del" data-i="${i}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('');

  const phs = wf.placeholders.map((p, i) => `<tr><td>${inp(`placeholders.${i}.token`, p.token, 'class="mono wide"')}</td>
      <td><select data-bind="placeholders.${i}.field">${fieldOpts(p.field)}</select></td><td><button class="btn xs" data-act="ph-del" data-i="${i}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('');
  const anchors = (wf.anchorRules || []).map((p, i) => `<tr><td>${inp(`anchorRules.${i}.anchor`, p.anchor, 'class="wide"')}</td>
      <td><select data-bind="anchorRules.${i}.field">${fieldOpts(p.field)}</select></td><td><button class="btn xs" data-act="anchor-del" data-i="${i}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('');

  return `<div class="page-head"><h2>${esc(wf.name)}</h2>
    <div class="row">${dirty ? '<span class="badge warn">Unsaved changes</span>' : ''}
      <button class="btn" data-act="wf-export">Export JSON</button>
      <button class="btn" data-act="wf-archive">${wf.archived ? 'Restore' : 'Archive'}</button>
      <button class="btn" data-act="wf-revert" ${dirty ? '' : 'disabled'}>Discard changes</button>
      <button class="btn primary" data-act="wf-save">Save workflow</button></div></div>
  <div class="tabs" role="tablist">${['Basics & rules', 'Steps & checklists', 'Fields', 'Placeholders & checks'].map((t, i) => `<button class="tab ${i === (wf._tab || 0) ? 'on' : ''}" data-act="wf-tab" data-i="${i}">${t}</button>`).join('')}</div>

  <section ${wf._tab ? 'hidden' : ''}>
    <div class="grid2">
      <label class="field">Workflow / template type name ${inp('name', wf.name)}</label>
      <label class="field">Variants (comma separated) ${inp('variants', (wf.variants || []).join(', '), 'data-type="list"')}</label>
    </div>
    <label class="field">Description <textarea data-bind="description" rows="2">${esc(wf.description)}</textarea></label>
    <div class="grid2">
      <label class="field">Word that must be in a non-standard agreement's name ${inp('nonStandardKeyword', wf.nonStandardKeyword)}</label>
      <label class="field">Expected footer (optional; use {{fieldKey}} for values, e.g. PY {{perfYear}}) ${inp('expectedFooter', wf.expectedFooter)}</label>
    </div>
    <h4>Controls enforced on every run</h4>
    <div class="grid2">
      <label class="field">Minimum test cases ${inp('rules.minTestCases', wf.rules.minTestCases, 'type="number" min="1" data-type="int"')}</label>
      <label class="field">Minimum distinct ACOs ${inp('rules.minAcos', wf.rules.minAcos, 'type="number" min="1" data-type="int"')}</label>
    </div>
    ${chk('rules.requireDistinctSigners', wf.rules.requireDistinctSigners, 'Each step must be signed by a different person')}
    ${chk('rules.requireAutoCompare', wf.rules.requireAutoCompare, 'Auto-compare steps cannot be signed until every test case has a passing auto-compare (or a recorded override)')}
  </section>

  <section ${wf._tab !== 1 ? 'hidden' : ''}>
    <p class="muted">Steps run in this order. A step unlocks only after the previous step is signed off. Roles come from <a href="#/people">People &amp; roles</a>.</p>
    ${steps}
    <button class="btn" data-act="step-add">+ Add step</button>
  </section>

  <section ${wf._tab !== 2 ? 'hidden' : ''}>
    <p class="muted">The values each test case carries. <b>Generator</b> decides how the test-case generator fills it: <code>aco</code>/<code>party</code> give distinct fictional names, <code>tin</code>, <code>address</code>, <code>person</code>, <code>title</code> give unique values, and <code>list</code>/<code>date</code>/<code>year</code>/<code>text</code> rotate through the options you type. "Must appear" fails the auto-compare if the value is missing from the agreement.</p>
    <table class="tbl compact"><thead><tr><th>Label</th><th>Key</th><th>IntelAgree attribute</th><th>Generator</th><th>Options</th><th>Must appear</th><th></th></tr></thead><tbody>${fields}</tbody></table>
    <button class="btn sm" data-act="field-add">+ Add field</button>
  </section>

  <section ${wf._tab !== 3 ? 'hidden' : ''}>
    <h4>Business template placeholders</h4>
    <p class="muted">How each variable is written in the <b>approved business template</b> file (Word or PDF), and which field should fill it. The auto-compare fills these in with the test values and checks the generated agreement word by word, so it can say "the ACO name spot shows the Participant name".</p>
    <table class="tbl compact"><thead><tr><th>Text in business template</th><th>Should be filled with</th><th></th></tr></thead><tbody>${phs}</tbody></table>
    <div class="row"><button class="btn sm" data-act="ph-add">+ Add placeholder</button><button class="btn sm" data-act="ph-scan">Scan a business template for placeholders…</button></div>
    <h4 class="mt">Label checks (work even without a business template)</h4>
    <p class="muted">Text that must be immediately followed by a field's value. Example: <code>ACO:</code> → ACO legal business name in the signature block.</p>
    <table class="tbl compact"><thead><tr><th>Label text in agreement</th><th>Must be followed by</th><th></th></tr></thead><tbody>${anchors || '<tr><td colspan="3" class="muted">None</td></tr>'}</tbody></table>
    <button class="btn sm" data-act="anchor-add">+ Add label check</button>
    <h4 class="mt">Unfilled-attribute patterns</h4>
    <p class="muted">Regular expressions for text that must never appear in a finished agreement (unpopulated attributes, broken fields). One per line.</p>
    <textarea data-bind="leftoverPatterns" data-type="lines" rows="5" class="mono">${esc((wf.leftoverPatterns || []).join('\n'))}</textarea>
  </section>`;
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts.at(-1)] = value;
}

export function onWorkflowInput(el) {
  if (!wf) return;
  const t = el.dataset.type;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (t === 'list') v = v.split(',').map(s => s.trim()).filter(Boolean);
  if (t === 'pipelist') v = v.split('|').map(s => s.trim()).filter(Boolean);
  if (t === 'lines') v = v.split('\n').map(s => s.trim()).filter(Boolean);
  if (t === 'int') v = parseInt(v, 10) || 0;
  setPath(wf, el.dataset.bind, v);
  if (!dirty) { dirty = true; const h = document.querySelector('.page-head .row'); if (h && !h.querySelector('.badge.warn')) h.insertAdjacentHTML('afterbegin', '<span class="badge warn">Unsaved changes</span>'); }
  return /\.role$|^variants$|^fields\.\d+\.(label|key)$/.test(el.dataset.bind) && el.tagName === 'SELECT' || (el.dataset.bind.endsWith('.role'));
}

function validate() {
  const errs = [];
  if (!wf.name.trim()) errs.push('Workflow needs a name.');
  if (!wf.steps.length) errs.push('Add at least one step.');
  const keys = wf.fields.map(f => f.key);
  if (new Set(keys).size !== keys.length) errs.push('Field keys must be unique.');
  if (keys.some(k => !/^[A-Za-z_][\w]*$/.test(k))) errs.push('Field keys may contain only letters, numbers and _.');
  wf.steps.forEach((s, i) => { if (!s.checklist.length) errs.push(`Step ${i + 1} (${s.name}) has no checklist items.`); });
  for (const p of wf.leftoverPatterns || []) { try { new RegExp(p); } catch { errs.push(`Invalid pattern: ${p}`); } }
  return errs;
}

// Returns true when the view must re-render.
export async function workflowAction(act, el, rerender, navigate) {
  const i = +el.dataset.i, si = +el.dataset.s;
  const mark = () => { dirty = true; rerender(); };
  switch (act) {
    case 'wf-new': { const w = blankWorkflow(); await saveWorkflow(w); navigate(`#/workflow/${w.id}`); return; }
    case 'wf-dup': {
      const src = S.workflows.find(w => w.id === el.dataset.id);
      const w = structuredClone(src); w.id = uid('wf'); w.name = `${src.name} (copy)`; delete w._rev; w.createdAt = nowIso();
      await saveWorkflow(w); toast('Workflow duplicated'); navigate(`#/workflow/${w.id}`); return;
    }
    case 'wf-import': {
      const [f] = await pickFiles({ accept: '.json' }); if (!f) return;
      try {
        const w = JSON.parse(await f.text());
        if (!w.steps || !w.fields) throw new Error('Not a workflow file.');
        w.id = uid('wf'); delete w._rev; await saveWorkflow(w); toast('Workflow imported'); navigate(`#/workflow/${w.id}`);
      } catch (e) { toast(e.message, 'bad'); }
      return;
    }
    case 'wf-export': { const c = structuredClone(wf); delete c._tab; download(`${wf.name}.workflow.json`, JSON.stringify(c, null, 2), 'application/json'); return; }
    case 'wf-tab': wf._tab = i; rerender(); return;
    case 'wf-revert': dirty = false; openWorkflow(wf.id); rerender(); return;
    case 'wf-archive': wf.archived = !wf.archived; dirty = true; await workflowAction('wf-save', el, rerender, navigate); return;
    case 'wf-save': {
      const errs = validate();
      if (errs.length) { toast(errs.join(' '), 'bad'); return; }
      const tab = wf._tab; delete wf._tab;
      try { const saved = await saveWorkflow(structuredClone(wf)); wf = structuredClone(saved); wf._tab = tab; dirty = false; toast('Workflow saved'); rerender(); }
      catch (e) {
        wf._tab = tab;
        if (e.code === 'CONFLICT') { toast(e.message, 'bad'); await reloadWorkflows(); }
        else toast(`Save failed: ${e.message}`, 'bad');
      }
      return;
    }
    case 'step-add': wf.steps.push(newStep(wf.steps.length + 1)); return mark();
    case 'step-del': {
      const ok = await ask({ title: `Remove step "${wf.steps[i].name}"?`, body: 'Its checklist items are removed too.', okText: 'Remove', danger: true });
      if (ok) { wf.steps.splice(i, 1); mark(); } return;
    }
    case 'step-up': [wf.steps[i - 1], wf.steps[i]] = [wf.steps[i], wf.steps[i - 1]]; return mark();
    case 'step-down': [wf.steps[i + 1], wf.steps[i]] = [wf.steps[i], wf.steps[i + 1]]; return mark();
    case 'item-add': wf.steps[si].checklist.push(newItem('')); return mark();
    case 'item-cap': wf.steps[si].checklist.push(...capItems()); return mark();
    case 'item-del': wf.steps[si].checklist.splice(i, 1); return mark();
    case 'item-up': { const c = wf.steps[si].checklist; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return mark(); }
    case 'item-copy': {
      const others = wf.steps.filter((_, k) => k !== si).map(s => s.name);
      const r = await ask({ title: 'Copy checklist items', fields: [{ name: 'from', label: 'From step', type: 'select', options: others, value: others[0] }], okText: 'Copy' });
      if (!r) return;
      const src = wf.steps.find(s => s.name === r.from);
      wf.steps[si].checklist.push(...src.checklist.map(it => ({ ...structuredClone(it), id: uid('i') })));
      return mark();
    }
    case 'field-add': wf.fields.push({ key: `field${wf.fields.length + 1}`, label: 'New field', iaAttribute: '', generator: 'text', options: [], mustAppear: true }); return mark();
    case 'field-del': {
      const f = wf.fields[i];
      if (wf.placeholders.some(p => p.field === f.key)) { toast('Remove the placeholders that use this field first.', 'bad'); return; }
      wf.fields.splice(i, 1); return mark();
    }
    case 'ph-add': wf.placeholders.push({ token: '', field: wf.fields[0]?.key }); return mark();
    case 'ph-del': wf.placeholders.splice(i, 1); return mark();
    case 'anchor-add': (wf.anchorRules ||= []).push({ anchor: '', field: wf.fields[0]?.key }); return mark();
    case 'anchor-del': wf.anchorRules.splice(i, 1); return mark();
    case 'ph-scan': {
      const [f] = await pickFiles({ accept: '.docx,.pdf' }); if (!f) return;
      try {
        const doc = await extractFile(f);
        const text = [doc.body, ...doc.headers, ...doc.footers].join('\n');
        const found = new Set();
        for (const p of wf.leftoverPatterns || []) { try { (text.match(new RegExp(p, 'g')) || []).forEach(m => found.add(m.trim())); } catch { /* skip */ } }
        const known = new Set(wf.placeholders.map(p => p.token.toLowerCase()));
        const fresh = [...found].filter(t => ![...known].some(k => k.startsWith(t.toLowerCase()) || t.toLowerCase().startsWith(k)));
        const mapped = wf.placeholders.filter(p => p.token && text.toLowerCase().includes(p.token.toLowerCase())).length;
        if (fresh.length) { fresh.forEach(t => wf.placeholders.push({ token: t, field: guessField(t) })); dirty = true; }
        toast(`${mapped} of ${wf.placeholders.length - fresh.length} mapped placeholders found in the file. ${fresh.length ? `Added ${fresh.length} new: ${fresh.join(', ')}. Check the field each one maps to.` : 'No unmapped placeholders found.'}`, fresh.length ? 'warn' : 'ok');
        rerender();
      } catch (e) { toast(e.message, 'bad'); }
    }
  }
}

function guessField(token) {
  const t = token.toLowerCase();
  const by = (re) => wf.fields.find(f => re.test(f.label.toLowerCase()) || re.test((f.iaAttribute || '').toLowerCase()));
  if (/legal entity|aco/.test(t)) return (by(/aco legal|legal entity/) || wf.fields[0]).key;
  if (/party|participant|provider/.test(t)) return (by(/party|participant/) || wf.fields[0]).key;
  if (/tin/.test(t)) return (by(/\btin\b/) || wf.fields[0]).key;
  return wf.fields.find(f => t.includes(f.key.toLowerCase()))?.key || wf.fields[0].key;
}
