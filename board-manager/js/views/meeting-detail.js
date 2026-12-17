/* =========================================================
   meeting-detail.js: one board meeting, in three stages:
     PREP      checklist, invitation email (ET+PT), RSVPs, deck
     MEETING   times, attendance, quorum, agenda by slide, motions + votes, notes
     FOLLOW-UP send deck, minutes (.docx), minutes approval, action items

   How editing works: every input has data-scope / data-id / data-f
   attributes saying which record and field it edits. One handler
   (bindEvents at the bottom) writes the value and saves.
   ========================================================= */

import { store, mutate, meeting, company, person, personName, meetingTitle, seatFor, seatsOn, directorsOf, quorumInfo, tally,
  autoChecks, syncMinutesApprovals, progress, tick, STAGES, GUEST_ROLES, isCurrentSeat, listName, refName, MEETING_TYPES, userName, labelFields } from '../state.js';
import { esc, uid, fmtDateShort, fmtTime, nowIn, todayISO, modal, confirmDialog, toast, formData, copyRich, copyText, $, $$, ZONES, ICON } from '../utils.js';
import { inviteEmail, deckEmail, mailto, bothTimes, meetingDateLong, buildDeck, buildMinutes, deckFileName, minutesFileName } from '../generators.js';
import { frameworkDeckFromTemplate } from '../office.js';
import { uploadTemplate } from './companies.js';
import * as storage from '../storage.js';

const STAGE_KEYS = STAGES.map(s => s.key);

export function render(el, id) {
  const m = meeting(id);
  if (!m) { el.innerHTML = '<div class="card empty">Meeting not found. <a href="#/meetings">Back to meetings</a></div>'; return; }
  const co = company(m.companyId);
  const queryStage = new URLSearchParams(location.hash.split('?')[1] || '').get('stage');
  const viewing = queryStage || sessionStorage.getItem('bm-view-' + id) || (m.stage === 'closed' ? 'followup' : m.stage);
  const curIdx = STAGE_KEYS.indexOf(m.stage);

  el.innerHTML = `
    <div class="page-head">
      <div>
        <div class="small"><a href="#/meetings">Meetings</a> / <a href="#/companies/${co?.id}">${esc(co?.name)}</a> /</div>
        <h1>${esc(meetingTitle(m))}</h1>
        <div class="sub">${esc(meetingDateLong(m))} · ${esc(bothTimes(m))}${m.location ? ' · ' + esc(m.location) : ''}</div>
      </div>
      <div class="row">
        <button class="btn" data-action="edit-details">Edit details</button>
        <button class="btn danger" data-action="delete">Delete</button>
      </div>
    </div>

    <div class="stepper">
      ${STAGES.map((s, i) => `
        <button class="step ${i < curIdx ? 'done' : ''} ${i === curIdx ? 'current' : ''} ${s.key === viewing ? 'viewing' : ''}" data-action="view" data-stage="${s.key}">
          <span class="num">${i < curIdx ? ICON.check : i + 1}</span>
          <span><span class="t">${s.label}</span><br><span class="d">${s.desc}</span></span>
        </button>`).join('')}
    </div>
    ${viewing !== m.stage && viewing !== 'closed' ? `<div class="banner info" style="border-radius:8px;margin:-8px 0 16px">
      <span>You're viewing <b>${STAGES.find(s => s.key === viewing).label}</b>. Current stage is <b>${STAGES[curIdx].label}</b>.</span>
      <button class="btn sm" data-action="set-stage" data-to="${viewing}">Make ${STAGES.find(s => s.key === viewing).label} the current stage</button></div>` : ''}

    ${viewing === 'prep' ? prepView(m) : ''}
    ${viewing === 'meeting' ? meetingView(m) : ''}
    ${viewing === 'followup' || viewing === 'closed' ? followupView(m) : ''}
  `;
  bindEvents(el, m);
}

/* =================== PREP =================== */

function prepView(m) {
  const email = inviteEmail(m);
  const pending = m.invitees.filter(i => i.rsvp === 'pending').length;
  const accepted = m.invitees.filter(i => i.rsvp === 'accepted').length;
  const declined = m.invitees.filter(i => i.rsvp === 'declined').length;
  return `
    <div class="grid cols-2">
      ${checklistCard(m, 'prep', 'Prep checklist')}
      <div class="card">
        <div class="card-head"><h3>Invitation email</h3>
          ${m.inviteSentOn ? `<span class="pill green">Sent ${fmtDateShort(m.inviteSentOn)}</span>` : '<span class="pill gray">Not sent</span>'}</div>
        <div class="small muted" style="margin-bottom:6px"><b>To (BCC):</b> ${email.to.length ? esc(email.to.join('; ')) : 'No invitee emails on file'}</div>
        <div class="small muted" style="margin-bottom:8px"><b>Subject:</b> ${esc(email.subject)}</div>
        <div class="email-preview">${esc(email.text)}</div>
        <div class="row" style="margin-top:12px">
          <button class="btn" data-action="copy-invite">Copy email</button>
          <a class="btn" href="${esc(mailto(email))}">Open in Outlook</a>
          <span class="spacer"></span>
          ${m.inviteSentOn ? '' : '<button class="btn primary" data-action="invite-sent">Mark as sent</button>'}
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Board members invited and RSVPs</h3>
        <div class="row small"><span class="pill green">${accepted} accepted</span><span class="pill red">${declined} declined</span><span class="pill gray">${pending} pending</span>
        <button class="btn sm" data-action="add-invitee">+ Add board member</button></div></div>
      ${inviteeTable(m, 'rsvp')}
      <hr class="sep">
      ${guestsBlock(m, false)}
    </div>

    ${deckCard(m)}

    <div class="row" style="margin-top:20px;justify-content:flex-end">
      <span class="small muted">You can pre-fill agenda items on the Meeting tab before the meeting.</span>
      ${m.stage === 'prep' ? '<button class="btn primary" data-action="set-stage" data-to="meeting">Prep done: go to Meeting →</button>' : ''}
    </div>`;
}

