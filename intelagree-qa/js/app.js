// App shell: storage connection, routing, dashboard, runs list, people, insights, quick compare.
import { S, setMe, initData, listRuns, listDefects, saveDefect, savePeople, reloadPeople, reloadWorkflows } from './state.js';
import { FolderBackend, Store, BrowserBackend, restoreStorage, pickFolder, regrant, rememberBrowserMode, forgetStorage } from './storage.js';
import { uid, nowIso, itemApplies } from './model.js';
import { esc, $, toast, ask, closeModal, modal, fmtDate, fmtDay, statusBadge, badge, download, pickFiles, ICON } from './ui.js';
import { workflowsListView, workflowEditorView, openWorkflow, workflowAction, onWorkflowInput, workflowDirty } from './workflows.js';
import { newRunView, onDraftInput, draftAction, openRun, runView, runAction, ROOT_CAUSES } from './run.js';
import { extractFile } from './extract.js';
import { compareAgreement } from './compare.js';
import { renderCompareReport } from './report.js';

const main = () => $('#main');
let pendingHandle = null;
let route = { name: 'home', params: {} };

// ------------------------------------------------------------------ boot
async function boot() {
  wireEvents();
  const r = await restoreStorage();
  if (r.store) { S.store = r.store; await afterConnect(); }
  else { pendingHandle = r.needsPermission || null; renderSetup(); }
}

async function afterConnect() {
  try { await initData(); }
  catch (e) { toast(`Could not read the data folder: ${e.message}`, 'bad'); renderSetup(); return; }
  renderShell();
  window.addEventListener('hashchange', router);
  router();
}

function renderSetup() {
  document.body.classList.add('setup');
  const supported = FolderBackend.supported();
  $('#app').innerHTML = `<div class="setup-box">
    <h1>IntelAgree Template QA</h1>
    <p>Build, test and sign off IntelAgree templates with documented validation at every step.</p>
    ${pendingHandle ? `<div class="card"><h3>Reconnect to “${esc(pendingHandle.name)}”</h3><p>Your browser needs your OK again to use the shared folder.</p><button class="btn primary" data-act="regrant">Reconnect</button></div>` : ''}
    <div class="card"><h3>Connect the team's SharePoint folder</h3>
      <ol class="small">
        <li>In SharePoint, open the team's QA data folder and click <b>Sync</b> (or <b>Add shortcut to My files</b>). It then appears in File Explorer under your company's OneDrive.</li>
        <li>Click below and choose that folder. All records and evidence are saved there, and OneDrive syncs them to SharePoint.</li>
      </ol>
      ${supported ? '<button class="btn primary" data-act="connect">Choose shared folder…</button>' : '<div class="alert warn">This browser cannot open local folders. Use Microsoft Edge or Google Chrome on a computer.</div>'}
    </div>
    <div class="card"><h3>Just trying it out?</h3><p class="small">Demo mode keeps everything in this browser only. Nothing is shared.</p><button class="btn" data-act="demo">Use demo mode</button></div>
    <p class="small muted">Nothing is uploaded to GitHub or any other server. Documents are read inside your browser.</p></div>`;
}

function renderShell() {
  document.body.classList.remove('setup');
  $('#app').innerHTML = `<aside class="side">
      <div class="brand">IntelAgree<br><b>Template QA</b></div>
      <nav>
        <a href="#/" data-nav="home">Dashboard</a>
        <a href="#/runs" data-nav="runs">Test runs</a>
        <a href="#/new" data-nav="new">New test run</a>
        <a href="#/compare" data-nav="compare">Quick compare</a>
        <a href="#/insights" data-nav="insights">Insights &amp; RCA</a>
        <hr>
        <a href="#/workflows" data-nav="workflows">Workflows</a>
        <a href="#/people" data-nav="people">People &amp; roles</a>
        <a href="#/settings" data-nav="settings">Data folder</a>
      </nav>
      <div class="side-foot small">${S.store.kind === 'browser' ? '<span class="badge warn">Demo mode: this browser only</span>' : `Data: <b>${esc(S.store.label)}</b>`}</div>
    </aside>
    <div class="content">
      <header class="top"><div id="crumb"></div>
        <label class="me">Working as <select id="me-select">${meOptions()}</select></label></header>
      <main id="main"></main>
    </div>`;
}

