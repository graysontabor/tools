// Test runs: creation, step-by-step checklist, auto-compare, sign-off, issues and report.
import { S, saveRun, loadRun, log, saveEvidence, personRoles } from './state.js';
import { newRun, itemApplies, uid, nowIso } from './model.js';
import { generateTestCases, validateTestCases, testCasesToCsv } from './testcases.js';
import { extractFile } from './extract.js';
import { compareAgreement } from './compare.js';
import { renderCompareReport, summaryChips } from './report.js';
import { esc, toast, ask, modal, closeModal, pickFiles, download, fmtDate, fmtDay, statusBadge, badge, safeName, parseCsv, ICON } from './ui.js';

export const ROOT_CAUSES = ['Wrong IA attribute mapped', 'Business template issue', 'IA configuration / workflow', 'Request data entry', 'Formatting / layout', 'Review did not catch it', 'Test design gap', 'Other'];

// ------------------------------------------------------------------ new run
let draft = null;

export function newRunView(params) {
  const active = S.workflows.filter(w => !w.archived);
  if (!active.length) return '<p>Create a workflow first.</p>';
  if (!draft || (params.wf && draft.workflowId !== params.wf)) {
    const wf = active.find(w => w.id === params.wf) || active[0];
    draft = { workflowId: wf.id, templateName: wf.name, templateVersion: '', reason: '', count: Math.max(wf.rules.minTestCases || 4, 4), acos: Math.max(wf.rules.minAcos || 2, 2), cases: null, ack: '' };
  }
  const wf = active.find(w => w.id === draft.workflowId);
  if (!draft.cases) draft.cases = generateTestCases(wf, draft);
  const warns = validateTestCases(wf, draft.cases);
  const head = wf.fields.map(f => `<th title="${esc(f.iaAttribute || '')}">${esc(f.label)}</th>`).join('');
  const rows = draft.cases.map((c, ci) => `<tr><td><b>${esc(c.label)}</b></td>
    <td><select data-draft="cases.${ci}.variant">${(wf.variants || ['Standard']).map(v => `<option ${v === c.variant ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td>
    ${wf.fields.map(f => `<td><input data-draft="cases.${ci}.values.${f.key}" value="${esc(c.values[f.key])}"></td>`).join('')}
    <td><button class="btn xs" data-act="draft-del-case" data-i="${ci}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('');
  return `<div class="page-head"><h2>New test run</h2></div>
  <div class="card">
    <div class="grid2">
      <label class="field">Workflow <select data-draft="workflowId">${active.map(w => `<option value="${w.id}" ${w.id === wf.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
      <label class="field">Template name in IntelAgree <input data-draft="templateName" value="${esc(draft.templateName)}"></label>
      <label class="field">Template version / IA template ID <input data-draft="templateVersion" value="${esc(draft.templateVersion)}" placeholder="e.g. v2027.1"></label>
      <label class="field">What changed / why it is being tested <input data-draft="reason" value="${esc(draft.reason)}" placeholder="New PY2027 template, revised fee language…"></label>
    </div>
  </div>
  <h3>Test cases</h3>
  <p class="muted">Each test case is a full set of fictional values. They are deliberately different from each other (different ACOs, different Participants, standard and non-standard), so a value in the wrong spot shows up. Edit any value, or import a CSV.</p>
  <div class="row"><label class="field inline">Test cases <input type="number" min="1" max="24" data-draft="count" value="${draft.count}" class="num-in"></label>
    <label class="field inline">Distinct ACOs <input type="number" min="1" max="8" data-draft="acos" value="${draft.acos}" class="num-in"></label>
    <button class="btn" data-act="draft-regen">Regenerate</button><button class="btn" data-act="draft-import">Import CSV…</button><button class="btn" data-act="draft-csv">Download CSV</button><button class="btn" data-act="draft-check">Re-check after edits</button></div>
  <div class="scroll-x"><table class="tbl compact cases"><thead><tr><th>Case</th><th>Variant</th>${head}<th></th></tr></thead><tbody>${rows}</tbody></table></div>
  ${warns.length ? `<div class="alert warn"><b>Test design warnings</b><ul>${warns.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
     <label class="field">To start anyway, record why: <input data-draft="ack" value="${esc(draft.ack)}"></label></div>` : '<div class="alert ok">Test set meets this workflow\'s rules.</div>'}
  <div class="row end mt"><button class="btn primary" data-act="draft-create">Start test run</button></div>`;
}

export function onDraftInput(el) {
  const path = el.dataset.draft.split('.');
  let o = draft;
  for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
  const k = path.at(-1);
  o[k] = el.type === 'number' ? parseInt(el.value, 10) || 1 : el.value;
  if (k === 'workflowId') { const wf = S.workflows.find(w => w.id === el.value); draft.templateName = wf.name; draft.cases = null; return true; }
  return el.tagName === 'SELECT';
}

export async function draftAction(act, el, rerender, navigate) {
  const wf = S.workflows.find(w => w.id === draft.workflowId);
  if (act === 'draft-check') rerender();
  if (act === 'draft-regen') { draft.cases = generateTestCases(wf, draft); rerender(); }
  if (act === 'draft-del-case') { draft.cases.splice(+el.dataset.i, 1); draft.cases.forEach((c, i) => { c.label = `TC${i + 1}`; }); rerender(); }
  if (act === 'draft-csv') download(`${safeName(draft.templateName)} test cases.csv`, testCasesToCsv(wf, draft.cases), 'text/csv');
  if (act === 'draft-import') {
    const [f] = await pickFiles({ accept: '.csv' }); if (!f) return;
    const rows = parseCsv(await f.text());
    const [hdr, ...data] = rows;
    const idx = wf.fields.map(fl => hdr.findIndex(h => h.trim().toLowerCase().startsWith(fl.label.toLowerCase()) || h.trim() === fl.key));
    const vIdx = hdr.findIndex(h => /variant/i.test(h));
    draft.cases = data.map((r, i) => ({ id: uid('tc'), label: `TC${i + 1}`, variant: (vIdx >= 0 && r[vIdx]) || wf.variants[0], notes: '', values: Object.fromEntries(wf.fields.map((fl, k) => [fl.key, idx[k] >= 0 ? (r[idx[k]] || '').trim() : ''])) }));
    toast(`Imported ${draft.cases.length} test cases. ${idx.filter(x => x < 0).length ? `${idx.filter(x => x < 0).length} field(s) had no matching column.` : ''}`);
    rerender();
  }
  if (act === 'draft-create') {
    if (!S.me) { toast('Choose who you are (top right) first.', 'bad'); return; }
    if (!draft.templateName.trim()) { toast('Enter the template name.', 'bad'); return; }
    const warns = validateTestCases(wf, draft.cases);
    if (warns.length && !draft.ack.trim()) { toast('Resolve the test design warnings, or record why you are starting anyway.', 'bad'); return; }
    const run = newRun({ workflow: wf, templateName: draft.templateName.trim(), templateVersion: draft.templateVersion.trim(), by: S.me, testCases: draft.cases });
    run.reason = draft.reason;
    if (warns.length) { run.designWarnings = warns; log(run, `Started with ${warns.length} test design warning(s). Reason: ${draft.ack}`); }
    await saveRun(run);
    draft = null;
    navigate(`#/run/${run.id}`);
  }
}

// ------------------------------------------------------------------ run view
let run = null;
let ui = { step: null, tab: 'steps' };
const memReports = new Map(); // key stepId|tcId -> full compare result (with diff)
let templateCache = null;     // {path, doc}

export async function openRun(id) {
  if (run?.id !== id) { ui = { step: null, tab: 'steps' }; memReports.clear(); templateCache = null; }
  run = await loadRun(id);
  if (run && ui.step == null) ui.step = Math.max(0, currentStepIndex());
  return run;
}
export const currentRun = () => run;

function currentStepIndex() {
  const i = run.steps.findIndex(s => !s.signoff);
  return i < 0 ? run.steps.length - 1 : i;
}
const stepDef = i => run.workflow.steps[i];
function stepState(i) {
  if (run.steps[i].signoff) return 'signed';
  if (run.status === 'Cancelled') return 'locked';
  return run.steps.slice(0, i).every(s => s.signoff) ? 'current' : 'locked';
}

async function persist(msg) {
  try { run = await saveRun(run); if (msg) toast(msg); return true; }
  catch (e) {
    if (e.code === 'CONFLICT') {
      toast(e.message, 'bad');
      run = await loadRun(run.id);
    } else toast(`Save failed: ${e.message}`, 'bad');
    return false;
  }
}

export function runView() {
  if (!run) return '<p>Run not found. <a href="#/runs">Back to test runs</a></p>';
  const openIssues = run.issues.filter(x => x.status === 'Open').length;
  const stepper = run.workflow.steps.map((s, i) => {
    const st = stepState(i);
    return `<button class="stp ${st} ${i === ui.step && ui.tab === 'steps' ? 'sel' : ''}" data-act="run-step" data-i="${i}">
      <span class="stp-n">${st === 'signed' ? ICON.check : i + 1}</span><span class="stp-t">${esc(s.name)}<small>${st === 'signed' ? `Signed by ${esc(run.steps[i].signoff.name)}` : st === 'current' ? esc(s.assignee || s.role) : 'Locked'}</small></span></button>`;
  }).join('');
  const tabs = [['steps', 'Steps'], ['cases', `Test cases (${run.testCases.length})`], ['issues', `Issues${openIssues ? ` (${openIssues} open)` : ''}`], ['log', 'Evidence & log'], ['report', 'Report']];
  let body = '';
  if (ui.tab === 'steps') body = stepView(ui.step);
  if (ui.tab === 'cases') body = casesView();
  if (ui.tab === 'issues') body = issuesView();
  if (ui.tab === 'log') body = logView();
  if (ui.tab === 'report') body = reportView();
  return `<div class="page-head"><div><h2>${esc(run.templateName)} ${run.templateVersion ? `<span class="muted">${esc(run.templateVersion)}</span>` : ''}</h2>
      <div class="muted small">${esc(run.workflow.name)} · started ${fmtDate(run.createdAt)} by ${esc(run.createdBy)}${run.reason ? ` · ${esc(run.reason)}` : ''}</div></div>
    <div class="row">${statusBadge(run.status)}
      ${run.status === 'In progress' ? `<button class="btn sm" data-act="run-hold">Put on hold</button>` : ''}
      ${run.status === 'On hold' ? `<button class="btn sm" data-act="run-resume">Resume</button>` : ''}
      ${run.status !== 'Cancelled' && run.status !== 'Approved' ? `<button class="btn sm" data-act="run-cancel">Cancel run</button>` : ''}
      <button class="btn sm" data-act="run-reload" title="Load the latest saved copy">Reload</button></div></div>
    ${run.designWarnings?.length ? `<div class="alert warn small">Started with test design warnings: ${esc(run.designWarnings.join(' '))}</div>` : ''}
    <div class="stepper">${stepper}</div>
    <div class="tabs">${tabs.map(([k, t]) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-act="run-tab" data-k="${k}">${t}</button>`).join('')}</div>
    ${body}`;
}

function signoffChecks(i) {
  const def = stepDef(i), st = run.steps[i], rules = run.workflow.rules || {};
  const checks = [];
  const applicable = [];
  for (const tc of run.testCases) for (const it of def.checklist) if (itemApplies(it, tc)) applicable.push([tc, it]);
  const results = applicable.map(([tc, it]) => [tc, it, st.results[tc.id]?.[it.id]]);
  const missing = results.filter(([, it, r]) => it.required && !r).length;
  checks.push({ ok: missing === 0, text: missing ? `${missing} required checklist entr${missing === 1 ? 'y has' : 'ies have'} not been marked` : 'Every required item marked for every test case' });
  const fails = results.filter(([, , r]) => r?.r === 'fail').length;
  checks.push({ ok: fails === 0, text: fails ? `${fails} item(s) marked Fail. Fix the template, re-test and re-mark them` : 'No failed items' });
  const byOthers = results.filter(([, , r]) => r && r.by !== S.me).length;
  checks.push({ ok: byOthers === 0, text: byOthers ? `${byOthers} entr${byOthers === 1 ? 'y was' : 'ies were'} marked by someone else. The person signing must confirm every item personally` : 'All entries marked by you' });
  const open = run.issues.filter(x => x.status === 'Open' && x.stepId === def.id).length;
  checks.push({ ok: open === 0, text: open ? `${open} open issue(s) raised at this step` : 'No open issues at this step' });
  if (def.autoCompare && rules.requireAutoCompare) {
    const bad = run.testCases.filter(tc => {
      const last = st.autoChecks.filter(a => a.tcId === tc.id).at(-1);
      return !(last && (last.status === 'pass' || last.override));
    });
    checks.push({ ok: bad.length === 0, text: bad.length ? `Auto-compare not passed for ${bad.map(t => t.label).join(', ')}` : 'Auto-compare passed (or overridden with a reason) for every test case' });
  }
  if (def.checklist.some(it => it.evidence)) checks.push({ ok: st.evidence.length > 0, text: st.evidence.length ? 'Evidence attached' : 'This step requires at least one evidence file' });
  if (rules.requireDistinctSigners) {
    const other = run.steps.find((s, k) => k !== i && s.signoff?.name === S.me);
    checks.push({ ok: !other, text: other ? `You signed another step of this run. A different person must sign this one` : 'Signer is independent of the other steps' });
  }
  const roles = personRoles(S.me);
  if (S.people.people.length) checks.push({ ok: roles.includes(def.role), text: roles.includes(def.role) ? `You hold the role "${def.role}"` : `You do not hold the role "${def.role}" (see People & roles)` });
  if (def.assignee) checks.push({ ok: def.assignee === S.me, text: def.assignee === S.me ? 'You are the assigned person' : `Assigned to ${def.assignee}` });
  return checks;
}

function stepView(i) {
  const def = stepDef(i), st = run.steps[i], state = stepState(i);
  const editable = state === 'current' && run.status === 'In progress';
  const tcs = run.testCases;
  const cell = (tc, it) => {
    if (!itemApplies(it, tc)) return '<td class="c na-cell" title="Does not apply to this variant">—</td>';
    const r = st.results[tc.id]?.[it.id];
    const btn = (v, label, cls) => `<button class="mk ${cls} ${r?.r === v ? 'on' : ''}" data-act="mark" data-tc="${tc.id}" data-it="${it.id}" data-v="${v}" ${editable ? '' : 'disabled'} title="${label}">${label === 'N/A' ? 'N/A' : label === 'Pass' ? ICON.check : ICON.x}</button>`;
    const tip = r ? `${r.r.toUpperCase()} by ${r.by} ${fmtDate(r.at)}${r.note ? ` — ${r.note}` : ''}` : '';
    return `<td class="c cell-${r?.r || 'none'}" title="${esc(tip)}">${btn('pass', 'Pass', 'p')}${btn('fail', 'Fail', 'f')}${btn('na', 'N/A', 'n')}${r && r.by !== S.me ? '<span class="dot" title="Marked by someone else"></span>' : ''}${r?.note ? '<span class="note-i" title="' + esc(r.note) + '">✎</span>' : ''}</td>`;
  };
  const matrix = `<div class="scroll-x"><table class="tbl matrix"><thead><tr><th>Checklist item</th>${tcs.map(tc => `<th class="c">${esc(tc.label)}<div class="small muted">${esc(tc.variant)}</div></th>`).join('')}</tr></thead>
    <tbody>${def.checklist.map((it, n) => `<tr><td>${n + 1}. ${esc(it.text)}${it.required ? '' : ' <span class="muted small">(optional)</span>'}${it.evidence ? ' <span class="badge muted">evidence</span>' : ''}</td>${tcs.map(tc => cell(tc, it)).join('')}</tr>`).join('')}</tbody></table></div>`;

  const auto = def.autoCompare ? autoPanel(i, editable) : '';
  const ev = `<div class="card"><div class="row between"><h4>Evidence for this step</h4>${editable ? '<button class="btn sm" data-act="ev-add">Attach files…</button>' : ''}</div>
     ${st.evidence.length ? `<ul class="ev">${st.evidence.map(e => `<li><a href="#" data-act="ev-open" data-path="${esc(e.path)}">${esc(e.name)}</a> <span class="muted small">${esc(e.by)} · ${fmtDate(e.at)}</span></li>`).join('')}</ul>` : '<p class="muted small">Screenshots, mapping sheets, the generated PDF. Files are saved to the shared folder with this run.</p>'}</div>`;

  let sign = '';
  if (st.signoff) {
    sign = `<div class="card signed-card"><h4>Signed off</h4><p><b>${esc(st.signoff.name)}</b> · ${fmtDate(st.signoff.at)}</p><p class="small muted">${esc(st.signoff.attestation)}</p>${st.signoff.comment ? `<p>${esc(st.signoff.comment)}</p>` : ''}
      ${run.status !== 'Cancelled' ? '<button class="btn sm" data-act="reopen">Reopen this step…</button>' : ''}</div>`;
  } else if (editable) {
    const checks = signoffChecks(i);
    const ok = checks.every(c => c.ok);
    sign = `<div class="card sign-card"><h4>Sign-off</h4>
      <ul class="checks">${checks.map(c => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? ICON.check : ICON.x}${esc(c.text)}</li>`).join('')}</ul>
      <button class="btn primary" data-act="sign" ${ok ? '' : 'disabled'}>Sign off this step</button>
      ${!ok ? '<span class="muted small"> Everything above must be green.</span>' : ''}</div>`;
  } else if (state === 'locked') sign = `<div class="alert">This step unlocks when step ${i} is signed off.</div>`;

  return `<div class="step-head"><h3>Step ${i + 1}: ${esc(def.name)}</h3>
      <div class="muted">Role: <b>${esc(def.role)}</b>${def.assignee ? ` · Assigned to <b>${esc(def.assignee)}</b>` : ''}</div>
      ${def.instructions ? `<p class="instr">${esc(def.instructions)}</p>` : ''}</div>
    ${!editable && !st.signoff && state !== 'locked' ? `<div class="alert">This run is ${esc(run.status.toLowerCase())}.</div>` : ''}
    ${auto}
    <h4>Checklist <span class="muted small">Mark every item for every test case after you actually check it. There is deliberately no "mark all".</span></h4>
    ${matrix}
    ${ev}
    ${sign}`;
}

