/* Board members (people): directory and individual profile. */
import { store, mutate, person, company, companyName, seatsForPerson, isCurrentSeat, attendance, meetingTitle, sortedMeetings, deletePerson, HONORIFICS, listName, shortName } from '../state.js';
import { esc, uid, modal, confirmDialog, toast, formData, fmtDateShort, maskTin, $, $$ } from '../utils.js';
import { editSeat } from './companies.js';

/* Shared person form (also used when adding a seat for a new person). */
export function personForm(p) {
  return `<div class="form-grid">
    <div class="row" style="gap:8px;flex-wrap:nowrap">
      <label class="field" style="width:90px"><span>Title</span>
        <select name="honorific">${HONORIFICS.map(h => `<option value="${h}" ${p.honorific === h ? 'selected' : ''}>${h || 'None'}</option>`).join('')}</select></label>
      <label class="field" style="flex:1"><span>Full name (without title)</span><input type="text" name="name" value="${esc(p.name)}" placeholder="e.g. Thomas Lam"></label>
    </div>
    <label class="field"><span>Email</span><input type="email" name="email" value="${esc(p.email)}"></label>
    <label class="field"><span>TIN (if applicable)</span><input type="password" name="tin" value="${esc(p.tin)}" autocomplete="off" placeholder="SSN or EIN"></label>
    <label class="field"><span>Current company / employer</span><input type="text" name="otherAffiliations" value="${esc(p.otherAffiliations)}" placeholder="e.g. Summit Ventures"></label>
    <label class="field full"><span>Notes</span><textarea name="notes" style="min-height:60px">${esc(p.notes)}</textarea></label>
    <p class="small muted full" style="margin:0">Minutes list them as “Dr. Thomas Lam” and refer to them as “Dr. Lam” / “Mr. Tracewski”.</p>
  </div>`;
}
export function readPersonForm(form) {
  const f = formData(form);
  return { honorific: f.honorific || '', name: f.name.replace(/^(dr|mr|ms|mrs)\.?\s+/i, ''), email: f.email, tin: f.tin, otherAffiliations: f.otherAffiliations, notes: f.notes };
}

export function editPerson(p) {
  modal({
    title: p ? 'Edit board member' : 'Add person',
    body: personForm(p || {}) + (p ? '' : `<p class="small muted" style="margin-top:12px">After saving, add their seat (title, voting %, payment) from a company page or their profile.</p>`),
    onSave(form) {
      const f = readPersonForm(form);
      if (!f.name) { toast('Name is required', 'error'); return false; }
      if (p) mutate(() => Object.assign(person(p.id), f));
      else { const id = uid('p_'); mutate(d => d.people.push({ id, ...f })); location.hash = `#/people/${id}`; }
    },
  });
}