function meOptions() {
  const names = S.people.people.map(p => p.name);
  if (S.me && !names.includes(S.me)) names.unshift(S.me);
  return `<option value="">— choose your name —</option>${names.map(n => `<option ${n === S.me ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__add">+ Add me…</option>`;
}

// ------------------------------------------------------------------ routing
async function router() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, id] = h.split('/');
  const q = Object.fromEntries(new URLSearchParams(h.split('?')[1] || ''));
  route = { name: (name || 'home').split('?')[0], params: { id: id?.split('?')[0], ...q } };
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === route.name || (route.name === 'run' && a.dataset.nav === 'runs') || (route.name === 'workflow' && a.dataset.nav === 'workflows')));
  if (route.name === 'workflow') openWorkflow(route.params.id);
  if (route.name === 'run') { main().innerHTML = '<p class="muted">Loading…</p>'; await openRun(route.params.id); }
  await render();
}

async function render() {
  closeModal();
  const m = main(); if (!m) return;
  const y = window.scrollY;
  try {
    switch (route.name) {
      case 'home': m.innerHTML = await dashboardView(); break;
      case 'runs': m.innerHTML = await runsView(); break;
      case 'new': m.innerHTML = newRunView(route.params); break;
      case 'run': m.innerHTML = runView(); break;
      case 'workflows': m.innerHTML = workflowsListView(); break;
      case 'workflow': m.innerHTML = workflowEditorView(); break;
      case 'people': m.innerHTML = peopleView(); break;
      case 'insights': m.innerHTML = await insightsView(); break;
      case 'compare': m.innerHTML = quickCompareView(); break;
      case 'settings': m.innerHTML = settingsView(); break;
      default: m.innerHTML = '<p>Page not found.</p>';
    }
  } catch (e) { console.error(e); m.innerHTML = `<div class="alert bad">Something went wrong: ${esc(e.message)}</div>`; }
  window.scrollTo(0, y);
}
const rerender = () => render();
const navigate = h => { if (location.hash === h) router(); else location.hash = h; };

// ------------------------------------------------------------------ events
function wireEvents() {
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.dataset.act;
    if (el.tagName === 'A') e.preventDefault();
    try { await handle(act, el); } catch (err) { console.error(err); toast(err.message, 'bad'); }
  });
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.bind) onWorkflowInput(el);
    if (el.dataset.draft && el.tagName !== 'SELECT' && el.type !== 'number') onDraftInput(el);
    if (el.dataset.qc) qc[el.dataset.qc] = el.value;
    if (el.dataset.qv) qc.values[el.dataset.qv] = el.value;
  });
  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.id === 'me-select') return chooseMe(el);
    if (el.dataset.bind) { const needs = onWorkflowInput(el); if (needs || el.dataset.bind === 'variants' || el.dataset.bind.startsWith('fields.')) rerender(); }
    if (el.dataset.draft && (el.tagName === 'SELECT' || el.type === 'number')) { onDraftInput(el); if (el.dataset.draft === 'workflowId' || el.dataset.draft.endsWith('variant')) rerender(); }
    if (el.dataset.person) { personChange(el); }
    if (el.dataset.qc === 'workflowId' || el.dataset.qc === 'runCase') { qcChange(el); }
  });
  window.addEventListener('beforeunload', e => { if (workflowDirty()) { e.preventDefault(); e.returnValue = ''; } });
}

