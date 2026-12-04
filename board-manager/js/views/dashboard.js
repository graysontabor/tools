/* Dashboard: what needs attention right now. */
import { store, upcomingMeetings, minutesPending, openActions, meetingTitle, companyName, progress, currentSeats, STAGES } from '../state.js';
import { esc, fmtDateShort, fmtTime, todayISO } from '../utils.js';
import { openNewMeeting } from './meetings.js';

export function render(el) {
  const d = store.data;
  const upcoming = upcomingMeetings();
  const pending = minutesPending();
  const actions = openActions();
  const inFollowup = d.meetings.filter(m => m.stage === 'followup' || (m.stage === 'meeting' && m.date < todayISO()));
  const activeMembers = new Set(d.seats.filter(s => !s.endDate || s.endDate >= todayISO()).map(s => s.personId));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Dashboard</h1><div class="sub">${esc(new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}</div></div>
      <button class="btn primary" id="new-meeting">+ New meeting</button>
    </div>

    <div class="grid cols-4" style="margin-bottom:16px">
      <div class="card stat"><div class="label">Upcoming meetings</div><div class="value">${upcoming.length}</div></div>
      <div class="card stat"><div class="label">Minutes awaiting approval</div><div class="value">${pending.length}</div></div>
      <div class="card stat"><div class="label">Open action items</div><div class="value">${actions.length}</div></div>
      <div class="card stat"><div class="label">Active board members</div><div class="value">${activeMembers.size}</div></div>
    </div>

    <div class="grid cols-2">
      <div class="card">
        <div class="card-head"><h2>Upcoming meetings</h2><a href="#/meetings" class="small">All meetings →</a></div>
        ${upcoming.length ? `<table><tbody>${upcoming.map(m => {
          const p = progress(m.prep);
          const rsvp = m.invitees.filter(i => i.rsvp === 'pending').length;
          return `<tr>
            <td><a href="#/meetings/${m.id}"><b>${esc(meetingTitle(m))}</b></a>
              <div class="small muted">${fmtDateShort(m.date)} · ${fmtTime(m.time)} ${m.timeZone === 'America/Los_Angeles' ? 'PT' : 'ET'}${rsvp ? ` · ${rsvp} RSVP${rsvp > 1 ? 's' : ''} pending` : ''}</div></td>
            <td style="width:140px"><div class="small muted">Prep ${p}%</div><div class="progress"><div style="width:${p}%"></div></div></td>
          </tr>`;
        }).join('')}</tbody></table>` : `<div class="empty">No upcoming meetings. <a href="#" id="new-meeting-2">Create one</a>.</div>`}
      </div>

      <div class="card">
        <div class="card-head"><h2>Needs follow-up</h2></div>
        ${inFollowup.length || pending.length ? `<table><tbody>
          ${inFollowup.map(m => `<tr><td><a href="#/meetings/${m.id}?stage=followup">${esc(meetingTitle(m))}</a>
            <div class="small muted">${fmtDateShort(m.date)}</div></td>
            <td class="actions"><span class="pill amber">Follow-up ${progress(m.followup)}%</span></td></tr>`).join('')}
          ${pending.filter(m => !inFollowup.includes(m)).map(m => `<tr><td><a href="#/meetings/${m.id}?stage=followup">${esc(meetingTitle(m))}</a>
            <div class="small muted">${fmtDateShort(m.date)}</div></td>
            <td class="actions"><span class="pill blue">Minutes not approved</span></td></tr>`).join('')}
        </tbody></table>` : `<div class="empty">Nothing waiting on you.</div>`}
      </div>

      <div class="card" style="grid-column:1/-1">
        <div class="card-head"><h2>Open action items</h2></div>
        ${actions.length ? `<table><thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>From meeting</th></tr></thead><tbody>
          ${actions.map(a => `<tr>
            <td>${esc(a.text)}</td><td>${esc(a.owner)}</td>
            <td class="nowrap">${a.due ? `<span class="pill ${a.due < todayISO() ? 'red' : 'gray'}">${fmtDateShort(a.due)}</span>` : ''}</td>
            <td><a href="#/meetings/${a.meeting.id}?stage=followup">${esc(meetingTitle(a.meeting))}, ${fmtDateShort(a.meeting.date)}</a></td>
          </tr>`).join('')}</tbody></table>` : `<div class="empty">No open action items.</div>`}
      </div>
    </div>

    ${d.companies.length === 0 ? `<div class="card" style="margin-top:16px">
      <h2>Getting started</h2>
      <ol class="muted"><li>Add your companies under <a href="#/companies">Companies</a>.</li>
      <li>Add board members under <a href="#/people">Board members</a>, then add each one's seat on a company's page.</li>
      <li>Create your first meeting.</li></ol></div>` : ''}
  `;
  el.querySelector('#new-meeting').onclick = () => openNewMeeting();
  const n2 = el.querySelector('#new-meeting-2');
  if (n2) n2.onclick = e => { e.preventDefault(); openNewMeeting(); };
}
