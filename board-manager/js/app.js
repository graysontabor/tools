/* =========================================================
   app.js: starts the app, connects the data folder,
   routes between pages, and shows the save status.
   ========================================================= */

import * as storage from './storage.js';
import { store, subscribe, onStatus, replaceData, normalize, emptyData, saveNow, hasUnsaved, userName, setUserName, isNewerData, SCHEMA } from './state.js';
import { $, $$, esc, toast } from './utils.js';
import { sampleData } from './sample-data.js';

import * as dashboard from './views/dashboard.js';
import * as meetings from './views/meetings.js';
import * as meetingDetail from './views/meeting-detail.js';
import * as companies from './views/companies.js';
import * as people from './views/people.js';
import * as settings from './views/settings.js';

/* ---------- Routes: URL hash → view ---------- */
const routes = [
  { pattern: /^#?\/?$/, view: dashboard, nav: 'dashboard' },
  { pattern: /^#\/meetings\/?$/, view: meetings, nav: 'meetings' },
  { pattern: /^#\/meetings\/([^/?]+)/, view: meetingDetail, nav: 'meetings' },
  { pattern: /^#\/companies\/?$/, view: companies, nav: 'companies', fn: 'renderList' },
  { pattern: /^#\/companies\/([^/?]+)/, view: companies, nav: 'companies', fn: 'renderDetail' },
  { pattern: /^#\/people\/?$/, view: people, nav: 'people', fn: 'renderList' },
  { pattern: /^#\/people\/([^/?]+)/, view: people, nav: 'people', fn: 'renderDetail' },
  { pattern: /^#\/settings/, view: settings, nav: 'settings' },
];

let ready = false;

function render() {
  if (!ready) return;
  const hash = location.hash || '#/';
  const route = routes.find(r => r.pattern.test(hash)) || routes[0];
  const match = hash.match(route.pattern);
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === route.nav));
  const scroll = window.scrollY;
  const app = $('#app');
  app.onclick = app.onchange = app.oninput = null;   // clear handlers left by the previous page
  (route.view[route.fn || 'render'])(app, match[1] ? decodeURIComponent(match[1]) : null);
  window.scrollTo(0, scroll);
}

/* ---------- Save status (top right) + conflict banner ---------- */
function renderStatus() {
  const el = $('#save-status');
  const where = storage.folderName();
  const labels = {
    idle: `Folder: ${where}`, saved: `Saved to ${where}`, pending: 'Saving…', saving: 'Saving…',
    error: 'Not saved', conflict: 'Not saved', demo: 'Demo mode: changes are not saved', readonly: 'Read-only',
  };
  el.textContent = ready ? (storage.isDemo() ? labels.demo : labels[store.status] || '') : '';
  el.dataset.status = store.readOnly ? 'readonly' : store.status || '';

  const banner = $('#banner');
  if (store.readOnly && ready) {
    banner.innerHTML = `<div class="banner error"><span>This data was saved by a newer version of Board Manager. To protect it, this page won't save changes.
      Refresh the page (Ctrl+F5) to load the latest version.</span><button class="btn sm" id="c-refresh">Refresh</button></div>`;
    $('#c-refresh').onclick = () => location.reload(true);
  } else if (store.status === 'conflict') {
    const r = store.conflict;
    banner.innerHTML = `<div class="banner warn">
      <span><b>${esc(r?.savedBy || 'Someone')}</b> saved changes at ${r?.savedAt ? new Date(r.savedAt).toLocaleTimeString() : 'just now'}
      after you opened the app. Your latest change has <b>not</b> been saved.</span>
      <span class="row"><button class="btn sm" id="c-reload">Load their version (discard mine)</button>
      <button class="btn sm danger" id="c-force">Keep mine (overwrite theirs)</button></span></div>`;
    $('#c-reload').onclick = reloadFromDisk;
    $('#c-force').onclick = () => saveNow(true);
  } else if (store.status === 'error') {
    banner.innerHTML = `<div class="banner error"><span>Could not save: ${esc(store.lastError?.message || 'unknown error')}.
      Is the folder still available (e.g. OneDrive running)?</span><button class="btn sm" id="c-retry">Retry</button></div>`;
    $('#c-retry').onclick = () => saveNow();
  } else if (storage.isDemo() && ready) {
    banner.innerHTML = `<div class="banner info"><span>You're exploring sample data. Nothing is saved.</span>
      <button class="btn sm" id="c-exit">Connect a real folder</button></div>`;
    $('#c-exit').onclick = () => { location.hash = '#/'; location.reload(); };
  } else banner.innerHTML = '';
}

async function reloadFromDisk() {
  const d = await storage.load();
  store.readOnly = isNewerData(d);
  replaceData(d || emptyData());
  store.status = store.readOnly ? 'readonly' : 'saved';
  renderStatus();
  toast('Loaded the latest version from the folder');
}

/* ---------- Pick up coworkers' changes automatically ---------- */
let polling = null;
function startPolling() {
  if (polling) return;
  polling = setInterval(async () => {
    if (storage.isDemo() || hasUnsaved() || document.hidden) return;
    try {
      const remote = await storage.remoteInfo();
      if (remote && remote.rev !== store.data.meta.rev) {
        // Don't yank the page out from under someone who is typing or has a dialog open
        const busy = $('#modal-root').children.length || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
        if (busy) return;
        await reloadFromDisk();
        toast(`Updated with changes from ${remote.savedBy || 'a coworker'}`);
      }
    } catch (e) { console.warn('Polling failed', e); }
  }, 20000);
}

/* ---------- Opening data ---------- */
async function openFolder(handle) {
  storage.useFolder(handle);
  const data = await storage.load();
  // Safety: never let an older copy of the app save over data from a newer one
  store.readOnly = isNewerData(data);
  // Before upgrading an older data file to the new format, keep an untouched copy in backups/
  const upgrading = data && !store.readOnly && (data.meta?.schema || 1) < SCHEMA;
  if (upgrading) await storage.backupCopy(JSON.parse(JSON.stringify(data)), `before-upgrade-v${SCHEMA}`);
  replaceData(normalize(data));
  if (upgrading) await saveNow();   // write the upgraded format right away
  ready = true;
  if (!data) await saveNow(true);   // first time: create board-data.json
  store.status = store.readOnly ? 'readonly' : 'saved';
  render(); renderStatus();
  startPolling();
}

function openDemo() {
  storage.useDemo();
  replaceData(sampleData());
  ready = true;
  render(); renderStatus();
}

/* ---------- Welcome / connect screen ---------- */
async function showWelcome() {
  const supported = storage.isSupported();
  const recent = supported ? await storage.getRecentFolders() : [];
  const remembered = recent[0] || (supported ? await storage.getRememberedFolder() : null);
  const others = recent.slice(1);
  $('#app').innerHTML = `
    <div class="welcome">
      <h1>Board Manager</h1>
      <p class="muted">Track boards, members and every meeting from prep to approved minutes.</p>
      <div class="card stack">
        ${supported ? `
          <label class="field"><span>Your name (shown to coworkers when you save)</span>
            <input type="text" id="w-name" value="${esc(userName())}" placeholder="e.g. Jordan Lee"></label>
          ${remembered ? `<button class="btn primary" id="w-reconnect">Reconnect to “${esc(remembered.name)}”</button>` : ''}
          ${others.map((h, i) => `<button class="btn" data-recent="${i}">Open “${esc(h.name)}”</button>`).join('')}
          <button class="btn ${remembered ? '' : 'primary'}" id="w-pick">${remembered ? 'Choose another data folder…' : 'Choose data folder…'}</button>
          <div class="small muted">
            <b>Where should the folder be?</b>
            <ol>
              <li>For just you: any folder on your computer.</li>
              <li>To share with coworkers: a SharePoint or OneDrive folder that is synced to your computer
                (in SharePoint, click <i>Sync</i> or <i>Add shortcut to My files</i>). Each coworker syncs the same folder and picks it here.</li>
              <li>Teams that keep their ACO data in different SharePoint sites each use their own folder.
                Folders you've opened before are listed above, so you can switch between them.</li>
            </ol>
            The app saves a single file, <code>board-data.json</code>, plus daily backups, decks and minutes into that folder.
            Board data never goes to GitHub.
          </div>
        ` : `
          <p><b>This browser can't open folders.</b> Please use <b>Google Chrome</b> or <b>Microsoft Edge</b> on a computer.</p>
        `}
        <hr class="sep">
        <button class="btn ghost" id="w-demo">Explore with sample data (nothing is saved)</button>
      </div>
    </div>`;

  const saveName = () => { const n = $('#w-name')?.value.trim(); if (n) setUserName(n); return n; };
  $('#w-demo').onclick = openDemo;
  if (!supported) return;
  const reconnect = async h => {
    if (!saveName()) return toast('Please enter your name first', 'error');
    if (await storage.hasPermission(h, true).catch(() => false)) openFolder(h).catch(fail);
    else toast('Permission was not granted, or the folder is no longer available', 'error');
  };
  if (remembered) $('#w-reconnect').onclick = () => reconnect(remembered);
  $$('[data-recent]').forEach(b => b.onclick = () => reconnect(others[b.dataset.recent]));
  $('#w-pick').onclick = async () => {
    if (!saveName()) return toast('Please enter your name first', 'error');
    try { openFolder(await storage.pickFolder()).catch(fail); }
    catch (e) { if (e.name !== 'AbortError') fail(e); }
  };
}

function fail(e) {
  console.error(e);
  toast('Could not open the data file: ' + e.message, 'error');
}

/* ---------- Start ---------- */
async function boot() {
  subscribe(render);
  onStatus(renderStatus);
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
  window.addEventListener('beforeunload', e => { if (hasUnsaved()) { e.preventDefault(); e.returnValue = ''; } });

  if (new URLSearchParams(location.search).has('demo')) return openDemo();

  // If the browser still has permission for the last folder, open it straight away.
  const remembered = storage.isSupported() ? await storage.getRememberedFolder() : null;
  if (remembered && userName() && await storage.hasPermission(remembered, false).catch(() => false)) {
    return openFolder(remembered).catch(e => { fail(e); showWelcome(); });
  }
  showWelcome();
}

/* Exposed for the Settings page */
export const appActions = { reloadFromDisk, renderStatus, openFolder };

boot();
