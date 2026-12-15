// App shell: storage connection, routing, home, issues, quick compare, settings and demo data.
import { S, setMe, initData, list, load, save, addPerson, peopleNames } from './state.js';
import { FolderBackend, Store, BrowserBackend, restoreStorage, pickFolder, regrant, rememberBrowserMode, forgetStorage } from './storage.js';
import { uid, nowIso, ROOT_CAUSES, waitingOn, planAttributes, compareProfile, newTemplate, newTest, starterScript } from './model.js';
import { esc, $, toast, ask, closeModal, modal, fmtDate, fmtDay, badge, pickFiles } from './ui.js';
import * as T from './templates.js';
import * as SC from './scripts.js';
import * as TS from './test.js';
import { findSpots, highlightedText, checkAttributed } from './prep.js';
import { extractFile, extractDocx } from './extract.js';
import { compareAgreement } from './compare.js';
import { renderCompareReport } from './report.js';

const main = () => $('#main');
let pendingHandle = null;
let route = { name: 'home', params: {} };
const ACTIONS = { ...T.actions, ...SC.actions, ...TS.actions };

// ------------------------------------------------------------------ boot
async function boot() {
  wireEvents();
  const r = await restoreStorage();
  if (r.store) { S.store = r.store; await afterConnect(); }
  else { pendingHandle = r.needsPermission || null; renderSetup(); }
}

async function afterConnect() {
  try { await initData(); await T.loadAttrSuggestions(); }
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
    <p>Prepare contract templates, then have the team test them step by step and sign off.</p>
    ${pendingHandle ? `<div class="card"><h3>Reconnect to “${esc(pendingHandle.name)}”</h3><p>Your browser needs your OK again to use the shared folder.</p><button class="btn primary big" data-act="regrant">Reconnect</button></div>` : ''}
    <div class="card"><h3>Connect the team's SharePoint folder</h3>
      <ol>
        <li>In SharePoint, open the team's QA data folder and click <b>Sync</b> (or <b>Add shortcut to My files</b>). It then shows up in File Explorer under your company's OneDrive.</li>
        <li>Click the button below and choose that folder. Everything is saved there, and OneDrive shares it with the team.</li>
      </ol>
      ${supported ? '<button class="btn primary big" data-act="connect">Choose the shared folder…</button>' : '<div class="alert warn">This browser cannot open folders. Use Microsoft Edge or Google Chrome on a computer.</div>'}
    </div>
    <div class="card"><h3>Just trying it out?</h3><p class="small">Demo mode keeps everything in this browser only. Nothing is shared.</p><button class="btn" data-act="demo">Use demo mode</button></div>
    <p class="small muted">Nothing is uploaded to GitHub or any other server. Documents are read inside your browser.</p></div>`;
}

function renderShell() {
  document.body.classList.remove('setup');
  $('#app').innerHTML = `<aside class="side">
      <div class="brand">IntelAgree<br><b>Template QA</b></div>
      <nav>
        <a href="#/" data-nav="home">Home</a>
        <a href="#/templates" data-nav="templates">Templates</a>
        <a href="#/scripts" data-nav="scripts">Testing scripts</a>
        <a href="#/issues" data-nav="issues">Issues</a>
        <hr><span class="nav-label">More</span>
        <a href="#/compare" data-nav="compare">Quick compare</a>
        <a href="#/settings" data-nav="settings">Data folder</a>
      </nav>
      <div class="side-foot small">${S.store.kind === 'browser' ? '<span class="badge warn">Demo mode: this browser only</span>' : `Data: <b>${esc(S.store.label)}</b>`}</div>
    </aside>
    <div class="content">
      <header class="top"><span></span><label class="me">I am <select id="me-select">${meOptions()}</select></label></header>
      <main id="main"></main>
    </div>`;
}

function meOptions() {
  const names = peopleNames();
  if (S.me && !names.includes(S.me)) names.unshift(S.me);
  return `<option value="">Choose your name</option>${names.map(n => `<option ${n === S.me ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__add">+ Add my name…</option>`;
}

// ------------------------------------------------------------------ routing
const NAV_OF = { template: 'templates', script: 'scripts', test: 'home' };
async function router() {
  if (SC.scriptDirty() && route.name === 'script' && !location.hash.startsWith(`#/script/${route.params.id}`)) {
    if (!(await ask({ title: 'Leave without saving?', body: 'Your changes to this script are not saved yet.', okText: 'Leave without saving', danger: true }))) { history.back(); return; }
    await SC.openScript(''); // forget the unsaved copy
  }
  const h = location.hash.replace(/^#\/?/, '');
  const [name, id] = h.split('?')[0].split('/');
  route = { name: name || 'home', params: { id } };
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === (NAV_OF[route.name] || route.name)));
  if (route.name === 'template') await T.openTemplate(id);
  if (route.name === 'script') await SC.openScript(id);
  if (route.name === 'test') await TS.openTest(id);
  await render();
}

async function render() {
  closeModal();
  const m = main(); if (!m) return;
  const y = window.scrollY;
  try {
    const views = {
      home: homeView, templates: T.templatesView, template: T.templateView, scripts: SC.scriptsView, script: SC.scriptView,
      test: TS.testView, issues: issuesView, compare: quickCompareView, settings: settingsView,
    };
    m.innerHTML = views[route.name] ? await views[route.name]() : '<p>Page not found. <a href="#/">Go home</a></p>';
  } catch (e) { console.error(e); m.innerHTML = `<div class="alert bad">Something went wrong: ${esc(e.message)}</div>`; }
  window.scrollTo(0, y);
}
const ctx = { rerender: () => render() };

// ------------------------------------------------------------------ events
function wireEvents() {
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    if (el.tagName === 'A' && el.dataset.act !== 'close-modal') e.preventDefault();
    try { await handle(el.dataset.act, el); } catch (err) { console.error(err); toast(err.message, 'bad'); }
  });
  document.addEventListener('input', e => { T.onInput(e.target) || SC.onInput(e.target) || TS.onInput(e.target) || onQcInput(e.target); });
  document.addEventListener('change', async e => {
    const el = e.target;
    try {
      if (el.id === 'me-select') return await chooseMe(el);
      if ('addName' in el.dataset) return await chooseMe(el);
      if (SC.onChangeAct(el, ctx)) return;
      if (el.dataset.sc && SC.needsRedraw(el)) render();
      if (el.dataset.qc === 'templateId') { qc.templateId = el.value; qc.values = {}; render(); }
    } catch (err) { toast(err.message, 'bad'); }
  });
  document.addEventListener('submit', async e => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    try { (await T.onSubmit(form, ctx)) || (await TS.onSubmit(form, ctx)); } catch (err) { toast(err.message, 'bad'); }
  });
  window.addEventListener('beforeunload', e => { if (SC.scriptDirty()) { e.preventDefault(); e.returnValue = ''; } });
}

