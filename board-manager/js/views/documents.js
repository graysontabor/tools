/* =========================================================
   documents.js: named document copies attached to a board member
   or a company. Files are stored in the data folder under
     Documents / Board Members / <name> /   or
     Documents / Companies / <name> /
   and listed on the record. Click a name to download it.

   Removing a document only takes it off the list: the file stays
   in the folder (the app never deletes files).
   ========================================================= */

import { store, mutate, person, company, userName } from '../state.js';
import { esc, uid, modal, confirmDialog, toast, fmtDateShort, todayISO, $, $$, ICON } from '../utils.js';
import * as storage from '../storage.js';

const owner = (kind, id) => kind === 'person' ? person(id) : company(id);
const folderFor = (kind, rec) => ['Documents', kind === 'person' ? 'Board Members' : 'Companies', rec.name || 'Unnamed'];

function size(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return Math.round(n / 1024) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}
const icon = name => {
  const ext = (name.split('.').pop() || '').toLowerCase();
  return { pdf: 'PDF', doc: 'DOC', docx: 'DOC', xls: 'XLS', xlsx: 'XLS', csv: 'CSV', ppt: 'PPT', pptx: 'PPT', png: 'IMG', jpg: 'IMG', jpeg: 'IMG' }[ext] || 'FILE';
};

/** The "Documents" card. kind: 'person' | 'company'. */
export function documentsCard(kind, id) {
  const rec = owner(kind, id);
  const docs = [...(rec?.documents || [])].sort((a, b) => (b.uploadedOn || '').localeCompare(a.uploadedOn || ''));
  return `<div class="card" data-docs="${kind}:${id}">
    <div class="card-head"><h3>Documents <span class="small muted">(${docs.length})</span></h3>
      <button class="btn sm primary" data-doc-action="upload">+ Upload document</button></div>
    ${docs.length ? `<div class="table-wrap"><table class="docs">
      <thead><tr><th>Name</th><th>File</th><th class="nowrap">Uploaded</th><th>Size</th><th></th></tr></thead>
      <tbody>${docs.map(d => `<tr>
        <td><a href="#" data-doc-action="download" data-id="${d.id}" class="doc-link"><span class="file-badge">${icon(d.originalName || d.file?.name || '')}</span>${esc(d.title)}</a>
          ${d.notes ? `<div class="small muted">${esc(d.notes)}</div>` : ''}</td>
        <td class="small muted">${esc(d.originalName || d.file?.name)}</td>
        <td class="nowrap small">${fmtDateShort(d.uploadedOn)}${d.uploadedBy ? `<div class="muted">${esc(d.uploadedBy)}</div>` : ''}</td>
        <td class="nowrap small muted">${size(d.size)}</td>
        <td class="actions"><button class="btn sm ghost" data-doc-action="edit" data-id="${d.id}">Rename</button>
          <button class="btn sm ghost danger" data-doc-action="remove" data-id="${d.id}" title="Remove from list (file stays in the folder)">${ICON.x}</button></td>
      </tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">No documents yet. Upload W-9s, agreements, bios, signed minutes and so on.</div>`}
  </div>`;
}

/** Wires up the buttons inside every documents card on the page. Call after rendering. */
export function bindDocuments(root) {
  $$('[data-docs]', root).forEach(card => {
    const [kind, id] = card.dataset.docs.split(':');
    card.onclick = async e => {
      const b = e.target.closest('[data-doc-action]');
      if (!b) return;
      e.preventDefault();
      const rec = owner(kind, id);
      const doc = rec.documents.find(d => d.id === b.dataset.id);
      switch (b.dataset.docAction) {
        case 'upload': return uploadDialog(kind, id);
        case 'download': return downloadDoc(doc);
        case 'edit': return editDialog(kind, id, doc);
        case 'remove':
          if (await confirmDialog(`Remove “${doc.title}” from this record? The file itself stays in your folder (${[...doc.file.parts, doc.file.name].join(' / ')}).`, 'Remove')) {
            mutate(() => { const r = owner(kind, id); r.documents = r.documents.filter(d => d.id !== doc.id); });
          }
      }
    };
  });
}

function uploadDialog(kind, id) {
  const rec = owner(kind, id);
  modal({
    title: `Upload document: ${rec.name}`,
    saveLabel: 'Upload',
    body: `<div class="stack">
      <label class="field"><span>File</span><input type="file" name="file"></label>
      <label class="field"><span>Name for this document</span><input type="text" name="title" placeholder="e.g. 2026 W-9, Board Member Agreement"></label>
      <label class="field"><span>Notes (optional)</span><input type="text" name="notes" placeholder="e.g. Signed 3/14/2026"></label>
      <p class="small muted">A copy is saved in your data folder under <i>${esc(folderFor(kind, rec).join(' / '))}</i>.</p>
    </div>`,
    onOpen(form) {
      form.file.onchange = () => {
        const f = form.file.files[0];
        if (f && !form.title.value) form.title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      };
    },
    async onSave(form) {
      const f = form.file.files[0];
      const title = form.title.value.trim();
      if (!f) { toast('Choose a file', 'error'); return false; }
      if (!title) { toast('Give the document a name', 'error'); return false; }
      try {
        const ext = f.name.includes('.') ? f.name.slice(f.name.lastIndexOf('.')) : '';
        const file = await storage.writeNewFile(folderFor(kind, rec), `${todayISO()} ${title}${ext}`, f);
        mutate(() => owner(kind, id).documents.push({
          id: uid('doc_'), title, notes: form.notes.value.trim(), file, originalName: f.name,
          size: f.size, type: f.type, uploadedOn: todayISO(), uploadedBy: userName(),
        }));
        toast('Document uploaded');
      } catch (err) { console.error(err); toast('Upload failed: ' + err.message, 'error'); return false; }
    },
  });
}

function editDialog(kind, id, doc) {
  modal({
    title: 'Rename document',
    body: `<div class="stack">
      <label class="field"><span>Name</span><input type="text" name="title" value="${esc(doc.title)}"></label>
      <label class="field"><span>Notes</span><input type="text" name="notes" value="${esc(doc.notes)}"></label>
      <p class="small muted">Only the name shown here changes. The file in the folder keeps its name: ${esc(doc.file.name)}</p></div>`,
    onSave(form) {
      const title = form.title.value.trim();
      if (!title) { toast('Name is required', 'error'); return false; }
      mutate(() => Object.assign(owner(kind, id).documents.find(d => d.id === doc.id), { title, notes: form.notes.value.trim() }));
    },
  });
}

async function downloadDoc(doc) {
  try {
    const buf = await storage.readFile(doc.file);
    if (!buf) { toast(`File not found in the folder: ${[...doc.file.parts, doc.file.name].join(' / ')}`, 'error'); return; }
    const ext = doc.originalName?.includes('.') ? doc.originalName.slice(doc.originalName.lastIndexOf('.')) : '';
    storage.download(`${doc.title}${ext}`, new Blob([buf], { type: doc.type || 'application/octet-stream' }));
  } catch (e) { console.error(e); toast('Could not open file: ' + e.message, 'error'); }
}