/* ---------- Directory ---------- */
export function renderList(el) {
  const showAll = sessionStorage.getItem('bm-people-all') === '1';
  const q = (sessionStorage.getItem('bm-people-q') || '').toLowerCase();
  let list = [...store.data.people].sort((a, b) => a.name.localeCompare(b.name));
  if (!showAll) list = list.filter(p => seatsForPerson(p.id).some(isCurrentSeat));
  if (q) list = list.filter(p => (p.name + ' ' + p.email + ' ' + p.otherAffiliations).toLowerCase().includes(q));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Board members</h1><div class="sub">People across all boards. Board title, voting % and payment are set per seat.</div></div>
      <button class="btn primary" id="add">+ Add person</button>
    </div>
    <div class="row" style="margin-bottom:12px">
      <input type="text" id="q" placeholder="Search name, email, company…" value="${esc(q)}" style="max-width:320px">
      <label class="small"><input type="checkbox" id="all" ${showAll ? 'checked' : ''}> Include former members</label>
    </div>
    <div class="card" style="padding:0">
      ${list.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Name</th><th>Boards (title · vote · payment)</th><th>Current company</th><th>Email</th><th>TIN</th><th>Attendance</th></tr></thead>
        <tbody>${list.map(p => {
          const seats = seatsForPerson(p.id).filter(isCurrentSeat);
          const a = attendance(p.id);
          return `<tr>
            <td><a href="#/people/${p.id}"><b>${esc(listName(p))}</b></a></td>
            <td>${seats.length ? seats.map(s => `<div class="small"><b>${esc(companyName(s.companyId))}</b>: ${esc(s.title)}
              ${s.votingPct != null ? `· ${s.votingPct}%` : ''} · ${s.paymentOptIn ? '<span class="pill green">Paid</span>' : '<span class="pill gray">Unpaid</span>'}</div>`).join('')
              : '<span class="pill gray">Former member</span>'}</td>
            <td class="small">${esc(p.otherAffiliations)}</td>
            <td class="small">${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : ''}</td>
            <td class="masked small">${p.tin ? maskTin(p.tin) : '<span class="muted">n/a</span>'}</td>
            <td>${a.label}${a.pct != null ? ` <span class="small muted">(${a.pct}%)</span>` : ''}</td>
          </tr>`;
        }).join('')}</tbody></table></div>` : `<div class="empty">No board members found.</div>`}
    </div>`;
  $('#add', el).onclick = () => editPerson();
  $('#all', el).onchange = e => { sessionStorage.setItem('bm-people-all', e.target.checked ? '1' : '0'); renderList(el); };
  const qi = $('#q', el);
  qi.oninput = () => { sessionStorage.setItem('bm-people-q', qi.value); renderList(el); const n = $('#q', el); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
}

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
        <div class="sub">${esc(p.otherAffiliations || '')}</div></div>
      <div class="row"><button class="btn" id="edit">Edit</button><button class="btn danger" id="del">Delete</button></div>
    </div>
    <div class="grid cols-3">
      <div class="card">
        <h3>Details</h3>
        <dl class="kv">
          <dt>Email</dt><dd>${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '<span class="muted">n/a</span>'}</dd>
          <dt>TIN</dt><dd>${p.tin ? `<span class="masked" id="tin">${maskTin(p.tin)}</span> <a href="#" id="reveal" class="small">Show</a>` : '<span class="muted">Not applicable</span>'}</dd>
          <dt>In minutes</dt><dd>${esc(listName(p))} · “${esc(shortName(p))}”</dd>
          <dt>Current company</dt><dd>${esc(p.otherAffiliations) || '<span class="muted">n/a</span>'}</dd>
          <dt>Attendance (all)</dt><dd><b>${a.label}</b>${a.pct != null ? ` (${a.pct}%)` : ''}</dd>
          ${p.notes ? `<dt>Notes</dt><dd>${esc(p.notes)}</dd>` : ''}
        </dl>
      </div>
      <div class="card" style="grid-column:span 2">
        <div class="card-head"><h3>Board seats</h3>
          ${store.data.companies.length ? `<select id="add-seat" style="width:auto"><option value="">+ Add seat on…</option>
            ${store.data.companies.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>` : ''}</div>
        ${seats.length ? `<table><thead><tr><th>Company</th><th>Title</th><th>Voting %</th><th>Payment</th><th>Served</th><th>Attendance</th><th></th></tr></thead>
          <tbody>${seats.map(s => {
            const sa = attendance(id, s.companyId);
            return `<tr>
              <td><a href="#/companies/${s.companyId}">${esc(companyName(s.companyId))}</a></td>
              <td>${esc(s.title)} ${isCurrentSeat(s) ? '' : '<span class="pill gray">Former</span>'}</td>
              <td>${s.votingPct != null ? s.votingPct + '%' : ''}</td>
              <td>${s.paymentOptIn ? '<span class="pill green">Opted in</span>' : '<span class="pill gray">Opted out</span>'}</td>
              <td class="nowrap small">${s.startDate ? fmtDateShort(s.startDate) : '?'} – ${s.endDate ? fmtDateShort(s.endDate) : 'present'}</td>
              <td>${sa.label}</td>
              <td class="actions"><button class="btn sm" data-seat="${s.id}">Edit</button></td></tr>`;
          }).join('')}</tbody></table>` : `<div class="empty">No board seats.</div>`}
      </div>
      <div class="card" style="grid-column:1/-1">
        <h3>Meeting history</h3>
        ${meetings.length ? `<table><thead><tr><th>Date</th><th>Meeting</th><th>RSVP</th><th>Attendance</th></tr></thead><tbody>
          ${meetings.map(m => {
            const inv = m.invitees.find(i => i.personId === id);
            return `<tr><td>${fmtDateShort(m.date)}</td><td><a href="#/meetings/${m.id}">${esc(meetingTitle(m))}</a></td>
              <td>${{ accepted: '<span class="pill green">Accepted</span>', declined: '<span class="pill red">Declined</span>', pending: '<span class="pill gray">Pending</span>' }[inv.rsvp]}</td>
              <td>${m.stage === 'prep' ? '<span class="muted">Not held yet</span>' : inv.attended ? '<span class="pill green">Present</span>' : '<span class="pill red">Absent</span>'}</td></tr>`;
          }).join('')}</tbody></table>` : `<div class="empty">Not added to any meetings yet.</div>`}
      </div>
    </div>`;

  $('#edit', el).onclick = () => editPerson(p);
  $('#del', el).onclick = async () => {
    if (await confirmDialog(`Delete ${p.name}? This removes their seats and their attendance records from all meetings. To keep history, end their seat instead.`)) {
      deletePerson(id); location.hash = '#/people';
    }
  };
  const rev = $('#reveal', el);
  if (rev) rev.onclick = e => {
    e.preventDefault();
    const t = $('#tin', el);
    const shown = rev.textContent === 'Hide';
    t.textContent = shown ? maskTin(p.tin) : p.tin;
    rev.textContent = shown ? 'Show' : 'Hide';
  };
  const add = $('#add-seat', el);
  if (add) add.onchange = () => {
    if (!add.value) return;
    const cid = add.value; add.value = '';
    editSeatForPerson(id, cid);
  };
  $$('[data-seat]', el).forEach(b => b.onclick = () => editSeat(store.data.seats.find(s => s.id === b.dataset.seat)));
}

/* Add a seat for a known person (skips the "choose person" step). */
function editSeatForPerson(personId, companyId) {
  if (store.data.seats.some(s => s.personId === personId && s.companyId === companyId && isCurrentSeat(s))) {
    toast(`Already a current member of ${company(companyId).name}`, 'error'); return;
  }
  editSeat({ personId, companyId });
}