/* =================== MEETING =================== */

function meetingView(m) {
  const q = quorumInfo(m);
  const dirsPresent = directorsOf(m).filter(d => d.inv.attended === true);
  const unlinked = m.motions.filter(mo => !m.agenda.some(a => a.id === mo.agendaItemId));
  return `
    <div class="grid cols-2">
      <div class="card">
        <h3>Meeting times <span class="small muted">(${ZONES[m.timeZone] || 'Eastern'})</span></h3>
        ${['calledToOrder:Called to order', 'quorumTime:Quorum reached', 'adjournTime:Adjourned'].map(x => {
          const [f, label] = x.split(':');
          return `<div class="row" style="margin-bottom:10px">
            <span style="width:130px" class="small"><b>${label}</b></span>
            <input type="time" data-scope="meeting" data-f="${f}" value="${esc(m[f])}" style="width:140px">
            <button class="btn sm" data-action="now" data-f="${f}">Now</button>
          </div>`;
        }).join('')}
      </div>
      <div class="card">
        <h3>Quorum</h3>
        <div class="row" style="margin-bottom:8px">
          <span class="pill ${q.hasQuorum ? 'green' : 'amber'}" style="font-size:13px">${q.hasQuorum ? 'Quorum present' : 'No quorum yet'}</span>
        </div>
        <div class="kv small">
          <dt>Directors present</dt><dd><b>${q.present}</b> of ${q.total} (majority is ${q.majority})</dd>
          <dt>Voting % present</dt><dd><b>${round(q.presentVoting)}%</b> of ${round(q.totalVoting)}%</dd>
        </div>
        <p class="small muted" style="margin-top:8px">Based on a simple majority of invited directors. Check your bylaws.</p>
      </div>
    </div>

    ${rolesCard(m, dirsPresent)}

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Attendance</h3>
        <div class="row"><button class="btn sm" data-action="accepted-present">Mark everyone who accepted as present</button>
        <button class="btn sm" data-action="add-invitee">+ Add board member</button></div></div>
      ${inviteeTable(m, 'attendance')}
      <hr class="sep">
      ${guestsBlock(m, true)}
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Agenda by slide</h3><button class="btn sm primary" data-action="add-agenda">+ Agenda item</button></div>
      ${m.agenda.length ? m.agenda.map((a, i) => agendaBlock(m, a, i, dirsPresent)).join('') : '<div class="empty">No agenda items yet. Add one per slide or topic.</div>'}
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Other motions (not tied to an agenda item)</h3><button class="btn sm" data-action="add-motion">+ Motion</button></div>
      ${unlinked.length ? unlinked.map(mo => motionBlock(m, mo, dirsPresent)).join('') : '<div class="small muted">None</div>'}
    </div>

    <div class="card" style="margin-top:16px">
      <h3>General notes</h3>
      <textarea data-scope="meeting" data-f="notes" style="min-height:140px" placeholder="Anything else from the meeting. These go into the minutes draft as notes for you to edit.">${esc(m.notes)}</textarea>
    </div>

    <div class="row" style="margin-top:20px;justify-content:flex-end">
      ${m.stage === 'meeting' ? '<button class="btn primary" data-action="end-meeting">End meeting: go to Follow-up →</button>' : ''}
    </div>`;
}

