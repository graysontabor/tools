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
    { id: 'co1', name: 'Northwind ACO', legalName: 'Northwind ACO Inc.', definedTerm: 'ACO', minutesTimeZone: 'America/Los_Angeles', templates: {}, notes: '' },
    { id: 'co2', name: 'Plumtree Care Partners', legalName: 'Plumtree Care Partners ACO', definedTerm: 'ACO', minutesTimeZone: 'America/Los_Angeles', templates: {}, notes: '' },
  ];
  const names = [
    ['Avery Chen', 'avery.chen@example.com'], ['Jordan Patel', 'jordan.patel@example.com'],
    ['Morgan Reyes', 'morgan.reyes@example.com'], ['Taylor Brooks', 'taylor.brooks@example.com'],
    ['Riley Okafor', 'riley.okafor@example.com'], ['Casey Lindqvist', 'casey.l@example.com'],
    ['Sam Whitaker', 'sam.whitaker@example.com'], ['Drew Nakamura', 'drew.n@example.com'],
    ['Quinn Alvarez', 'quinn.alvarez@example.com'], ['Harper Doyle', 'harper.doyle@example.com'],
  ];
  const hon = ['Dr.', 'Mr.', 'Dr.', 'Ms.', 'Dr.', 'Mr.', 'Dr.', 'Dr.', 'Ms.', 'Mr.'];
  d.people = names.map(([name, email], i) => ({
    id: 'p' + (i + 1), honorific: hon[i], name, email, employer: ['Summit Ventures', '', 'Bayview Capital', ''][i % 4], notes: '', documents: [],
  }));
  let s = 0;
  // Fictional TINs / Legal Business Names, set per seat (Avery Chen uses a different one on each board)
  const lbns = { p1: ['Avery Chen MD, A Professional Corporation', '12-3456789'], p3: ['Reyes Family Medicine Inc', '23-4567890'], p5: ['Okafor Medical Group', '34-5678901'], p7: ['Whitaker Health LLC', '45-6789012'] };
  const seat = (personId, companyId, title, votingPct, paymentOptIn, startDate, endDate = '', endReason = '') => {
    let [lbn, tin] = lbns[personId] || ['', ''];
    if (personId === 'p1' && companyId === 'co2') [lbn, tin] = ['Chen Cardiology Associates', '56-7890123'];
    d.seats.push({ id: 's' + (++s), personId, companyId, title, votingPct, paymentOptIn, lbn, tin, startDate, endDate, endReason });
  };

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
      id: 'm1', companyId: 'co1', type: 'Quarterly', quarter: 'Q2', date: day(-95), time: '17:00', endTime: '17:45', calledBy: 'p2', facilitatedBy: 'p2', actingSecretary: 'p2', noteTaker: 'Grayson Tabor', adjournMovedBy: 'p1', adjournSecondedBy: 'p3', nextMeetingNote: 'The next meeting will be scheduled after the meeting.', timeZone: 'America/New_York', location: 'Microsoft Teams',
      stage: 'closed', prep: check(d.settings.prepChecklist, true), followup: check(d.settings.followupChecklist, true),
      invitees: inv(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], ['p1', 'p2', 'p3', 'p4', 'p6']),
      guests: [{ id: 'g1', name: 'Pat Moreno', role: 'Counsel', affiliation: 'Moreno & Hill LLP', attended: true }],
      deckLink: 'https://example.sharepoint.com/sites/board/deck-q3', deckFile: '', inviteSentOn: day(-130),
      calledToOrder: '17:03', quorumTime: '17:04', adjournTime: '17:41',
      agenda: [
        { id: 'a1', slide: '2', title: 'CEO update', presenter: 'Jordan Patel', discussion: 'Revenue ahead of plan; hiring on track.', comments: [{ id: 'k1', by: 'p3', comment: 'Asked about churn in Q3.', response: 'Churn flat at 2.1%; details to follow.' }] },
        { id: 'a2', slide: '5', title: 'FY27 budget', presenter: 'Taylor Brooks', discussion: 'Budget presented for approval.', comments: [] },
      ],
      motions: [{ id: 'mo1', agendaItemId: 'a2', text: 'RESOLVED, that the FY27 operating budget as presented is approved.', movedBy: 'p4', secondedBy: 'p1', votes: { p1: 'yes', p2: 'yes', p3: 'yes', p4: 'yes', p6: 'yes' }, result: 'passed', isResolution: true }],
      notes: '', actions: [{ id: 'x1', text: 'Circulate churn analysis', owner: 'Jordan Patel', due: day(-80), done: true }],
      minutes: { draftedOn: day(-90), approvedOn: day(-30), approvedAtMeetingId: 'm2' },
    },
    {
      id: 'm2', companyId: 'co1', type: 'Quarterly', quarter: 'Q3', date: day(-30), time: '17:00', endTime: '17:45', calledBy: 'p2', facilitatedBy: 'p2', actingSecretary: 'p2', noteTaker: 'Grayson Tabor', adjournMovedBy: 'p1', adjournSecondedBy: 'p6', nextMeetingNote: 'The next meeting will be scheduled after the meeting.', timeZone: 'America/New_York', location: 'Microsoft Teams',
      stage: 'followup', prep: check(d.settings.prepChecklist, true), followup: check(d.settings.followupChecklist, false),
      invitees: inv(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], ['p1', 'p2', 'p4', 'p5', 'p6']),
      guests: [{ id: 'g2', name: 'Dr. Jeremy Jackson', role: 'Management', affiliation: 'Quality', attended: true }, { id: 'g3', name: 'Michelle Amador', role: 'Management', affiliation: 'Compliance', attended: true }, { id: 'g4', name: 'Dr. Kevin Chang', role: 'Guest', affiliation: '', attended: false }],
      deckLink: 'https://example.sharepoint.com/sites/board/deck-q4', deckFile: '', inviteSentOn: day(-60),
      calledToOrder: '17:02', quorumTime: '17:03', adjournTime: '17:44',
      agenda: [{ id: 'a3', slide: '2', title: 'Meeting Minutes Approval', presenter: '', discussion: '', comments: [], approvesMinutesOf: 'm1' },
        { id: 'a4', slide: '4', title: 'Performance Year 2026 (“PY2026”) Forecast', presenter: 'Mr. Patel', discussion: 'Mr. Patel presented the Board with a review of the ACO’s PY2026 financial forecast, including an average membership of 40,453 members and a CMS MLR of 94.1%.', comments: [{ id: 'k2', by: 'p3', comment: 'asked whether the forecast includes the Q4 stop-loss adjustment', response: 'Mr. Patel confirmed that it does.' }] },
        { id: 'a5', slide: '6', title: 'Compliance Review', presenter: 'Michelle Amador', discussion: 'Michelle Amador informed the Board that there were no compliance issues received for the quarter.', comments: [] }],
      motions: [
        { id: 'mo2', agendaItemId: 'a3', text: '', movedBy: 'p1', secondedBy: 'p6', votes: { p1: 'yes', p2: 'yes', p4: 'yes', p5: 'yes', p6: 'yes' }, result: 'passed', isResolution: false },
        { id: 'mo3', agendaItemId: 'a4', text: 'adopt the 2027 incentive allocation methodology as presented', movedBy: 'p2', secondedBy: 'p5', votes: { p1: 'yes', p2: 'yes', p4: 'no', p5: 'yes', p6: 'abstain' }, result: 'passed', isResolution: true },
      ],
      notes: '', actions: [{ id: 'x2', text: 'Send partnership draft to counsel', owner: 'Jordan Patel', due: day(5), done: false }],
      minutes: {},
    },
    {
      id: 'm3', companyId: 'co2', type: 'Quarterly', quarter: 'Q4', date: day(12), time: '17:00', endTime: '17:45', calledBy: 'p8', facilitatedBy: 'p8', actingSecretary: 'p8', noteTaker: 'Grayson Tabor', timeZone: 'America/New_York', location: 'HQ Boardroom + Teams',
      stage: 'prep', prep: check(d.settings.prepChecklist, false), followup: check(d.settings.followupChecklist, false).map(i => ({ ...i, done: false })),
      invitees: [{ personId: 'p1', rsvp: 'accepted', attended: null }, { personId: 'p7', rsvp: 'accepted', attended: null }, { personId: 'p8', rsvp: 'pending', attended: null }, { personId: 'p10', rsvp: 'declined', attended: null }],
      guests: [], deckLink: '', deckFile: '', inviteSentOn: day(-3), calledToOrder: '', quorumTime: '', adjournTime: '',
      agenda: [], motions: [], notes: '', actions: [], minutes: {},
    },
  ];
  return d;
}
