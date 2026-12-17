/* =========================================================
   state.js: the data model and every calculation on it.

   The whole app works on one object (store.data). Views call
   mutate(fn) to change it; mutate saves to disk and re-renders.

   DATA SHAPE (see also README.md):
   {
     meta:      { rev, savedBy, savedAt, schema }
     settings:  { prepChecklist: [labels], followupChecklist: [labels], defaultTimeZone }
     companies: [{ id, name, legalName, notes }]
     companies[].documents / people[].documents: [{ id, title, file:{parts,name}, originalName, size, type, uploadedOn, uploadedBy }]
     people:    [{ id, honorific, name, email, employer, notes, documents }]
     seats:     [{ id, personId, companyId, title, votingPct, paymentOptIn, tin, lbn, startDate, endDate, endReason }]
                 → TIN and Legal Business Name (LBN) are per seat, so one person can use different ones on different boards
                 → a seat with no endDate is a CURRENT board member; ended seats are the history
     meetings:  [{ id, companyId, type, date, time, timeZone, location, stage,
                   prep:[checklist], followup:[checklist], invitees:[{personId, rsvp, attended}],
                   guests:[{id,name,role,affiliation,attended}], deckLink, deckFile, inviteSentOn,
                   calledToOrder, quorumTime, adjournTime, agenda:[...], motions:[...], notes,
                   actions:[...], minutes:{ draftedOn, approvedOn, approvedAtMeetingId } }]
   }
   ========================================================= */

import { uid, todayISO, fmtDateShort } from './utils.js';
import * as storage from './storage.js';

/* Data format version. Raise it when the shape of the data changes, and add an
   upgrade step in normalize(). Upgrades must only ADD or COPY fields, never delete. */
export const SCHEMA = 2;

export const STAGES = [
  { key: 'prep', label: 'Prep', desc: 'Invite, RSVPs, deck' },
  { key: 'meeting', label: 'Meeting', desc: 'Attendance, motions, notes' },
  { key: 'followup', label: 'Follow-up', desc: 'Deck, minutes, actions' },
  { key: 'closed', label: 'Closed', desc: 'Minutes approved' },
];

export const SEAT_TITLES = ['Chair', 'Vice Chair', 'President', 'Secretary', 'Treasurer', 'Director', 'Independent Director'];
export const GUEST_ROLES = ['Observer', 'Management', 'Counsel', 'Auditor', 'Guest'];

/* Checklist items with a "key" are ticked automatically by the app
   when you do that step (e.g. generating the deck ticks "deck"). */
export const DEFAULT_PREP = [
  { key: 'date', label: 'Confirm meeting date and time' },
  { key: 'invite', label: 'Send invitation email to board (ET and PT times)' },
  { key: 'rsvp', label: 'Collect RSVPs from all invitees' },
  { key: 'deck', label: 'Create framework slide deck' },
  { key: null, label: 'President completes agenda in deck' },
  { key: 'deck_link', label: 'Upload deck to SharePoint and add the link' },
];
export const DEFAULT_FOLLOWUP = [
  { key: 'send_deck', label: 'Send slide deck to meeting members' },
  { key: 'minutes', label: 'Draft formal minutes' },
  { key: null, label: 'Minutes reviewed (President / counsel)' },
  { key: 'minutes_approved', label: 'Minutes approved by the board' },
  { key: 'actions', label: 'All action items complete' },
];

export function emptyData() {
  return {
    meta: { rev: 0, schema: SCHEMA },
    settings: {
      defaultTimeZone: 'America/New_York',
      prepChecklist: DEFAULT_PREP.map(i => ({ ...i })),
      followupChecklist: DEFAULT_FOLLOWUP.map(i => ({ ...i })),
    },
    companies: [], people: [], seats: [], meetings: [],
  };
}

