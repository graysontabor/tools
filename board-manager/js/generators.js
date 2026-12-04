/* =========================================================
   generators.js: builds emails, the framework slide deck
   (.pptx) and the formal minutes (.docx) from a meeting.

   To change wording, edit the text in this file.
   ========================================================= */

import { company, person, personName, seatFor, directorsOf, quorumInfo, tally, meetingTitle, userName } from './state.js';
import { zonedToDate, timeIn, dateIn, fmtDate, fmtTime, ZONES, esc } from './utils.js';

const ET = 'America/New_York', PT = 'America/Los_Angeles';
const PLUM = '6F2C60', PLUM_DARK = '3D1736', PLUM_LIGHT = 'F3E6EF';

/** "1:00 PM Eastern / 10:00 AM Pacific" (plus the Pacific date if it differs). */
export function bothTimes(m) {
  if (!m.date || !m.time) return 'Time TBD';
  const at = zonedToDate(m.date, m.time, m.timeZone);
  const et = timeIn(at, ET), pt = timeIn(at, PT);
  const ptDate = dateIn(at, PT), etDate = dateIn(at, ET);
  return `${et} Eastern / ${pt} Pacific${ptDate !== etDate ? ` (${ptDate})` : ''}`;
}
/** Eastern-time date of the meeting, written out. */
export function meetingDateLong(m) {
  if (!m.date) return 'Date TBD';
  return m.time ? dateIn(zonedToDate(m.date, m.time, m.timeZone), ET) : fmtDate(m.date);
}
const zoneLabel = m => ZONES[m.timeZone] || 'Eastern';
const signer = () => userName() || '[Your name]';

/* ---------- Emails ---------- */

export function inviteEmail(m) {
  const co = company(m.companyId);
  const kind = m.type === 'special' ? 'Special Meeting' : 'Meeting';
  const subject = `${co.name} Board of Directors ${kind}: ${meetingDateLong(m)}`;
  const text =
`Dear Members of the Board,

Please save the date for the upcoming ${kind.toLowerCase()} of the ${co.name} Board of Directors:

Date: ${meetingDateLong(m)}
Time: ${bothTimes(m)}
Location: ${m.location || 'To be confirmed'}

A calendar invitation will follow. Please accept or decline the invitation so we can confirm quorum. Meeting materials will be circulated ahead of the meeting.

Thank you,
${signer()}
Board Secretary, ${co.name}`;
  return { to: m.invitees.map(i => person(i.personId)?.email).filter(Boolean), subject, text, html: textToHtml(text) };
}

export function deckEmail(m) {
  const co = company(m.companyId);
  const attendees = m.invitees.filter(i => i.attended === true);
  const subject = `${co.name} Board Meeting Materials: ${meetingDateLong(m)}`;
  const text =
`Dear Members of the Board,

Thank you for attending the ${co.name} Board of Directors meeting on ${meetingDateLong(m)}.

The slide deck presented at the meeting is available here:
${m.deckLink || '[add SharePoint link]'}

Draft minutes will be circulated for review and approved at the next meeting.

Thank you,
${signer()}
Board Secretary, ${co.name}`;
  return { to: (attendees.length ? attendees : m.invitees).map(i => person(i.personId)?.email).filter(Boolean), subject, text, html: textToHtml(text) };
}

function textToHtml(text) {
  return `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${esc(text).replace(/\n/g, '<br>')}</div>`;
}

/** mailto: link (recipients in BCC). Very long bodies may be cut off by Outlook; use Copy in that case. */
export function mailto(email) {
  return `mailto:?bcc=${encodeURIComponent(email.to.join(';'))}&subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.text)}`;
}

/* ---------- Framework slide deck (.pptx) ---------- */

