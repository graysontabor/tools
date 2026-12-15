// Part 2b: a teammate does a script, one step per screen, and signs off at the end.
import { S, load, save, saveFile } from './state.js';
import { uid, nowIso, planAttributes, compareProfile, waitingOn, stepAnswered } from './model.js';
import { extractFile } from './extract.js';
import { compareAgreement } from './compare.js';
import { renderCompareReport } from './report.js';
import { esc, ask, toast, pickFiles, fmtDate, modal, ICON } from './ui.js';

let test = null;
let cur = 0;
const lastResult = {}; // full agreement-check results from this visit, by step id

const ANSWERS = [['yes', 'Yes'], ['no', 'No'], ['na', 'Doesn’t apply']];
const sameName = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

export async function openTest(id) {
  if (test?.id !== id) { test = await load('tests', id); cur = test ? Math.min(test.stepIdx, test.script.steps.length) : 0; }
}
export const currentTest = () => test;

function canDo(step) {
  if (test.signoff) return false;
  const who = step ? (step.who || test.assignee) : waitingOn(test);
  return !who || sameName(who, S.me);
}

export function testView() {
  if (!test) return '<p>Test not found. <a href="#/">Back home</a></p>';
  const steps = test.script.steps;
  const n = steps.length;
  return `<div class="doing">
    <p class="crumbs"><a href="#/">Home</a></p>
    <h2>${esc(test.script.name)}</h2>
    <p class="muted">Testing <b>${esc(test.template ? `${test.template.name}, version ${test.template.version}` : '')}</b></p>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${Math.min(cur, n)}">
      ${steps.map((s, i) => `<button class="pstep ${test.stepsDone[s.id] ? 'done' : ''} ${i === cur ? 'on' : ''}" data-act="ts-go" data-i="${i}" ${i > test.stepIdx ? 'disabled' : ''} title="${esc(s.title)}">${test.stepsDone[s.id] ? ICON.check : i + 1}</button>`).join('<span class="pline"></span>')}
      <span class="pline"></span><button class="pstep ${test.signoff ? 'done' : ''} ${cur === n ? 'on' : ''}" data-act="ts-go" data-i="${n}" ${test.stepIdx < n ? 'disabled' : ''} title="Sign off">${test.signoff ? ICON.check : 'Sign'}</button>
    </div>
    ${cur < n ? stepView(steps[cur], cur) : summaryView()}</div>`;
}

