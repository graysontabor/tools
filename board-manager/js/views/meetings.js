/* Meetings list + the "New meeting" dialog. */
import { store, sortedMeetings, meetingTitle, companyName, seatsOn, personName, createMeeting, progress, STAGES, minutesPending } from '../state.js';
import { esc, fmtDateShort, fmtTime, modal, toast, formData, $, $$, ZONES } from '../utils.js';

const stagePill = { prep: 'blue', meeting: 'amber', followup: 'amber', closed: 'green' };

export function render(el) {
  const filter = sessionStorage.getItem('bm-meeting-filter') || '';
  const list = sortedMeetings().filter(m => !filter || m.companyId === filter);
  el.innerHTML = `
    <div class="page-head">
      <div><h1>Meetings</h1><div class="sub">Every board meeting, from prep to approved minutes.</div></div>
      <div class="row">
        <select id="f-company" style="width:auto"><option value="">All companies</option>
          ${store.data.companies.map(c => `<option value="${c.id}" ${c.id === filter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <button class="btn primary" id="new-meeting">+ New meeting</button>
      </div>
    </div>
    <div class="card" style="padding:0">
      ${list.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Meeting</th><th>Stage</th><th>Invitees</th><th>Attendance</th><th>Minutes</th></tr></thead>
        <tbody>${list.map(m => {
          const st = STAGES.find(s => s.key === m.stage);
          const present = m.invitees.filter(i => i.attended === true).length;
          return `<tr>
            <td class="nowrap">${fmtDateShort(m.date)}<div class="small muted">${fmtTime(m.time)}</div></td>
            <td><a href="#/meetings/${m.id}"><b>${esc(meetingTitle(m))}</b></a></td>
            <td><span class="pill ${stagePill[m.stage]}">${st.label}</span>
              ${m.stage !== 'closed' ? `<span class="small muted"> ${progress(m.stage === 'prep' ? m.prep : m.followup)}%</span>` : ''}</td>
            <td>${m.invitees.length}${m.guests.length ? ` <span class="small muted">+${m.guests.length} guests</span>` : ''}</td>
            <td>${m.stage === 'prep' ? '<span class="muted">n/a</span>' : `${present}/${m.invitees.length}`}</td>
            <td>${m.minutes.approvedOn ? `<span class="pill green">Approved ${fmtDateShort(m.minutes.approvedOn)}</span>`
              : m.minutes.draftedOn ? '<span class="pill amber">Drafted</span>' : '<span class="muted">n/a</span>'}</td>
          </tr>`;
        }).join('')}</tbody></table></div>` : `<div class="empty">No meetings yet.</div>`}
    </div>`;
  $('#f-company', el).onchange = e => { sessionStorage.setItem('bm-meeting-filter', e.target.value); render(el); };
  $('#new-meeting', el).onclick = () => openNewMeeting(filter || undefined);
}

/** Dialog: choose company, date/time, and invitees (from members active on that date). */
export function openNewMeeting(companyId) {
  const companies = store.data.companies;
  if (!companies.length) { toast('Add a company first (Companies page).', 'error'); location.hash = '#/companies'; return; }
  const tz = store.data.settings.defaultTimeZone;
  modal({
    title: 'New board meeting',
    saveLabel: 'Create meeting',
    wide: true,
    body: `
      <div class="form-grid">
        <label class="field"><span>Company</span>
          <select name="companyId">${companies.map(c => `<option value="${c.id}" ${c.id === companyId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Type</span>
          <select name="type"><option value="regular">Regular meeting</option><option value="special">Special meeting</option></select></label>
        <label class="field"><span>Date</span><input type="date" name="date" required></label>
        <div class="row" style="gap:8px;align-items:flex-end">
          <label class="field" style="flex:1"><span>Start time</span><input type="time" name="time" value="13:00"></label>
          <label class="field" style="flex:1"><span>Time zone</span>
            <select name="timeZone">${Object.entries(ZONES).map(([k, v]) => `<option value="${k}" ${k === tz ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        </div>
        <label class="field full"><span>Location / meeting link</span><input type="text" name="location" placeholder="e.g. Microsoft Teams, HQ Boardroom"></label>
      </div>
      <hr class="sep">
      <div class="row between"><h3 style="margin:0">Board members to invite</h3>
        <span class="small"><a href="#" id="sel-all">Select all</a> · <a href="#" id="sel-none">None</a></span></div>
      <p class="small muted">Shows members whose seat is active on the meeting date. Observers and other attendees can be added on the meeting page.</p>
      <div id="invitee-list"></div>
      <div id="minutes-note" class="small muted" style="margin-top:10px"></div>`,
    onOpen(form) {
      const refresh = () => {
        const cid = form.companyId.value, date = form.date.value || new Date().toISOString().slice(0, 10);
        const seats = seatsOn(cid, date);
        $('#invitee-list', form).innerHTML = seats.length ? `<table><tbody>${seats.map(s => `
          <tr><td style="width:30px"><input type="checkbox" class="inv" value="${s.personId}" checked></td>
          <td>${esc(personName(s.personId))}</td><td class="muted">${esc(s.title || '')}</td>
          <td class="muted">${s.votingPct != null ? s.votingPct + '% vote' : ''}</td></tr>`).join('')}</tbody></table>`
          : `<div class="empty">No active board members for this company on that date. Add seats on the company page.</div>`;
        const pend = minutesPending(cid);
        $('#minutes-note', form).textContent = pend.length
          ? `An "Approval of minutes" agenda item will be added for ${pend.length} earlier meeting${pend.length > 1 ? 's' : ''} awaiting approval.` : '';
      };
      form.companyId.onchange = refresh;
      form.date.onchange = refresh;
      $('#sel-all', form).onclick = e => { e.preventDefault(); $$('.inv', form).forEach(c => c.checked = true); };
      $('#sel-none', form).onclick = e => { e.preventDefault(); $$('.inv', form).forEach(c => c.checked = false); };
      refresh();
    },
    onSave(form) {
      const f = formData(form);
      if (!f.date) { toast('Please choose a date', 'error'); return false; }
      const personIds = $$('.inv', form).filter(c => c.checked).map(c => c.value);
      const m = createMeeting({ ...f, personIds });
      toast('Meeting created');
      location.hash = `#/meetings/${m.id}`;
    },
  });
}
