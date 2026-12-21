/* Companies: list, current board roster, board history, meetings. */
import { listName as listNameOf } from '../state.js';
import { store, mutate, company, currentSeats, pastSeats, person, personName, attendance, sortedMeetings, meetingTitle,
  upcomingMeetings, deleteCompany, SEAT_TITLES, STAGES, userName } from '../state.js';
import { esc, uid, modal, confirmDialog, toast, formData, fmtDateShort, todayISO, $, $$, ZONES } from '../utils.js';
import * as storage from '../storage.js';
import { personForm, readPersonForm } from './people.js';
import { documentsCard, bindDocuments } from './documents.js';
import { maskTin } from '../utils.js';

/* ---------- List ---------- */
export function renderList(el) {
  const cos = store.data.companies;
  el.innerHTML = `
    <div class="page-head">
      <div><h1>Companies</h1><div class="sub">Each company has its own board, history and meetings.</div></div>
      <button class="btn primary" id="add">+ Add company</button>
    </div>
    ${cos.length ? `<div class="grid cols-3">${cos.map(c => {
      const seats = currentSeats(c.id);
      const next = upcomingMeetings().find(m => m.companyId === c.id);
      return `<a class="card" href="#/companies/${c.id}" style="color:inherit;text-decoration:none">
        <h2>${esc(c.name)}</h2>
        <div class="muted small">${esc(c.legalName || '')}</div>
        <hr class="sep">
        <div class="kv small"><dt>Board members</dt><dd>${seats.length}</dd>
        <dt>Next meeting</dt><dd>${next ? fmtDateShort(next.date) : '<span class="muted">None scheduled</span>'}</dd></div>
      </a>`;
    }).join('')}</div>` : `<div class="card empty">No companies yet. Add the 2–3 companies whose boards you manage.</div>`}`;
  $('#add', el).onclick = () => editCompany();
}