function agendaBlock(m, a, i, dirsPresent) {
  const motions = m.motions.filter(mo => mo.agendaItemId === a.id);
  const attendeeOptions = sel => `<option value="">n/a</option>` +
    m.invitees.map(inv => `<option value="${inv.personId}" ${sel === inv.personId ? 'selected' : ''}>${esc(personName(inv.personId))}</option>`).join('') +
    m.guests.map(g => `<option value="guest:${g.id}" ${sel === 'guest:' + g.id ? 'selected' : ''}>${esc(g.name)} (${esc(g.role)})</option>`).join('');
  return `
    <div class="block">
      <div class="block-head">
        <input type="text" data-scope="agenda" data-id="${a.id}" data-f="slide" value="${esc(a.slide)}" placeholder="Slide #" style="width:80px" class="inline-input">
        <input type="text" data-scope="agenda" data-id="${a.id}" data-f="title" value="${esc(a.title)}" placeholder="Agenda item title" class="inline-input" style="flex:2;font-weight:600">
        <input type="text" data-scope="agenda" data-id="${a.id}" data-f="presenter" value="${esc(a.presenter)}" placeholder="Presenter" class="inline-input" style="flex:1">
        <button class="btn sm ghost" data-action="move-agenda" data-id="${a.id}" data-dir="-1" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn sm ghost" data-action="move-agenda" data-id="${a.id}" data-dir="1" title="Move down" ${i === m.agenda.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn sm ghost danger" data-action="del-agenda" data-id="${a.id}" title="Delete">${ICON.x}</button>
      </div>
      ${a.approvesMinutesOf ? `<div class="small muted" style="margin-bottom:6px">Passing a motion on this item marks the earlier meeting's minutes as approved.</div>` : ''}
      <textarea data-scope="agenda" data-id="${a.id}" data-f="discussion" placeholder="Discussion notes" style="min-height:60px">${esc(a.discussion)}</textarea>

      <div style="margin-top:10px">
        <div class="small"><b>Comments and responses</b></div>
        ${(a.comments || []).map(c => `
          <div class="row" style="margin-top:6px;align-items:flex-start">
            <select data-scope="comment" data-parent="${a.id}" data-id="${c.id}" data-f="by" style="width:170px">${attendeeOptions(c.by)}</select>
            <textarea data-scope="comment" data-parent="${a.id}" data-id="${c.id}" data-f="comment" placeholder="Comment / question" style="flex:1;min-height:38px">${esc(c.comment)}</textarea>
            <textarea data-scope="comment" data-parent="${a.id}" data-id="${c.id}" data-f="response" placeholder="Response" style="flex:1;min-height:38px">${esc(c.response)}</textarea>
            <button class="btn sm ghost danger" data-action="del-comment" data-parent="${a.id}" data-id="${c.id}" aria-label="Remove">${ICON.x}</button>
          </div>`).join('')}
        <div class="row" style="margin-top:8px">
          <button class="btn sm" data-action="add-comment" data-id="${a.id}">+ Comment</button>
          <button class="btn sm" data-action="add-motion" data-id="${a.id}">+ Motion</button>
        </div>
      </div>
      ${motions.map(mo => motionBlock(m, mo, dirsPresent)).join('')}
    </div>`;
}

function motionBlock(m, mo, dirsPresent) {
  const t = tally(m, mo);
  const dirOptions = sel => `<option value="">n/a</option>` + dirsPresent.map(d =>
    `<option value="${d.person.id}" ${sel === d.person.id ? 'selected' : ''}>${esc(listName(d.person))}</option>`).join('');
  const resultPill = { passed: 'green', failed: 'red', tabled: 'gray', withdrawn: 'gray' }[mo.result];
  return `
    <div class="block" style="margin-top:12px;background:var(--plum-50)">
      <div class="block-head">
        <span class="title">Motion ${mo.result ? `<span class="pill ${resultPill}">${mo.result}</span>` : ''} ${t.unanimous ? '<span class="pill green">Unanimous</span>' : ''}</span>
        <label class="small"><input type="checkbox" data-scope="motion" data-id="${mo.id}" data-f="isResolution" ${mo.isResolution ? 'checked' : ''}> Resolution</label>
        <button class="btn sm ghost danger" data-action="del-motion" data-id="${mo.id}" aria-label="Remove">${ICON.x}</button>
      </div>
      <textarea data-scope="motion" data-id="${mo.id}" data-f="text" placeholder="What was moved, e.g. approve the December 2025 board notes as written, moving them into the record" style="min-height:50px">${esc(mo.text)}</textarea>
      <div class="row" style="margin-top:10px">
        <label class="field" style="flex:1"><span>Moved by (first)</span><select data-scope="motion" data-id="${mo.id}" data-f="movedBy">${dirOptions(mo.movedBy)}</select></label>
        <label class="field" style="flex:1"><span>Seconded by</span><select data-scope="motion" data-id="${mo.id}" data-f="secondedBy">${dirOptions(mo.secondedBy)}</select></label>
        <label class="field" style="flex:1"><span>Result ${t.suggested && !mo.result ? `<span class="muted">(tally suggests: ${t.suggested})</span>` : ''}</span>
          <select data-scope="motion" data-id="${mo.id}" data-f="result">
            ${['', 'passed', 'failed', 'tabled', 'withdrawn'].map(r => `<option value="${r}" ${mo.result === r ? 'selected' : ''}>${r ? r[0].toUpperCase() + r.slice(1) : 'Choose…'}</option>`).join('')}
          </select></label>
      </div>
      ${dirsPresent.length ? `
        <div class="row between" style="margin-top:10px"><span class="small"><b>Votes</b> (directors marked present)</span>
          <button class="btn sm" data-action="all-yes" data-id="${mo.id}">All in favor</button></div>
        <table style="margin-top:4px"><tbody>
          ${dirsPresent.map(d => {
            const v = mo.votes?.[d.person.id] || '';
            return `<tr><td>${esc(d.person.name)} <span class="small muted">${d.seat?.votingPct != null ? d.seat.votingPct + '%' : ''}</span></td>
              <td class="actions"><span class="seg">${['yes', 'no', 'abstain', 'recused'].map(x =>
                `<button class="${x} ${v === x ? 'on' : ''}" data-action="vote" data-id="${mo.id}" data-pid="${d.person.id}" data-val="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</span></td></tr>`;
          }).join('')}
        </tbody></table>
        <div class="small muted" style="margin-top:6px">${t.yes.length} yes (${round(t.yesPct)}% of vote) · ${t.no.length} no (${round(t.noPct)}%) · ${t.abstain.length} abstain · ${t.recused.length} recused${t.unrecorded.length ? ` · ${t.unrecorded.length} not recorded` : ''}</div>`
        : '<div class="small muted" style="margin-top:8px">Mark directors present in Attendance to record votes.</div>'}
    </div>`;
}

/* =================== FOLLOW-UP =================== */

