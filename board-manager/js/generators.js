/* =========================================================
   generators.js: builds emails, the framework slide deck
   (.pptx) and the formal minutes (.docx) from a meeting.

   To change wording, edit the text in this file.
   ========================================================= */

import { store, company, person, meeting, seatFor, directorsOf, quorumInfo, userName, refName, isSpecial } from './state.js';
import { fillWordTemplate, inspectWordTemplate, longDate, monthYear, encodeXml } from './office.js';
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
  const kind = isSpecial(m) ? 'Special Meeting' : 'Meeting';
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

/** Built-in deck, used only when the company has no deck template yet. */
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
  s1.addText(`Board of Directors ${isSpecial(m) ? 'Special ' : ''}Meeting`, { x: 1.0, y: 2.8, w: 11, h: 1.0, fontSize: 40, color: 'FFFFFF', bold: true });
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

/* ---------- File names (match your existing naming) ---------- */

const underscored = s => String(s).trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
const mmddyyyy = (iso, sep = '') => { const [y, mo, d] = iso.split('-'); return [mo, d, y].join(sep); };

/**
 * The label at the start of the deck file name, chosen per meeting (m.labelFormat):
 *   'quarter' → the quarter typed on the meeting, e.g. "Q3"
 *   'month'   → month and year of the meeting date, e.g. "December_2026"
 *   'none'    → no label
 */
export function periodLabel(m) {
  if (m.labelFormat === 'month' && m.date) {
    const [y, mo] = m.date.split('-').map(Number);
    return `${MONTH_NAMES[mo - 1]}_${y}`;
  }
  if (m.labelFormat === 'none') return '';
  return m.quarter ? underscored(m.quarter) : '';
}
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** e.g. "Q3_Sunrise_ACO_Board_Meeting_12092026.pptx" or "December_2026_Sunrise_ACO_Board_Meeting_12092026.pptx" */
export function deckFileName(m) {
  const co = company(m.companyId);
  const label = periodLabel(m);
  return `${label ? label + '_' : ''}${underscored(co.name)}_Board_Meeting_${mmddyyyy(m.date)}.pptx`;
}
/** e.g. "Sunrise_ACO_BOD_Meeting_Minutes_12-09-2026.docx" */
export function minutesFileName(m) {
  return `${underscored(company(m.companyId).name)}_BOD_Meeting_Minutes_${mmddyyyy(m.date, '-')}.docx`;
}

/* =========================================================
   Formal minutes (.docx), in your house format:
     header table (meeting, date/time, place, roles, attendance ✓/✗ with voting %, guests)
     1. Call to Order
     2..n. one numbered item per agenda item, with Motion / Second / Outcome under it
     Next Meeting, Adjourn Meeting, "Respectfully Submitted" signature
   Text in [square brackets] is highlighted yellow: it needs your attention.
   ========================================================= */

const TZ_ABBR = { 'America/Los_Angeles': 'PT', 'America/New_York': 'ET', 'America/Chicago': 'CT', 'America/Denver': 'MT' };
const TNR = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
const WING = '<w:rFonts w:ascii="Wingdings" w:eastAsia="Wingdings" w:hAnsi="Wingdings" w:cs="Wingdings"/>';
const BORDER = 'w:val="single" w:sz="4" w:space="0" w:color="C0C0C0"';

/** One run of text. opts: b (bold), color, wing (Wingdings), hl (yellow highlight), sz (half-points) */
function run(text, { b, color, wing, hl, sz = 22 } = {}) {
  return `<w:r><w:rPr>${wing ? WING : TNR}${b ? '<w:b/><w:bCs/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}`
    + `${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}${hl ? '<w:highlight w:val="yellow"/>' : ''}</w:rPr>`
    + `<w:t xml:space="preserve">${encodeXml(text)}</w:t></w:r>`;
}
/** Text where any [placeholder] is highlighted yellow. */
function text(t, opts = {}) {
  return String(t ?? '').split(/(\[[^\]]*\])/).filter(Boolean)
    .map(part => run(part, { ...opts, hl: opts.hl || /^\[.*\]$/.test(part) })).join('');
}
function para(runs, { list, numId, lvl = 0, indent, jc = 'both', manualNum } = {}) {
  const pPr = [
    list ? '<w:pStyle w:val="ListParagraph"/>' : '',
    list && numId && manualNum == null ? `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${numId}"/></w:numPr>` : '',
    '<w:spacing w:line="276" w:lineRule="auto"/>',
    indent ? `<w:ind ${indent}/>` : '',
    `<w:jc w:val="${jc}"/>`,
  ].join('');
  return `<w:p><w:pPr>${pPr}</w:pPr>${manualNum != null ? run(manualNum + '\t') : ''}${runs}</w:p>`;
}
const blank = (list = true) => `<w:p><w:pPr>${list ? '<w:pStyle w:val="ListParagraph"/>' : ''}<w:spacing w:line="276" w:lineRule="auto"/></w:pPr></w:p>`;