export function editCompany(c) {
  modal({
    title: c ? 'Edit company' : 'Add company',
    body: `<div class="form-grid">
      <label class="field"><span>Display name</span><input type="text" name="name" value="${esc(c?.name)}" required></label>
      <label class="field"><span>Legal name (used in minutes)</span><input type="text" name="legalName" value="${esc(c?.legalName)}" placeholder="e.g. Sunrise ACO Inc."></label>
      <label class="field"><span>Short name in minutes, as in (the “ACO”)</span><input type="text" name="definedTerm" value="${esc(c?.definedTerm ?? 'Company')}"></label>
      <label class="field"><span>Time zone used in minutes</span>
        <select name="minutesTimeZone">${Object.entries(ZONES).map(([k, v]) => `<option value="${k}" ${(c?.minutesTimeZone || 'America/Los_Angeles') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field full"><span>Notes</span><textarea name="notes">${esc(c?.notes)}</textarea></label></div>`,
    onSave(form) {
      const f = formData(form);
      if (!f.name) { toast('Name is required', 'error'); return false; }
      mutate(d => { if (c) Object.assign(company(c.id), f); else d.companies.push({ id: uid('co_'), templates: {}, ...f }); });
    },
  });
}

/* ---------- Detail ---------- */
export function renderDetail(el, id) {
  const c = company(id);
  if (!c) { el.innerHTML = '<div class="card empty">Company not found. <a href="#/companies">Back</a></div>'; return; }
  const tab = sessionStorage.getItem('bm-co-tab') || 'board';
  const seats = currentSeats(id);
  const past = pastSeats(id);
  const meetings = sortedMeetings().filter(m => m.companyId === id);
  const deckMeeting = upcomingMeetings().find(m => m.companyId === id && (m.deckLink || m.deckFile))
    || meetings.find(m => m.deckLink || m.deckFile);
  const totalVote = seats.reduce((s, x) => s + (Number(x.votingPct) || 0), 0);

  el.innerHTML = `
    <div class="page-head">
      <div><div class="small"><a href="#/companies">Companies</a> /</div><h1>${esc(c.name)}</h1>
        <div class="sub">${esc(c.legalName || '')}</div></div>
      <div class="row"><button class="btn" id="edit">Edit</button><button class="btn danger" id="del">Delete</button></div>
    </div>

    <div class="grid cols-3" style="margin-bottom:16px">
      <div class="card stat"><div class="label">Current board members</div><div class="value">${seats.length}</div></div>
      <div class="card stat"><div class="label">Meetings recorded</div><div class="value">${meetings.length}</div></div>
      <div class="card stat"><div class="label">Current meeting deck</div>
        <div style="margin-top:6px">${deckMeeting ? `
          ${deckMeeting.deckLink ? `<a href="${esc(deckMeeting.deckLink)}" target="_blank" rel="noopener">Open in SharePoint ↗</a>` : ''}
          ${deckMeeting.deckFile ? `<div class="small muted">${esc(deckMeeting.deckFile)}</div>` : ''}
          <div class="small muted">From the ${fmtDateShort(deckMeeting.date)} meeting</div>` : '<span class="muted">No deck yet</span>'}</div></div>
    </div>

    ${templatesCard(c)}
    ${docsFolderCard(c)}

    <div class="tabs">
      <button class="tab ${tab === 'board' ? 'active' : ''}" data-tab="board">Current board</button>
      <button class="tab ${tab === 'history' ? 'active' : ''}" data-tab="history">Board history (${past.length})</button>
      <button class="tab ${tab === 'meetings' ? 'active' : ''}" data-tab="meetings">Meetings (${meetings.length})</button>
      <button class="tab ${tab === 'documents' ? 'active' : ''}" data-tab="documents">Documents (${(c.documents || []).length})</button>
    </div>
    ${tab === 'documents' ? documentsCard('company', id) : ''}

    ${tab === 'board' ? `
      <div class="card" style="padding:0">
        <div class="card-head" style="padding:14px 18px 0"><h3>Current board</h3><button class="btn primary sm" id="add-seat">+ Add board member</button></div>
        ${seats.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Name / Legal Business Name</th><th>Board title</th><th>Voting %</th><th>Payment</th><th>TIN</th><th>Attendance</th><th>Since</th><th></th></tr></thead>
          <tbody>${seats.map(s => {
            const p = person(s.personId), a = attendance(s.personId, id);
            return `<tr>
              <td><a href="#/people/${s.personId}"><b>${esc(listNameOf(p))}</b></a>${s.lbn ? `<div class="small muted">${esc(s.lbn)}</div>` : ''}</td>
              <td>${esc(s.title)}</td>
              <td>${s.votingPct != null ? s.votingPct + '%' : ''}</td>
              <td>${s.paymentOptIn ? '<span class="pill green">Opted in</span>' : '<span class="pill gray">Opted out</span>'}</td>
              <td class="nowrap masked small">${s.tin ? maskTin(s.tin) : '<span class="muted">—</span>'}</td>
              <td class="nowrap" title="Meetings marked present ÷ meetings added to">${a.label}${a.pct != null ? ` <span class="small muted">(${a.pct}%)</span>` : ''}</td>
              <td class="nowrap">${s.startDate ? fmtDateShort(s.startDate) : ''}</td>
              <td class="actions"><button class="btn sm" data-edit-seat="${s.id}">Edit</button>
                <button class="btn sm" data-end-seat="${s.id}">End seat</button></td>
            </tr>`;
          }).join('')}</tbody>
          <tfoot><tr><td colspan="2" class="small muted">Total voting %</td>
            <td colspan="6"><b>${totalVote}%</b> ${totalVote !== 100 ? '<span class="pill amber">Does not add to 100%</span>' : ''}</td></tr></tfoot>
        </table></div>` : `<div class="empty">No current board members. Add one to get started.</div>`}
      </div>` : ''}

    ${tab === 'history' ? `
      <div class="card" style="padding:0">
        ${past.length ? `<table><thead><tr><th>Name</th><th>Board title</th><th>Served</th><th>Reason</th><th>Attendance</th><th></th></tr></thead>
          <tbody>${past.map(s => `<tr>
            <td><a href="#/people/${s.personId}">${esc(personName(s.personId))}</a></td>
            <td>${esc(s.title)}</td>
            <td class="nowrap">${s.startDate ? fmtDateShort(s.startDate) : '?'} – ${fmtDateShort(s.endDate)}</td>
            <td class="muted">${esc(s.endReason || '')}</td>
            <td>${attendance(s.personId, id).label}</td>
            <td class="actions"><button class="btn sm" data-edit-seat="${s.id}">Edit</button></td>
          </tr>`).join('')}</tbody></table>`
          : `<div class="empty">No former board members yet. When you end someone's seat, they move here.</div>`}
      </div>` : ''}

    ${tab === 'meetings' ? `
      <div class="card" style="padding:0">
        ${meetings.length ? `<table><thead><tr><th>Date</th><th>Meeting</th><th>Stage</th><th>Attendance</th></tr></thead>
          <tbody>${meetings.map(m => `<tr><td>${fmtDateShort(m.date)}</td>
            <td><a href="#/meetings/${m.id}">${esc(meetingTitle(m))}</a></td>
            <td>${STAGES.find(s => s.key === m.stage).label}</td>
            <td>${m.stage === 'prep' ? 'n/a' : `${m.invitees.filter(i => i.attended).length}/${m.invitees.length}`}</td></tr>`).join('')}</tbody></table>`
          : `<div class="empty">No meetings yet.</div>`}
      </div>` : ''}
  `;

  $$('[data-tab]', el).forEach(b => b.onclick = () => { sessionStorage.setItem('bm-co-tab', b.dataset.tab); renderDetail(el, id); });
  $('#edit', el).onclick = () => editCompany(c);
  $('#del', el).onclick = async () => {
    if (await confirmDialog(`Delete ${c.name}, its board seats and ALL its meetings? This cannot be undone (daily backups are kept in the backups folder).`)) {
      deleteCompany(id); location.hash = '#/companies';
    }
  };
  $$('[data-template]', el).forEach(b => b.onclick = () => uploadTemplate(c, b.dataset.template));
  bindDocsFolder(el, c);
  bindDocuments(el);
  const add = $('#add-seat', el);
  if (add) add.onclick = () => editSeat({ companyId: id });
  $$('[data-edit-seat]', el).forEach(b => b.onclick = () => editSeat(store.data.seats.find(s => s.id === b.dataset.editSeat)));
  $$('[data-end-seat]', el).forEach(b => b.onclick = () => endSeat(store.data.seats.find(s => s.id === b.dataset.endSeat)));
}

/* ---------- Seat dialogs ---------- */

/** Add or edit a board seat. Choose an existing person or create a new one in place. */
export function editSeat(seat) {
  const isNew = !seat.id;
  const pickPerson = isNew && !seat.personId;   // new seat, person not chosen yet
  const people = [...store.data.people].sort((a, b) => a.name.localeCompare(b.name));
  modal({
    title: isNew ? `Add board member: ${company(seat.companyId)?.name}` : 'Edit board seat',
    wide: true,
    body: `
      ${pickPerson ? `
        <label class="field"><span>Person</span>
          <select name="personId" id="pick-person">
            <option value="__new">+ New person…</option>
            ${people.map(p => `<option value="${p.id}">${esc(p.name)}${p.email ? ' · ' + esc(p.email) : ''}</option>`).join('')}
          </select></label>
        <div id="new-person" style="margin-top:12px">${personForm({})}</div>
        <hr class="sep">` : `<p><b>${esc(personName(seat.personId))}</b></p>`}
      <h3>Seat on this board</h3>
      <div class="form-grid">
        <label class="field"><span>Title on the board</span>
          <input type="text" name="title" list="titles" value="${esc(seat.title || 'Director')}">
          <datalist id="titles">${SEAT_TITLES.map(t => `<option value="${t}">`).join('')}</datalist></label>
        <label class="field"><span>Voting percentage</span><input type="number" name="votingPct" min="0" max="100" step="0.01" value="${seat.votingPct ?? ''}"></label>
        <label class="field"><span>Start date</span><input type="date" name="startDate" value="${esc(seat.startDate || todayISO())}"></label>
        <label class="field" style="align-self:end"><span>&nbsp;</span>
          <label><input type="checkbox" name="paymentOptIn" ${seat.paymentOptIn ? 'checked' : ''}> Opted in for payment</label></label>
        <label class="field"><span>Legal Business Name (LBN) for this board</span><input type="text" name="lbn" value="${esc(seat.lbn)}" placeholder="e.g. Maria L Okafor A Professional Corporation"></label>
        <label class="field"><span>TIN for this board (if applicable)</span><input type="password" name="tin" value="${esc(seat.tin)}" autocomplete="off" placeholder="EIN or SSN"></label>
        ${!isNew && seat.endDate ? `
          <label class="field"><span>End date</span><input type="date" name="endDate" value="${esc(seat.endDate)}"></label>
          <label class="field"><span>Reason</span><input type="text" name="endReason" value="${esc(seat.endReason)}"></label>` : ''}
      </div>`,
    onOpen(form) {
      const pick = $('#pick-person', form);
      if (pick) pick.onchange = () => { $('#new-person', form).style.display = pick.value === '__new' ? '' : 'none'; };
    },
    onSave(form) {
      const f = formData(form);
      const seatFields = { title: f.title, votingPct: f.votingPct, startDate: f.startDate, paymentOptIn: f.paymentOptIn, lbn: f.lbn, tin: f.tin };
      if (!isNew) {
        if ('endDate' in f) Object.assign(seatFields, { endDate: f.endDate, endReason: f.endReason });
        mutate(d => Object.assign(d.seats.find(s => s.id === seat.id), seatFields));
        return;
      }
      let personId = seat.personId || f.personId;
      if (personId === '__new') {
        const p = readPersonForm(form);
        if (!p.name) { toast('Enter the new person\'s name', 'error'); return false; }
        personId = uid('p_');
        mutate(d => d.people.push({ id: personId, documents: [], ...p }), { render: false });
      }
      if (store.data.seats.some(s => s.personId === personId && s.companyId === seat.companyId && !s.endDate)) {
        toast('This person already has a current seat on this board', 'error'); return false;
      }
      mutate(d => d.seats.push({ id: uid('s_'), personId, companyId: seat.companyId, ...seatFields, endDate: '', endReason: '' }));
      toast('Board member added');
    },
  });
}

/** Ends a seat: the person moves to Board history. */
function endSeat(seat) {
  modal({
    title: `End seat: ${personName(seat.personId)}`,
    saveLabel: 'End seat',
    body: `<p class="muted">They'll move to Board history. Their past attendance is kept.</p>
      <div class="form-grid">
        <label class="field"><span>Last day on the board</span><input type="date" name="endDate" value="${todayISO()}"></label>
        <label class="field"><span>Reason</span><input type="text" name="endReason" list="reasons" placeholder="e.g. Term ended">
          <datalist id="reasons"><option value="Term ended"><option value="Resigned"><option value="Removed"><option value="Replaced"></datalist></label>
      </div>`,
    onSave(form) {
      const f = formData(form);
      if (!f.endDate) { toast('Choose an end date', 'error'); return false; }
      mutate(d => Object.assign(d.seats.find(s => s.id === seat.id), f));
    },
  });
}

/* ---------- Templates (deck + minutes) ---------- */

function templatesCard(c) {
  const t = c.templates || {};
  const status = x => x ? `<span class="pill green">Saved</span> <span class="small muted">${esc(x.original || x.name)} · ${fmtDateShort(x.savedOn)}</span>`
    : '<span class="pill gray">Not set</span>';
  return `<div class="card" style="margin-bottom:16px">
    <div class="card-head"><h3>Templates</h3><span class="small muted">Saved in your data folder under Templates / ${esc(c.name)}</span></div>
    <div class="grid cols-2">
      <div>
        <div class="row between"><b>Slide deck</b><button class="btn sm" data-template="deck">${t.deck ? 'Replace' : 'Upload'} deck (.pptx)…</button></div>
        <div style="margin:6px 0">${status(t.deck)}</div>
        <p class="small muted">Use the most recent final deck. Each new framework deck is a copy of it with the date updated and the text highlighted yellow for the President to update.</p>
      </div>
      <div>
        <div class="row between"><b>Meeting minutes</b><button class="btn sm" data-template="minutes">${t.minutes ? 'Replace' : 'Upload'} minutes (.docx)…</button></div>
        <div style="margin:6px 0">${status(t.minutes)}</div>
        <p class="small muted">Use any past minutes for this company. Its logo, header, footer and fonts are kept; the content is replaced with the new meeting.</p>
      </div>
    </div>
  </div>`;
}

/* ---------- Where this company's decks and minutes are saved ---------- */

function docsFolderCard(c) {
  const f = c.docsFolder;
  return `<div class="card" style="margin-bottom:16px">
    <div class="card-head"><h3>Decks and minutes folder</h3>
      ${f ? `<span class="pill green">Own folder</span>` : `<span class="pill gray">Data folder</span>`}</div>
    ${f ? `<p class="small">New decks and minutes for ${esc(c.name)} are saved to the SharePoint folder <b>${esc(f.name)}</b>
        (set by ${esc(f.setBy || 'a coworker')}${f.setOn ? ` on ${fmtDateShort(f.setOn)}` : ''}), in a sub-folder for each meeting date.</p>
      <p class="small muted" id="docs-local">Checking this computer…</p>`
    : `<p class="small muted">New decks and minutes are saved in the data folder under <i>Meetings / ${esc(c.name)}</i>.
        If this ACO's files belong in a different SharePoint site or folder, sync that folder to your computer and choose it here.</p>`}
    <div class="row" style="margin-top:10px">
      <button class="btn sm" data-docs-folder="link" ${storage.isSupported() && !storage.isDemo() ? '' : 'disabled'}>${f ? 'Change folder…' : 'Use a different folder…'}</button>
      ${f ? `<button class="btn sm ghost" data-docs-folder="reset">Go back to the data folder</button>` : ''}
    </div>
  </div>`;
}

function bindDocsFolder(el, c) {
  const local = $('#docs-local', el);
  if (local) storage.getCompanyFolder(c.id).then(h => {
    local.textContent = h ? `Linked on this computer to “${h.name}”.`
      : `Not linked on this computer. You don't need it to see this ACO's board, meetings and documents; you'll only be asked for the synced “${c.docsFolder.name}” folder if you create a deck or minutes.`;
  });
  $$('[data-docs-folder]', el).forEach(b => b.onclick = async () => {
    if (b.dataset.docsFolder === 'reset') {
      if (!(await confirmDialog(`Save new ${c.name} decks and minutes in the data folder again? Files already in "${c.docsFolder.name}" stay where they are, and every coworker switches back.`, 'Go back'))) return;
      await storage.unlinkCompanyFolder(c.id);
      mutate(() => { company(c.id).docsFolder = null; });
      return;
    }
    try {
      const h = await storage.linkCompanyFolder(c.id);
      mutate(() => { company(c.id).docsFolder = { name: h.name, setBy: userName(), setOn: todayISO() }; });
      toast(`${c.name} decks and minutes will be saved to "${h.name}"`);
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); }
  });
}

/** Lets the user choose a .pptx/.docx and saves it as this company's template. */
export async function uploadTemplate(c, kind, file) {
  const accept = kind === 'deck' ? '.pptx' : '.docx';
  file = file || await storage.pickFile(accept);
  if (!file) return null;
  if (!file.name.toLowerCase().endsWith(accept)) { toast(`Please choose a ${accept} file`, 'error'); return null; }
  try {
    const ref = await storage.saveTemplate(c.name, kind === 'deck' ? 'Deck template.pptx' : 'Minutes template.docx', file);
    mutate(() => { const co = company(c.id); co.templates ||= {}; co.templates[kind] = { ...ref, original: file.name, savedOn: todayISO() }; });
    toast(`${kind === 'deck' ? 'Deck' : 'Minutes'} template saved for ${c.name}`);
    return ref;
  } catch (e) { console.error(e); toast('Could not save template: ' + e.message, 'error'); return null; }
}