async function chooseMe(el) {
  if (el.value === '__add') {
    const r = await ask({ title: 'Add your name', fields: [{ name: 'name', label: 'Your full name', required: true }], okText: 'Add' });
    if (r?.name.trim()) { await addPerson(r.name.trim()); setMe(r.name.trim()); toast(`Welcome, ${r.name.trim()}`); }
  } else setMe(el.value);
  $('#me-select').innerHTML = meOptions();
  render();
}

async function handle(act, el) {
  if (act === 'close-modal') { closeModal(); return; }
  if (act === 'connect') { S.store = await pickFolder(); return afterConnect(); }
  if (act === 'regrant') { S.store = await regrant(pendingHandle); return afterConnect(); }
  if (act === 'demo') { await rememberBrowserMode(); S.store = new Store(new BrowserBackend()); return afterConnect(); }
  if (act === 'disconnect') { await forgetStorage(); location.hash = ''; location.reload(); return; }
  if (act === 'demo-load') return loadDemo();
  if (act.startsWith('issue-')) return issueAction(act, el);
  if (act.startsWith('qc-')) return qcAction(act);
  if (ACTIONS[act]) return ACTIONS[act](el, ctx);
  console.warn('Unknown action', act);
}

// ------------------------------------------------------------------ home
async function homeView() {
  if (!S.me) {
    return `<div class="card hero-card"><h2>Welcome</h2><p class="lead">First, tell the tool who you are. Your name is recorded on everything you check off and sign.</p>
      <label class="field">Your name <select data-add-name>${meOptions()}</select></label></div>`;
  }
  const [tests, issues, templates] = await Promise.all([list('tests'), list('issues'), list('templates')]);
  const open = tests.filter(t => !t.signoff);
  const forMe = open.filter(t => { const w = waitingOn(t); return !w || w.toLowerCase() === S.me.toLowerCase(); });
  const openIssues = issues.filter(x => x.status === 'Open').length;
  const card = t => `<a class="task" href="#/test/${t.id}">
      <span class="task-main"><b>${esc(t.script.name)}</b><span class="muted">Testing ${esc(t.template ? `${t.template.name}, version ${t.template.version}` : '')}</span>
      <span class="small muted">${t.status === 'Not started' ? 'Not started' : `On step ${Math.min(t.stepIdx + 1, t.script.steps.length)} of ${t.script.steps.length}`}${t.stepIdx >= t.script.steps.length ? ', ready to sign' : ''}</span></span>
      <span class="btn primary big">${t.status === 'Not started' ? 'Start' : 'Continue'}</span></a>`;
  return `<h2>Hello, ${esc(S.me.split(' ')[0])}</h2>
    ${S.store.kind === 'browser' && !templates.length ? '<div class="alert">Demo mode. <button class="btn sm" data-act="demo-load">Load a demo template and script</button></div>' : ''}
    <h3>Waiting for you</h3>
    ${forMe.length ? `<div class="tasks">${forMe.map(card).join('')}</div>` : '<div class="empty">Nothing is waiting for you right now.</div>'}
    <h3 class="mt">Set up testing</h3>
    <div class="grid2">
      <a class="card link-card" href="#/templates"><b>Prepare a template</b><span class="muted">Upload a rough draft, choose the attributes, then check the attributed version.</span></a>
      <a class="card link-card" href="#/scripts"><b>Write a testing script</b><span class="muted">Write the steps and checks, then send the script to teammates.</span></a>
    </div>
    <p class="muted">${open.length - forMe.length > 0 ? `${open.length - forMe.length} other test${open.length - forMe.length === 1 ? ' is' : 's are'} waiting on teammates. ` : ''}${openIssues ? `<a href="#/issues">${openIssues} open issue${openIssues === 1 ? '' : 's'}</a>` : 'No open issues.'}</p>`;
}