function valuesBox(open) {
  const tv = Object.entries(test.script.testValues || {}).filter(([, v]) => v);
  if (!tv.length) return '';
  return `<details class="card values" ${open ? 'open' : ''}><summary>Test values to use</summary>
    <table class="tbl compact plain"><tbody>${tv.map(([k, v]) => `<tr><th><code>${esc(k)}</code></th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></details>`;
}

function stepView(step, i) {
  const allowed = canDo(step);
  const who = step.who || test.assignee;
  const ag = test.agreements[step.id];
  const done = test.stepsDone[step.id];
  return `${i === 0 && test.script.intro ? `<p class="intro">${esc(test.script.intro)}</p>` : ''}
    <div class="card big-step">
      <p class="step-of">Step ${i + 1} of ${test.script.steps.length}${who ? ` · for ${esc(who)}` : ''}</p>
      <h3>${esc(step.title)}</h3>
      ${step.instructions ? `<p class="todo">${esc(step.instructions)}</p>` : ''}
      ${!allowed && !test.signoff ? `<div class="alert warn">This step is for <b>${esc(who)}</b>. If that is you, choose your name at the top right.</div>` : ''}
      ${done ? `<p class="small muted">Finished by ${esc(done.by)}, ${fmtDate(done.at)}</p>` : ''}
    </div>
    ${valuesBox(i === 1 || step.askAgreement)}
    ${step.askAgreement ? `<div class="card"><h4>Generated agreement</h4>
      ${ag ? `<div class="result ${ag.status === 'pass' ? 'ok' : 'bad'} small-result">${ag.status === 'pass' ? `${ICON.check} The agreement matches the template and the test values.` : `The automatic check found ${ag.summary.critical + ag.summary.major} problem${ag.summary.critical + ag.summary.major === 1 ? '' : 's'}. Look at the details, then answer the items below.`}</div>
        <p class="small muted">${esc(ag.file.name)}, checked ${fmtDate(ag.at)} by ${esc(ag.by)}</p>` : '<p>Upload the Word file IntelAgree generated. The tool compares it with the validated template and the test values.</p>'}
      <div class="row">${allowed ? `<button class="btn ${ag ? '' : 'primary'}" data-act="ts-agreement" data-id="${step.id}">${ag ? 'Upload again…' : 'Upload the agreement…'}</button>` : ''}${lastResult[step.id] ? `<button class="btn" data-act="ts-agreement-details" data-id="${step.id}">See the details</button>` : ''}</div></div>` : ''}
    <ol class="answer-list">${step.checks.map(c => {
    const a = test.answers[c.id];
    return `<li class="answer ${a ? `ans-${a.a}` : ''}">
        <div class="q"><span class="qkind">${c.kind === 'element' ? 'Check this is there' : 'Confirm you did this'}</span>${esc(c.text)}
          ${a ? `<span class="small muted by">${esc(a.by)}, ${fmtDate(a.at)}${a.note ? ` · “${esc(a.note)}”` : ''}</span>` : ''}</div>
        <div class="abtns" role="group" aria-label="Answer">${ANSWERS.map(([v, label]) => `<button class="ab ab-${v} ${a?.a === v ? 'on' : ''}" data-act="ts-answer" data-id="${c.id}" data-a="${v}" ${allowed ? '' : 'disabled'} aria-pressed="${a?.a === v}">${label}</button>`).join('')}</div></li>`;
  }).join('')}</ol>
    <div class="card"><label class="field">Anything to add? (optional)<textarea rows="2" data-ts-note="${step.id}" ${allowed ? '' : 'disabled'}>${esc(test.notes[step.id] || '')}</textarea></label>
      ${(test.files[step.id] || []).map(f => `<div class="small">${ICON.check} Attached ${esc(f.name)} <span class="muted">(${esc(f.by)})</span></div>`).join('')}
      ${allowed ? `<button class="btn sm" data-act="ts-attach" data-id="${step.id}">Attach a screenshot or file…</button>` : ''}</div>
    <div class="next-bar">
      ${i ? `<button class="btn big" data-act="ts-go" data-i="${i - 1}">Back</button>` : '<span></span>'}
      <span class="small muted">${stepAnswered(test, step) ? '' : 'Answer every item to go on.'}</span>
      <button class="btn primary big" data-act="ts-next" ${stepAnswered(test, step) && (allowed || done) ? '' : 'disabled'}>${i === test.script.steps.length - 1 ? 'Finish: review and sign' : 'Next step'}</button></div>`;
}

function summaryView() {
  const steps = test.script.steps;
  const nos = steps.flatMap(s => s.checks.filter(c => test.answers[c.id]?.a === 'no').map(c => ({ s, c })));
  const rows = steps.map((s, i) => {
    const count = v => s.checks.filter(c => test.answers[c.id]?.a === v).length;
    return `<tr><td>${i + 1}. ${esc(s.title)}</td><td class="num">${count('yes')}</td><td class="num ${count('no') ? 'bad-text' : ''}">${count('no')}</td><td class="num">${count('na')}</td><td>${esc(test.stepsDone[s.id]?.by || '')}</td>
      <td>${test.agreements[s.id] ? (test.agreements[s.id].status === 'pass' ? '<span class="ok-text">Agreement check passed</span>' : '<span class="bad-text">Agreement check found problems</span>') : ''}</td></tr>`;
  }).join('');
  const allowed = canDo(null);
  return `<div class="card big-step"><h3>${test.signoff ? 'Signed off' : 'Review and sign off'}</h3>
    <table class="tbl compact"><thead><tr><th>Step</th><th class="num">Yes</th><th class="num">No</th><th class="num">Doesn’t apply</th><th>Done by</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    ${nos.length ? `<div class="alert warn"><b>${nos.length} item${nos.length === 1 ? ' was' : 's were'} answered No.</b> Each one was sent as an issue to the script owner.<ul>${nos.map(x => `<li>${esc(x.c.text)}: “${esc(test.answers[x.c.id].note || '')}”</li>`).join('')}</ul></div>` : '<p class="ok-text">Every item was answered Yes or Doesn’t apply.</p>'}
    ${Object.entries(test.notes).filter(([, v]) => v).map(([id, v]) => `<p class="small"><b>Note on ${esc(steps.find(s => s.id === id)?.title || '')}:</b> ${esc(v)}</p>`).join('')}
    </div>
    ${test.signoff ? `<div class="result ok">${ICON.check} Signed off by ${esc(test.signoff.name)} on ${fmtDate(test.signoff.at)}</div>
      <div class="row noprint"><button class="btn" data-act="ts-print">Print or save as PDF</button><a class="btn" href="#/">Back home</a></div>`
    : allowed ? `<form class="card sign-card" data-form="ts-sign"><p>By signing, you confirm you did every step above yourself and your answers are true.</p>
        <label class="field">Type your full name to sign <input name="name" required autocomplete="off"></label>
        <button class="btn primary big">Sign off</button></form>`
      : `<div class="alert warn">This sign-off is for <b>${esc(waitingOn(test))}</b>. If that is you, choose your name at the top right.</div>`}`;
}

// ------------------------------------------------------------------ actions
async function persist() {
  try { test = await save('tests', test); }
  catch (e) {
    toast(e.code === 'CONFLICT' ? 'Someone else just saved this test. Your last answer was not saved. The page has been reloaded; please answer it again.' : e.message, 'bad');
    test = await load('tests', test.id);
  }
}

async function raiseIssue(step, check, note) {
  await save('issues', {
    id: uid('iss'), source: 'test', testId: test.id, scriptName: test.script.name,
    template: test.template ? `${test.template.name}, version ${test.template.version}` : '',
    stepTitle: step.title, checkText: check.text, text: note, by: S.me, at: nowIso(), createdAt: nowIso(), status: 'Open',
  });
}

export const actions = {
  'ts-go': async (el, ctx) => { cur = +el.dataset.i; ctx.rerender(); window.scrollTo(0, 0); },
  'ts-answer': async (el, ctx) => {
    const step = test.script.steps[cur];
    const check = step.checks.find(c => c.id === el.dataset.id);
    let note = '';
    if (el.dataset.a === 'no') {
      const r = await ask({ title: 'What did you see?', body: esc(check.text), fields: [{ name: 'note', label: 'Describe what was wrong, so it can be fixed', type: 'textarea', required: true }], okText: 'Save' });
      if (!r) return;
      note = r.note.trim();
    }
    test.answers[check.id] = { a: el.dataset.a, by: S.me, at: nowIso(), note };
    if (test.status === 'Not started') test.status = 'In progress';
    await persist();
    if (note) await raiseIssue(step, check, note);
    ctx.rerender();
  },
  'ts-next': async (el, ctx) => {
    const step = test.script.steps[cur];
    if (!test.stepsDone[step.id]) test.stepsDone[step.id] = { by: S.me, at: nowIso() };
    cur++; test.stepIdx = Math.max(test.stepIdx, cur);
    await persist(); ctx.rerender(); window.scrollTo(0, 0);
  },
  'ts-attach': async (el, ctx) => {
    const files = await pickFiles({ multiple: true }); if (!files.length) return;
    for (const f of files) (test.files[el.dataset.id] ||= []).push(await saveFile('tests', test.id, f.name, f));
    await persist(); toast('Attached'); ctx.rerender();
  },
  'ts-agreement': async (el, ctx) => {
    const [f] = await pickFiles({ accept: '.docx' }); if (!f) return;
    toast('Checking the agreement…');
    const tpl = await load('templates', test.template.id);
    const tplFile = tpl?.attributed && await S.store.readFile(tpl.attributed.path);
    if (!tplFile) return toast('The validated template file is missing from the shared folder.', 'bad');
    const [template, generated] = await Promise.all([extractFile(new File([tplFile], tpl.attributed.name)), extractFile(f)]);
    const profile = compareProfile(planAttributes(tpl), tpl.name);
    const res = compareAgreement({ generated, template, workflow: profile, testCase: { id: 'tv', label: 'the test values', variant: profile.variant, values: test.script.testValues || {} }, allTestCases: [], fileName: f.name });
    lastResult[el.dataset.id] = res;
    test.agreements[el.dataset.id] = { file: await saveFile('tests', test.id, f.name, f), status: res.status, summary: res.summary, at: nowIso(), by: S.me };
    await persist(); ctx.rerender();
  },
  'ts-agreement-details': async el => { modal(renderCompareReport(lastResult[el.dataset.id], { title: 'Automatic agreement check' }), { wide: true }); },
  'ts-print': async () => window.print(),
};

export async function onSubmit(form, ctx) {
  if (form.dataset.form !== 'ts-sign') return false;
  const name = new FormData(form).get('name').trim();
  if (!sameName(name, S.me)) { toast(`Type your name as it shows at the top right: ${S.me || '(choose your name first)'}`, 'warn'); return true; }
  test.signoff = { name, at: nowIso() };
  test.status = 'Signed off';
  await persist(); toast('Signed off. Thank you!'); ctx.rerender();
  return true;
}

export function onInput(el) {
  if (!el.dataset.tsNote) return false;
  test.notes[el.dataset.tsNote] = el.value;
  clearTimeout(onInput.t); onInput.t = setTimeout(persist, 800);
  return true;
}