export async function buildDeck(m) {
  const co = company(m.companyId);
  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';   // 13.33 x 7.5 in
  pptx.title = `${co.name} Board Meeting ${m.date}`;
  const footer = `${co.name} · Board of Directors · ${meetingDateLong(m)} · Confidential`;

  pptx.defineSlideMaster({
    title: 'CONTENT',
    background: { color: 'FFFFFF' },
    objects: [
      { rect: { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: PLUM } } },
      { text: { text: footer, options: { x: 0.6, y: 7.0, w: 10, h: 0.3, fontSize: 10, color: '8D868B' } } },
    ],
    slideNumber: { x: 12.3, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: '8D868B' },
  });

  // 1. Title slide
  const s1 = pptx.addSlide();
  s1.background = { color: PLUM_DARK };
  s1.addShape(pptx.ShapeType.rect, { x: 0.6, y: 2.2, w: 0.12, h: 2.6, fill: { color: 'C58BB8' } });
  s1.addText(co.name, { x: 1.0, y: 2.1, w: 11, h: 0.8, fontSize: 22, color: 'E8CFE0', bold: true });
  s1.addText(`Board of Directors ${m.type === 'special' ? 'Special ' : ''}Meeting`, { x: 1.0, y: 2.8, w: 11, h: 1.0, fontSize: 40, color: 'FFFFFF', bold: true });
  s1.addText([
    { text: meetingDateLong(m), options: { breakLine: true } },
    { text: bothTimes(m), options: { breakLine: true } },
    { text: m.location || '' },
  ], { x: 1.0, y: 3.9, w: 11, h: 1.2, fontSize: 18, color: 'E8CFE0' });
  s1.addText('CONFIDENTIAL', { x: 1.0, y: 6.6, w: 5, h: 0.4, fontSize: 11, color: 'C58BB8', bold: true, charSpacing: 2 });

  // 2. Agenda (blank for the President to complete)
  const s2 = pptx.addSlide({ masterName: 'CONTENT' });
  s2.addText('Agenda', { x: 0.6, y: 0.45, w: 12, h: 0.8, fontSize: 32, bold: true, color: PLUM_DARK });
  const rows = [
    ['1', 'Call to order and confirmation of quorum', ''],
    ['2', 'Approval of prior meeting minutes', ''],
    ['3', '[Agenda item]', '[Presenter]'],
    ['4', '[Agenda item]', '[Presenter]'],
    ['5', '[Agenda item]', '[Presenter]'],
    ['6', 'Other business', ''],
    ['7', 'Adjournment', ''],
  ];
  s2.addTable(
    [[{ text: '#', options: { bold: true, color: 'FFFFFF', fill: { color: PLUM } } },
      { text: 'Item', options: { bold: true, color: 'FFFFFF', fill: { color: PLUM } } },
      { text: 'Presenter', options: { bold: true, color: 'FFFFFF', fill: { color: PLUM } } }],
     ...rows.map((r, i) => r.map(t => ({ text: t, options: { fill: { color: i % 2 ? 'FFFFFF' : PLUM_LIGHT }, color: t.startsWith('[') ? '8D868B' : '1F1A1E' } })))],
    { x: 0.6, y: 1.5, w: 12.1, colW: [0.7, 8.4, 3.0], fontSize: 16, rowH: 0.62, border: { type: 'none' }, valign: 'middle' }
  );

  // 3–5. Blank content slides
  for (let i = 0; i < 3; i++) {
    const s = pptx.addSlide({ masterName: 'CONTENT' });
    s.addText('[Slide title]', { x: 0.6, y: 0.45, w: 12, h: 0.8, fontSize: 32, bold: true, color: '8D868B' });
    s.addText('[Content]', { x: 0.6, y: 1.6, w: 12, h: 4.8, fontSize: 18, color: 'B0A8AD', valign: 'top' });
  }

  // 6. Closing
  const s6 = pptx.addSlide();
  s6.background = { color: PLUM_DARK };
  s6.addText('Questions & Adjournment', { x: 0.6, y: 3.0, w: 12.1, h: 1.2, fontSize: 40, bold: true, color: 'FFFFFF', align: 'center' });

  return pptx.write({ outputType: 'blob' });
}

