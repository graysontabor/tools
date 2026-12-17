/* =========================================================
   storage.js: reads and writes the data file.

   All data lives in ONE file, "board-data.json", inside a folder
   you choose (ideally a SharePoint/OneDrive folder synced to your
   computer). Nothing is sent to GitHub or any server.

   Uses the browser's File System Access API (Chrome and Edge).
   ========================================================= */

export const DATA_FILE = 'board-data.json';
const IDB_NAME = 'board-manager';
const IDB_STORE = 'handles';

let dirHandle = null;     // the folder the user picked
let demoMode = false;     // true = sample data kept in memory only
let baseRev = 0;          // revision number of the file when we last loaded/saved it

export function isSupported() {
  return 'showDirectoryPicker' in window;
}
export function isDemo() { return demoMode; }
export function folderName() { return demoMode ? 'Demo (not saved)' : (dirHandle ? dirHandle.name : null); }
export function getDirHandle() { return dirHandle; }

/* ---------- Remember the chosen folder between visits (IndexedDB) ---------- */
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbSet(key, value) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
async function idbGet(key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
}

/** Returns the remembered folder handle (or null). Does not ask for permission. */
export async function getRememberedFolder() {
  try { return (await idbGet('dir')) || null; } catch { return null; }
}

/** Data folders opened before on this computer, most recent first (teams can each keep their own). */
export async function getRecentFolders() {
  try { return (await idbGet('recent')) || []; } catch { return []; }
}
async function remember(handle) {
  const recent = [handle];
  for (const h of await getRecentFolders()) {
    if (recent.length < 8 && !(await h.isSameEntry(handle).catch(() => false))) recent.push(h);
  }
  await idbSet('recent', recent);
  await idbSet('dir', handle);
}
export async function forgetRecent(handle) {
  const keep = [];
  for (const h of await getRecentFolders()) if (!(await h.isSameEntry(handle).catch(() => false))) keep.push(h);
  await idbSet('recent', keep);
}

/** Checks (and optionally requests) read/write permission on a folder. */
export async function hasPermission(handle, request = false) {
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  if (request && (await handle.requestPermission(opts)) === 'granted') return true;
  return false;
}

/** Opens the folder picker. Must be called from a button click. */
export async function pickFolder() {
  return window.showDirectoryPicker({ id: 'board-manager', mode: 'readwrite' });
}

export function useFolder(handle) { dirHandle = handle; demoMode = false; remember(handle).catch(() => {}); }

/* ---------- A company's own folder for decks and minutes ----------
   Folder handles can't be shared through board-data.json, so each person
   links the company's SharePoint folder once on their own computer. */
export async function getCompanyFolder(companyId) {
  try { return (await idbGet('docs:' + companyId)) || null; } catch { return null; }
}
/** Opens the folder picker. Must be called from a button click. */
export async function linkCompanyFolder(companyId) {
  const handle = await window.showDirectoryPicker({ id: 'bm-docs-' + companyId, mode: 'readwrite' });
  await idbSet('docs:' + companyId, handle);
  return handle;
}
export async function unlinkCompanyFolder(companyId) { await idbSet('docs:' + companyId, null); }
export function useDemo() { dirHandle = null; demoMode = true; }

export async function forgetFolder() {
  dirHandle = null;
  await idbSet('dir', null);
}

/* ---------- Read / write the data file ---------- */

async function readFileJson() {
  try {
    const fh = await dirHandle.getFileHandle(DATA_FILE);
    const text = await (await fh.getFile()).text();
    return text.trim() ? JSON.parse(text) : null;
  } catch (e) {
    if (e.name === 'NotFoundError') return null;
    throw e;
  }
}

async function writeText(dir, name, text) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

/** Loads data from the folder. Returns null if the folder has no data file yet. */
export async function load() {
  if (demoMode) return null;
  const data = await readFileJson();
  baseRev = data?.meta?.rev || 0;
  return data;
}

/** Peeks at the file on disk to see if someone else saved a newer version. */
export async function remoteInfo() {
  if (demoMode || !dirHandle) return null;
  const data = await readFileJson();
  if (!data) return null;
  return { rev: data.meta?.rev || 0, savedBy: data.meta?.savedBy, savedAt: data.meta?.savedAt, data };
}

export class ConflictError extends Error {
  constructor(remote) { super('The data file was changed by someone else.'); this.remote = remote; }
}

/**
 * Saves data. If someone else saved since we loaded, throws ConflictError
 * (unless force=true, which overwrites their changes).
 */
