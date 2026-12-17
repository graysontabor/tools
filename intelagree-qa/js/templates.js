// Part 1: prepare a template. Rough draft -> plan of attributes -> attributed version checked -> validated.
import { S, list, load, save, saveFile, remove } from './state.js';
import { newTemplate, planAttributes, nowIso } from './model.js';
import { findSpots, highlightedText, checkAttributed, manualSpot } from './prep.js';
import { extractFile } from './extract.js';
import { esc, ask, modal, toast, pickFiles, fmtDay, fmtDate, badge, ICON } from './ui.js';

let tpl = null;
let view = 0; // which of the three stages is shown
let saveTimer = null;

export const statusOf = t => t.validated ? badge('Validated', 'ok') : t.check ? (t.check.ok ? badge('Ready to validate', 'info') : badge('Needs fixes', 'warn')) : badge('Planning', 'muted');
const stageOf = t => (t.validated || t.check ? 2 : t.planDone ? 1 : 0);
const locked = () => !!tpl?.validated;

export async function validatedTemplates() { return (await list('templates')).filter(t => t.validated); }
export const templateLabel = t => `${t.name}, version ${t.version}`;

// ------------------------------------------------------------------ list
export async function templatesView() {
  const all = await list('templates');
  const groups = new Map();
  for (const t of all) { if (!groups.has(t.name)) groups.set(t.name, []); groups.get(t.name).push(t); }
  return `<div class="page-head"><div><h2>Templates</h2><p class="muted lead">Turn a rough draft into a checked, validated template that testing scripts can use.</p></div>
      <button class="btn primary big" data-act="tp-new">Start a new template</button></div>
    ${groups.size ? [...groups].map(([name, vs]) => `<div class="card">
      <div class="row between"><h3 class="flush">${esc(name)}</h3><button class="btn sm" data-act="tp-next" data-name="${esc(name)}">Start next version</button></div>
      <table class="tbl compact plain"><tbody>${vs.sort((a, b) => b.version - a.version).map(t => `<tr>
        <td><a href="#/template/${t.id}">Version ${t.version}</a></td><td>${statusOf(t)}</td>
        <td class="muted small">${t.validated ? `Validated ${fmtDay(t.validated.at)} by ${esc(t.validated.name)}` : `Started ${fmtDay(t.createdAt)} by ${esc(t.createdBy || '')}`}</td></tr>`).join('')}</tbody></table></div>`).join('')
    : '<div class="empty">No templates yet. Start one by uploading a rough draft.</div>'}`;
}

async function createTemplate(name) {
  const same = (await list('templates')).filter(t => t.name === name);
  const t = newTemplate({ name, version: same.reduce((n, x) => Math.max(n, x.version), 0) + 1, by: S.me });
  const prev = same.sort((a, b) => b.version - a.version)[0];
  if (prev) t.keywords = prev.keywords;
  await save('templates', t);
  location.hash = `#/template/${t.id}`;
}

// ------------------------------------------------------------------ one template
export async function openTemplate(id) {
  if (tpl?.id !== id) { tpl = await load('templates', id); view = tpl ? stageOf(tpl) : 0; }
}

export async function templateView() {
  if (!tpl) return '<p>Template not found. <a href="#/templates">Back to templates</a></p>';
  const stage = stageOf(tpl);
  const steps = ['Upload the rough draft and choose attributes', 'Upload the attributed version', 'Mark it validated'];
  const done = [tpl.planDone, !!tpl.check?.ok || !!tpl.validated, !!tpl.validated];
  return `<p class="crumbs"><a href="#/templates">Templates</a></p>
    <div class="page-head"><h2>${esc(tpl.name)} <span class="muted">version ${tpl.version}</span></h2>
      <div class="row">${statusOf(tpl)}<button class="btn sm danger" data-act="tp-delete">Delete template</button></div></div>
    <div class="stepper">${steps.map((s, i) => `<button class="stp ${done[i] ? 'signed' : ''} ${i === stage && !done[i] ? 'current' : ''} ${i === view ? 'sel' : ''}" data-act="tp-view" data-i="${i}" ${i > stage ? 'disabled' : ''}>
      <span class="stp-n">${done[i] ? ICON.check : i + 1}</span><span class="stp-t">${s}</span></button>`).join('')}</div>
    ${[planView, attributedView, validateView][view]()}`;
}

