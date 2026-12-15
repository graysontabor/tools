// Part 2a: write a testing script by hand and send it to teammates.
import { S, list, load, save, peopleNames } from './state.js';
import { uid, nowIso, newScriptStep, newCheck, newTest, planAttributes, waitingOn } from './model.js';
import { makeTestValues } from './testcases.js';
import { validatedTemplates, templateLabel } from './templates.js';
import { esc, ask, toast, fmtDay, badge, ICON } from './ui.js';

let scr = null;
let dirty = false;
let templates = [];
export const scriptDirty = () => dirty;

export function testStatus(t) {
  if (t.signoff) return badge('Signed off', 'ok');
  if (t.status === 'Not started') return badge('Not started', 'muted');
  return badge(`In progress, step ${t.stepIdx + 1} of ${t.script.steps.length}`, 'info');
}

// ------------------------------------------------------------------ list
export async function scriptsView() {
  const [scripts, tests] = await Promise.all([list('scripts'), list('tests')]);
  templates = await validatedTemplates();
  return `<div class="page-head"><div><h2>Testing scripts</h2><p class="muted lead">Write the steps once, then send the script to teammates to do and sign off.</p></div>
      <button class="btn primary big" data-act="sc-new">Write a new script</button></div>
    <table class="tbl"><thead><tr><th>Script</th><th>Tests the template</th><th>Done by teammates</th><th></th></tr></thead><tbody>
    ${scripts.map(s => {
    const mine = tests.filter(t => t.scriptId === s.id);
    const tpl = templates.find(t => t.id === s.templateId);
    return `<tr><td><a href="#/script/${s.id}"><b>${esc(s.name)}</b></a><div class="small muted">${s.steps.length} steps</div></td>
        <td>${tpl ? esc(templateLabel(tpl)) : '<span class="warn-text">No validated template chosen</span>'}</td>
        <td>${mine.length ? `${mine.filter(t => t.signoff).length} of ${mine.length} signed off` : '<span class="muted">Not sent yet</span>'}</td>
        <td class="right"><button class="btn sm" data-act="sc-copy" data-id="${s.id}">Copy</button></td></tr>`;
  }).join('') || '<tr><td colspan="4" class="muted">No scripts yet.</td></tr>'}</tbody></table>`;
}

// ------------------------------------------------------------------ editor
export async function openScript(id) {
  if (scr?.id === id && dirty) return;
  scr = await load('scripts', id); dirty = false;
  templates = await validatedTemplates();
}

const tplOf = s => templates.find(t => t.id === s.templateId);

