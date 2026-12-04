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

/** Checks (and optionally requests) read/write permission on a folder. */
export async function hasPermission(handle, request = false) {
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  if (request && (await handle.requestPermission(opts)) === 'granted') return true;
  return false;
}

/** Opens the folder picker. Must be called from a button click. */
export async function pickFolder() {
  const handle = await window.showDirectoryPicker({ id: 'board-manager', mode: 'readwrite' });
  await idbSet('dir', handle);
  return handle;
}

export function useFolder(handle) { dirHandle = handle; demoMode = false; }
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
  if (!force) {
    const remote = await remoteInfo();
    if (remote && remote.rev !== baseRev) throw new ConflictError(remote);
  }
  data.meta = data.meta || {};
  data.meta.rev = (force ? Math.max(baseRev, (await remoteInfo())?.rev || 0) : baseRev) + 1;
  data.meta.savedBy = userName || 'Unknown';
  data.meta.savedAt = new Date().toISOString();
  await writeText(dirHandle, DATA_FILE, JSON.stringify(data, null, 2));
  baseRev = data.meta.rev;
  await dailyBackup(data);
}

/** Keeps one backup copy per day in a "backups" subfolder. */
async function dailyBackup(data) {
  try {
    const backups = await dirHandle.getDirectoryHandle('backups', { create: true });
    const day = new Date().toISOString().slice(0, 10);
    await writeText(backups, `board-data-${day}.json`, JSON.stringify(data, null, 2));
  } catch (e) { console.warn('Backup failed', e); }
}

/* ---------- Writing generated documents (decks, minutes) ---------- */

/**
 * Saves a Blob into a sub-path of the data folder, e.g. ["Meetings","Acme","2026-12-10"].
 * In demo mode (or if it fails) the file is downloaded instead.
 * Returns a human-readable path, or null if it was downloaded.
 */
export async function saveDocument(pathParts, fileName, blob) {
  if (!demoMode && dirHandle) {
    try {
      let dir = dirHandle;
      for (const part of pathParts) dir = await dir.getDirectoryHandle(safeName(part), { create: true });
      const fh = await dir.getFileHandle(safeName(fileName), { create: true });
      const w = await fh.createWritable();
      await w.write(blob);
      await w.close();
      return [dirHandle.name, ...pathParts.map(safeName), safeName(fileName)].join(' / ');
    } catch (e) {
      console.warn('Could not save into folder, downloading instead', e);
    }
  }
  download(fileName, blob);
  return null;
}

/* ---------- Templates (per company) ---------- */

const memoryFiles = new Map();   // used in demo mode instead of the folder

/** Saves a template file under Templates/<company>/ and returns the path parts to remember. */
export async function saveTemplate(companyFolder, fileName, blob) {
  const parts = ['Templates', safeName(companyFolder)];
  if (demoMode || !dirHandle) { memoryFiles.set([...parts, fileName].join('/'), blob); return { parts, name: fileName }; }
  let dir = dirHandle;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
  const fh = await dir.getFileHandle(safeName(fileName), { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
  return { parts, name: safeName(fileName) };
}

/** Reads a saved template ({parts, name}) → ArrayBuffer, or null if it's missing. */
export async function readTemplate(ref) {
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
