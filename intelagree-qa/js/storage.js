// Storage layer.
// Two backends share one interface:
//   FolderBackend  - a local folder picked by the user. Point it at the OneDrive-synced copy of the
//                    SharePoint folder and every record is written to SharePoint by the sync client.
//                    Uses the File System Access API (Microsoft Edge / Google Chrome on desktop).
//   BrowserBackend - stores everything in this browser only (IndexedDB). For demos and training.
// Nothing is ever sent to GitHub or any other server.

const DB_NAME = 'intelagree-qa';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(store, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const s = tx.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then(r => { result = r; });
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function kvGet(key) {
  try { return await idb('kv', 'readonly', s => reqP(s.get(key))); } catch { return undefined; }
}
export async function kvSet(key, val) {
  try { await idb('kv', 'readwrite', s => s.put(val, key)); } catch { /* storage unavailable */ }
}

function splitPath(path) { return path.split('/').filter(Boolean); }

export class FolderBackend {
  constructor(handle) { this.handle = handle; this.kind = 'folder'; this.label = handle.name; }

  static supported() { return typeof window !== 'undefined' && 'showDirectoryPicker' in window; }

  async dir(parts, create) {
    let d = this.handle;
    for (const p of parts) d = await d.getDirectoryHandle(p, { create });
    return d;
  }
  async fileHandle(path, create) {
    const parts = splitPath(path);
    const name = parts.pop();
    const d = await this.dir(parts, create);
    return d.getFileHandle(name, { create });
  }
  async readText(path) {
    try { const fh = await this.fileHandle(path, false); return await (await fh.getFile()).text(); }
    catch (e) { if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null; throw e; }
  }
  async readFile(path) {
    try { const fh = await this.fileHandle(path, false); return await fh.getFile(); }
    catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  }
  async writeBlob(path, data) {
    const fh = await this.fileHandle(path, true);
    const w = await fh.createWritable();
    await w.write(data);
    await w.close();
  }
  async list(dirPath) {
    try {
      const d = await this.dir(splitPath(dirPath), false);
      const out = [];
      for await (const [name, h] of d.entries()) if (h.kind === 'file') out.push(name);
      return out.sort();
    } catch (e) { if (e.name === 'NotFoundError') return []; throw e; }
  }
  async remove(path) {
    const parts = splitPath(path); const name = parts.pop();
    try { const d = await this.dir(parts, false); await d.removeEntry(name); } catch { /* already gone */ }
  }
}

export class BrowserBackend {
  constructor() { this.kind = 'browser'; this.label = 'This browser only (demo)'; }
  async readText(path) {
    const v = await idb('files', 'readonly', s => reqP(s.get(path)));
    if (v == null) return null;
    return typeof v === 'string' ? v : await v.text();
  }
  async readFile(path) {
    const v = await idb('files', 'readonly', s => reqP(s.get(path)));
    if (v == null) return null;
    return v instanceof Blob ? new File([v], path.split('/').pop()) : new File([v], path.split('/').pop());
  }
  async writeBlob(path, data) { await idb('files', 'readwrite', s => s.put(data, path)); }
  async list(dirPath) {
    const prefix = dirPath.replace(/\/?$/, '/');
    const keys = await idb('files', 'readonly', s => reqP(s.getAllKeys()));
    return keys.filter(k => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
      .map(k => k.slice(prefix.length)).sort();
  }
  async remove(path) { await idb('files', 'readwrite', s => s.delete(path)); }
}

// ---- Store: JSON helpers on top of a backend ----
export class Store {
  constructor(backend) { this.b = backend; }
  get kind() { return this.b.kind; }
  get label() { return this.b.label; }

  async readJSON(path) {
    const t = await this.b.readText(path);
    if (t == null) return null;
    try { return JSON.parse(t); } catch { throw new Error(`File is not valid JSON: ${path}`); }
  }
  async writeJSON(path, obj) { await this.b.writeBlob(path, JSON.stringify(obj, null, 2)); }
  async listJSON(dir) {
    const names = (await this.b.list(dir)).filter(n => n.endsWith('.json'));
    const out = [];
    for (const n of names) {
      try {
        const o = await this.readJSON(`${dir}/${n}`);
        // OneDrive keeps a clash as a copy like "<id>-LAPTOP.json"; listing it would show the record twice.
        if (o && o.id && n !== `${o.id}.json`) { console.warn(`Skipped ${dir}/${n}: a sync copy of ${o.id}.json`); continue; }
        if (o) out.push(o);
      }
      catch (e) { console.warn(e); }
    }
    return out;
  }
  writeFile(path, blob) { return this.b.writeBlob(path, blob); }
  readFile(path) { return this.b.readFile(path); }
  remove(path) { return this.b.remove(path); }

  // Optimistic concurrency: refuse to overwrite a record someone else saved since we loaded it.
  async saveRecord(path, obj) {
    const current = await this.readJSON(path);
    if (current && obj._rev != null && current._rev !== obj._rev) {
      const err = new Error(`${current._savedBy || 'Someone'} saved this record at ${current._savedAt || 'an unknown time'} after you opened it. Reload to see their changes, then redo yours.`);
      err.code = 'CONFLICT';
      throw err;
    }
    obj._rev = (obj._rev || 0) + 1;
    obj._savedAt = new Date().toISOString();
    await this.writeJSON(path, obj);
    return obj;
  }
}

export async function rememberFolder(handle) { await kvSet('dirHandle', handle); await kvSet('mode', 'folder'); }
export async function rememberBrowserMode() { await kvSet('mode', 'browser'); }
export async function forgetStorage() { await kvSet('mode', null); await kvSet('dirHandle', null); }

// Returns {store} if usable now, {needsPermission: handle} if a click is required, or {} if unset.
export async function restoreStorage() {
  const mode = await kvGet('mode');
  if (mode === 'browser') return { store: new Store(new BrowserBackend()) };
  if (mode === 'folder') {
    const handle = await kvGet('dirHandle');
    if (!handle) return {};
    try {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') return { store: new Store(new FolderBackend(handle)) };
      return { needsPermission: handle };
    } catch { return {}; }
  }
  return {};
}

export async function pickFolder() {
  const handle = await window.showDirectoryPicker({ id: 'intelagree-qa', mode: 'readwrite' });
  await rememberFolder(handle);
  return new Store(new FolderBackend(handle));
}

export async function regrant(handle) {
  const perm = await handle.requestPermission({ mode: 'readwrite' });
  if (perm !== 'granted') throw new Error('Permission to the folder was not granted.');
  return new Store(new FolderBackend(handle));
}