export async function scriptView() {
  if (!scr) return '<p>Script not found. <a href="#/scripts">Back to scripts</a></p>';
  const tpl = tplOf(scr);
  const attrs = tpl ? planAttributes(tpl) : [];
  const names = peopleNames();
  const tests = (await list('tests')).filter(t => t.scriptId === scr.id);
  const whoOpts = sel => `<option value="">Anyone</option>${[...new Set([...names, sel].filter(Boolean))].map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
  return `<p class="crumbs"><a href="#/scripts">Testing scripts</a></p>
  <div class="page-head"><h2>${esc(scr.name || 'Untitled script')}</h2>
    <div class="row"><button class="btn" data-act="sc-save" ${dirty ? '' : 'disabled'}>${dirty ? 'Save changes' : 'Saved'}</button>
    <button class="btn primary" data-act="sc-send">Send to teammates</button></div></div>

  <div class="card"><div class="grid2">
    <label class="field">Script name <input data-sc="name" value="${esc(scr.name)}"></label>
    <label class="field">Template it tests <select data-sc="templateId"><option value="">Choose a validated template…</option>
      ${templates.map(t => `<option value="${t.id}" ${t.id === scr.templateId ? 'selected' : ''}>${esc(templateLabel(t))}</option>`).join('')}</select>
      ${templates.length ? '' : '<span class="small warn-text">No template has been validated yet. <a href="#/templates">Prepare one first.</a></span>'}</label></div>
    <label class="field">What this script is for (teammates see this first) <textarea rows="2" data-sc="intro">${esc(scr.intro || '')}</textarea></label></div>

  ${tpl ? `<details class="card" ${Object.keys(scr.testValues || {}).length ? '' : 'open'}><summary>Test values (${attrs.length} attributes)</summary>
    <p class="small muted">The made-up values teammates type into IntelAgree. They are shown on every step, and the agreement check uses them.</p>
    <button class="btn sm" data-act="sc-fill">Fill with made-up values</button>
    <div class="grid2">${attrs.map(a => `<label class="field"><code>${esc(a)}</code><input data-sc-tv="${esc(a)}" value="${esc(scr.testValues?.[a] || '')}"></label>`).join('')}</div></details>` : ''}

  <h3>Steps</h3>
  ${scr.steps.map((st, i) => `<div class="card step-edit">
    <div class="row between"><div class="row"><span class="stp-n">${i + 1}</span><input class="step-title" data-sc="steps.${i}.title" value="${esc(st.title)}" placeholder="Step name, such as Submit a test request" aria-label="Step name"></div>
      <div class="row"><button class="btn xs" data-act="sc-step-move" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move up">${ICON.up}</button><button class="btn xs" data-act="sc-step-move" data-i="${i}" data-d="1" ${i < scr.steps.length - 1 ? '' : 'disabled'} aria-label="Move down">${ICON.down}</button><button class="btn xs" data-act="sc-step-del" data-i="${i}" aria-label="Remove step">${ICON.x}</button></div></div>
    <label class="field">What to do <textarea rows="2" data-sc="steps.${i}.instructions">${esc(st.instructions)}</textarea></label>
    <div class="grid2"><label class="field">Who does this step <select data-sc="steps.${i}.who">${whoOpts(st.who)}</select></label>
      <label class="chk"><input type="checkbox" data-sc="steps.${i}.askAgreement" ${st.askAgreement ? 'checked' : ''}> Ask for the generated agreement and check it automatically</label></div>
    <h4>Things to check off</h4>
    <table class="tbl compact plain checks-edit"><tbody>${st.checks.map((c, k) => `<tr>
      <td><select data-sc="steps.${i}.checks.${k}.kind" aria-label="Kind"><option value="action" ${c.kind === 'action' ? 'selected' : ''}>Action done</option><option value="element" ${c.kind === 'element' ? 'selected' : ''}>In the template</option></select></td>
      <td class="w100"><input data-sc="steps.${i}.checks.${k}.text" value="${esc(c.text)}" placeholder="${c.kind === 'element' ? 'Such as: $Legal Entity Name appears in the signature block' : 'Such as: Request submitted through the normal workflow'}"></td>
      <td>${attrs.length && c.kind === 'element' ? `<select data-act-change="sc-insert" data-i="${i}" data-k="${k}" aria-label="Insert attribute"><option value="">Insert attribute…</option>${attrs.map(a => `<option>${esc(a)}</option>`).join('')}</select>` : ''}</td>
      <td><button class="btn xs" data-act="sc-check-del" data-i="${i}" data-k="${k}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('')}</tbody></table>
    <button class="btn sm" data-act="sc-check-add" data-i="${i}">+ Add a check</button></div>`).join('')}
  <button class="btn" data-act="sc-step-add">+ Add a step</button>

  <h3 class="mt">Sent to teammates</h3>
  <table class="tbl"><thead><tr><th>Who</th><th>Template</th><th>Status</th><th>Sent</th></tr></thead><tbody>
  ${tests.map(t => `<tr><td><a href="#/test/${t.id}">${esc(t.assignee || 'Anyone')}</a>${waitingOn(t) && waitingOn(t) !== t.assignee ? `<div class="small muted">Waiting on ${esc(waitingOn(t))}</div>` : ''}</td><td>${t.template ? esc(`${t.template.name}, version ${t.template.version}`) : ''}</td><td>${testStatus(t)}</td><td>${fmtDay(t.createdAt)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Not sent yet.</td></tr>'}</tbody></table>`;
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => o[k], obj);
  target[last] = value;
}

function markDirty() {
  dirty = true;
  const b = document.querySelector('[data-act="sc-save"]');
  if (b) { b.disabled = false; b.textContent = 'Save changes'; }
}

export function onInput(el) {
  if (el.dataset.sc) { setPath(scr, el.dataset.sc, el.type === 'checkbox' ? el.checked : el.value); markDirty(); return true; }
  if (el.dataset.scTv) { scr.testValues = { ...scr.testValues, [el.dataset.scTv]: el.value }; markDirty(); return true; }
  return false;
}
// Changes that alter what the editor shows.
export const needsRedraw = el => el.dataset.sc === 'templateId' || /\.kind$/.test(el.dataset.sc || '');

async function persist() {
  scr.updatedAt = nowIso();
  scr = await save('scripts', scr); dirty = false;
}

export const actions = {
  'sc-new': async () => {
    const s = { id: uid('scr'), name: 'New testing script', templateId: '', intro: '', testValues: {}, steps: [newScriptStep('Step 1')], createdBy: S.me, createdAt: nowIso(), updatedAt: nowIso() };
    await save('scripts', s); location.hash = `#/script/${s.id}`;
  },
  'sc-copy': async el => {
    const s = structuredClone(await load('scripts', el.dataset.id));
    Object.assign(s, { id: uid('scr'), name: `${s.name} (copy)`, createdBy: S.me, createdAt: nowIso(), _rev: undefined });
    s.steps.forEach(st => { st.id = uid('s'); st.checks.forEach(c => { c.id = uid('c'); }); });
    await save('scripts', s); location.hash = `#/script/${s.id}`;
  },
  'sc-save': async (el, ctx) => { await persist(); toast('Saved'); ctx.rerender(); },
  'sc-fill': async (el, ctx) => { scr.testValues = makeTestValues(planAttributes(tplOf(scr)), Math.floor(Math.random() * 6)); markDirty(); ctx.rerender(); },
  'sc-step-add': async (el, ctx) => { scr.steps.push(newScriptStep(`Step ${scr.steps.length + 1}`)); markDirty(); ctx.rerender(); },
  'sc-step-del': async (el, ctx) => {
    if (scr.steps.length === 1) return toast('A script needs at least one step.', 'warn');
    if (!(await ask({ title: 'Remove this step?', body: esc(scr.steps[+el.dataset.i].title), okText: 'Remove', danger: true }))) return;
    scr.steps.splice(+el.dataset.i, 1); markDirty(); ctx.rerender();
  },
  'sc-step-move': async (el, ctx) => { const i = +el.dataset.i, j = i + +el.dataset.d; [scr.steps[i], scr.steps[j]] = [scr.steps[j], scr.steps[i]]; markDirty(); ctx.rerender(); },
  'sc-check-add': async (el, ctx) => { const st = scr.steps[+el.dataset.i]; st.checks.push(newCheck('', st.checks.at(-1)?.kind || 'action')); markDirty(); ctx.rerender(); document.querySelectorAll(`[data-sc^="steps.${el.dataset.i}.checks."][data-sc$=".text"]`).forEach((x, n, all) => { if (n === all.length - 1) x.focus(); }); },
  'sc-check-del': async (el, ctx) => { scr.steps[+el.dataset.i].checks.splice(+el.dataset.k, 1); markDirty(); ctx.rerender(); },
  'sc-send': async (el, ctx) => {
    const tpl = tplOf(scr);
    if (!tpl) return toast('Choose the validated template this script tests first.', 'warn');
    const empty = scr.steps.find(st => !st.title.trim() || !st.checks.some(c => c.text.trim()));
    if (empty) return toast('Every step needs a name and at least one thing to check off.', 'warn');
    scr.steps.forEach(st => { st.checks = st.checks.filter(c => c.text.trim()); });
    if (dirty) await persist();
    const names = peopleNames();
    const r = await ask({ title: 'Send to teammates', body: `They will see <b>${esc(scr.name)}</b> on their home page, testing <b>${esc(templateLabel(tpl))}</b>.`,
      fields: [{ name: 'who', label: 'Who should do it?', type: 'select', options: ['Anyone on the team', ...names], value: 'Anyone on the team' }], okText: 'Send' });
    if (!r) return;
    const assignee = r.who === 'Anyone on the team' ? '' : r.who;
    await save('tests', newTest({ script: scr, template: tpl, assignee, by: S.me }));
    toast(`Sent${assignee ? ` to ${assignee}` : ''}`); ctx.rerender();
  },
};

export function onChangeAct(el, ctx) {
  if (el.dataset.actChange !== 'sc-insert' || !el.value) return false;
  const c = scr.steps[+el.dataset.i].checks[+el.dataset.k];
  c.text = `${c.text.trim()} ${el.value}`.trim(); markDirty(); ctx.rerender();
  return true;
}