/** Fills in anything missing (so older data files keep working as the app grows). */
export function normalize(d) {
  const base = emptyData();
  d = d || base;
  d.meta = { ...base.meta, ...(d.meta || {}) };
  if (!d.meta.schema) d.meta.schema = 1;
  d.settings = { ...base.settings, ...(d.settings || {}) };
  for (const k of ['companies', 'people', 'seats', 'meetings']) d[k] = d[k] || [];
  for (const c of d.companies) { c.templates ||= {}; c.documents ||= []; }
  for (const p of d.people) p.documents ||= [];

  // Upgrade 1 → 2: TIN and "current company" (used as the Legal Business Name) move from the
  // person to each of their seats. The old values are kept under person.legacy, never deleted.
  if ((d.meta.schema || 1) < 2) {
    for (const p of d.people) {
      const tin = p.tin || '', lbn = p.otherAffiliations || '';
      for (const s of d.seats.filter(x => x.personId === p.id)) {
        if (s.tin === undefined) s.tin = tin;
        if (s.lbn === undefined) s.lbn = lbn;
      }
      if (tin || lbn) p.legacy = { ...(p.legacy || {}), tin, otherAffiliations: lbn };
      delete p.tin; delete p.otherAffiliations;
    }
  }
  for (const s of d.seats) { s.tin ??= ''; s.lbn ??= ''; }
  for (const m of d.meetings) {
    m.invitees ||= []; m.guests ||= []; m.agenda ||= []; m.motions ||= []; m.actions ||= [];
    m.prep ||= []; m.followup ||= []; m.minutes ||= {};
    if (m.type === 'regular' || !m.type) m.type = 'Quarterly';
    if (m.type === 'special') m.type = 'Special';
    m.labelFormat ||= 'quarter';
  }
  if (d.meta.schema < SCHEMA) d.meta.schema = SCHEMA;
  return d;
}

/** True if the data file was saved by a NEWER version of the app than this one. */
export const isNewerData = d => (d?.meta?.schema || 1) > SCHEMA;

/* ---------- Store + saving ---------- */

export const store = {
  data: emptyData(),
  status: 'idle',      // idle | saving | saved | error | conflict | readonly
  readOnly: false,     // true when the file came from a newer app version (prevents losing its data)
  conflict: null,      // remote info when someone else saved
  lastError: null,
};

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); }
export function notify() { listeners.forEach(fn => fn()); }

let saveTimer = null;
export function userName() { return localStorage.getItem('bm-user') || ''; }
export function setUserName(n) { localStorage.setItem('bm-user', n); }

/**
 * Change data, then save (debounced) and re-render.
 *   mutate(d => { d.companies.push(...) })
 */
export function mutate(fn, { render = true } = {}) {
  fn(store.data);
  if (render) notify();
  scheduleSave();
}

function scheduleSave() {
  if (storage.isDemo()) { store.status = 'demo'; return; }
  if (store.readOnly) { store.status = 'readonly'; notifyStatus(); return; }
  clearTimeout(saveTimer);
  store.status = 'pending';
  notifyStatus();
  saveTimer = setTimeout(() => saveNow(), 700);
}

export async function saveNow(force = false) {
  clearTimeout(saveTimer);
  if (storage.isDemo()) return;
  if (store.readOnly) { store.status = 'readonly'; notifyStatus(); return; }
  if (store.status === 'conflict' && !force) return;
  store.status = 'saving'; notifyStatus();
  try {
    await storage.save(store.data, userName(), force);
    store.status = 'saved'; store.conflict = null;
  } catch (e) {
    if (e instanceof storage.ConflictError) { store.status = 'conflict'; store.conflict = e.remote; }
    else { store.status = 'error'; store.lastError = e; console.error(e); }
  }
  notifyStatus();
}
export function hasUnsaved() { return ['pending', 'saving', 'conflict', 'error'].includes(store.status); }

const statusListeners = new Set();
export function onStatus(fn) { statusListeners.add(fn); }
function notifyStatus() { statusListeners.forEach(fn => fn()); }

export function replaceData(d) { store.data = normalize(d); store.status = 'idle'; store.conflict = null; notify(); notifyStatus(); }

/* ---------- Lookups ---------- */

export const company = id => store.data.companies.find(c => c.id === id);
export const person = id => store.data.people.find(p => p.id === id);
export const meeting = id => store.data.meetings.find(m => m.id === id);
export const personName = id => person(id)?.name || '(removed)';
export const companyName = id => company(id)?.name || '(removed)';

/** Is a seat active on a given date? (default: today) */
export function seatActiveOn(seat, date = todayISO()) {
  return (!seat.startDate || seat.startDate <= date) && (!seat.endDate || seat.endDate >= date);
}
/** Current = no end date, or the end date is still in the future. */
export function isCurrentSeat(seat) { return !seat.endDate || seat.endDate > todayISO(); }