function autoPanel(i, editable) {
  const st = run.steps[i];
  const t = run.businessTemplate;
  const rows = run.testCases.map(tc => {
    const all = st.autoChecks.filter(a => a.tcId === tc.id);
    const last = all.at(-1);
    return `<tr><td><b>${esc(tc.label)}</b> <span class="muted small">${esc(tc.variant)}</span></td>
      <td>${last ? `${last.status === 'pass' ? badge('PASS', 'ok') : badge('FAIL', 'bad')} ${summaryChips(last.summary)} ${last.override ? badge('Overridden', 'warn') : ''}` : '<span class="muted">Not run</span>'}</td>
      <td class="small">${last ? `${esc(last.fileName)}<br><span class="muted">${esc(last.by)} · ${fmtDate(last.at)}${all.length > 1 ? ` · attempt ${all.length}` : ''}</span>` : ''}</td>
      <td class="nowrap right">${editable ? `<button class="btn sm" data-act="ac-upload" data-tc="${tc.id}">Upload agreement…</button>` : ''}
        ${last ? `<button class="btn sm" data-act="ac-view" data-tc="${tc.id}">View report</button>` : ''}
        ${editable && last && last.status === 'fail' && !last.override ? `<button class="btn sm" data-act="ac-override" data-tc="${tc.id}">Override…</button>` : ''}</td></tr>`;
  }).join('');
  return `<div class="card auto"><h4>Auto-compare</h4>
    <p class="small">Business template: ${t ? `<b>${esc(t.name)}</b> <span class="muted">(${esc(t.by)}, ${fmtDay(t.at)})</span>` : '<span class="bad-text">none loaded. Without it the tool can\'t tell when a field pulls the wrong attribute.</span>'}
    ${editable ? `<button class="btn xs" data-act="tmpl-upload">${t ? 'Replace' : 'Load business template'}…</button>` : ''}</p>
    <p class="muted small">For each test case, upload the .docx that IntelAgree generated through the real workflow. It is checked against that test case's values, the business template, and every other test case, and saved as evidence.</p>
    <table class="tbl compact"><tbody>${rows}</tbody></table></div>`;
}

