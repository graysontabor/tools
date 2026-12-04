/* =========================================================
   sample-data.js: fictional demo data for "Explore with sample data".
   Safe to delete if you never want the demo.
   ========================================================= */
import { emptyData } from './state.js';

function day(offset) {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function sampleData() {
  const d = emptyData();
  d.companies = [
    { id: 'co1', name: 'Northwind Health', legalName: 'Northwind Health, Inc.', notes: '' },
    { id: 'co2', name: 'Plumtree Labs', legalName: 'Plumtree Labs LLC', notes: '' },
  ];
  const names = [
    ['Avery Chen', 'avery.chen@example.com'], ['Jordan Patel', 'jordan.patel@example.com'],
    ['Morgan Reyes', 'morgan.reyes@example.com'], ['Taylor Brooks', 'taylor.brooks@example.com'],
    ['Riley Okafor', 'riley.okafor@example.com'], ['Casey Lindqvist', 'casey.l@example.com'],
    ['Sam Whitaker', 'sam.whitaker@example.com'], ['Drew Nakamura', 'drew.n@example.com'],
    ['Quinn Alvarez', 'quinn.alvarez@example.com'], ['Harper Doyle', 'harper.doyle@example.com'],
  ];
  d.people = names.map(([name, email], i) => ({
    id: 'p' + (i + 1), name, email, tin: i % 3 === 0 ? `000-00-${String(1000 + i * 37).slice(-4)}` : '',
    otherAffiliations: ['Summit Ventures', 'Self-employed', 'Bayview Capital', ''][i % 4], notes: '',
  }));
  let s = 0;
  const seat = (personId, companyId, title, votingPct, paymentOptIn, startDate, endDate = '', endReason = '') =>
    d.seats.push({ id: 's' + (++s), personId, companyId, title, votingPct, paymentOptIn, startDate, endDate, endReason });

  seat('p1', 'co1', 'Chair', 20, true, '2021-01-01');
  seat('p2', 'co1', 'President', 15, false, '2022-03-15');
  seat('p3', 'co1', 'Director', 15, true, '2021-01-01');
  seat('p4', 'co1', 'Treasurer', 15, true, '2023-06-01');
  seat('p5', 'co1', 'Director', 15, false, '2024-01-01');
  seat('p6', 'co1', 'Independent Director', 20, true, '2024-01-01');
  seat('p9', 'co1', 'Director', 15, true, '2019-01-01', '2023-12-31', 'Term ended');

  seat('p1', 'co2', 'Director', 25, false, '2023-01-01');   // overlaps with Northwind
  seat('p7', 'co2', 'Chair', 25, true, '2022-01-01');
  seat('p8', 'co2', 'President', 25, true, '2022-01-01');
  seat('p10', 'co2', 'Secretary', 25, false, '2024-05-01');
  seat('p6', 'co2', 'Director', 25, true, '2022-01-01', '2024-04-30', 'Resigned');

  const inv = (ids, attendedIds) => ids.map(id => ({ personId: id, rsvp: attendedIds.includes(id) ? 'accepted' : 'declined', attended: attendedIds.includes(id) }));
  const check = (list, doneAll) => list.map((i, n) => ({ id: 'c' + Math.random().toString(36).slice(2, 7), key: i.key, label: i.label, done: doneAll || n < 2 }));

  d.meetings = [
    {
      id: 'm1', companyId: 'co1', type: 'regular', date: day(-95), time: '13:00', timeZone: 'America/New_York', location: 'Microsoft Teams',
      stage: 'closed', prep: check(d.settings.prepChecklist, true), followup: check(d.settings.followupChecklist, true),
      invitees: inv(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], ['p1', 'p2', 'p3', 'p4', 'p6']),
      guests: [{ id: 'g1', name: 'Pat Moreno', role: 'Counsel', affiliation: 'Moreno & Hill LLP', attended: true }],
      deckLink: 'https://example.sharepoint.com/sites/board/deck-q3', deckFile: '', inviteSentOn: day(-130),
      calledToOrder: '13:02', quorumTime: '13:04', adjournTime: '14:31',
      agenda: [
        { id: 'a1', slide: '2', title: 'CEO update', presenter: 'Jordan Patel', discussion: 'Revenue ahead of plan; hiring on track.', comments: [{ id: 'k1', by: 'p3', comment: 'Asked about churn in Q3.', response: 'Churn flat at 2.1%; details to follow.' }] },
        { id: 'a2', slide: '5', title: 'FY27 budget', presenter: 'Taylor Brooks', discussion: 'Budget presented for approval.', comments: [] },
      ],
      motions: [{ id: 'mo1', agendaItemId: 'a2', text: 'RESOLVED, that the FY27 operating budget as presented is approved.', movedBy: 'p4', secondedBy: 'p1', votes: { p1: 'yes', p2: 'yes', p3: 'yes', p4: 'yes', p6: 'yes' }, result: 'passed', isResolution: true }],
      notes: '', actions: [{ id: 'x1', text: 'Circulate churn analysis', owner: 'Jordan Patel', due: day(-80), done: true }],
      minutes: { draftedOn: day(-90), approvedOn: day(-30), approvedAtMeetingId: 'm2' },
    },
    {
      id: 'm2', companyId: 'co1', type: 'regular', date: day(-30), time: '13:00', timeZone: 'America/New_York', location: 'Microsoft Teams',
      stage: 'followup', prep: check(d.settings.prepChecklist, true), followup: check(d.settings.followupChecklist, false),
      invitees: inv(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], ['p1', 'p2', 'p4', 'p5', 'p6']),
      guests: [], deckLink: 'https://example.sharepoint.com/sites/board/deck-q4', deckFile: '', inviteSentOn: day(-60),
      calledToOrder: '13:01', quorumTime: '13:03', adjournTime: '14:12',
      agenda: [{ id: 'a3', slide: '2', title: 'Approval of minutes: prior meeting', presenter: 'Secretary', discussion: '', comments: [], approvesMinutesOf: 'm1' },
        { id: 'a4', slide: '3', title: 'Strategic partnership', presenter: 'Jordan Patel', discussion: 'Discussed term sheet with Bayview.', comments: [] }],
      motions: [
        { id: 'mo2', agendaItemId: 'a3', text: 'Motion to approve the minutes of the prior meeting.', movedBy: 'p1', secondedBy: 'p6', votes: { p1: 'yes', p2: 'yes', p4: 'yes', p5: 'yes', p6: 'yes' }, result: 'passed', isResolution: false },
        { id: 'mo3', agendaItemId: 'a4', text: 'RESOLVED, that management is authorized to negotiate a partnership agreement with Bayview.', movedBy: 'p2', secondedBy: 'p5', votes: { p1: 'yes', p2: 'yes', p4: 'no', p5: 'yes', p6: 'abstain' }, result: 'passed', isResolution: true },
      ],
      notes: '', actions: [{ id: 'x2', text: 'Send partnership draft to counsel', owner: 'Jordan Patel', due: day(5), done: false }],
      minutes: {},
    },
    {
      id: 'm3', companyId: 'co2', type: 'regular', date: day(12), time: '11:00', timeZone: 'America/New_York', location: 'HQ Boardroom + Teams',
      stage: 'prep', prep: check(d.settings.prepChecklist, false), followup: check(d.settings.followupChecklist, false).map(i => ({ ...i, done: false })),
      invitees: [{ personId: 'p1', rsvp: 'accepted', attended: null }, { personId: 'p7', rsvp: 'accepted', attended: null }, { personId: 'p8', rsvp: 'pending', attended: null }, { personId: 'p10', rsvp: 'declined', attended: null }],
      guests: [], deckLink: '', deckFile: '', inviteSentOn: day(-3), calledToOrder: '', quorumTime: '', adjournTime: '',
      agenda: [], motions: [], notes: '', actions: [], minutes: {},
    },
  ];
  return d;
}