/** Current board seats for a company (sorted Chair first, then by name). */
export function currentSeats(companyId) {
  return sortSeats(store.data.seats.filter(s => s.companyId === companyId && isCurrentSeat(s)));
}
/** Former seats for a company (most recently ended first). */
export function pastSeats(companyId) {
  return store.data.seats
    .filter(s => s.companyId === companyId && !isCurrentSeat(s))
    .sort((a, b) => (b.endDate || '').localeCompare(a.endDate || ''));
}
/** Seats active on a meeting date, used to pick invitees. */
export function seatsOn(companyId, date) {
  return sortSeats(store.data.seats.filter(s => s.companyId === companyId && seatActiveOn(s, date)));
}
const titleRank = t => { const i = SEAT_TITLES.indexOf(t); return i === -1 ? 99 : i; };
function sortSeats(list) {
  return list.sort((a, b) => titleRank(a.title) - titleRank(b.title) || personName(a.personId).localeCompare(personName(b.personId)));
}
/** The seat a person holds at a company on a date (for title / voting %). */
export function seatFor(personId, companyId, date = todayISO()) {
  return store.data.seats.find(s => s.personId === personId && s.companyId === companyId && seatActiveOn(s, date))
    || store.data.seats.filter(s => s.personId === personId && s.companyId === companyId)
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))[0];
}
export function seatsForPerson(personId) {
  return store.data.seats.filter(s => s.personId === personId)
    .sort((a, b) => Number(isCurrentSeat(b)) - Number(isCurrentSeat(a)) || (b.startDate || '').localeCompare(a.startDate || ''));
}

/* ---------- Attendance ---------- */

/** A meeting counts toward attendance once it has been held (past the Prep stage). */
export const isHeld = m => m.stage !== 'prep';

/**
 * Attendance for a person: meetings marked Present ÷ meetings they were added to (held only).
 * Pass companyId to limit to one company.
 */
export function attendance(personId, companyId = null) {
  let invited = 0, present = 0;
  for (const m of store.data.meetings) {
    if (!isHeld(m) || (companyId && m.companyId !== companyId)) continue;
    const inv = m.invitees.find(i => i.personId === personId);
    if (!inv) continue;
    invited++;
    if (inv.attended === true) present++;
  }
  return { present, invited, label: invited ? `${present}/${invited}` : 'n/a', pct: invited ? Math.round(present / invited * 100) : null };
}

/* ---------- Meetings ---------- */

export const isSpecial = m => /special/i.test(m.type || '');
export const MEETING_TYPES = ['Quarterly', 'Annual', 'Special'];

/** Options for the label at the start of the deck file name. */
export const LABEL_FORMATS = [
  { key: 'quarter', label: 'Quarter (e.g. Q3)' },
  { key: 'month', label: 'Month and year (e.g. December 2026)' },
  { key: 'none', label: 'No label' },
];

/** The file-name label fields, shared by the New meeting and Edit details dialogs. */
export function labelFields(m = {}) {
  const fmt = m.labelFormat || 'quarter';
  return `<label class="field"><span>Deck file name starts with</span>
      <select name="labelFormat">${LABEL_FORMATS.map(o => `<option value="${o.key}" ${o.key === fmt ? 'selected' : ''}>${o.label}</option>`).join('')}</select></label>
    <label class="field" data-quarter-field style="${fmt === 'quarter' ? '' : 'display:none'}"><span>Quarter</span>
      <input type="text" name="quarter" value="${(m.quarter || '').replace(/"/g, '&quot;')}" placeholder="e.g. Q3"></label>`;
}

export function meetingTitle(m) {
  return `${companyName(m.companyId)} ${isSpecial(m) ? 'Special' : 'Board'} Meeting`;
}

/* ---------- Names, as written in minutes ---------- */

export const HONORIFICS = ['', 'Dr.', 'Mr.', 'Ms.', 'Mrs.'];