async function chooseMe(el) {
  if (el.value === '__add') {
    const r = await ask({ title: 'Add yourself', fields: [{ name: 'name', label: 'Full name', required: true }, { name: 'email', label: 'Email' }] });
    if (r) {
      await reloadPeople();
      if (!S.people.people.some(p => p.name === r.name.trim())) S.people.people.push({ name: r.name.trim(), email: r.email || '', roles: [] });
      await savePeople();
      setMe(r.name.trim());
      toast('Added. Ask an admin to give you roles on People & roles.');
    }
    $('#me-select').innerHTML = meOptions();
    return rerender();
  }
  setMe(el.value);
  rerender();
}

async function handle(act, el) {
  if (act === 'close-modal') { closeModal(); if (el.getAttribute('href')) location.hash = el.getAttribute('href'); return; }
  if (act === 'connect') { S.store = await pickFolder(); return afterConnect(); }
  if (act === 'regrant') { S.store = await regrant(pendingHandle); return afterConnect(); }
  if (act === 'demo') { await rememberBrowserMode(); S.store = new Store(new BrowserBackend()); return afterConnect(); }
  if (act === 'disconnect') { await forgetStorage(); location.hash = ''; location.reload(); return; }
  if (act === 'demo-load') return loadDemo();
  if (act.startsWith('wf-') || act.startsWith('step-') || act.startsWith('item-') || act.startsWith('field-') || act.startsWith('ph-') || act.startsWith('anchor-')) return workflowAction(act, el, rerender, navigate);
  if (act.startsWith('draft-')) return draftAction(act, el, rerender, navigate);
  if (act.startsWith('person-') || act.startsWith('role-')) return peopleAction(act, el);
  if (act.startsWith('qc-')) return qcAction(act, el);
  if (act.startsWith('defect-') || act === 'export-csv') return insightsAction(act, el);
  return runAction(act, el, rerender);
}

// ------------------------------------------------------------------ dashboard
async function dashboardView() {
  const runs = await listRuns();
  const myRoles = S.people.people.find(p => p.name === S.me)?.roles || [];
  const waiting = [];
  for (const r of runs.filter(x => x.status === 'In progress')) {
    const i = r.steps.findIndex(s => !s.signoff); if (i < 0) continue;
    const s = r.workflow.steps[i];
    const mine = s.assignee ? s.assignee === S.me : myRoles.includes(s.role);
    waiting.push({ r, s, i, mine });
  }
  const mine = waiting.filter(w => w.mine);
  const openIssues = runs.reduce((n, r) => n + r.issues.filter(x => x.status === 'Open').length, 0);
  const card = w => `<tr><td><a href="#/run/${w.r.id}">${esc(w.r.templateName)}</a> <span class="muted small">${esc(w.r.templateVersion || '')}</span></td><td>Step ${w.i + 1}: ${esc(w.s.name)}</td><td>${esc(w.s.assignee || w.s.role)}</td><td>${fmtDay(w.r.createdAt)}</td></tr>`;
  return `<div class="page-head"><h2>Dashboard</h2><a class="btn primary" href="#/new">New test run</a></div>
   ${!S.me ? '<div class="alert warn">Choose your name at the top right. Checklist entries and sign-offs are recorded under it.</div>' : ''}
   ${S.store.kind === 'browser' && !runs.length ? '<div class="alert">Demo mode. <button class="btn sm" data-act="demo-load">Load a demo run with sample agreements</button></div>' : ''}
   <div class="kpis">
     <div class="kpi"><b>${mine.length}</b><span>Waiting on me</span></div>
     <div class="kpi"><b>${waiting.length}</b><span>Runs in progress</span></div>
     <div class="kpi"><b>${runs.filter(r => r.status === 'Approved').length}</b><span>Approved</span></div>
     <div class="kpi ${openIssues ? 'bad' : ''}"><b>${openIssues}</b><span>Open issues</span></div>
   </div>
   <h3>Waiting on me</h3>
   <table class="tbl"><thead><tr><th>Template</th><th>Current step</th><th>Owner</th><th>Started</th></tr></thead><tbody>${mine.map(card).join('') || '<tr><td colspan="4" class="muted">Nothing waiting on you.</td></tr>'}</tbody></table>
   <h3>All runs in progress</h3>
   <table class="tbl"><thead><tr><th>Template</th><th>Current step</th><th>Owner</th><th>Started</th></tr></thead><tbody>${waiting.map(card).join('') || '<tr><td colspan="4" class="muted">None.</td></tr>'}</tbody></table>`;
}

