/* Board members (people): directory and individual profile.
   Title, voting %, payment, TIN and Legal Business Name (LBN) belong to each SEAT,
   so the same person can use a different TIN/LBN on each board. */
import { store, mutate, person, company, companyName, seatsForPerson, isCurrentSeat, attendance, meetingTitle, sortedMeetings, deletePerson, HONORIFICS, listName, shortName } from '../state.js';
import { esc, uid, modal, confirmDialog, toast, formData, fmtDateShort, maskTin, $, $$ } from '../utils.js';
import { editSeat } from './companies.js';
import { documentsCard, bindDocuments } from './documents.js';

/* Shared person form (also used when adding a seat for a new person). */
export function personForm(p) {
  return `<div class="form-grid">
    <div class="row" style="gap:8px;flex-wrap:nowrap">
      <label class="field" style="width:90px"><span>Title</span>
        <select name="honorific">${HONORIFICS.map(h => `<option value="${h}" ${p.honorific === h ? 'selected' : ''}>${h || 'None'}</option>`).join('')}</select></label>
      <label class="field" style="flex:1"><span>Full name (without title)</span><input type="text" name="name" value="${esc(p.name)}" placeholder="e.g. Maria Okafor"></label>
    </div>
    <label class="field"><span>Email</span><input type="email" name="email" value="${esc(p.email)}"></label>
    <label class="field"><span>Employer (optional)</span><input type="text" name="employer" value="${esc(p.employer)}" placeholder="e.g. Lakeview Health"></label>
    <label class="field full"><span>Notes</span><textarea name="notes" style="min-height:60px">${esc(p.notes)}</textarea></label>
    <p class="small muted full" style="margin:0">TIN and Legal Business Name are entered on each board seat, since they can differ by board.
      Minutes list this person as “Dr. Maria Okafor” and refer to them as “Dr. Okafor”.</p>
  </div>`;
}
export function readPersonForm(form) {
  const f = formData(form);
  return { honorific: f.honorific || '', name: f.name.replace(/^(dr|mr|ms|mrs)\.?\s+/i, ''), email: f.email, employer: f.employer, notes: f.notes };
}

export function editPerson(p) {
  modal({
    title: p ? 'Edit board member' : 'Add person',
    body: personForm(p || {}) + (p ? '' : `<p class="small muted" style="margin-top:12px">After saving, add their board seat (title, voting %, payment, TIN, LBN) from their profile or a company page.</p>`),
    onSave(form) {
      const f = readPersonForm(form);
      if (!f.name) { toast('Name is required', 'error'); return false; }
      if (p) mutate(() => Object.assign(person(p.id), f));
      else { const id = uid('p_'); mutate(d => d.people.push({ id, documents: [], ...f })); location.hash = `#/people/${id}`; }
    },
  });
}