/** Name for attendee lists: "Dr. Maria Okafor", "Sam Bennett" (only "Dr." is shown in lists). */
export function listName(p) {
  if (!p) return '';
  return (p.honorific === 'Dr.' && !/^dr\.?\s/i.test(p.name) ? 'Dr. ' : '') + p.name;
}
/** Name in sentences: "Dr. Okafor", "Mr. Bennett" (full name if no honorific is set). */
export function shortName(p) {
  if (!p) return '';
  const last = p.name.trim().split(/\s+/).pop();
  return p.honorific ? `${p.honorific} ${last}` : p.name;
}
/** Same rules for guests, whose honorific (if any) is typed into the name, e.g. "Dr. Jeremy Jackson". */
function guestShort(name) {
  const m = (name || '').match(/^(Dr|Mr|Ms|Mrs)\.\s+(.*)$/);
  return m ? `${m[1]}. ${m[2].trim().split(/\s+/).pop()}` : (name || '');
}

/**
 * Resolves a reference to someone at a meeting: a person id, or "guest:<id>".
 * form: 'short' (Dr. Okafor) | 'list' (Dr. Maria Okafor)
 */
export function refName(m, ref, form = 'short') {
  if (!ref) return '';
  if (ref.startsWith('guest:')) {
    const g = m.guests.find(x => x.id === ref.slice(6));
    return g ? (form === 'short' ? guestShort(g.name) : g.name) : '';
  }
  const p = person(ref);
  return form === 'short' ? shortName(p) : listName(p);
}
export function sortedMeetings() {
  return [...store.data.meetings].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
export function upcomingMeetings() {
  const t = todayISO();
  return store.data.meetings.filter(m => m.date >= t && m.stage !== 'closed').sort((a, b) => a.date.localeCompare(b.date));
}
/** Meetings whose minutes have not been approved yet. */
export function minutesPending(companyId = null) {
  return store.data.meetings.filter(m =>
    isHeld(m) && !m.minutes.approvedOn && (!companyId || m.companyId === companyId)
  ).sort((a, b) => a.date.localeCompare(b.date));
}
export function openActions() {
  const out = [];
  for (const m of store.data.meetings) for (const a of m.actions) if (!a.done) out.push({ ...a, meeting: m });
  return out.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}

/** Directors (voting members) invited to a meeting: invitees who hold a seat on that date. */
export function directorsOf(m) {
  return m.invitees.map(inv => ({ inv, seat: seatFor(inv.personId, m.companyId, m.date), person: person(inv.personId) }))
    .filter(x => x.person);
}

/** Quorum summary: headcount and voting % of directors marked present. */
export function quorumInfo(m) {
  const dirs = directorsOf(m);
  const present = dirs.filter(d => d.inv.attended === true);
  const totalVoting = dirs.reduce((s, d) => s + (Number(d.seat?.votingPct) || 0), 0);
  const presentVoting = present.reduce((s, d) => s + (Number(d.seat?.votingPct) || 0), 0);
  const majority = Math.floor(dirs.length / 2) + 1;
  return {
    total: dirs.length, present: present.length, majority,
    totalVoting, presentVoting,
    hasQuorum: dirs.length > 0 && present.length >= majority,
  };
}

/** Vote tally for a motion (only directors marked present can vote). */
export function tally(m, motion) {
  const dirs = directorsOf(m).filter(d => d.inv.attended === true);
  const t = { yes: [], no: [], abstain: [], recused: [], unrecorded: [], yesPct: 0, noPct: 0 };
  for (const d of dirs) {
    const v = motion.votes?.[d.person.id];
    (t[v] || t.unrecorded).push(d.person.name);
    if (v === 'yes') t.yesPct += Number(d.seat?.votingPct) || 0;
    if (v === 'no') t.noPct += Number(d.seat?.votingPct) || 0;
  }
  t.unanimous = dirs.length > 0 && t.yes.length === dirs.length;
  t.suggested = t.yes.length > t.no.length ? 'passed' : (t.yes.length || t.no.length ? 'failed' : '');
  return t;
}

/**
 * Creates a new meeting with checklists from Settings and invitees,
 * and adds "Approve minutes" agenda items for earlier meetings still awaiting approval.
 */
export function createMeeting({ companyId, date, time, endTime, timeZone, type, location, quarter, labelFormat, personIds }) {
  const s = store.data.settings;
  // Carry roles over from this company's previous meeting (same people usually run every meeting)
  const prior = store.data.meetings.filter(x => x.companyId === companyId).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const keep = ref => (ref && !ref.startsWith('guest:') && personIds.includes(ref)) ? ref : '';
  const m = {
    id: uid('m_'), companyId, date, time, endTime: endTime || addMinutes(time, 45), timeZone: timeZone || s.defaultTimeZone,
    type: type || 'Quarterly', quarter: quarter || '', labelFormat: labelFormat || prior?.labelFormat || 'quarter',
    location: location || prior?.location || '', stage: 'prep', createdOn: todayISO(),
    calledBy: keep(prior?.calledBy), facilitatedBy: keep(prior?.facilitatedBy), actingSecretary: keep(prior?.actingSecretary),
    noteTaker: prior?.noteTaker || userName(), adjournMovedBy: '', adjournSecondedBy: '',
    nextMeetingNote: 'The next meeting will be scheduled after the meeting.',
    prep: s.prepChecklist.map(i => ({ id: uid('c_'), key: i.key || null, label: i.label, done: i.key === 'date' && !!date })),
    followup: s.followupChecklist.map(i => ({ id: uid('c_'), key: i.key || null, label: i.label, done: false })),
    invitees: personIds.map(pid => ({ personId: pid, rsvp: 'pending', attended: null })),
    guests: [], deckLink: '', deckFile: '', inviteSentOn: '',
    calledToOrder: '', quorumTime: '', adjournTime: '',
    agenda: [], motions: [], notes: '', actions: [], minutes: {},
  };
  for (const prev of minutesPending(companyId)) {
    m.agenda.push({
      id: uid('a_'), slide: '', title: `Meeting Minutes Approval (${fmtDateShort(prev.date)} meeting)`, presenter: '',
      discussion: '', comments: [], approvesMinutesOf: prev.id,
    });
  }
  mutate(d => d.meetings.push(m));
  return m;
}

export function addMinutes(hhmm, mins) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const t = (h * 60 + m + mins) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** Ticks a checklist item by its key (used by automatic steps). */
export function tick(m, listName, key, done = true) {
  const item = m[listName]?.find(i => i.key === key);
  if (item) item.done = done;
}

/**
 * Ticks automatic checklist items when their condition is met.
 * (It never unticks, so you can always tick an item by hand.)
 */
export function autoChecks(m) {
  if (m.date && m.time) tick(m, 'prep', 'date');
  if (m.invitees.length && m.invitees.every(i => i.rsvp !== 'pending')) tick(m, 'prep', 'rsvp');
  if (m.deckLink) tick(m, 'prep', 'deck_link');
  if (m.minutes.approvedOn) tick(m, 'followup', 'minutes_approved');
  if (m.actions.length && m.actions.every(a => a.done)) tick(m, 'followup', 'actions');
}

/**
 * When a later meeting passes a motion on an "Approval of minutes" agenda item,
 * mark the earlier meeting's minutes as approved (and undo it if the vote changes).
 */
export function syncMinutesApprovals(d = store.data) {
  for (const target of d.meetings) {
    if (target.minutes.approvedManually) continue;
    let approval = null;
    for (const m of d.meetings) {
      for (const mo of m.motions) {
        const item = m.agenda.find(a => a.id === mo.agendaItemId);
        if (item?.approvesMinutesOf === target.id && mo.result === 'passed') approval = m;
      }
    }
    target.minutes.approvedOn = approval ? approval.date : '';
    target.minutes.approvedAtMeetingId = approval ? approval.id : '';
    if (approval) tick(target, 'followup', 'minutes_approved');
  }
}

export function progress(list) {
  if (!list?.length) return 0;
  return Math.round(list.filter(i => i.done).length / list.length * 100);
}

/* ---------- Deleting (keeps references safe) ---------- */

export function deletePerson(id) {
  mutate(d => {
    d.people = d.people.filter(p => p.id !== id);
    d.seats = d.seats.filter(s => s.personId !== id);
    for (const m of d.meetings) m.invitees = m.invitees.filter(i => i.personId !== id);
  });
}
export function deleteCompany(id) {
  mutate(d => {
    d.companies = d.companies.filter(c => c.id !== id);
    d.seats = d.seats.filter(s => s.companyId !== id);
    d.meetings = d.meetings.filter(m => m.companyId !== id);
  });
}