async function runsView() {
  const runs = await listRuns();
  const f = route.params.status || 'all';
  const shown = runs.filter(r => f === 'all' || r.status === f);
  const statuses = ['all', 'In progress', 'On hold', 'Approved', 'Cancelled'];
  return `<div class="page-head"><h2>Test runs</h2><a class="btn primary" href="#/new">New test run</a></div>
   <div class="row">${statuses.map(s => `<a class="pill ${s === f ? 'on' : ''}" href="#/runs?status=${encodeURIComponent(s)}">${s === 'all' ? 'All' : s}</a>`).join('')}</div>
   <table class="tbl"><thead><tr><th>Template</th><th>Workflow</th><th>Status</th><th>Progress</th><th>Issues</th><th>Started</th></tr></thead><tbody>
   ${shown.map(r => {
    const done = r.steps.filter(s => s.signoff).length;
    const open = r.issues.filter(x => x.status === 'Open').length;
    return `<tr><td><a href="#/run/${r.id}">${esc(r.templateName)}</a> <span class="muted small">${esc(r.templateVersion || '')}</span></td><td>${esc(r.workflow.name)}</td><td>${statusBadge(r.status)}</td>
      <td><div class="bar"><span style="width:${(done / r.steps.length) * 100}%"></span></div><span class="small muted">${done}/${r.steps.length} signed</span></td>
      <td>${open ? badge(`${open} open`, 'bad') : (r.issues.length ? badge(`${r.issues.length} resolved`, 'muted') : '')}</td><td>${fmtDay(r.createdAt)}<div class="small muted">${esc(r.createdBy)}</div></td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No runs.</td></tr>'}</tbody></table>`;
}