// ------------------------------------------------------------------ issues
async function issuesView() {
  const issues = await list('issues');
  const open = issues.filter(x => x.status === 'Open');
  const closed = issues.filter(x => x.status !== 'Open');
  const tally = new Map();
  closed.forEach(x => tally.set(x.rootCause, (tally.get(x.rootCause) || 0) + 1));
  const causes = [...tally].sort((a, b) => b[1] - a[1]);
  const row = x => `<tr><td>${fmtDay(x.at)}<div class="small muted">${esc(x.by)}</div></td>
    <td>${x.source === 'later' ? badge('Found after sign-off', 'warn') : `${x.testId ? `<a href="#/test/${x.testId}">${esc(x.scriptName)}</a>` : esc(x.scriptName)}<div class="small muted">${esc(x.stepTitle)}</div>`}</td>
    <td>${x.checkText ? `<div class="small muted">${esc(x.checkText)}</div>` : ''}${esc(x.text)}</td><td>${esc(x.template || '')}</td>
    <td>${x.status === 'Open' ? '<button class="btn sm" data-act="issue-close" data-id="' + x.id + '">Close…</button>' : `${esc(x.fix)}<div class="small muted">${esc(x.rootCause)} · closed by ${esc(x.closedBy)}</div>`}</td></tr>`;
  const table = rows => `<table class="tbl"><thead><tr><th>Raised</th><th>Where</th><th>What was wrong</th><th>Template</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
  return `<div class="page-head"><div><h2>Issues</h2><p class="muted lead">Every No answer on a test becomes an issue. Close it once it is fixed and re-tested.</p></div>
      <button class="btn" data-act="issue-later">Log a problem found after sign-off</button></div>
    <h3>Open (${open.length})</h3>${open.length ? table(open.map(row).join('')) : '<div class="empty">No open issues.</div>'}
    ${causes.length ? `<h3 class="mt">Root causes so far</h3><table class="tbl compact bars">${causes.map(([k, n]) => `<tr><td>${esc(k)}</td><td class="barcell"><div class="hbar" style="width:${(n / causes[0][1]) * 100}%"></div></td><td class="num">${n}</td></tr>`).join('')}</table>` : ''}
    ${closed.length ? `<details class="mt"><summary>Closed (${closed.length})</summary>${table(closed.map(row).join(''))}</details>` : ''}`;
}

async function issueAction(act, el) {
  if (act === 'issue-close') {
    const x = await load('issues', el.dataset.id);
    const r = await ask({ title: 'Close issue', body: esc(x.text), fields: [{ name: 'fix', label: 'What was fixed, and how was it re-tested?', type: 'textarea', required: true }, { name: 'rootCause', label: 'Root cause', type: 'select', options: ROOT_CAUSES, value: ROOT_CAUSES[0] }], okText: 'Close issue' });
    if (!r) return;
    Object.assign(x, { status: 'Closed', fix: r.fix, rootCause: r.rootCause, closedBy: S.me, closedAt: nowIso() });
    await save('issues', x);
  }
  if (act === 'issue-later') {
    const tpls = (await list('templates')).filter(t => t.validated).map(T.templateLabel);
    const r = await ask({ title: 'Log a problem found after sign-off', body: 'For an error found later, such as in an agreement already sent to a provider.', fields: [
      { name: 'template', label: 'Template', type: 'select', options: [...tpls, 'Not tested in this tool'], value: tpls[0] },
      { name: 'text', label: 'What was wrong?', type: 'textarea', required: true },
      { name: 'step', label: 'Which test step should have caught it?', required: true },
      { name: 'rootCause', label: 'Root cause', type: 'select', options: ROOT_CAUSES, value: ROOT_CAUSES[0] },
      { name: 'affected', label: 'How many agreements were affected?' }] });
    if (!r) return;
    await save('issues', { id: uid('iss'), source: 'later', template: r.template, scriptName: '', stepTitle: r.step, checkText: '', text: `${r.text}${r.affected ? ` (${r.affected} agreements affected)` : ''}`, rootCause: r.rootCause, by: S.me, at: nowIso(), createdAt: nowIso(), status: 'Open' });
  }
  toast('Saved'); render();
}

// ------------------------------------------------------------------ quick compare
const qc = { templateId: '', values: {} };
function onQcInput(el) { if (el.dataset.qv) qc.values[el.dataset.qv] = el.value; }

async function quickCompareView() {
  const tpls = await T.validatedTemplates();
  if (!tpls.length) return '<h2>Quick compare</h2><div class="empty">Validate a template first. <a href="#/templates">Go to templates</a></div>';
  const tpl = tpls.find(t => t.id === qc.templateId) || tpls[0];
  qc.templateId = tpl.id;
  return `<div class="page-head"><h2>Quick compare</h2></div>
  <p class="muted">Check any generated agreement against a validated template, such as a <b>real agreement</b> before it goes out. Type the values from the IntelAgree request, then load the agreement. Nothing is saved.</p>
  <div class="card"><label class="field">Template <select data-qc="templateId">${tpls.map(t => `<option value="${t.id}" ${t.id === tpl.id ? 'selected' : ''}>${esc(T.templateLabel(t))}</option>`).join('')}</select></label>
  <div class="grid2">${planAttributes(tpl).map(a => `<label class="field"><code>${esc(a)}</code><input data-qv="${esc(a)}" value="${esc(qc.values[a] || '')}"></label>`).join('')}</div></div>
  <button class="btn primary big" data-act="qc-run">Load the agreement (.docx) and check…</button>
  <div id="qc-out" class="mt"></div>`;
}

async function qcAction(act) {
  if (act !== 'qc-run') return;
  const [f] = await pickFiles({ accept: '.docx' }); if (!f) return;
  const tpl = await load('templates', qc.templateId);
  const blob = await S.store.readFile(tpl.attributed.path);
  const [template, generated] = await Promise.all([extractFile(new File([blob], tpl.attributed.name)), extractFile(f)]);
  const profile = compareProfile(planAttributes(tpl), tpl.name);
  const res = compareAgreement({ generated, template, workflow: profile, testCase: { id: 'qc', label: 'the values entered', variant: profile.variant, values: { ...qc.values } }, allTestCases: [], fileName: f.name });
  $('#qc-out').innerHTML = renderCompareReport(res, { title: `Result: ${esc(f.name)}`, meta: `Checked ${fmtDate(nowIso())} by ${esc(S.me || 'unknown')}` });
}

// ------------------------------------------------------------------ settings / demo
function settingsView() {
  return `<div class="page-head"><h2>Data folder</h2></div>
   <div class="card"><p>Storage: <b>${S.store.kind === 'browser' ? 'This browser only (demo mode)' : 'Shared folder'}</b> ${S.store.kind === 'folder' ? `<code>${esc(S.store.label)}</code>` : ''}</p>
   <p class="small muted">Folders: <code>templates/</code>, <code>scripts/</code>, <code>tests/</code> and <code>issues/</code> (one file per record), and <code>files/</code> (uploaded drafts, templates, agreements and attachments). Records from the earlier version of this tool (<code>runs/</code>, <code>evidence/</code>) are left as they were. SharePoint version history keeps every earlier copy of each file.</p>
   <button class="btn" data-act="disconnect">Disconnect or switch folder</button></div>`;
}

// The same decisions a template builder would make for the sample draft.
const DEMO_PLAN = { '[ACO NAME]': '$Legal Entity Name', '[PARTICIPANT NAME]': '$party name', '[MODEL]': '$CMS Model', 2027: '$Performance Year', 'January 1, 2027': '$Effective Date', 'Participant notice address': '$Notice Address' };
const DEMO_BLANKS = ['$TIN', '$ACO Signer', '$ACO Signer Title', '$Party Signer', '$Party Signer Title'];

async function loadDemo() {
  try {
    const get = f => fetch(`samples/${f}`).then(r => { if (!r.ok) throw new Error(f); return r.blob(); });
    const [draft, attributed, values] = await Promise.all([get('draft-LEAD-Fee-Reduction.docx'), get('business-template-LEAD-Fee-Reduction.docx'), fetch('samples/demo-test-values.json').then(r => r.json())]);
    const buf = await draft.arrayBuffer();
    const doc = await extractDocx(buf);
    const highlights = await highlightedText(buf);
    const tpl = newTemplate({ name: 'LEAD Fee Reduction Agreement (demo)', version: 1, by: S.me });
    const blanks = [...DEMO_BLANKS];
    tpl.plan = findSpots(doc.body, { keywords: tpl.keywords, highlights }).map(c => (DEMO_PLAN[c.text] ? { ...c, decision: 'attr', attribute: DEMO_PLAN[c.text] } : c.kind === 'Blank' ? { ...c, decision: 'attr', attribute: blanks.shift() } : { ...c, decision: 'text' }));
    const put = async (name, blob) => { const path = `files/templates/${tpl.id}/${name}`; await S.store.writeFile(path, blob); return { name, path, by: S.me, at: nowIso() }; };
    tpl.draft = { ...(await put('draft-LEAD-Fee-Reduction.docx', draft)), text: doc.body, highlights };
    tpl.attributed = await put('business-template-LEAD-Fee-Reduction.docx', attributed);
    tpl.check = { ...checkAttributed(doc.body, (await extractDocx(await attributed.arrayBuffer())).body, tpl.plan), file: tpl.attributed, at: nowIso(), by: S.me, tries: 1 };
    tpl.planDone = true;
    tpl.validated = { name: S.me, note: '', at: nowIso() };
    await save('templates', tpl);
    const script = { ...starterScript(S.me), name: 'LEAD Fee Reduction Agreement test (demo)', templateId: tpl.id, testValues: values };
    await save('scripts', script);
    await save('tests', newTest({ script, template: tpl, assignee: '', by: S.me }));
    await T.loadAttrSuggestions();
    await render();
    modal(`<h3>Demo loaded</h3><p>A validated demo template, a testing script and one test waiting for anyone are ready.</p>
      <p>To try preparing a template yourself, download these sample files:</p>
      <ul><li><a href="samples/draft-LEAD-Fee-Reduction.docx" download>Rough draft</a></li>
      <li><a href="samples/business-template-LEAD-Fee-Reduction.docx" download>Attributed version, correct</a></li>
      <li><a href="samples/attributed-with-mistakes-LEAD-Fee-Reduction.docx" download>Attributed version with two mistakes</a></li></ul>
      <p>For the agreement check in step 3 of the test: <a href="samples/generated-TC1-correct.docx" download>a correct agreement</a> and <a href="samples/generated-TC1-wrong-attribute.docx" download>one with the wrong name in the ACO signature block</a>.</p>
      <div class="row end"><button class="btn primary" data-act="close-modal">Done</button></div>`);
  } catch (e) { toast(`Could not load the demo files: ${e.message}`, 'bad'); }
}

boot();
