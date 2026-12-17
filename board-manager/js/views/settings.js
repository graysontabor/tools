/* Settings: your name, data folder, checklist templates, backup/restore. */
import { store, mutate, userName, setUserName, replaceData, normalize, saveNow, emptyData, hasUnsaved } from '../state.js';
import * as storage from '../storage.js';
import { appActions } from '../app.js';
import { esc, uid, toast, confirmDialog, $, $$, ZONES, todayISO, ICON } from '../utils.js';

export function render(el) {
  const s = store.data.settings;
  const meta = store.data.meta;
  el.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1></div></div>
    <div class="grid cols-2">
      <div class="card">
        <h3>You</h3>
        <label class="field"><span>Your name (signs emails and minutes; shown to coworkers when you save)</span>
          <input type="text" id="user" value="${esc(userName())}"></label>
        <label class="field" style="margin-top:12px"><span>Default time zone for new meetings</span>
          <select id="tz">${Object.entries(ZONES).map(([k, v]) => `<option value="${k}" ${k === s.defaultTimeZone ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>

      <div class="card">
        <h3>Data folder</h3>
        <dl class="kv small">
          <dt>Folder</dt><dd>${esc(storage.folderName() || 'n/a')}</dd>
          <dt>Data file</dt><dd><code>${storage.DATA_FILE}</code></dd>
          <dt>Last saved</dt><dd>${meta.savedAt ? `${new Date(meta.savedAt).toLocaleString()} by ${esc(meta.savedBy)}` : 'n/a'}</dd>
          <dt>Revision</dt><dd>${meta.rev || 0}</dd>
        </dl>
        <div class="row" style="margin-top:12px">
          <button class="btn" id="reload" ${storage.isDemo() ? 'disabled' : ''}>Reload from folder</button>
          <button class="btn" id="change">Switch folder…</button>
        </div>
        <div id="recent"></div>
        <hr class="sep">
        <div class="row">
          <button class="btn" id="export">Download backup (.json)</button>
          <label class="btn">Restore from backup…<input type="file" id="import" accept=".json" hidden></label>
        </div>
        <p class="small muted" style="margin-top:8px">A copy is also saved automatically each day in the folder's <i>backups</i> subfolder.</p>
      </div>
    </div>

    <div class="grid cols-2" style="margin-top:16px">
      ${templateCard('prepChecklist', 'Prep checklist template')}
      ${templateCard('followupChecklist', 'Follow-up checklist template')}
    </div>
    <p class="small muted" style="margin-top:8px">Templates apply to meetings created from now on. Items marked <i>auto</i> are ticked by the app when you do that step. You can rename them, but deleting them removes the automation.</p>
  `;

  $('#user', el).onchange = e => { setUserName(e.target.value.trim()); toast('Saved'); };
  $('#tz', el).onchange = e => mutate(d => { d.settings.defaultTimeZone = e.target.value; });

  $('#reload', el).onclick = async () => {
    replaceData(await storage.load() || emptyData());
    store.status = 'saved';
    toast('Reloaded');
  };
  const switchTo = async pick => {
    if (storage.isDemo()) { location.reload(); return; }
    try {
      const h = await pick();
      if (!(await storage.hasPermission(h, true))) return toast('Permission was not granted', 'error');
      if (hasUnsaved()) await saveNow();
      await appActions.openFolder(h);
      toast(`Now using folder "${h.name}"`);
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); }
  };
  $('#change', el).onclick = () => switchTo(storage.pickFolder);
  renderRecent($('#recent', el), switchTo);
  $('#export', el).onclick = () => {
    storage.download(`board-data-backup-${todayISO()}.json`, new Blob([JSON.stringify(store.data, null, 2)], { type: 'application/json' }));
  };
  $('#import', el).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.companies || !data.meetings) throw new Error('This does not look like a Board Manager backup.');
      if (!(await confirmDialog('Replace ALL current data with this backup? (Today\'s automatic backup keeps a copy of the current data.)', 'Replace'))) return;
      const rev = store.data.meta.rev;
      replaceData(normalize(data));
      store.data.meta.rev = rev;            // keep revision so the save isn't flagged as a conflict
      mutate(() => {});
      toast('Backup restored');
    } catch (err) { toast(err.message, 'error'); }
  };

  // Checklist template editing
  $$('[data-tpl]', el).forEach(card => {
    const key = card.dataset.tpl;
    card.oninput = e => {
      const i = e.target.dataset.idx;
      if (i != null) mutate(d => { d.settings[key][i].label = e.target.value; }, { render: false });
    };
    card.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const i = Number(b.dataset.idx);
      if (b.dataset.do === 'add') mutate(d => d.settings[key].push({ key: null, label: 'New step' }));
      if (b.dataset.do === 'del') mutate(d => d.settings[key].splice(i, 1));
      if (b.dataset.do === 'up' && i > 0) mutate(d => { const l = d.settings[key]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; });
    };
  });
}

/** Other data folders opened on this computer, e.g. one per team's SharePoint site. */
async function renderRecent(box, switchTo) {
  const current = storage.getDirHandle();
  const others = [];
  for (const h of await storage.getRecentFolders()) if (!current || !(await h.isSameEntry(current).catch(() => false))) others.push(h);
  if (!others.length || !box.isConnected) return;
  box.innerHTML = `<p class="small muted" style="margin:12px 0 6px">Other data folders you've used on this computer:</p>
    ${others.map((h, i) => `<div class="row" style="margin-bottom:6px">
      <span>${esc(h.name)}</span>
      <button class="btn sm" data-open="${i}">Open</button>
      <button class="btn sm ghost" data-forget="${i}">Remove from list</button></div>`).join('')}`;
  box.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.open) switchTo(async () => others[b.dataset.open]);
    if (b.dataset.forget) { await storage.forgetRecent(others[b.dataset.forget]); b.parentElement.remove(); }
  };
}

function templateCard(key, title) {
  const list = store.data.settings[key];
  return `<div class="card" data-tpl="${key}">
    <div class="card-head"><h3>${title}</h3><button class="btn sm" data-do="add">+ Step</button></div>
    ${list.map((it, i) => `<div class="row" style="margin-bottom:6px;flex-wrap:nowrap">
      <input type="text" class="inline-input" data-idx="${i}" value="${esc(it.label)}">
      ${it.key ? '<span class="small muted">auto</span>' : ''}
      <button class="btn sm ghost" data-do="up" data-idx="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="btn sm ghost danger" data-do="del" data-idx="${i}" aria-label="Remove">${ICON.x}</button>
    </div>`).join('')}
  </div>`;
}