function followupView(m) {
  const email = deckEmail(m);
  const laterSame = store.data.meetings.filter(x => x.companyId === m.companyId && x.date > m.date);
  const approvedAt = m.minutes.approvedAtMeetingId && meeting(m.minutes.approvedAtMeetingId);
  return `
    <div class="grid cols-2">
      ${checklistCard(m, 'followup', 'Follow-up checklist')}
      <div class="card">
        <div class="card-head"><h3>Send the deck to meeting members</h3>
          ${m.deckSentOn ? `<span class="pill green">Sent ${fmtDateShort(m.deckSentOn)}</span>` : ''}</div>
        <div class="small muted" style="margin-bottom:6px"><b>To (BCC):</b> ${esc(email.to.join('; ')) || 'n/a'}</div>
        <div class="small muted" style="margin-bottom:8px"><b>Subject:</b> ${esc(email.subject)}</div>
        <div class="email-preview">${esc(email.text)}</div>
        ${m.deckLink ? '' : '<p class="small" style="color:var(--amber);margin-top:8px">Add the SharePoint link on the Prep tab first.</p>'}
        <div class="row" style="margin-top:12px">
          <button class="btn" data-action="copy-deck-email">Copy email</button>
          <a class="btn" href="${esc(mailto(email))}">Open in Outlook</a>
          <span class="spacer"></span>
          ${m.deckSentOn ? '' : '<button class="btn primary" data-action="deck-sent">Mark as sent</button>'}
        </div>
        <hr class="sep">
        <div class="row between"><span class="small muted">Once the deck is final, save it as ${esc(company(m.companyId)?.name)}'s template so next quarter's framework deck starts from it.</span>
          <button class="btn sm" data-action="final-deck-template">Save final deck as template…</button></div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Meeting minutes</h3>
        ${m.minutes.approvedOn ? `<span class="pill green">Approved ${fmtDateShort(m.minutes.approvedOn)}</span>`
          : m.minutes.draftedOn ? `<span class="pill amber">Drafted ${fmtDateShort(m.minutes.draftedOn)}</span>` : '<span class="pill gray">Not drafted</span>'}</div>
      <p class="small muted">Builds the minutes in your format from the roles, attendance, agenda items, comments, motions and votes,
        using ${company(m.companyId)?.templates?.minutes ? `${esc(company(m.companyId).name)}'s minutes template (logo and header included)` : 'a plain template. <a href="#/companies/' + m.companyId + '">Upload a past minutes file</a> on the company page to get your logo and header'}.
        Anything in <span style="background:#ff0">[brackets]</span> is highlighted yellow for you to fill in. Saved under <i>Meetings / ${esc(company(m.companyId)?.name)} / ${esc(m.date)}</i>.</p>
      <div class="row">
        <button class="btn primary" data-action="gen-minutes">${m.minutes.draftedOn ? 'Re-create minutes draft' : 'Create minutes draft (.docx)'}</button>
        ${m.minutes.file ? `<span class="small muted">Saved: ${esc(m.minutes.file)}</span>` : ''}
      </div>
      <hr class="sep">
      <div class="small"><b>Approval</b></div>
      ${m.minutes.approvedOn
        ? `<p class="small">Approved on ${fmtDateShort(m.minutes.approvedOn)}${approvedAt ? ` at the <a href="#/meetings/${approvedAt.id}">${fmtDateShort(approvedAt.date)} meeting</a>` : ' (marked manually)'}.
            ${m.minutes.approvedManually ? '<a href="#" data-action="unapprove">Undo</a>' : ''}</p>`
        : `<p class="small muted">${laterSame.length ? 'An “Approval of minutes” item was added to the next meeting. ' : 'When you create the next meeting for this company, an “Approval of minutes” item is added automatically. '}
            Passing that motion marks these minutes approved.</p>
           <div class="row"><span class="small">Or mark approved on</span><input type="date" id="manual-approve" value="${todayISO()}" style="width:160px">
             <button class="btn sm" data-action="approve-manual">Mark approved</button></div>`}
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Action items</h3><button class="btn sm primary" data-action="add-action">+ Action item</button></div>
      ${m.actions.length ? `<table><thead><tr><th style="width:40px">Done</th><th>Action</th><th style="width:200px">Owner</th><th style="width:160px">Due</th><th></th></tr></thead><tbody>
        ${m.actions.map(a => `<tr>
          <td><input type="checkbox" data-scope="action" data-id="${a.id}" data-f="done" ${a.done ? 'checked' : ''}></td>
          <td><input type="text" class="inline-input" data-scope="action" data-id="${a.id}" data-f="text" value="${esc(a.text)}" placeholder="What needs to happen"></td>
          <td><input type="text" class="inline-input" data-scope="action" data-id="${a.id}" data-f="owner" value="${esc(a.owner)}" list="owners"></td>
          <td><input type="date" class="inline-input" data-scope="action" data-id="${a.id}" data-f="due" value="${esc(a.due)}"></td>
          <td class="actions"><button class="btn sm ghost danger" data-action="del-action" data-id="${a.id}" aria-label="Remove">${ICON.x}</button></td>
        </tr>`).join('')}</tbody></table>
        <datalist id="owners">${m.invitees.map(i => `<option value="${esc(personName(i.personId))}">`).join('')}${m.guests.map(g => `<option value="${esc(g.name)}">`).join('')}</datalist>`
        : '<div class="empty">No action items.</div>'}
    </div>

    <div class="row" style="margin-top:20px;justify-content:flex-end">
      ${m.stage === 'followup' ? '<button class="btn primary" data-action="set-stage" data-to="closed">Close meeting</button>' : ''}
      ${m.stage === 'closed' ? '<span class="pill green">This meeting is closed</span> <button class="btn sm" data-action="set-stage" data-to="followup">Reopen</button>' : ''}
    </div>`;
}

/* =================== Shared pieces =================== */

function checklistCard(m, list, title) {
  const items = m[list];
  const p = progress(items);
  return `<div class="card">
    <div class="card-head"><h3>${title}</h3><span class="small muted">${p}%</span></div>
    <div class="progress" style="margin-bottom:10px"><div style="width:${p}%"></div></div>
    <ul class="checklist">${items.map(i => `
      <li class="${i.done ? 'done' : ''}">
        <input type="checkbox" data-scope="check" data-parent="${list}" data-id="${i.id}" data-f="done" ${i.done ? 'checked' : ''}>
        <span class="label">${esc(i.label)}</span>
        ${i.key ? '<span class="small muted" title="Ticked automatically when you do this step in the app">auto</span>' : ''}
      </li>`).join('')}</ul>
  </div>`;
}

/** Invited board members, with either RSVP or attendance controls. */
function inviteeTable(m, mode) {
  if (!m.invitees.length) return '<div class="empty">No board members invited.</div>';
  const rsvpPill = { accepted: 'green', declined: 'red', pending: 'gray' };
  return `<table><thead><tr><th>Name</th><th>Board title</th><th>Voting %</th>${mode === 'rsvp' ? '<th>Email</th><th>RSVP</th>' : '<th>RSVP</th><th>Attendance</th>'}<th></th></tr></thead><tbody>
    ${m.invitees.map(inv => {
      const p = person(inv.personId), s = seatFor(inv.personId, m.companyId, m.date);
      return `<tr>
        <td><a href="#/people/${inv.personId}">${esc(listName(p))}</a></td>
        <td>${esc(s?.title || '')}</td>
        <td>${s?.votingPct != null ? s.votingPct + '%' : ''}</td>
        ${mode === 'rsvp' ? `
          <td class="small">${esc(p?.email || '')}</td>
          <td><span class="seg">${['pending', 'accepted', 'declined'].map(v =>
            `<button class="${v === 'accepted' ? 'yes' : v === 'declined' ? 'no' : ''} ${inv.rsvp === v ? 'on' : ''}" data-action="rsvp" data-pid="${inv.personId}" data-val="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</span></td>`
        : `
          <td><span class="pill ${rsvpPill[inv.rsvp]}">${inv.rsvp}</span></td>
          <td><span class="seg">
            <button class="yes ${inv.attended === true ? 'on' : ''}" data-action="attend" data-pid="${inv.personId}" data-val="true">Present</button>
            <button class="no ${inv.attended === false ? 'on' : ''}" data-action="attend" data-pid="${inv.personId}" data-val="false">Absent</button>
          </span></td>`}
        <td class="actions"><button class="btn sm ghost danger" data-action="remove-invitee" data-pid="${inv.personId}" title="Remove from this meeting">${ICON.x}</button></td>
      </tr>`;
    }).join('')}</tbody></table>`;
}

/** Observers and other non-member attendees (stored on this meeting only). */
function guestsBlock(m, showAttendance) {
  return `<div class="row between" style="margin-bottom:8px"><h3 style="margin:0">Observers and other attendees</h3>
      <button class="btn sm" data-action="add-guest">+ Add attendee</button></div>
    ${m.guests.length ? `<table><tbody>${m.guests.map(g => `<tr>
      <td><input type="text" class="inline-input" data-scope="guest" data-id="${g.id}" data-f="name" value="${esc(g.name)}" placeholder="Name"></td>
      <td style="width:170px"><select class="inline-input" data-scope="guest" data-id="${g.id}" data-f="role">${GUEST_ROLES.map(r => `<option ${g.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
      <td><input type="text" class="inline-input" data-scope="guest" data-id="${g.id}" data-f="affiliation" value="${esc(g.affiliation)}" placeholder="Organization / title"></td>
      ${showAttendance ? `<td style="width:110px"><label class="small"><input type="checkbox" data-scope="guest" data-id="${g.id}" data-f="attended" ${g.attended !== false ? 'checked' : ''}> Present</label></td>` : ''}
      <td class="actions"><button class="btn sm ghost danger" data-action="remove-guest" data-id="${g.id}" aria-label="Remove">${ICON.x}</button></td>
    </tr>`).join('')}</tbody></table>` : '<div class="small muted">None. Add the CEO, counsel, observers and others here.</div>'}`;
}

const round = n => Math.round(n * 100) / 100;

/* =================== Events =================== */

function bindEvents(el, m) {
  const id = m.id;
  const cur = () => meeting(id);
  /** Change this meeting, re-run automatic checks, save. */
  const save = (fn, render = true) => mutate(d => { const mm = meeting(id); fn(mm); autoChecks(mm); syncMinutesApprovals(d); }, { render });

  /** Finds the record an input edits, from its data-scope / data-id / data-parent. */
  function recordFor(mm, ds) {
    switch (ds.scope) {
      case 'meeting': return mm;
      case 'agenda': return mm.agenda.find(a => a.id === ds.id);
      case 'comment': return mm.agenda.find(a => a.id === ds.parent)?.comments.find(c => c.id === ds.id);
      case 'motion': return mm.motions.find(x => x.id === ds.id);
      case 'action': return mm.actions.find(x => x.id === ds.id);
      case 'guest': return mm.guests.find(x => x.id === ds.id);
      case 'check': return mm[ds.parent].find(x => x.id === ds.id);
    }
  }
  const valueOf = t => t.type === 'checkbox' ? t.checked : t.value;

  // Typing: save without re-rendering (so you don't lose your cursor)
  el.oninput = e => {
    const t = e.target;
    if (!t.dataset.scope || t.tagName === 'SELECT' || t.type === 'checkbox') return;
    save(mm => { const r = recordFor(mm, t.dataset); if (r) r[t.dataset.f] = valueOf(t); }, false);
  };
  // Dropdowns and checkboxes: save and re-render (they affect other parts of the page)
  el.onchange = e => {
    const t = e.target;
    if (!t.dataset.scope) return;
    const rerender = t.tagName === 'SELECT' || t.type === 'checkbox' || t.type === 'url';
    save(mm => { const r = recordFor(mm, t.dataset); if (r) r[t.dataset.f] = valueOf(t); }, rerender);
  };

  el.onclick = async e => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const ds = b.dataset;
    if (b.tagName === 'A' && b.getAttribute('href') === '#') e.preventDefault();

    switch (ds.action) {
      case 'view':
        sessionStorage.setItem('bm-view-' + id, ds.stage === 'closed' ? 'followup' : ds.stage);
        location.hash = `#/meetings/${id}`;
        render(el, id);
        break;
      case 'set-stage':
        save(mm => { mm.stage = ds.to; });
        sessionStorage.setItem('bm-view-' + id, ds.to === 'closed' ? 'followup' : ds.to);
        history.replaceState(null, '', `#/meetings/${id}`);
        render(el, id);
        window.scrollTo(0, 0);
        break;
      case 'end-meeting':
        save(mm => { if (!mm.adjournTime) mm.adjournTime = nowIn(mm.timeZone); mm.stage = 'followup'; });
        sessionStorage.setItem('bm-view-' + id, 'followup');
        history.replaceState(null, '', `#/meetings/${id}`);
        render(el, id); window.scrollTo(0, 0);
        break;
      case 'edit-details': editDetails(cur()); break;
      case 'delete':
        if (await confirmDialog('Delete this meeting and everything recorded in it? Attendance stats will no longer include it.')) {
          mutate(d => { d.meetings = d.meetings.filter(x => x.id !== id); syncMinutesApprovals(d); });
          location.hash = '#/meetings';
        }
        break;

      /* Prep */
      case 'copy-invite': { const em = inviteEmail(cur()); copyRich(em.html, em.text); break; }
      case 'invite-sent': save(mm => { mm.inviteSentOn = todayISO(); tick(mm, 'prep', 'invite'); }); break;
      case 'rsvp': save(mm => { mm.invitees.find(i => i.personId === ds.pid).rsvp = ds.val; }); break;
      case 'add-invitee': addInvitee(cur(), save); break;
      case 'remove-invitee':
        save(mm => {
          mm.invitees = mm.invitees.filter(i => i.personId !== ds.pid);
          for (const mo of mm.motions) { if (mo.votes) delete mo.votes[ds.pid]; if (mo.movedBy === ds.pid) mo.movedBy = ''; if (mo.secondedBy === ds.pid) mo.secondedBy = ''; }
        });
        break;
      case 'add-guest': save(mm => mm.guests.push({ id: uid('g_'), name: '', role: 'Observer', affiliation: '', attended: true })); break;
      case 'remove-guest': save(mm => { mm.guests = mm.guests.filter(g => g.id !== ds.id); }); break;
      case 'gen-deck': await generateDeck(cur(), save); break;
      case 'deck-template': {
        const ref = await uploadTemplate(company(cur().companyId), 'deck');
        if (ref) render(el, id);
        break;
      }
      case 'final-deck-template': await uploadTemplate(company(cur().companyId), 'deck'); break;

      /* Meeting */
      case 'now': save(mm => { mm[ds.f] = nowIn(mm.timeZone); }); break;
      case 'attend': save(mm => { const inv = mm.invitees.find(i => i.personId === ds.pid); inv.attended = inv.attended === (ds.val === 'true') ? null : ds.val === 'true'; }); break;
      case 'accepted-present': save(mm => mm.invitees.forEach(i => { if (i.rsvp === 'accepted') i.attended = true; else if (i.attended == null) i.attended = false; })); break;
      case 'add-agenda': save(mm => mm.agenda.push({ id: uid('a_'), slide: String(mm.agenda.length + 1), title: '', presenter: '', discussion: '', comments: [] })); break;
      case 'del-agenda':
        if (await confirmDialog('Delete this agenda item and its motions?')) save(mm => { mm.agenda = mm.agenda.filter(a => a.id !== ds.id); mm.motions = mm.motions.filter(mo => mo.agendaItemId !== ds.id); });
        break;
      case 'move-agenda': save(mm => {
        const i = mm.agenda.findIndex(a => a.id === ds.id), j = i + Number(ds.dir);
        if (j >= 0 && j < mm.agenda.length) [mm.agenda[i], mm.agenda[j]] = [mm.agenda[j], mm.agenda[i]];
      }); break;
      case 'add-comment': save(mm => mm.agenda.find(a => a.id === ds.id).comments.push({ id: uid('k_'), by: '', comment: '', response: '' })); break;
      case 'del-comment': save(mm => { const a = mm.agenda.find(x => x.id === ds.parent); a.comments = a.comments.filter(c => c.id !== ds.id); }); break;
      case 'add-motion': save(mm => mm.motions.push({ id: uid('mo_'), agendaItemId: ds.id || '', text: '', movedBy: '', secondedBy: '', votes: {}, result: '', isResolution: false })); break;
      case 'del-motion': if (await confirmDialog('Delete this motion?')) save(mm => { mm.motions = mm.motions.filter(x => x.id !== ds.id); }); break;
      case 'vote': save(mm => { const mo = mm.motions.find(x => x.id === ds.id); mo.votes ||= {}; mo.votes[ds.pid] = mo.votes[ds.pid] === ds.val ? '' : ds.val; }); break;
      case 'all-yes': save(mm => {
        const mo = mm.motions.find(x => x.id === ds.id); mo.votes ||= {};
        directorsOf(mm).filter(d => d.inv.attended === true).forEach(d => { mo.votes[d.person.id] = 'yes'; });
        if (!mo.result) mo.result = 'passed';
      }); break;

      /* Follow-up */
      case 'copy-deck-email': { const em = deckEmail(cur()); copyRich(em.html, em.text); break; }
      case 'deck-sent': save(mm => { mm.deckSentOn = todayISO(); tick(mm, 'followup', 'send_deck'); }); break;
      case 'gen-minutes': await generateMinutes(cur(), save); break;
      case 'approve-manual': {
        const date = $('#manual-approve', el).value || todayISO();
        save(mm => { mm.minutes.approvedOn = date; mm.minutes.approvedManually = true; mm.minutes.approvedAtMeetingId = ''; });
        break;
      }
      case 'unapprove': save(mm => { mm.minutes.approvedManually = false; mm.minutes.approvedOn = ''; }); break;
      case 'add-action': save(mm => mm.actions.push({ id: uid('x_'), text: '', owner: '', due: '', done: false })); break;
      case 'del-action': save(mm => { mm.actions = mm.actions.filter(a => a.id !== ds.id); }); break;
    }
  };
}

/* =================== Dialogs and generators =================== */

function editDetails(m) {
  modal({
    title: 'Edit meeting details',
    body: `<div class="form-grid">
      <label class="field"><span>Date</span><input type="date" name="date" value="${esc(m.date)}"></label>
      <label class="field"><span>Type of meeting</span><select name="type">${MEETING_TYPES.map(t => `<option ${m.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field"><span>Start time</span><input type="time" name="time" value="${esc(m.time)}"></label>
      <label class="field"><span>End time</span><input type="time" name="endTime" value="${esc(m.endTime)}"></label>
      ${labelFields(m)}
      <label class="field"><span>Time zone</span><select name="timeZone">${Object.entries(ZONES).map(([k, v]) => `<option value="${k}" ${k === m.timeZone ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field full"><span>Location / meeting link</span><input type="text" name="location" value="${esc(m.location)}"></label>
    </div>`,
    onOpen(form) {
      form.labelFormat.onchange = () => { $('[data-quarter-field]', form).style.display = form.labelFormat.value === 'quarter' ? '' : 'none'; };
    },
    onSave(form) {
      const f = formData(form);
      mutate(() => { const mm = meeting(m.id); Object.assign(mm, f); autoChecks(mm); });
    },
  });
}

function addInvitee(m, save) {
  const invited = new Set(m.invitees.map(i => i.personId));
  const seats = seatsOn(m.companyId, m.date).filter(s => !invited.has(s.personId));
  const others = store.data.people.filter(p => !invited.has(p.id) && !seats.some(s => s.personId === p.id));
  modal({
    title: 'Add board member to meeting',
    saveLabel: 'Add',
    body: `<label class="field"><span>Board member</span><select name="pid">
      ${seats.length ? `<optgroup label="Active on this board">${seats.map(s => `<option value="${s.personId}">${esc(personName(s.personId))} · ${esc(s.title)}</option>`).join('')}</optgroup>` : ''}
      ${others.length ? `<optgroup label="Other people">${others.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>` : ''}
    </select></label>
    <p class="small muted" style="margin-top:8px">Non-members such as observers, management and counsel belong under "Observers and other attendees".</p>`,
    onSave(form) {
      const pid = form.pid.value;
      if (!pid) return false;
      save(mm => mm.invitees.push({ personId: pid, rsvp: 'pending', attended: mm.stage === 'prep' ? null : false }));
    },
  });
}

/**
 * Where this company's decks and minutes go: its own linked folder, or Meetings/<company> in the data folder.
 * Runs first in a click so the browser still allows the permission prompt / folder picker.
 */
async function docsTarget(co, m) {
  if (!co.docsFolder || storage.isDemo()) return { root: undefined, parts: ['Meetings', co.name, m.date] };
  let h = await storage.getCompanyFolder(co.id);
  if (h && !(await storage.hasPermission(h, true).catch(() => false))) h = null;
  if (!h) {
    toast(`Choose the synced “${co.docsFolder.name}” folder for ${co.name} decks and minutes`);
    h = await storage.linkCompanyFolder(co.id);
  }
  return { root: h, parts: [m.date] };
}

async function generateDeck(m, save) {
  const co = company(m.companyId);
  try {
    const target = await docsTarget(co, m);
    toast('Creating deck…');
    const tpl = await storage.readTemplate(co.templates?.deck);
    let blob, how;
    if (tpl) {
      ({ blob } = await frameworkDeckFromTemplate(tpl, { date: m.date, highlight: m.deckHighlight !== false }));
      how = 'from template';
    } else {
      if (co.templates?.deck) toast('The saved deck template could not be found in the folder. Using the built-in deck.', 'error');
      blob = await buildDeck(m);
      how = 'built-in';
    }
    const path = await storage.saveDocument(target.parts, deckFileName(m), blob, target.root);
    save(mm => { mm.deckFile = path || deckFileName(m) + ' (downloaded)'; mm.deckMadeFrom = how; tick(mm, 'prep', 'deck'); });
    toast(path ? `Saved to ${path}` : 'Deck downloaded');
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('Could not create deck: ' + e.message, 'error'); } }
}

async function generateMinutes(m, save) {
  const co = company(m.companyId);
  try {
    const target = await docsTarget(co, m);
    toast('Creating minutes…');
    let tpl = await storage.readTemplate(co.templates?.minutes);
    if (!tpl) tpl = await (await fetch('lib/minutes-base.docx')).arrayBuffer();
    const blob = await buildMinutes(m, tpl);
    const path = await storage.saveDocument(target.parts, minutesFileName(m), blob, target.root);
    save(mm => { mm.minutes.draftedOn = todayISO(); mm.minutes.file = path || minutesFileName(m) + ' (downloaded)'; tick(mm, 'followup', 'minutes'); });
    toast(path ? `Saved to ${path}` : 'Minutes downloaded');
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('Could not create minutes: ' + e.message, 'error'); } }
}

/* =================== Cards added for templates and roles =================== */

function deckCard(m) {
  const co = company(m.companyId);
  const t = co?.templates?.deck;
  return `<div class="card" style="margin-top:16px">
    <div class="card-head"><h3>Slide deck</h3>${m.deckLink ? '<span class="pill green">On SharePoint</span>' : ''}</div>
    ${t ? `<p class="small muted">Copies <b>${esc(t.original || t.name)}</b> (${esc(co.name)}'s deck template), changes the title-slide date to
        <b>${esc(meetingDateLong(m))}</b>, and saves it as <i>${esc(deckFileName(m))}</i> under <i>${co.docsFolder ? esc(co.docsFolder.name) : `Meetings / ${esc(co.name)}`} / ${esc(m.date)}</i>.</p>
      <label class="small"><input type="checkbox" data-scope="meeting" data-f="deckHighlight" ${m.deckHighlight !== false ? 'checked' : ''}>
        Highlight all slide text yellow so the President knows what to update</label>`
    : `<p class="small muted">No deck template for ${esc(co?.name)} yet. Choose last quarter's final deck and the framework deck will be a copy of it
        with the new date and highlighted text. Without a template, a plain deck is created.</p>`}
    <div class="row" style="margin-top:12px">
      <button class="btn primary" data-action="gen-deck">${m.deckFile ? 'Re-create framework deck' : 'Create framework deck'}</button>
      <button class="btn" data-action="deck-template">${t ? 'Use a different deck…' : 'Choose last deck as template…'}</button>
      ${m.deckFile ? `<span class="small muted">Saved: ${esc(m.deckFile)}</span>` : ''}
    </div>
    <div class="form-grid" style="margin-top:14px">
      <label class="field full"><span>SharePoint link to the final deck</span>
        <input type="url" data-scope="meeting" data-f="deckLink" value="${esc(m.deckLink)}" placeholder="https://yourcompany.sharepoint.com/..."></label>
    </div>
    ${m.deckLink ? `<a href="${esc(m.deckLink)}" target="_blank" rel="noopener" class="small">Open deck ↗</a>` : ''}
  </div>`;
}

/** Who called / ran the meeting, who took notes, and adjournment (all used in the minutes). */
function rolesCard(m, dirsPresent) {
  const anyone = sel => `<option value="">Choose…</option>`
    + m.invitees.map(i => `<option value="${i.personId}" ${sel === i.personId ? 'selected' : ''}>${esc(listName(person(i.personId)))}</option>`).join('')
    + m.guests.filter(g => g.name).map(g => `<option value="guest:${g.id}" ${sel === 'guest:' + g.id ? 'selected' : ''}>${esc(g.name)} (${esc(g.role)})</option>`).join('');
  const directors = sel => `<option value="">Choose…</option>` + dirsPresent.map(d =>
    `<option value="${d.person.id}" ${sel === d.person.id ? 'selected' : ''}>${esc(listName(d.person))}</option>`).join('');
  const sel = (f, opts) => `<select data-scope="meeting" data-f="${f}">${opts(m[f])}</select>`;
  return `<div class="card" style="margin-top:16px">
    <div class="card-head"><h3>Roles and adjournment</h3><span class="small muted">Used in the minutes</span></div>
    <div class="grid cols-4">
      <label class="field"><span>Meeting called by</span>${sel('calledBy', anyone)}</label>
      <label class="field"><span>Facilitated by</span>${sel('facilitatedBy', anyone)}</label>
      <label class="field"><span>Acting Secretary</span>${sel('actingSecretary', anyone)}</label>
      <label class="field"><span>Note taker</span><input type="text" data-scope="meeting" data-f="noteTaker" value="${esc(m.noteTaker ?? userName())}"></label>
      <label class="field"><span>Motion to adjourn by</span>${sel('adjournMovedBy', directors)}</label>
      <label class="field"><span>Seconded by</span>${sel('adjournSecondedBy', directors)}</label>
      <label class="field" style="grid-column:span 2"><span>Next meeting (sentence in minutes)</span>
        <input type="text" data-scope="meeting" data-f="nextMeetingNote" value="${esc(m.nextMeetingNote ?? 'The next meeting will be scheduled after the meeting.')}"></label>
    </div>
  </div>`;
}