/* ----- table cells ----- */
function cell(width, paras, { fill, theme, span, noRight, noLeft, vAlign = 'center' } = {}) {
  const b = `<w:tcBorders><w:top ${BORDER}/>${noLeft ? '<w:left w:val="nil"/>' : `<w:left ${BORDER}/>`}<w:bottom ${BORDER}/>${noRight ? '<w:right w:val="nil"/>' : `<w:right ${BORDER}/>`}</w:tcBorders>`;
  const shd = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"${theme ? ` w:themeFill="${theme}"` : ''}/>` : '';
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${span ? `<w:gridSpan w:val="${span}"/>` : ''}${b}${shd}<w:vAlign w:val="${vAlign}"/></w:tcPr>${paras}</w:tc>`;
}
const cellPara = runs => `<w:p><w:pPr><w:jc w:val="left"/></w:pPr>${runs}</w:p>`;
const label = t => cellPara(run(t, { color: '808080', sz: 0 }));
const row = (cells, height = 315) => `<w:tr><w:trPr><w:trHeight w:val="${height}"/></w:trPr>${cells}</w:tr>`;

export async function buildMinutes(m, templateBuf) {
  const tpl = await inspectWordTemplate(templateBuf);
  const co = company(m.companyId);
  const mtz = co.minutesTimeZone || 'America/Los_Angeles';
  const abbr = TZ_ABBR[mtz] || '';
  const at = hhmm => hhmm ? timeIn(zonedToDate(m.date, hhmm, m.timeZone), mtz) : '[time]';
  const atTz = hhmm => `${at(hhmm)} ${abbr}`;
  const who = (ref, form = 'short') => refName(m, ref, form) || '[name]';
  const term = co.definedTerm || 'Company';

  /* ----- Header table ----- */
  const dirs = directorsOf(m)
    .map((d, i) => ({ ...d, i }))
    .sort((a, b) => (Number(b.seat?.votingPct) || 0) - (Number(a.seat?.votingPct) || 0) || a.i - b.i);
  const mark = present => run(present ? 'ü' : 'û', { wing: true }) + run(' ');
  const memberPara = d => cellPara(mark(d.inv.attended === true) + run(`${refName(m, d.person.id, 'list')}${d.seat?.votingPct != null && d.seat.votingPct !== '' ? ` (${d.seat.votingPct}%)` : ''}`));
  const guestPara = g => cellPara(mark(g.attended !== false) + run(g.name || '[guest]'));
  const half = list => [list.slice(0, Math.ceil(list.length / 2)), list.slice(Math.ceil(list.length / 2))];
  const [d1, d2] = half(dirs), [g1, g2] = half(m.guests);
  const empty = cellPara('');

  const valueRow = (lbl, value) => row(cell(2070, label(lbl), { fill: 'D9D9D9' }) + cell(8015, cellPara(text(value || '[ ]')), { span: 2 }));
  const bandRow = t => row(cell(2070, label(' '), { fill: 'D9D9D9' }) + cell(8015, cellPara(run(t, { color: 'FFFFFF' })), { span: 2, fill: tpl.headerFill, theme: 'text1' }), 46);

  const table = `<w:tbl><w:tblPr><w:tblW w:w="10085" w:type="dxa"/><w:tblInd w:w="-10" w:type="dxa"/><w:tblLayout w:type="fixed"/>`
    + `<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>`
    + `<w:tblGrid><w:gridCol w:w="2070"/><w:gridCol w:w="3780"/><w:gridCol w:w="4235"/></w:tblGrid>`
    + valueRow('Meeting', `${co.legalName || co.name} (the “${term}”) Board Members and Officers (the “Board”)`)
    + valueRow('Date / time', `${longDate(m.date)}, ${at(m.time)} – ${at(m.endTime)} ${abbr}`)
    + valueRow('Place', m.location)
    + valueRow('Meeting called by', who(m.calledBy, 'list'))
    + valueRow('Meeting Facilitated by', who(m.facilitatedBy, 'list'))
    + valueRow('Type of meeting', m.type || 'Quarterly')
    + valueRow('Note taker', m.noteTaker || userName())
    + bandRow('Board Members (Voting Percentage)')
    + row(cell(2070, label('Attendees:') + cellPara(run('ü', { wing: true, color: '808080', sz: 0 }) + run(' PRESENT', { color: '808080', sz: 0 }))
        + cellPara(run('û', { wing: true, color: '808080', sz: 0 }) + run(' ABSENT', { color: '808080', sz: 0 })), { fill: 'D9D9D9' })
      + cell(3780, d1.map(memberPara).join('') || empty, { noRight: true, vAlign: 'top' })
      + cell(4235, d2.map(memberPara).join('') || empty, { noLeft: true, vAlign: 'top' }), 162)
    + bandRow('Guests')
    + row(cell(2070, label(' '), { fill: 'D9D9D9' })
      + cell(3780, g1.map(guestPara).join('') || empty, { noRight: true, vAlign: 'top' })
      + cell(4235, g2.map(guestPara).join('') || empty, { noLeft: true, vAlign: 'top' }))
    + `</w:tbl>`;

  /* ----- Numbered items ----- */
  let n = 0;
  const out = [];
  const item = (title, body) => {
    n++;
    out.push(para(run(title, { b: true }) + run(': ') + text(body), { list: true, numId: tpl.numId, manualNum: tpl.numId ? null : `${n}.`, indent: tpl.numId ? '' : 'w:left="720" w:hanging="360"' }));
    out.push(blank());
  };
  const motionParas = (mo, letter) => {
    const ps = [];
    const sub = { list: true, numId: tpl.numId, lvl: 1, manualNum: tpl.numId ? null : `${letter}.`, indent: tpl.numId ? '' : 'w:left="1440" w:hanging="360"' };
    ps.push(para(run('Motion', { b: true }) + run(': ', { b: true }) + text(motionSentence(who(mo.movedBy), mo.text)), sub));
    ps.push(para(run('Second: ', { b: true }) + text(who(mo.secondedBy)), { list: true, indent: 'w:left="1440"' }));
    ps.push(para(run('Outcome: ', { b: true }) + text(outcome(mo)), { list: true, indent: 'w:left="1440"' }));
    ps.push(blank(false));
    return ps;
  };
  const q = quorumInfo(m);

  // 1. Call to Order
  item('Call to Order', `${who(m.calledBy)} called the meeting to order at ${atTz(m.calledToOrder)}. `
    + `${q.hasQuorum ? 'A quorum was present.' : '[A quorum was not recorded as present.]'} `
    + `${who(m.actingSecretary)} served as Acting Secretary of the meeting.`);

  // Agenda items (skip ones the fixed items already cover)
  const used = new Set();
  for (const a of m.agenda) {
    const t = (a.title || '').trim();
    if (!a.approvesMinutesOf && /^(call to order|next meeting|adjourn)/i.test(t) && !a.discussion) continue;
    const motions = m.motions.filter(mo => mo.agendaItemId === a.id);
    motions.forEach(mo => used.add(mo.id));
    if (a.approvesMinutesOf) {
      const prev = meeting(a.approvesMinutesOf);
      const when = prev ? monthYear(prev.date) : '[month year]';
      item('Meeting Minutes Approval', a.discussion?.trim() || `The Board was presented with the notes from the ${when} board meeting, for their consideration and approval.`);
      out.pop(); // keep the motion directly under the item, like your minutes
      motions.forEach((mo, i) => {
        const mm = mo.text?.trim() ? mo : { ...mo, text: `approve the ${when} board notes as written, moving them into the record.` };
        out.push(blank(), ...motionParas(mm, letters[i]));
      });
      if (!motions.length) out.push(blank());
      continue;
    }
    item(t || '[Agenda item]', itemBody(a));
    if (motions.length) {
      out.pop();
      motions.forEach((mo, i) => out.push(blank(), ...motionParas(mo, letters[i])));
    }
  }
  // Motions not tied to an agenda item
  const loose = m.motions.filter(mo => !used.has(mo.id));
  if (loose.length) {
    item('Other Business', 'The following motion' + (loose.length > 1 ? 's were' : ' was') + ' brought before the Board.');
    out.pop();
    loose.forEach((mo, i) => out.push(blank(), ...motionParas(mo, letters[i])));
  }
  if (m.notes?.trim()) item('[Additional notes: edit into the items above or delete]', m.notes.trim().replace(/\s*\n+\s*/g, ' '));

  item('Next Meeting', m.nextMeetingNote?.trim() || 'The next meeting will be scheduled after the meeting.');
  item('Adjourn Meeting', `With no further business to discuss, ${who(m.adjournMovedBy)} moved to adjourn the meeting. `
    + `${who(m.adjournSecondedBy)} seconded, and the motion passed unanimously. The meeting adjourned at ${atTz(m.adjournTime)}.`);

  // Signature
  const sig = (t, extra = '') => `<w:p><w:pPr><w:ind ${extra}/><w:jc w:val="right"/></w:pPr>${t ? text(t) : ''}</w:p>`;
  out.push(blank(false),
    sig('Respectfully Submitted,', 'w:left="2880" w:firstLine="720"'),
    sig(''), sig(''),
    sig(who(m.actingSecretary, 'list'), 'w:left="3600"'),
    sig('Acting Secretary of the meeting', 'w:left="3600"'));

  const body = '<w:p/>' + table + blank(false) + out.join('');
  return fillWordTemplate(templateBuf, body, { date: m.date });

  /* ----- helpers using this meeting ----- */
  function itemBody(a) {
    let s = (a.discussion || '').trim().replace(/\s*\n+\s*/g, ' ');
    if (!s) s = `[${a.presenter || 'Presenter'} presented the Board with …]`;
    if (!/[.!?]$/.test(s)) s += '.';
    const comments = (a.comments || []).filter(c => c.comment || c.response);
    for (const c of comments) {
      if (c.comment) s += ` ${who(c.by)} ${/^(asked|noted|commented|raised|shared|discussed|questioned|mentioned|requested|suggested)\b/i.test(c.comment) ? '' : 'commented: '}${c.comment.trim()}${/[.!?]$/.test(c.comment.trim()) ? '' : '.'}`;
      if (c.response) s += ` ${c.response.trim()}${/[.!?]$/.test(c.response.trim()) ? '' : '.'}`;
    }
    if (!/questions or concerns/i.test(s)) s += comments.length ? ' There were no other questions or concerns raised.' : ' There were no questions or concerns raised.';
    return s;
  }
  function outcome(mo) {
    const present = directorsOf(m).filter(d => d.inv.attended === true);
    const by = v => present.filter(d => mo.votes?.[d.person.id] === v).map(d => refName(m, d.person.id, 'short'));
    const yes = by('yes'), no = by('no'), abst = by('abstain'), rec = by('recused');
    const unanimous = present.length > 0 && yes.length === present.length;
    const record = [no.length && `Opposed: ${no.join(', ')}`, abst.length && `Abstained: ${abst.join(', ')}`, rec.length && `Recused: ${rec.join(', ')}`].filter(Boolean).join('; ');
    switch (mo.result) {
      case 'passed': return unanimous ? 'The motion passed unanimously.' : `The motion passed${record ? ` (${record})` : ''}.`;
      case 'failed': return `The motion did not pass${record ? ` (${record})` : ''}.`;
      case 'tabled': return 'The motion was tabled.';
      case 'withdrawn': return 'The motion was withdrawn.';
      default: return '[Outcome]';
    }
  }
}
const letters = 'abcdefghijklmnopqrstuvwxyz';

/** "Dr. Rivera" + "approve the December 2025 board notes" → "Dr. Rivera moved to approve the December 2025 board notes." */
function motionSentence(mover, raw) {
  let t = (raw || '').trim();
  if (!t) return `${mover} moved to [describe the motion].`;
  if (/^resolved/i.test(t)) return `${mover} moved to adopt the following resolution: ${t}`;
  t = t.replace(/^(a\s+)?motion\s+to\s+/i, '').replace(/^to\s+/i, '');
  if (/^[A-Z][a-z]/.test(t)) t = t[0].toLowerCase() + t.slice(1);
  return `${mover} moved to ${t}${/[.!?]$/.test(t) ? '' : '.'}`;
}