export function deckFileName(m) {
  return `${company(m.companyId).name} Board Meeting ${m.date}.pptx`;
}
export function minutesFileName(m) {
  return `${company(m.companyId).name} Board Minutes ${m.date} DRAFT.docx`;
}

/* ---------- Formal minutes (.docx) ---------- */

export async function buildMinutes(m) {
  const D = window.docx;
  const co = company(m.companyId);
  const legal = co.legalName || co.name;
  const tz = zoneLabel(m);
  const dirs = directorsOf(m);
  const present = dirs.filter(d => d.inv.attended === true);
  const absent = dirs.filter(d => d.inv.attended !== true);
  const guestsPresent = m.guests.filter(g => g.attended !== false);
  const q = quorumInfo(m);
  const chair = present.find(d => /chair/i.test(d.seat?.title || '') && !/vice/i.test(d.seat?.title || ''));
  const t = hhmm => hhmm ? `${fmtTime(hhmm)} ${tz} Time` : '[time]';
  const nameWithTitle = d => `${d.person.name}${d.seat?.title ? ', ' + d.seat.title : ''}`;

  const P = (text, opts = {}) => new D.Paragraph({
    children: Array.isArray(text) ? text : [new D.TextRun({ text, bold: opts.bold, italics: opts.italics })],
    alignment: opts.center ? D.AlignmentType.CENTER : D.AlignmentType.JUSTIFIED,
    spacing: { after: opts.after ?? 160 },
    indent: opts.indent ? { left: 720 } : undefined,
    keepNext: opts.keepNext,
  });
  const H = text => new D.Paragraph({ children: [new D.TextRun({ text, bold: true, underline: {} })], spacing: { before: 200, after: 120 }, keepNext: true });
  const bullet = text => new D.Paragraph({ text, bullet: { level: 0 }, spacing: { after: 60 } });

  const body = [
    P(legal.toUpperCase(), { bold: true, center: true, after: 60 }),
    P(`MINUTES OF THE ${m.type === 'special' ? 'SPECIAL' : 'REGULAR'} MEETING OF THE BOARD OF DIRECTORS`, { bold: true, center: true, after: 60 }),
    P(meetingDateLong(m), { center: true, after: 320 }),

    P(`A ${m.type === 'special' ? 'special' : 'regular'} meeting of the Board of Directors (the “Board”) of ${legal} (the “Company”) was held on ${meetingDateLong(m)}, at ${m.location || '[location]'}.`),

    H('Directors Present'),
    ...(present.length ? present.map(d => bullet(nameWithTitle(d))) : [bullet('[none recorded]')]),
    H('Directors Absent'),
    ...(absent.length ? absent.map(d => bullet(nameWithTitle(d))) : [bullet('None')]),
  ];
  if (guestsPresent.length) {
    body.push(H('Also Present'), ...guestsPresent.map(g => bullet(`${g.name}${g.role ? ', ' + g.role : ''}${g.affiliation ? ' (' + g.affiliation + ')' : ''}`)));
  }

  body.push(
    H('Call to Order and Quorum'),
    P(`${chair ? chair.person.name + ', Chair of the Board,' : '[Name], [Title],'} called the meeting to order at ${t(m.calledToOrder)}. ${signer()} recorded the minutes of the meeting. `
      + `A quorum of the Board was present as of ${t(m.quorumTime)}, with ${q.present} of ${q.total} directors present`
      + `${q.totalVoting ? `, representing ${round(q.presentVoting)}% of the voting interest` : ''}.`),
  );

  // Agenda items, in slide order, with their comments and motions
  let n = 0;
  const usedMotions = new Set();
  for (const item of m.agenda) {
    n++;
    body.push(H(`${n}. ${item.title || 'Agenda item'}${item.slide ? ` (Slide ${item.slide})` : ''}`));
    if (item.presenter) body.push(P(`${item.presenter} led the discussion of this item.`));
    if (item.discussion) item.discussion.split(/\n+/).forEach(line => line.trim() && body.push(P(line.trim())));
    for (const c of item.comments || []) {
      const who = person(c.by)?.name || c.byName || 'A director';
      if (c.comment) body.push(P(`${who} commented: ${c.comment}`));
      if (c.response) body.push(P(`Response${c.respondedBy ? ' (' + c.respondedBy + ')' : ''}: ${c.response}`, { indent: true }));
    }
    for (const mo of m.motions.filter(x => x.agendaItemId === item.id)) { usedMotions.add(mo.id); body.push(...motionParas(mo)); }
  }
  const other = m.motions.filter(mo => !usedMotions.has(mo.id));
  if (other.length) {
    body.push(H(`${++n}. Other Business`));
    for (const mo of other) body.push(...motionParas(mo));
  }
  if (m.notes?.trim()) {
    body.push(H('[Secretary’s notes: edit into the minutes above or delete]'));
    m.notes.split(/\n+/).forEach(l => l.trim() && body.push(P(l.trim(), { italics: true })));
  }

  body.push(
    H('Adjournment'),
    P(`There being no further business to come before the Board, the meeting was adjourned at ${t(m.adjournTime)}.`),
    P('', { after: 400 }),
    P('Respectfully submitted,', { after: 600 }),
    P('______________________________', { after: 0 }),
    P(`${signer()}, Secretary of the Meeting`, { after: 400 }),
    P('Approved by the Board on: ____________________'),
  );

  function motionParas(mo) {
    const tl = tally(m, mo);
    const moved = person(mo.movedBy)?.name || '[director]';
    const seconded = person(mo.secondedBy)?.name || '[director]';
    const resultWord = { passed: 'approved', failed: 'did not approve', tabled: 'tabled', withdrawn: 'withdrew' }[mo.result] || '[result]';
    const out = [];
    if (mo.result === 'passed' || mo.result === 'failed') {
      out.push(P(`Upon motion duly made by ${moved} and seconded by ${seconded}, the Board ${tl.unanimous && mo.result === 'passed' ? 'unanimously ' : ''}${resultWord} the following${mo.isResolution ? ' resolution' : ''}:`, { keepNext: true }));
    } else {
      out.push(P(`A motion was made by ${moved} and seconded by ${seconded}. The motion was ${mo.result === 'withdrawn' ? 'withdrawn' : mo.result === 'tabled' ? 'tabled' : '[result]'}:`, { keepNext: true }));
    }
    out.push(P([new D.TextRun({ text: mo.text || '[motion text]', bold: mo.isResolution })], { indent: true }));
    if (!tl.unanimous && (tl.yes.length || tl.no.length || tl.abstain.length)) {
      const parts = [];
      if (tl.yes.length) parts.push(`In favor: ${tl.yes.join(', ')}`);
      if (tl.no.length) parts.push(`Opposed: ${tl.no.join(', ')}`);
      if (tl.abstain.length) parts.push(`Abstained: ${tl.abstain.join(', ')}`);
      if (tl.recused.length) parts.push(`Recused: ${tl.recused.join(', ')}`);
      out.push(P(parts.join('. ') + '.', { indent: true, italics: true }));
    }
    return out;
  }

  const doc = new D.Document({
    creator: signer(),
    title: `${co.name} Board Minutes ${m.date}`,
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
    sections: [{
      properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      headers: { default: new D.Header({ children: [new D.Paragraph({ alignment: D.AlignmentType.RIGHT, children: [new D.TextRun({ text: 'DRAFT: CONFIDENTIAL', size: 18, color: '8D868B' })] })] }) },
      children: body,
    }],
  });
  return D.Packer.toBlob(doc);
}

const round = n => Math.round(n * 100) / 100;