// ------------------------------------------------------------------ people
function peopleView() {
  const P = S.people;
  return `<div class="page-head"><h2>People &amp; roles</h2><button class="btn primary" data-act="person-save">Save</button></div>
   <p class="muted">Roles are used by workflow steps. Only people holding a step's role can sign it off. Keep at least two people per role so steps can be signed independently.</p>
   <h3>Roles</h3>
   <table class="tbl compact"><tbody>${P.roles.map((r, i) => `<tr><td><input data-person="role.${i}" value="${esc(r)}" class="wide"></td><td class="small muted">${P.people.filter(p => p.roles.includes(r)).length} people</td><td><button class="btn xs" data-act="role-del" data-i="${i}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('')}</tbody></table>
   <button class="btn sm" data-act="role-add">+ Add role</button>
   <h3 class="mt">People</h3>
   <div class="scroll-x"><table class="tbl compact"><thead><tr><th>Name</th><th>Email</th>${P.roles.map(r => `<th class="c small">${esc(r)}</th>`).join('')}<th></th></tr></thead><tbody>
   ${P.people.map((p, i) => `<tr><td><input data-person="p.${i}.name" value="${esc(p.name)}"></td><td><input data-person="p.${i}.email" value="${esc(p.email || '')}"></td>
     ${P.roles.map(r => `<td class="c"><input type="checkbox" data-person="p.${i}.role" data-role="${esc(r)}" ${p.roles.includes(r) ? 'checked' : ''}></td>`).join('')}
     <td><button class="btn xs" data-act="person-del" data-i="${i}" aria-label="Remove">${ICON.x}</button></td></tr>`).join('') || `<tr><td colspan="${P.roles.length + 3}" class="muted">No people yet.</td></tr>`}</tbody></table></div>
   <button class="btn sm" data-act="person-add">+ Add person</button>`;
}

function personChange(el) {
  const P = S.people;
  const [kind, i, prop] = el.dataset.person.split('.');
  if (kind === 'role') {
    const old = P.roles[+i]; const nu = el.value.trim();
    P.roles[+i] = nu;
    P.people.forEach(p => { p.roles = p.roles.map(r => (r === old ? nu : r)); });
  } else if (prop === 'role') {
    const p = P.people[+i]; const r = el.dataset.role;
    p.roles = el.checked ? [...new Set([...p.roles, r])] : p.roles.filter(x => x !== r);
  } else P.people[+i][prop] = el.value.trim();
}

async function peopleAction(act, el) {
  const P = S.people; const i = +el.dataset.i;
  if (act === 'role-add') P.roles.push('New role');
  if (act === 'role-del') { const r = P.roles[i]; P.roles.splice(i, 1); P.people.forEach(p => { p.roles = p.roles.filter(x => x !== r); }); }
  if (act === 'person-add') P.people.push({ name: '', email: '', roles: [] });
  if (act === 'person-del') P.people.splice(i, 1);
  if (act === 'person-save') {
    P.people = P.people.filter(p => p.name);
    try { await savePeople(); toast('Saved'); $('#me-select').innerHTML = meOptions(); }
    catch (e) { toast(e.message, 'bad'); await reloadPeople(); }
  }
  rerender();
}

// ------------------------------------------------------------------ insights / RCA
async function insightsView() {
  const runs = await listRuns();
  const defects = (await listDefects()).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const done = runs.filter(r => r.status !== 'Cancelled');
  const firstPass = done.filter(r => r.status === 'Approved' && !r.issues.length && r.steps.every(s => s.autoChecks.every(a => a.status === 'pass'))).length;
  const approved = done.filter(r => r.status === 'Approved').length;
  const tally = (arr) => { const m = new Map(); arr.forEach(k => m.set(k, (m.get(k) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
  const issuesByStep = tally(runs.flatMap(r => r.issues.map(x => r.workflow.steps.find(s => s.id === x.stepId)?.name || 'Unknown')));
  const rootCauses = tally([...runs.flatMap(r => r.issues.filter(x => x.rootCause).map(x => x.rootCause)), ...defects.map(d => d.rootCause)]);
  const failedItems = tally(runs.flatMap(r => r.steps.flatMap((s, i) => Object.values(s.results).flatMap(per => Object.entries(per).filter(([, v]) => v.r === 'fail').map(([id]) => r.workflow.steps[i].checklist.find(c => c.id === id)?.text || id)))));
  // Failures that a later step or the auto-compare found after an earlier reviewer had passed the same item.
  let laterCatches = 0;
  for (const r of runs) {
    for (const x of r.issues) {
      if (!x.itemId || !x.tcId) continue;
      const sIdx = r.workflow.steps.findIndex(s => s.id === x.stepId);
      const text = r.workflow.steps[sIdx]?.checklist.find(c => c.id === x.itemId)?.text;
      for (let k = 0; k < sIdx; k++) {
        const earlier = r.workflow.steps[k].checklist.find(c => c.text === text);
        if (earlier && r.steps[k].results[x.tcId]?.[earlier.id]?.r === 'pass') { laterCatches++; break; }
      }
    }
  }
  const acCats = tally(runs.flatMap(r => r.steps.flatMap(s => s.autoChecks.flatMap(a => a.findings.filter(f => f.severity === 'critical' || f.severity === 'major').map(f => f.category)))));
  const bars = (rows, unit = '') => rows.length ? `<table class="tbl compact bars">${rows.slice(0, 12).map(([k, n]) => `<tr><td>${esc(k)}</td><td class="barcell"><div class="hbar" style="width:${(n / rows[0][1]) * 100}%"></div></td><td class="num">${n}${unit}</td></tr>`).join('')}</table>` : '<p class="muted small">No data yet.</p>';
  return `<div class="page-head"><h2>Insights &amp; root cause analysis</h2><button class="btn" data-act="export-csv">Export all results (CSV)</button></div>
   <div class="kpis">
     <div class="kpi"><b>${done.length}</b><span>Runs</span></div>
     <div class="kpi"><b>${approved}</b><span>Approved</span></div>
     <div class="kpi"><b>${approved ? Math.round((firstPass / approved) * 100) : 0}%</b><span>Approved first time, no issues</span></div>
     <div class="kpi ${laterCatches ? 'warn' : ''}"><b>${laterCatches}</b><span>Errors an earlier reviewer had marked Pass</span></div>
     <div class="kpi ${defects.length ? 'bad' : ''}"><b>${defects.length}</b><span>Escaped to production</span></div>
   </div>
   <div class="grid2">
     <div class="card"><h4>Where errors were caught (issues by step)</h4>${bars(issuesByStep)}</div>
     <div class="card"><h4>Root causes</h4>${bars(rootCauses)}</div>
     <div class="card"><h4>Most-failed checklist items</h4>${bars(failedItems)}</div>
     <div class="card"><h4>Auto-compare findings (critical/major)</h4>${bars(acCats)}</div>
   </div>
   <div class="page-head mt"><h3>Escaped defects (found after approval)</h3><button class="btn" data-act="defect-add">Log escaped defect</button></div>
   <p class="muted small">Log every error found after a template was approved, such as one in an agreement already sent to a provider. Record which step and item should have caught it. This answers the CAP questions "why did each stage fail to identify it" and "what did each reviewer actually review".</p>
   <table class="tbl"><thead><tr><th>Found</th><th>Template / run</th><th>Defect</th><th>Should have been caught at</th><th>Root cause</th><th>Agreements affected</th></tr></thead><tbody>
   ${defects.map(d => `<tr><td>${fmtDay(d.at)}<div class="small muted">${esc(d.by)}</div></td><td>${d.runId ? `<a href="#/run/${d.runId}">${esc(d.runName)}</a>` : esc(d.runName || '')}</td><td>${esc(d.text)}</td><td>${esc(d.missedStep)}${d.missedSigner ? `<div class="small muted">signed by ${esc(d.missedSigner)}</div>` : ''}</td><td>${esc(d.rootCause)}</td><td class="num">${esc(d.affected || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">None logged.</td></tr>'}</tbody></table>`;
}

async function insightsAction(act) {
  const runs = await listRuns();
  if (act === 'defect-add') {
    const approved = runs.filter(r => r.status === 'Approved');
    const names = ['(not tested in this tool)', ...approved.map(r => `${r.templateName} ${r.templateVersion || ''} [${fmtDay(r.createdAt)}]`)];
    const r = await ask({ title: 'Log escaped defect', fields: [
      { name: 'run', label: 'Approved run it came from', type: 'select', options: names, value: names[0] },
      { name: 'text', label: 'What was wrong?', type: 'textarea', required: true },
      { name: 'step', label: 'Step that should have caught it (name)', required: true },
      { name: 'rootCause', label: 'Root cause', type: 'select', options: ROOT_CAUSES, value: ROOT_CAUSES[0] },
      { name: 'affected', label: 'Number of agreements affected' },
    ] });
    if (!r) return;
    const idx = names.indexOf(r.run) - 1;
    const run = idx >= 0 ? approved[idx] : null;
    const stepIdx = run ? run.workflow.steps.findIndex(s => s.name.toLowerCase() === r.step.trim().toLowerCase()) : -1;
    await saveDefect({ id: uid('def'), at: nowIso(), by: S.me, runId: run?.id || '', runName: run ? run.templateName : r.run, text: r.text, missedStep: r.step, missedSigner: stepIdx >= 0 ? run.steps[stepIdx].signoff?.name || '' : '', rootCause: r.rootCause, affected: r.affected });
    toast('Defect logged'); return rerender();
  }
  if (act === 'export-csv') {
    const q = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const rows = [['Run', 'Template', 'Version', 'Workflow', 'Run status', 'Step', 'Signed by', 'Test case', 'Variant', 'Checklist item', 'Result', 'Marked by', 'Marked at', 'Note']];
    for (const r of runs) r.workflow.steps.forEach((s, i) => {
      for (const tc of r.testCases) for (const it of s.checklist) {
        if (!itemApplies(it, tc)) continue;
        const v = r.steps[i].results[tc.id]?.[it.id];
        rows.push([r.id, r.templateName, r.templateVersion, r.workflow.name, r.status, s.name, r.steps[i].signoff?.name || '', tc.label, tc.variant, it.text, v?.r || '', v?.by || '', v?.at || '', v?.note || '']);
      }
    });
    download(`intelagree-qa-results-${new Date().toISOString().slice(0, 10)}.csv`, rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  }
}

// ------------------------------------------------------------------ quick compare
const qc = { workflowId: '', values: {}, variant: '', template: null, generated: null, runCase: '', runs: null };

function quickCompareView() {
  const wfs = S.workflows.filter(w => !w.archived);
  if (!qc.workflowId) qc.workflowId = wfs[0]?.id;
  const wf = wfs.find(w => w.id === qc.workflowId) || wfs[0];
  if (!qc.variant) qc.variant = wf.variants[0];
  return `<div class="page-head"><h2>Quick compare</h2></div>
  <p class="muted">Check any generated agreement on its own: a test, or a <b>real production agreement</b> before it goes out. Enter the values from the IntelAgree request and contracting board, then load the agreement. Nothing is saved.</p>
  <div class="card"><div class="grid3">
    <label class="field">Workflow <select data-qc="workflowId">${wfs.map(w => `<option value="${w.id}" ${w.id === wf.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
    <label class="field">Variant <select data-qc="variant">${wf.variants.map(v => `<option ${v === qc.variant ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    <div class="field">Fill values from a run's test case <button class="btn sm" data-act="qc-from-run">Choose…</button></div>
  </div>
  <div class="grid2">${wf.fields.map(f => `<label class="field">${esc(f.label)} <input data-qv="${f.key}" value="${esc(qc.values[f.key] || '')}"></label>`).join('')}</div></div>
  <div class="row">
    <button class="btn" data-act="qc-template">${qc.template ? `Business template: ${esc(qc.template.name)}` : 'Load business template (.docx/.pdf)…'}</button>
    <button class="btn primary" data-act="qc-run">Load generated agreement (.docx) and check…</button></div>
  <div id="qc-out" class="mt"></div>`;
}

function qcChange(el) {
  if (el.dataset.qc === 'workflowId') { qc.workflowId = el.value; qc.variant = ''; rerender(); }
}

async function qcAction(act) {
  const wf = S.workflows.find(w => w.id === qc.workflowId);
  qc.variant = $('[data-qc="variant"]')?.value || qc.variant;
  if (act === 'qc-template') {
    const [f] = await pickFiles({ accept: '.docx,.pdf' }); if (!f) return;
    try { qc.template = { name: f.name, doc: await extractFile(f) }; toast('Template loaded'); rerender(); } catch (e) { toast(e.message, 'bad'); }
  }
  if (act === 'qc-from-run') {
    const runs = (await listRuns()).filter(r => r.workflowId === wf.id);
    const opts = runs.flatMap(r => r.testCases.map(tc => ({ label: `${r.templateName} ${r.templateVersion || ''} · ${tc.label} (${tc.variant})`, tc })));
    if (!opts.length) return toast('No runs for this workflow yet.', 'warn');
    const r = await ask({ title: 'Use test case values', fields: [{ name: 'c', label: 'Test case', type: 'select', options: opts.map(o => o.label), value: opts[0].label }] });
    if (!r) return;
    const o = opts.find(x => x.label === r.c);
    qc.values = { ...o.tc.values }; qc.variant = o.tc.variant; rerender();
  }
  if (act === 'qc-run') {
    const [f] = await pickFiles({ accept: '.docx' }); if (!f) return;
    try {
      const generated = await extractFile(f);
      const testCase = { id: 'qc', label: 'Entered values', variant: qc.variant, values: { ...qc.values } };
      const res = compareAgreement({ generated, template: qc.template?.doc || null, workflow: wf, testCase, allTestCases: [], fileName: f.name });
      $('#qc-out').innerHTML = renderCompareReport(res, { title: `Result: ${esc(f.name)}`, meta: `Checked ${fmtDate(nowIso())} by ${esc(S.me || 'unknown')}` });
    } catch (e) { toast(e.message, 'bad'); }
  }
}

// ------------------------------------------------------------------ settings / demo
function settingsView() {
  return `<div class="page-head"><h2>Data folder</h2></div>
   <div class="card"><p>Storage: <b>${S.store.kind === 'browser' ? 'This browser only (demo mode)' : 'Shared folder'}</b> ${S.store.kind === 'folder' ? `<code>${esc(S.store.label)}</code>` : ''}</p>
   <p class="small muted">Folder layout: <code>config/</code> (workflows, people), <code>runs/</code> (one JSON file per test run), <code>evidence/&lt;run&gt;/</code> (uploaded agreements, templates, reports), <code>defects/</code>. SharePoint version history keeps every earlier copy of each file.</p>
   <button class="btn" data-act="disconnect">Disconnect / switch folder</button></div>`;
}

async function loadDemo() {
  try {
    const [cases, tmpl] = await Promise.all([fetch('samples/demo-test-cases.json').then(r => r.json()), fetch('samples/business-template-LEAD-Fee-Reduction.docx').then(r => r.blob())]);
    if (!S.me) { setMe('Demo User'); }
    const { newRun } = await import('./model.js');
    const { saveRun, saveEvidence } = await import('./state.js');
    const wf = S.workflows.find(w => /LEAD/.test(w.name)) || S.workflows[0];
    const run = newRun({ workflow: wf, templateName: 'LEAD Fee Reduction Agreement (demo)', templateVersion: 'PY2027 v1', by: S.me, testCases: cases });
    run.reason = 'Demo: sample agreements are in the samples/ folder of the repo';
    const path = await saveEvidence(run.id, 'business-template-LEAD-Fee-Reduction.docx', tmpl);
    run.businessTemplate = { name: 'business-template-LEAD-Fee-Reduction.docx', path, by: S.me, at: nowIso() };
    await saveRun(run);
    modal(`<h3>Demo run created</h3><p>Download the sample agreements from the repo's <code>samples/</code> folder:</p>
      <ul><li><a href="samples/generated-TC1-correct.docx" download>generated-TC1-correct.docx</a>: passes</li>
      <li><a href="samples/generated-TC1-wrong-attribute.docx" download>generated-TC1-wrong-attribute.docx</a>: last season's error (party name in the ACO signature block)</li>
      <li><a href="samples/generated-TC2-multiple-errors.docx" download>generated-TC2-multiple-errors.docx</a>: several errors</li></ul>
      <p>Open the run, sign off steps 1–2 under different names, then upload these at step 3 against TC1 and TC2.</p>
      <div class="row end"><a class="btn primary" href="#/run/${run.id}" data-act="close-modal">Open demo run</a></div>`);
  } catch (e) { toast(`Could not load the demo files: ${e.message}`, 'bad'); }
}

boot();