async function getTemplateDoc() {
  const t = run.businessTemplate;
  if (!t) return null;
  if (templateCache?.path === t.path) return templateCache.doc;
  const f = await S.store.readFile(t.path);
  if (!f) { toast('The business template file is missing from the shared folder.', 'bad'); return null; }
  const doc = await extractFile(new File([f], t.name));
  templateCache = { path: t.path, doc };
  return doc;
}

function stripResult(res) {
  return {
    status: res.status, summary: res.summary, usedTemplate: res.usedTemplate,
    findings: res.findings.slice(0, 300),
    occurrences: res.occurrences.map(o => ({ ...o, contexts: o.contexts.slice(0, 8) })),
  };
}

function casesView() {
  const wf = run.workflow;
  return `<div class="row between"><p class="muted">Enter these exact values in IntelAgree, one request per test case.</p><button class="btn" data-act="cases-csv">Download CSV</button></div>
   <div class="scroll-x"><table class="tbl compact"><thead><tr><th>Case</th><th>Variant</th>${wf.fields.map(f => `<th>${esc(f.label)}${f.iaAttribute ? `<div class="mono small muted">${esc(f.iaAttribute)}</div>` : ''}</th>`).join('')}</tr></thead>
   <tbody>${run.testCases.map(c => `<tr><td><b>${esc(c.label)}</b></td><td>${esc(c.variant)}</td>${wf.fields.map(f => `<td>${esc(c.values[f.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function issuesView() {
  const stepName = id => run.workflow.steps.find(s => s.id === id)?.name || '';
  const itemText = (sid, iid) => run.workflow.steps.find(s => s.id === sid)?.checklist.find(c => c.id === iid)?.text || '';
  const tcLabel = id => run.testCases.find(t => t.id === id)?.label || '';
  return `<div class="row between"><p class="muted">Every failure is logged here with its root cause. This feeds the Insights page.</p>${run.status !== 'Cancelled' ? '<button class="btn" data-act="issue-add">Log an issue</button>' : ''}</div>
  <table class="tbl"><thead><tr><th>Status</th><th>Issue</th><th>Found at</th><th>Raised</th><th>Resolution</th><th></th></tr></thead><tbody>
  ${run.issues.map(x => `<tr><td>${x.status === 'Open' ? badge('Open', 'bad') : badge('Resolved', 'ok')}</td>
    <td>${esc(x.text)}${x.itemId ? `<div class="small muted">${esc(itemText(x.stepId, x.itemId))}${x.tcId ? ` · ${esc(tcLabel(x.tcId))}` : ''}</div>` : ''}</td>
    <td>${esc(stepName(x.stepId))}</td><td class="small">${esc(x.raisedBy)}<br>${fmtDate(x.at)}</td>
    <td class="small">${x.status !== 'Open' ? `${esc(x.resolution)}<br><span class="muted">Root cause: ${esc(x.rootCause)} · ${esc(x.resolvedBy)} ${fmtDay(x.resolvedAt)}</span>` : ''}</td>
    <td>${x.status === 'Open' ? `<button class="btn sm" data-act="issue-resolve" data-id="${x.id}">Resolve…</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No issues logged.</td></tr>'}
  </tbody></table>`;
}

function logView() {
  const ev = run.steps.flatMap((s, i) => s.evidence.map(e => ({ ...e, step: stepDef(i).name })));
  const ac = run.steps.flatMap((s, i) => s.autoChecks.filter(a => a.evidencePath).map(a => ({ name: a.fileName, path: a.evidencePath, by: a.by, at: a.at, step: stepDef(i).name })));
  const files = [...ev, ...ac, ...(run.businessTemplate ? [{ ...run.businessTemplate, step: 'Business template' }] : [])];
  return `<h4>Evidence files</h4>
   <table class="tbl compact"><thead><tr><th>File</th><th>Step</th><th>By</th><th>When</th></tr></thead><tbody>
   ${files.map(f => `<tr><td><a href="#" data-act="ev-open" data-path="${esc(f.path)}">${esc(f.name)}</a></td><td>${esc(f.step)}</td><td>${esc(f.by)}</td><td>${fmtDate(f.at)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">None yet</td></tr>'}</tbody></table>
   <h4>Activity log</h4>
   <table class="tbl compact"><tbody>${run.log.slice().reverse().map(l => `<tr><td class="nowrap small">${fmtDate(l.at)}</td><td class="small">${esc(l.by)}</td><td>${esc(l.action)}</td></tr>`).join('')}</tbody></table>`;
}

export function reportHtml() {
  const wf = run.workflow;
  const stepRows = wf.steps.map((s, i) => {
    const st = run.steps[i];
    const marks = run.testCases.flatMap(tc => s.checklist.filter(it => itemApplies(it, tc)).map(it => st.results[tc.id]?.[it.id]?.r));
    const cnt = v => marks.filter(m => m === v).length;
    const ac = run.testCases.map(tc => { const l = st.autoChecks.filter(a => a.tcId === tc.id).at(-1); return l ? `${tc.label}: ${l.status.toUpperCase()}${l.override ? ' (override)' : ''}` : null; }).filter(Boolean).join(', ');
    return `<tr><td>${i + 1}. ${esc(s.name)}<div class="small muted">${esc(s.role)}</div></td><td>${cnt('pass')} pass · ${cnt('fail')} fail · ${cnt('na')} N/A · ${marks.filter(m => !m).length} blank</td><td class="small">${esc(ac || '—')}</td>
      <td>${st.signoff ? `<b>${esc(st.signoff.name)}</b><br><span class="small">${fmtDate(st.signoff.at)}</span>` : '<i>Not signed</i>'}</td></tr>`;
  }).join('');
  const overrides = run.steps.flatMap((s, i) => s.autoChecks.filter(a => a.override).map(a => `<li>${esc(stepDef(i).name)} / ${esc(run.testCases.find(t => t.id === a.tcId)?.label)}: ${esc(a.override.reason)} (${esc(a.override.by)})</li>`));
  return `<div class="print-report">
   <h2>IntelAgree template test report</h2>
   <table class="tbl kv"><tbody>
    <tr><th>Template</th><td>${esc(run.templateName)} ${esc(run.templateVersion || '')}</td></tr>
    <tr><th>Workflow</th><td>${esc(wf.name)}</td></tr>
    <tr><th>Reason for test</th><td>${esc(run.reason || '')}</td></tr>
    <tr><th>Status</th><td>${esc(run.status)}</td></tr>
    <tr><th>Started</th><td>${fmtDate(run.createdAt)} by ${esc(run.createdBy)}</td></tr>
    <tr><th>Business template</th><td>${esc(run.businessTemplate?.name || 'None')}</td></tr>
    <tr><th>Test cases</th><td>${run.testCases.map(t => `${esc(t.label)} (${esc(t.variant)}): ${esc(t.values.acoName || '')} / ${esc(t.values.partyName || '')}`).join('<br>')}</td></tr>
   </tbody></table>
   <h3>Steps and sign-offs</h3>
   <table class="tbl"><thead><tr><th>Step</th><th>Checklist</th><th>Auto-compare</th><th>Signed</th></tr></thead><tbody>${stepRows}</tbody></table>
   ${overrides.length ? `<h3>Auto-compare overrides</h3><ul>${overrides.join('')}</ul>` : ''}
   <h3>Issues (${run.issues.length})</h3>
   <ul>${run.issues.map(x => `<li><b>${esc(x.status)}</b>: ${esc(x.text)}${x.resolution ? ` → ${esc(x.resolution)} (root cause: ${esc(x.rootCause)})` : ''}</li>`).join('') || '<li>None</li>'}</ul>
   ${run.designWarnings?.length ? `<h3>Test design warnings accepted</h3><ul>${run.designWarnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
   <p class="small muted">Generated ${fmtDate(nowIso())} by ${esc(S.me)} from run ${esc(run.id)}.</p></div>`;
}

function reportView() {
  return `<div class="row end noprint"><button class="btn" data-act="report-save">Save report to shared folder</button><button class="btn primary" data-act="report-print">Print / Save as PDF</button></div>${reportHtml()}`;
}

// ------------------------------------------------------------------ actions
export async function runAction(act, el, rerender) {
  if (!run) return;
  const i = ui.step;
  const def = stepDef(i);
  const st = run.steps[i];
  switch (act) {
    case 'run-step': ui.step = +el.dataset.i; ui.tab = 'steps'; return rerender();
    case 'run-tab': ui.tab = el.dataset.k; return rerender();
    case 'run-reload': run = await loadRun(run.id); toast('Reloaded'); return rerender();
    case 'run-hold': case 'run-cancel': {
      const r = await ask({ title: act === 'run-hold' ? 'Put run on hold' : 'Cancel this run', fields: [{ name: 'reason', label: 'Reason', required: true }], okText: act === 'run-hold' ? 'Put on hold' : 'Cancel run', danger: act === 'run-cancel' });
      if (!r) return;
      run.status = act === 'run-hold' ? 'On hold' : 'Cancelled';
      log(run, `${run.status}: ${r.reason}`);
      await persist(); return rerender();
    }
    case 'run-resume': run.status = 'In progress'; log(run, 'Resumed'); await persist(); return rerender();
    case 'mark': {
      if (!S.me) return toast('Choose who you are (top right) first.', 'bad');
      const { tc, it, v } = el.dataset;
      const item = def.checklist.find(x => x.id === it);
      const tcase = run.testCases.find(x => x.id === tc);
      const prev = st.results[tc]?.[it];
      if (v !== 'fail' && run.issues.some(x => x.status === 'Open' && x.stepId === def.id && x.itemId === it && x.tcId === tc)) {
        return toast('This item has an open issue. Resolve the issue (fix and re-test) on the Issues tab before re-marking it.', 'bad');
      }
      let note = '';
      if (v === 'fail') {
        const r = await ask({ title: `Fail: ${tcase.label}`, body: esc(item.text), fields: [{ name: 'note', label: 'What is wrong? (logged as an issue)', type: 'textarea', required: true }], okText: 'Mark as Fail', danger: true });
        if (!r) return; note = r.note;
        run.issues.push({ id: uid('iss'), text: note, stepId: def.id, itemId: it, tcId: tc, status: 'Open', raisedBy: S.me, at: nowIso() });
      } else if (v === 'na') {
        const r = await ask({ title: `N/A: ${tcase.label}`, body: esc(item.text), fields: [{ name: 'note', label: 'Why does this not apply?', required: true }], okText: 'Mark N/A' });
        if (!r) return; note = r.note;
      }
      (st.results[tc] ||= {})[it] = { r: v, note, by: S.me, at: nowIso() };
      log(run, `${def.name} / ${tcase.label}: "${item.text}" ${prev ? `${prev.r} → ` : ''}${v.toUpperCase()}${note ? ` (${note})` : ''}`);
      await persist(); return rerender();
    }
    case 'tmpl-upload': {
      const [f] = await pickFiles({ accept: '.docx,.pdf' }); if (!f) return;
      try { await extractFile(f); } catch (e) { return toast(e.message, 'bad'); }
      const path = await saveEvidence(run.id, `business-template_${Date.now()}_${safeName(f.name)}`, f);
      run.businessTemplate = { name: f.name, path, by: S.me, at: nowIso() };
      log(run, `Business template loaded: ${f.name}`);
      templateCache = null;
      await persist('Business template saved'); return rerender();
    }
    case 'ac-upload': {
      if (!S.me) return toast('Choose who you are (top right) first.', 'bad');
      const tc = run.testCases.find(x => x.id === el.dataset.tc);
      const [f] = await pickFiles({ accept: '.docx' }); if (!f) return;
      try {
        el.disabled = true; el.textContent = 'Checking…';
        const generated = await extractFile(f);
        const template = await getTemplateDoc();
        const res = compareAgreement({ generated, template, workflow: run.workflow, testCase: tc, allTestCases: run.testCases, fileName: f.name });
        const path = await saveEvidence(run.id, `${safeName(def.name)}_${tc.label}_${Date.now()}_${safeName(f.name)}`, f);
        const rec = { id: uid('ac'), tcId: tc.id, fileName: f.name, evidencePath: path, by: S.me, at: nowIso(), ...stripResult(res) };
        st.autoChecks.push(rec);
        res._at = rec.at;
        memReports.set(`${def.id}|${tc.id}`, res);
        log(run, `${def.name} / ${tc.label}: auto-compare ${res.status.toUpperCase()} (${res.summary.critical} critical, ${res.summary.major} major) on ${f.name}`);
        await persist();
        rerender();
        showReport(res, tc, f.name);
      } catch (e) { toast(e.message, 'bad'); rerender(); }
      return;
    }
    case 'ac-view': {
      const tc = run.testCases.find(x => x.id === el.dataset.tc);
      const last = st.autoChecks.filter(a => a.tcId === tc.id).at(-1);
      let res = memReports.get(`${def.id}|${tc.id}`);
      if (!res || res._at !== last.at) {
        res = last;
        try {
          const f = last.evidencePath && await S.store.readFile(last.evidencePath);
          if (f) {
            const generated = await extractFile(new File([f], last.fileName));
            res = compareAgreement({ generated, template: await getTemplateDoc(), workflow: run.workflow, testCase: tc, allTestCases: run.testCases, fileName: last.fileName });
            res._at = last.at; memReports.set(`${def.id}|${tc.id}`, res);
          }
        } catch (e) { console.warn(e); }
      }
      return showReport(res, tc, last.fileName, last);
    }
    case 'ac-override': {
      const tc = run.testCases.find(x => x.id === el.dataset.tc);
      const r = await ask({ title: `Override auto-compare for ${tc.label}`, body: 'Only for findings you have confirmed are not errors (for example, an intended wording change). The override and your reason appear on the report.', fields: [{ name: 'reason', label: 'Why each finding is not an error', type: 'textarea', required: true }], okText: 'Record override', danger: true });
      if (!r) return;
      const last = st.autoChecks.filter(a => a.tcId === tc.id).at(-1);
      last.override = { by: S.me, at: nowIso(), reason: r.reason };
      log(run, `${def.name} / ${tc.label}: auto-compare overridden. Reason: ${r.reason}`);
      await persist(); return rerender();
    }
    case 'ev-add': {
      const files = await pickFiles({ multiple: true }); if (!files.length) return;
      for (const f of files) {
        const path = await saveEvidence(run.id, `${safeName(def.name)}_${Date.now()}_${safeName(f.name)}`, f);
        st.evidence.push({ name: f.name, path, by: S.me, at: nowIso() });
        log(run, `${def.name}: evidence attached: ${f.name}`);
      }
      await persist(`${files.length} file(s) saved`); return rerender();
    }
    case 'ev-open': {
      const f = await S.store.readFile(el.dataset.path);
      if (!f) return toast('File not found in the shared folder.', 'bad');
      const url = URL.createObjectURL(f);
      const a = document.createElement('a'); a.href = url; a.download = el.textContent; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    }
    case 'sign': {
      if (!signoffChecks(i).every(c => c.ok)) return;
      const attestation = `I personally completed the review of every item in "${def.name}" for all ${run.testCases.length} test cases. My approval confirms the review was performed and the document is accurate and ready to advance.`;
      const r = await ask({ title: `Sign off: ${def.name}`, body: `<i>${esc(attestation)}</i>`, fields: [{ name: 'name', label: 'Type your full name to sign', required: true }, { name: 'comment', label: 'Comment (optional)', type: 'textarea' }], okText: 'Sign off' });
      if (!r) return;
      if (r.name.trim().toLowerCase() !== S.me.trim().toLowerCase()) return toast(`The typed name must match the signed-in name (${S.me}).`, 'bad');
      st.signoff = { name: S.me, at: nowIso(), attestation, comment: r.comment || '' };
      log(run, `${def.name}: SIGNED OFF`);
      if (run.steps.every(s => s.signoff)) { run.status = 'Approved'; log(run, 'All steps signed. Run APPROVED'); }
      if (await persist(run.status === 'Approved' ? 'Run approved' : 'Step signed off')) { ui.step = Math.min(i + 1, run.steps.length - 1); }
      return rerender();
    }
    case 'reopen': {
      const r = await ask({ title: `Reopen "${def.name}"?`, body: 'This clears the sign-off on this step and every later step. Their checklist entries stay, but must be re-confirmed before signing again.', fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }], okText: 'Reopen', danger: true });
      if (!r) return;
      for (let k = i; k < run.steps.length; k++) if (run.steps[k].signoff) { log(run, `${stepDef(k).name}: sign-off by ${run.steps[k].signoff.name} cleared`); run.steps[k].signoff = null; }
      run.status = 'In progress';
      log(run, `${def.name}: REOPENED. Reason: ${r.reason}`);
      await persist('Step reopened'); return rerender();
    }
    case 'cases-csv': return download(`${safeName(run.templateName)} test cases.csv`, testCasesToCsv(run.workflow, run.testCases), 'text/csv');
    case 'issue-add': {
      const steps = run.workflow.steps.map(s => s.name);
      const r = await ask({ title: 'Log an issue', fields: [{ name: 'text', label: 'Issue', type: 'textarea', required: true }, { name: 'step', label: 'Found at step', type: 'select', options: steps, value: def.name }] });
      if (!r) return;
      run.issues.push({ id: uid('iss'), text: r.text, stepId: run.workflow.steps.find(s => s.name === r.step).id, status: 'Open', raisedBy: S.me, at: nowIso() });
      log(run, `Issue logged: ${r.text}`);
      await persist(); return rerender();
    }
    case 'issue-resolve': {
      const x = run.issues.find(y => y.id === el.dataset.id);
      const r = await ask({ title: 'Resolve issue', body: esc(x.text), fields: [{ name: 'resolution', label: 'What was fixed (and re-tested)?', type: 'textarea', required: true }, { name: 'rootCause', label: 'Root cause', type: 'select', options: ROOT_CAUSES, value: ROOT_CAUSES[0] }], okText: 'Resolve' });
      if (!r) return;
      Object.assign(x, { status: 'Resolved', resolution: r.resolution, rootCause: r.rootCause, resolvedBy: S.me, resolvedAt: nowIso() });
      // A failed checklist entry must be re-checked after the fix.
      if (x.itemId && x.tcId) {
        const sIdx = run.workflow.steps.findIndex(s => s.id === x.stepId);
        const cell = run.steps[sIdx]?.results[x.tcId]?.[x.itemId];
        if (cell?.r === 'fail') delete run.steps[sIdx].results[x.tcId][x.itemId];
      }
      log(run, `Issue resolved (${r.rootCause}): ${x.text} → ${r.resolution}`);
      await persist('Issue resolved. The failed item must be re-checked.'); return rerender();
    }
    case 'report-print': return window.print();
    case 'report-save': {
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(run.templateName)} test report</title><style>body{font:14px system-ui,sans-serif;max-width:900px;margin:2em auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;vertical-align:top}.small{font-size:12px}.muted{color:#666}</style></head><body>${reportHtml()}</body></html>`;
      await saveEvidence(run.id, `REPORT_${safeName(run.templateName)}_${new Date().toISOString().slice(0, 10)}.html`, new Blob([html], { type: 'text/html' }));
      log(run, 'Report saved to shared folder');
      await persist('Report saved with the run evidence'); return rerender();
    }
  }
}

function showReport(res, tc, fileName, saved) {
  modal(renderCompareReport(res, { title: `Auto-compare: ${tc.label} (${tc.variant})`, meta: `${esc(fileName)}${saved ? ` · ${esc(saved.by)} · ${fmtDate(saved.at)}` : ''}${res.segments === undefined ? ' · showing saved findings (original file unavailable)' : ''}` }), { wide: true });
}
export { closeModal };