/* ---------- Directory ---------- */
export function renderList(el) {
  const showAll = sessionStorage.getItem('bm-people-all') === '1';
  const q = (sessionStorage.getItem('bm-people-q') || '').toLowerCase();
  let list = [...store.data.people].sort((a, b) => lastName(a).localeCompare(lastName(b)));
  if (!showAll) list = list.filter(p => seatsForPerson(p.id).some(isCurrentSeat));
  if (q) list = list.filter(p => [p.name, p.email, p.employer, ...seatsForPerson(p.id).map(s => `${s.lbn} ${companyName(s.companyId)} ${s.title}`)]
    .join(' ').toLowerCase().includes(q));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Board members</h1><div class="sub">People across all boards. Title, voting %, payment, TIN and LBN are set per board seat.</div></div>
      <button class="btn primary" id="add">+ Add person</button>
    </div>
    <div class="row" style="margin-bottom:14px">
      <input type="text" id="q" placeholder="Search name, email, LBN, board…" value="${esc(q)}" style="max-width:340px">
      <label class="small"><input type="checkbox" id="all" ${showAll ? 'checked' : ''}> Include former members</label>
      <span class="spacer"></span><span class="small muted">${list.length} ${list.length === 1 ? 'person' : 'people'}</span>
    </div>
    <div class="card" style="padding:0">
      ${list.length ? `<div class="table-wrap"><table class="people-table">
        <thead><tr><th style="width:24%">Name</th><th>Board seats</th><th style="width:110px">Attendance</th></tr></thead>
        <tbody>${list.map(p => {
          const seats = seatsForPerson(p.id).filter(s => showAll || isCurrentSeat(s));
          const a = attendance(p.id);
          return `<tr>
            <td>
              <a href="#/people/${p.id}" class="person-name">${esc(listName(p))}</a>
              ${p.email ? `<div class="small"><a href="mailto:${esc(p.email)}" class="muted-link">${esc(p.email)}</a></div>` : ''}
            </td>
            <td>${seats.length ? seats.map(s => `
              <div class="seat-line">
                <div class="seat-main">
                  <b>${esc(companyName(s.companyId))}</b>
                  <span class="dot">·</span>${esc(s.title || 'Member')}
                  ${s.votingPct != null && s.votingPct !== '' ? `<span class="dot">·</span>${s.votingPct}% vote` : ''}
                  <span class="pill ${s.paymentOptIn ? 'green' : 'gray'}">${s.paymentOptIn ? 'Paid' : 'Unpaid'}</span>
                  ${isCurrentSeat(s) ? '' : '<span class="pill gray">Former</span>'}
                </div>
                ${s.lbn || s.tin ? `<div class="seat-sub">${s.lbn ? esc(s.lbn) : ''}${s.lbn && s.tin ? '<span class="dot">·</span>' : ''}${s.tin ? `<span class="masked">TIN ${maskTin(s.tin)}</span>` : ''}</div>` : ''}
              </div>`).join('') : '<span class="pill gray">No current seat</span>'}</td>
            <td class="nowrap">${a.label}${a.pct != null ? ` <span class="small muted">(${a.pct}%)</span>` : ''}</td>
          </tr>`;
        }).join('')}</tbody></table></div>` : `<div class="empty">No board members found.</div>`}
    </div>`;
  $('#add', el).onclick = () => editPerson();
  $('#all', el).onchange = e => { sessionStorage.setItem('bm-people-all', e.target.checked ? '1' : '0'); renderList(el); };
  const qi = $('#q', el);
  qi.oninput = () => { sessionStorage.setItem('bm-people-q', qi.value); renderList(el); const n = $('#q', el); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
}
const lastName = p => (p.name || '').trim().split(/\s+/).pop().toLowerCase();

/* ---------- Profile ---------- */
export function renderDetail(el, id) {
  const p = person(id);
  if (!p) { el.innerHTML = '<div class="card empty">Person not found. <a href="#/people">Back</a></div>'; return; }
  const seats = seatsForPerson(id);
  const a = attendance(id);
  const meetings = sortedMeetings().filter(m => m.invitees.some(i => i.personId === id));

  el.innerHTML = `
    <div class="page-head">
      <div><div class="small"><a href="#/people">Board members</a> /</div><h1>${esc(listName(p))}</h1>
        <div class="sub">${esc(p.employer || '')}</div></div>
      <div class="row"><button class="btn" id="edit">Edit</button><button class="btn danger" id="del">Delete</button></div>
    </div>
    <div class="grid" style="grid-template-columns:minmax(260px,1fr) 2.6fr">
      <div class="card">
        <h3>Details</h3>
        <dl class="kv compact">
          <dt>Email</dt><dd>${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '<span class="muted">n/a</span>'}</dd>
          <dt>In minutes</dt><dd>${esc(listName(p))}<br><span class="muted">“${esc(shortName(p))}”</span></dd>
          <dt>Employer</dt><dd>${esc(p.employer) || '<span class="muted">n/a</span>'}</dd>
          <dt>Attendance</dt><dd><b>${a.label}</b>${a.pct != null ? ` (${a.pct}%)` : ''}</dd>
          ${p.notes ? `<dt>Notes</dt><dd>${esc(p.notes)}</dd>` : ''}
        </dl>
      </div>
      <div class="card">
        <div class="card-head"><h3>Board seats</h3>
          ${store.data.companies.length ? `<select id="add-seat" style="width:auto"><option value="">+ Add seat on…</option>
            ${store.data.companies.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>` : ''}</div>
        ${seats.length ? seats.map(s => {
          const sa = attendance(id, s.companyId);
          return `<div class="seat-card ${isCurrentSeat(s) ? '' : 'former'}">
            <div class="row between">
              <div><a href="#/companies/${s.companyId}"><b>${esc(companyName(s.companyId))}</b></a>
                <span class="dot">·</span>${esc(s.title)} ${isCurrentSeat(s) ? '' : '<span class="pill gray">Former</span>'}</div>
              <button class="btn sm" data-seat="${s.id}">Edit seat</button>
            </div>
            <div class="seat-grid">
              <div><span class="lbl">Voting %</span>${s.votingPct != null && s.votingPct !== '' ? s.votingPct + '%' : '—'}</div>
              <div><span class="lbl">Payment</span>${s.paymentOptIn ? '<span class="pill green">Opted in</span>' : '<span class="pill gray">Opted out</span>'}</div>
              <div><span class="lbl">Legal Business Name</span>${esc(s.lbn) || '—'}</div>
              <div><span class="lbl">TIN</span>${s.tin ? `<span class="masked" data-tin="${s.id}">${maskTin(s.tin)}</span> <a href="#" class="small" data-reveal="${s.id}">Show</a>` : '—'}</div>
              <div><span class="lbl">Served</span>${s.startDate ? fmtDateShort(s.startDate) : '?'} – ${s.endDate ? fmtDateShort(s.endDate) : 'present'}</div>
              <div><span class="lbl">Attendance</span>${sa.label}</div>
            </div>
          </div>`;
        }).join('') : `<div class="empty">No board seats.</div>`}
      </div>
    </div>

    <div style="margin-top:16px">${documentsCard('person', id)}</div>

    <div class="card" style="margin-top:16px">
      <h3>Meeting history</h3>
      ${meetings.length ? `<table><thead><tr><th>Date</th><th>Meeting</th><th>RSVP</th><th>Attendance</th></tr></thead><tbody>
        ${meetings.map(m => {
          const inv = m.invitees.find(i => i.personId === id);
          return `<tr><td class="nowrap">${fmtDateShort(m.date)}</td><td><a href="#/meetings/${m.id}">${esc(meetingTitle(m))}</a></td>
            <td>${{ accepted: '<span class="pill green">Accepted</span>', declined: '<span class="pill red">Declined</span>', pending: '<span class="pill gray">Pending</span>' }[inv.rsvp]}</td>
            <td>${m.stage === 'prep' ? '<span class="muted">Not held yet</span>' : inv.attended ? '<span class="pill green">Present</span>' : '<span class="pill red">Absent</span>'}</td></tr>`;
        }).join('')}</tbody></table>` : `<div class="empty">Not added to any meetings yet.</div>`}
    </div>`;

  $('#edit', el).onclick = () => editPerson(p);
  $('#del', el).onclick = async () => {
    if (await confirmDialog(`Delete ${p.name}? This removes their seats and attendance records from the app (uploaded files stay in the folder). To keep history, end their seat instead.`)) {
      deletePerson(id); location.hash = '#/people';
    }
  };
  $$('[data-reveal]', el).forEach(link => link.onclick = e => {
    e.preventDefault();
    const s = store.data.seats.find(x => x.id === link.dataset.reveal);
    const t = $(`[data-tin="${s.id}"]`, el);
    const shown = link.textContent === 'Hide';
    t.textContent = shown ? maskTin(s.tin) : s.tin;
    link.textContent = shown ? 'Show' : 'Hide';
  });
  const add = $('#add-seat', el);
  if (add) add.onchange = () => {
    if (!add.value) return;
    const cid = add.value; add.value = '';
    if (store.data.seats.some(s => s.personId === id && s.companyId === cid && isCurrentSeat(s))) {
      toast(`Already a current member of ${company(cid).name}`, 'error'); return;
    }
    editSeat({ personId: id, companyId: cid });
  };
  $$('[data-seat]', el).forEach(b => b.onclick = () => editSeat(store.data.seats.find(s => s.id === b.dataset.seat)));
  bindDocuments(el);
}