export async function save(data, userName, force = false) {
  if (demoMode) return;
  const remote = await remoteInfo();
  if (!force && remote && remote.rev !== baseRev) throw new ConflictError(remote);
  if (remote) await dailyBackup(remote.data);   // before today's first change
  data.meta = data.meta || {};
  data.meta.rev = (force ? Math.max(baseRev, remote?.rev || 0) : baseRev) + 1;
  data.meta.savedBy = userName || 'Unknown';
  data.meta.savedAt = new Date().toISOString();
  await writeText(dirHandle, DATA_FILE, JSON.stringify(data, null, 2));
  baseRev = data.meta.rev;
}

/** Keeps one backup per day in a "backups" subfolder: the data as it was before that day's first change.
    It is never overwritten later that day, so a mistake can always be undone from it. */
async function dailyBackup(data) {
  try {
    const backups = await dirHandle.getDirectoryHandle('backups', { create: true });
    const name = `board-data-${new Date().toISOString().slice(0, 10)}.json`;
    try { await backups.getFileHandle(name); return; } catch (e) { if (e.name !== 'NotFoundError') throw e; }
    await writeText(backups, name, JSON.stringify(data, null, 2));
  } catch (e) { console.warn('Backup failed', e); }
}

/* ---------- Writing generated documents (decks, minutes) ---------- */

/**
 * Saves a Blob into a sub-path of the data folder (or of `root`, a company's own folder),
 * e.g. ["Meetings","Acme","2026-12-10"].
 * In demo mode (or if it fails) the file is downloaded instead.
 * Returns a human-readable path, or null if it was downloaded.
 */
export async function saveDocument(pathParts, fileName, blob, root = dirHandle) {
  if (!demoMode && root) {
    try {
      const ref = await writeNewFile(pathParts, fileName, blob, root);
      return [root.name, ...ref.parts, ref.name].join(' / ');
    } catch (e) {
      console.warn('Could not save into folder, downloading instead', e);
    }
  }
  download(fileName, blob);
  return null;
}

/* ---------- Files kept in the folder (templates, uploaded documents) ----------
   SAFETY RULE: the app never overwrites or deletes a file in your folder.
   New files that would clash with an existing name get " (2)", " (3)"… added. */

const memoryFiles = new Map();   // used in demo mode instead of the folder

/** Finds a name that doesn't exist yet in a folder: "Minutes.docx" → "Minutes (2).docx" */
async function freeName(dir, name) {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; i < 1000; i++) {
    const candidate = i === 1 ? name : `${base} (${i})${ext}`;
    try { await dir.getFileHandle(candidate); } catch (e) { if (e.name === 'NotFoundError') return candidate; throw e; }
  }
  throw new Error('Too many files with the same name');
}

/**
 * Writes a NEW file under the data folder (sub-folders are created as needed).
 * Returns { parts, name }: remember this to read the file later.
 */
export async function writeNewFile(pathParts, fileName, blob, root = dirHandle) {
  const parts = pathParts.map(safeName);
  if (demoMode || !root) {
    let name = safeName(fileName), i = 2;
    while (memoryFiles.has([...parts, name].join('/'))) name = safeName(fileName).replace(/(\.[^.]+)?$/, ` (${i++})$1`);
    memoryFiles.set([...parts, name].join('/'), blob);
    return { parts, name };
  }
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
  const name = await freeName(dir, safeName(fileName));
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
  return { parts, name };
}

/** Saves a company template as a new dated file (older templates stay in the folder). */
export async function saveTemplate(companyFolder, fileName, blob) {
  const dot = fileName.lastIndexOf('.');
  const dated = `${fileName.slice(0, dot)} ${new Date().toISOString().slice(0, 10)}${fileName.slice(dot)}`;
  return writeNewFile(['Templates', companyFolder], dated, blob);
}

/** Reads a file saved earlier ({ parts, name }) → ArrayBuffer, or null if it's missing. */
export async function readFile(ref) {
  if (!ref) return null;
  try {
    if (demoMode || !dirHandle) {
      const b = memoryFiles.get([...ref.parts, ref.name].join('/'));
      return b ? b.arrayBuffer() : null;
    }
    let dir = dirHandle;
    for (const part of ref.parts) dir = await dir.getDirectoryHandle(part);
    return await (await (await dir.getFileHandle(ref.name)).getFile()).arrayBuffer();
  } catch (e) {
    if (e.name === 'NotFoundError') return null;
    throw e;
  }
}
export const readTemplate = readFile;

/** Copies the current data file into backups/ with a label (e.g. before upgrading its format). */
export async function backupCopy(data, label) {
  if (demoMode || !dirHandle) return;
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  await writeNewFile(['backups'], `board-data-${label}-${stamp}.json`, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
}

/** Opens a file picker and returns the chosen File (or null if cancelled). */
export function pickFile(accept) {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files[0] || null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

export function download(fileName, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = safeName(fileName);
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function safeName(s) {
  return String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
}