function planView() {
  if (!tpl.draft) {
    return `<div class="card hero-card"><h3>Upload the rough draft</h3>
      <p>Use the Word file (.docx) the contract started from. A PDF works too, but highlighted text can only be found in Word files.</p>
      <p class="muted">The tool will point out blanks, bracketed text, highlighted text, dates, years and key words that probably need to become attributes.</p>
      <button class="btn primary big" data-act="tp-draft">Choose the rough draft…</button></div>
      ${keywordsBox()}`;
  }
  const undecided = tpl.plan.filter(c => !c.decision).length;
  const attrs = planAttributes(tpl);
  return `<div class="card"><div class="row between"><div>Rough draft: <b>${esc(tpl.draft.name)}</b> <span class="muted small">uploaded ${fmtDate(tpl.draft.at)} by ${esc(tpl.draft.by)}</span></div>
      ${locked() ? '' : '<button class="btn sm" data-act="tp-draft">Upload a different draft</button>'}</div></div>
    <h3>For each spot, choose: make it an attribute, or leave it as text</h3>
    <p class="muted">Type the attribute name exactly as it is in IntelAgree, such as <code>$Legal Entity Name</code>. ${tpl.plan.length} spots found${undecided ? `, <b>${undecided} still to decide</b>` : ', all decided'}.</p>
    <datalist id="attr-list">${allAttrs.map(a => `<option value="${esc(a)}">`).join('')}</datalist>
    <table class="tbl spots"><thead><tr><th>Found</th><th>Where it is in the draft</th><th>Your choice</th></tr></thead><tbody>
    ${tpl.plan.map(c => `<tr class="${c.decision ? '' : 'undecided'}">
      <td><span class="kind">${esc(c.kind)}</span></td>
      <td class="ctxcell">${esc(c.context.before)}<mark>${esc(c.context.match)}</mark>${esc(c.context.after)}
        ${c.at.length > 1 ? `<div class="small muted">Same text in ${c.at.length} places. ${locked() ? '' : `<a href="#" data-act="tp-split" data-id="${c.id}">Decide each place separately</a>`}</div>` : ''}</td>
      <td class="choice"><div class="seg">
        <button class="segb ${c.decision === 'attr' ? 'on' : ''}" data-act="tp-decide" data-id="${c.id}" data-d="attr" ${locked() ? 'disabled' : ''}>Make attribute</button>
        <button class="segb ${c.decision === 'text' ? 'on' : ''}" data-act="tp-decide" data-id="${c.id}" data-d="text" ${locked() ? 'disabled' : ''}>Leave as text</button></div>
        ${c.decision === 'attr' ? `<input class="attr-in" list="attr-list" placeholder="$Attribute name" data-tp-attr="${c.id}" value="${esc(c.attribute)}" ${locked() ? 'disabled' : ''} aria-label="Attribute name">` : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Nothing found. Add spots yourself below.</td></tr>'}
    </tbody></table>
    ${locked() ? '' : `<div class="row"><button class="btn" data-act="tp-add-spot">+ Add a spot the tool missed</button>
      ${undecided ? '<button class="btn" data-act="tp-rest-text">Leave the rest as text</button>' : ''}</div>`}
    ${keywordsBox()}
    ${locked() ? '' : `<div class="next-bar"><div>${attrs.length} attribute${attrs.length === 1 ? '' : 's'} planned${attrs.length ? `: ${attrs.map(a => `<code>${esc(a)}</code>`).join(' ')}` : ''}</div>
      <button class="btn primary big" data-act="tp-plan-done" ${undecided || tpl.plan.some(c => c.decision === 'attr' && !c.attribute.trim()) ? 'disabled' : ''}>Plan is done: next step</button></div>`}`;
}

function keywordsBox() {
  return `<details class="card"><summary>Key words the tool looks for</summary>
    <p class="small muted">One per line. Change them, then upload the draft again or click Look again.</p>
    <textarea rows="6" data-tp-keywords ${locked() ? 'disabled' : ''}>${esc(tpl.keywords.join('\n'))}</textarea>
    ${tpl.draft && !locked() ? '<button class="btn sm" data-act="tp-rescan">Look again</button>' : ''}</details>`;
}

function attributedView() {
  const c = tpl.check;
  const upload = locked() ? '' : `<button class="btn ${c ? '' : 'primary big'}" data-act="tp-attributed">${c ? 'Upload a corrected version…' : 'Choose the attributed version…'}</button>`;
  if (!c) return `<div class="card hero-card"><h3>Upload the attributed version</h3>
    <p>After the attributes are added in Word, upload that file. The tool checks that every spot in your plan now holds its attribute, that no blanks are left, and that no other wording changed.</p>${upload}</div>`;
  const badAttrs = c.attributes.filter(a => a.found !== a.expected);
  const problems = badAttrs.length + c.leftovers.length + c.unplanned.length + c.changes.length;
  return `<div class="card"><div class="row between"><div>Checked <b>${esc(c.file.name)}</b> <span class="muted small">${fmtDate(c.at)} by ${esc(c.by)}${c.tries > 1 ? `, upload ${c.tries}` : ''}</span></div>${upload}</div></div>
    <div class="result ${c.ok ? 'ok' : 'bad'}">${c.ok ? `${ICON.check} Everything matches the plan.` : `${problems} thing${problems === 1 ? '' : 's'} to look at`}</div>
    <h3>Attributes</h3>
    <table class="tbl compact"><thead><tr><th>Attribute</th><th class="num">Planned spots</th><th class="num">Found in the file</th><th></th></tr></thead><tbody>
      ${c.attributes.map(a => `<tr class="${a.found === a.expected ? '' : 'row-bad'}"><td><code>${esc(a.attribute)}</code></td><td class="num">${a.expected}</td><td class="num">${a.found}</td>
        <td>${a.found === a.expected ? '<span class="ok-text">Matches</span>' : a.found < a.expected ? `<span class="bad-text">Missing in ${a.expected - a.found} place${a.expected - a.found === 1 ? '' : 's'}</span>` : `<span class="bad-text">${a.found - a.expected} more than planned</span>`}</td></tr>`).join('')}</tbody></table>
    ${c.leftovers.length ? `<h3>Blanks or brackets still in the file</h3><ul class="plain-list">${c.leftovers.map(l => `<li>${esc(l.context.before)}<mark>${esc(l.context.match)}</mark>${esc(l.context.after)}</li>`).join('')}</ul>` : ''}
    ${c.unplanned.length ? `<h3>Attributes that are not in your plan</h3><p>${c.unplanned.map(u => `<code>${esc(u)}</code>`).join(' ')}</p><p class="small muted">Either add them to the plan (step 1) or remove them from the file.</p>` : ''}
    <h3>Wording changes</h3>
    ${c.changes.length ? `<p class="small muted">Compared with the draft, with your planned attributes put in.</p><ul class="plain-list">${c.changes.map(x => `<li><span class="muted">…${esc(x.before)}</span> ${x.removed ? `<del>${esc(x.removed)}</del>` : ''} ${x.added ? `<ins>${esc(x.added)}</ins>` : ''}</li>`).join('')}</ul>${c.moreChanges ? `<p class="muted">and ${c.moreChanges} more.</p>` : ''}`
    : '<p class="ok-text">No wording changed outside the attributes.</p>'}
    ${locked() ? '' : `<div class="next-bar"><div>${c.ok ? 'Ready to validate.' : 'Fix the file and upload it again, or go on and explain why these are fine.'}</div><button class="btn ${c.ok ? 'primary' : ''} big" data-act="tp-view" data-i="2">Next step</button></div>`}`;
}

function validateView() {
  if (tpl.validated) {
    const v = tpl.validated;
    return `<div class="result ok">${ICON.check} Validated by ${esc(v.name)} on ${fmtDate(v.at)}</div>
      ${v.note ? `<div class="card"><h4>Why it was validated with differences</h4><p>${esc(v.note)}</p></div>` : ''}
      <div class="card"><p>Testing scripts can now use <b>${esc(templateLabel(tpl))}</b>. Its files are saved in the shared folder.</p>
      <div class="row"><a class="btn primary" href="#/scripts">Go to testing scripts</a><button class="btn" data-act="tp-next" data-name="${esc(tpl.name)}">Start the next version</button></div></div>`;
  }
  const ok = tpl.check?.ok;
  return `<div class="card sign-card"><h3>Mark ${esc(templateLabel(tpl))} as validated</h3>
    ${ok ? '<p>The attributed version matches the plan.</p>' : '<div class="alert warn">The check found differences. Explain below why it is fine to validate anyway.</div>'}
    <form data-form="tp-validate">
      ${ok ? '' : '<label class="field">Why are these differences fine? <textarea name="note" rows="3" required></textarea></label>'}
      <label class="field">Type your full name to sign <input name="name" required autocomplete="off" value=""></label>
      <button class="btn primary big">Mark as validated</button></form></div>`;
}

// ------------------------------------------------------------------ actions
let allAttrs = [];
export async function loadAttrSuggestions() { allAttrs = [...new Set((await list('templates')).flatMap(planAttributes))].sort(); }

const persist = async () => { clearTimeout(saveTimer); try { await save('templates', tpl); } catch (e) { toast(e.message, 'bad'); } };
const persistSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 600); };
const planChanged = () => { if (tpl.check) { tpl.check = null; toast('The plan changed, so upload the attributed version again.', 'warn'); } tpl.planDone = false; };

async function scanDraft(file) {
  const doc = await extractFile(file);
  const highlights = file.name.toLowerCase().endsWith('.docx') ? await highlightedText(await file.arrayBuffer()) : [];
  return { doc, highlights };
}

export const actions = {
  'tp-new': async () => {
    const r = await ask({ title: 'Start a new template', fields: [{ name: 'name', label: 'Template name, such as "LEAD Fee Reduction Agreement"', required: true }], okText: 'Start' });
    if (r) await createTemplate(r.name.trim());
  },
  'tp-next': async el => createTemplate(el.dataset.name),
  'tp-delete': async () => {
    const [scripts, tests] = await Promise.all([list('scripts'), list('tests')]);
    // Signed-off tests keep their own copy of the template's name and version, so only work still in use blocks a delete.
    const users = [...scripts.filter(s => s.templateId === tpl.id).map(s => `the script "${s.name}"`),
      ...tests.filter(t => t.template?.id === tpl.id && !t.signoff).map(t => `an unfinished test of "${t.script.name}"${t.assignee ? ` for ${t.assignee}` : ''}`)];
    if (users.length) {
      return modal(`<h3>This template is still in use</h3><p>${esc(templateLabel(tpl))} can't be deleted while it is used by:</p>
        <ul>${users.map(u => `<li>${esc(u)}</li>`).join('')}</ul><p>Choose another template in those scripts, and finish or sign off those tests, then try again.</p>
        <div class="row end"><button class="btn primary" data-act="close-modal">OK</button></div>`);
    }
    const ok = await ask({ title: `Delete ${templateLabel(tpl)}?`, body: `This removes the template from the tool for everyone. Signed-off tests keep their record of it, and the uploaded Word files stay in the shared folder. This can't be undone in the tool.`, okText: 'Delete template', danger: true });
    if (!ok) return;
    clearTimeout(saveTimer);
    await remove('templates', tpl.id);
    toast(`Deleted ${templateLabel(tpl)}`);
    tpl = null; await loadAttrSuggestions();
    location.hash = '#/templates';
  },
  'tp-view': async (el, ctx) => { view = +el.dataset.i; ctx.rerender(); },
  'tp-draft': async (el, ctx) => {
    const [f] = await pickFiles({ accept: '.docx,.pdf' }); if (!f) return;
    toast('Reading the draft…');
    const { doc, highlights } = await scanDraft(f);
    tpl.draft = { ...(await saveFile('templates', tpl.id, `draft-${f.name}`, f)), name: f.name, text: doc.body, highlights };
    tpl.plan = findSpots(doc.body, { keywords: tpl.keywords, highlights });
    planChanged();
    await persist(); ctx.rerender();
  },
  'tp-rescan': async (el, ctx) => {
    const old = new Map(tpl.plan.map(c => [`${c.kind}|${c.text}|${c.at.join()}`, c]));
    tpl.plan = findSpots(tpl.draft.text, { keywords: tpl.keywords, highlights: tpl.draft.highlights || [] }).map(c => {
      const o = old.get(`${c.kind}|${c.text}|${c.at.join()}`); return o ? { ...c, decision: o.decision, attribute: o.attribute } : c;
    });
    planChanged(); await persist(); ctx.rerender();
  },
  'tp-decide': async (el, ctx) => {
    const c = tpl.plan.find(x => x.id === el.dataset.id);
    c.decision = el.dataset.d; planChanged(); persistSoon(); ctx.rerender();
    if (c.decision === 'attr') document.querySelector(`[data-tp-attr="${c.id}"]`)?.focus();
  },
  'tp-split': async (el, ctx) => {
    const i = tpl.plan.findIndex(x => x.id === el.dataset.id); const c = tpl.plan[i];
    const text = tpl.draft.text;
    const parts = c.at.map((at, k) => ({ ...c, id: `${c.id}_${k}`, at: [at], lens: [c.lens[k]], context: { before: (at > 60 ? '…' : '') + text.slice(Math.max(0, at - 60), at).replace(/\s+/g, ' '), match: text.slice(at, at + c.lens[k]), after: text.slice(at + c.lens[k], at + c.lens[k] + 60).replace(/\s+/g, ' ') + '…' } }));
    tpl.plan.splice(i, 1, ...parts); planChanged(); await persist(); ctx.rerender();
  },
  'tp-add-spot': async (el, ctx) => {
    const r = await ask({ title: 'Add a spot the tool missed', fields: [{ name: 'find', label: 'Copy the exact text from the draft', required: true }, { name: 'attr', label: 'Attribute it should become, such as $Legal Entity Name', required: true }], okText: 'Add' });
    if (!r) return;
    const s = manualSpot(tpl.draft.text, r.find);
    if (!s) return toast(`"${r.find}" is not in the draft. Copy it exactly as written.`, 'warn');
    s.attribute = r.attr.trim(); tpl.plan.push(s); planChanged(); await persist(); ctx.rerender();
  },
  'tp-rest-text': async (el, ctx) => { tpl.plan.forEach(c => { if (!c.decision) c.decision = 'text'; }); planChanged(); await persist(); ctx.rerender(); },
  'tp-plan-done': async (el, ctx) => { tpl.planDone = true; view = 1; await persist(); await loadAttrSuggestions(); ctx.rerender(); },
  'tp-attributed': async (el, ctx) => {
    const [f] = await pickFiles({ accept: '.docx,.pdf' }); if (!f) return;
    toast('Checking…');
    const doc = await extractFile(f);
    const result = checkAttributed(tpl.draft.text, doc.body, tpl.plan);
    const file = await saveFile('templates', tpl.id, `attributed-${f.name}`, f);
    tpl.attributed = { ...file, name: f.name };
    tpl.check = { ...result, file: tpl.attributed, at: nowIso(), by: S.me, tries: (tpl.check?.tries || 0) + 1 };
    await persist(); ctx.rerender();
  },
};

export async function onSubmit(form, ctx) {
  if (form.dataset.form !== 'tp-validate') return false;
  const d = Object.fromEntries(new FormData(form).entries());
  tpl.validated = { name: d.name.trim(), note: d.note || '', at: nowIso(), signedInAs: S.me };
  tpl.status = 'Validated';
  await persist(); toast('Template validated'); ctx.rerender();
  return true;
}

export function onInput(el) {
  if (el.dataset.tpAttr) { tpl.plan.find(c => c.id === el.dataset.tpAttr).attribute = el.value; if (tpl.check) planChanged(); persistSoon(); syncPlanBar(); return true; }
  if ('tpKeywords' in el.dataset) { tpl.keywords = el.value.split('\n').map(s => s.trim()).filter(Boolean); persistSoon(); return true; }
  return false;
}
// Enable "Plan is done" as soon as the last attribute name is typed, without redrawing the table.
function syncPlanBar() {
  const b = document.querySelector('[data-act="tp-plan-done"]');
  if (b) b.disabled = tpl.plan.some(c => !c.decision || (c.decision === 'attr' && !c.attribute.trim()));
}
