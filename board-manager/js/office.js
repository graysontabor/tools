/* =========================================================
   office.js: edits real Word / PowerPoint files using your
   own documents as templates (via JSZip, in lib/jszip.min.js).

   - Minutes: keeps the template's logo, headers, footers, fonts
     and numbering; replaces the body with the new minutes.
   - Framework deck: copies the previous deck, updates the date on
     the title slide, and highlights text yellow for the President.
   ========================================================= */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DATE_RE = new RegExp(`(${MONTHS.join('|')})\\s+(\\d{1,2}),\\s*(\\d{4})`, 'g');

/** "2026-12-09" → "December 09, 2026" (pad=true) or "December 9, 2026" */
export function longDate(iso, pad = true) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${pad ? String(d).padStart(2, '0') : d}, ${y}`;
}
/** "2025-12-10" → "December 2025" */
export function monthYear(iso) {
  const [y, m] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Replaces any written-out date in a paragraph's text, keeping the template's zero-padding style. */
function replaceDatesInText(text, iso) {
  return text.replace(DATE_RE, (_all, _mo, day) => longDate(iso, day.length === 2));
}

/* ---------- Word: minutes ---------- */

/**
 * Builds a .docx from a template (ArrayBuffer) and generated body XML.
 * options.date: meeting ISO date, used to update dates in the headers ("April 1, 2026").
 */
export async function fillWordTemplate(templateBuf, bodyXml, { date } = {}) {
  const zip = await window.JSZip.loadAsync(templateBuf);
  const docPath = 'word/document.xml';
  const doc = await zip.file(docPath).async('string');

  // Keep everything before <w:body> and the final section properties (page size, headers/footers)
  const bodyStart = doc.indexOf('<w:body>') + '<w:body>'.length;
  const bodyEnd = doc.lastIndexOf('</w:body>');
  const sectStart = doc.lastIndexOf('<w:sectPr', bodyEnd);
  const sectPr = sectStart > bodyStart ? doc.slice(sectStart, bodyEnd) : '';
  zip.file(docPath, doc.slice(0, bodyStart) + bodyXml + sectPr + doc.slice(bodyEnd));

  // Update dates in headers (e.g. the date shown next to the logo on pages 2+)
  if (date) {
    for (const name of Object.keys(zip.files).filter(n => /^word\/header\d*\.xml$/.test(n))) {
      const xml = await zip.file(name).async('string');
      zip.file(name, rewriteParagraphs(xml, 'w', t => replaceDatesInText(t, date))
        .replace(/w:fullDate="[^"]*"/g, `w:fullDate="${date}T00:00:00Z"`));   // Word date-picker fields
    }
    // Date fields linked to the document's "Publish Date" property get their value from here
    for (const name of Object.keys(zip.files).filter(n => /^customXml\/item\d*\.xml$/.test(n))) {
      const xml = await zip.file(name).async('string');
      if (xml.includes('<PublishDate>')) zip.file(name, xml.replace(/<PublishDate>[^<]*<\/PublishDate>/, `<PublishDate>${date}T00:00:00</PublishDate>`));
    }
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/**
 * Info needed to match a Word template: its list numbering id and header color.
 */
export async function inspectWordTemplate(templateBuf) {
  const zip = await window.JSZip.loadAsync(templateBuf);
  const doc = await zip.file('word/document.xml').async('string');
  const numbering = zip.file('word/numbering.xml') ? await zip.file('word/numbering.xml').async('string') : '';
  const styles = zip.file('word/styles.xml') ? await zip.file('word/styles.xml').async('string') : '';
  const used = doc.match(/<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="(\d+)"\/>/);
  const anyNum = numbering.match(/<w:num w:numId="(\d+)"/);
  const fill = doc.match(/w:fill="([0-9A-Fa-f]{6})" w:themeFill="text1"/);
  return {
    numId: used ? used[1] : anyNum ? anyNum[1] : null,
    hasListStyle: /w:styleId="ListParagraph"/.test(styles),
    headerFill: fill ? fill[1] : '96607D',
  };
}

/**
 * For every paragraph in XML (prefix "w" for Word, "a" for PowerPoint), applies fn to its
 * combined text. If the text changes, the new text goes into the first run and the rest are emptied
 * (dates are often split across several runs).
 */
function rewriteParagraphs(xml, prefix, fn) {
  const pRe = new RegExp(`<${prefix}:p[ >][\\s\\S]*?</${prefix}:p>`, 'g');
  const tRe = new RegExp(`(<${prefix}:t(?: [^>]*)?>)([^<]*)(</${prefix}:t>)`, 'g');
  return xml.replace(pRe, p => {
    const texts = [...p.matchAll(tRe)].map(m => decodeXml(m[2]));
    if (!texts.length) return p;
    const joined = texts.join('');
    const changed = fn(joined);
    if (changed === joined) return p;
    let i = 0;
    return p.replace(tRe, (_m, open, _t, close) => {
      const out = i === 0 ? encodeXml(changed) : '';
      i++;
      const o = prefix === 'w' && i === 1 ? open.replace(/^<w:t(?![^>]*xml:space)/, '<w:t xml:space="preserve"') : open;
      return o + out + close;
    });
  });
}
const decodeXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export const encodeXml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---------- PowerPoint: framework deck ---------- */

const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
// Child elements that must come AFTER <a:highlight> inside <a:rPr> (Office file-format order)
const AFTER_HIGHLIGHT = ['uLnTx', 'uLn', 'uFillTx', 'uFill', 'latin', 'ea', 'cs', 'sym', 'hlinkClick', 'hlinkMouseOver', 'rtl', 'extLst'];

/**
 * Makes a framework deck from a previous deck.
 *   date: new meeting date (ISO); replaces written-out dates on the first slide
 *   highlight: true → highlight all slide text yellow (tables are left alone)
 * Returns { blob, slideCount }.
 */
export async function frameworkDeckFromTemplate(templateBuf, { date, highlight = true }) {
  const zip = await window.JSZip.loadAsync(templateBuf);
  const order = await slideOrder(zip);
  for (let i = 0; i < order.length; i++) {
    const path = order[i];
    let xml = await zip.file(path).async('string');
    if (i === 0 && date) xml = rewriteParagraphs(xml, 'a', t => replaceDatesInText(t, date));
    if (highlight) xml = highlightAll(xml);
    zip.file(path, xml);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  return { blob, slideCount: order.length };
}

/** Slide file paths in presentation order. */
async function slideOrder(zip) {
  const pres = await zip.file('ppt/presentation.xml').async('string');
  const rels = await zip.file('ppt/_rels/presentation.xml.rels').async('string');
  const target = {};
  for (const m of rels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/?>/g)) target[m[1]] = m[2];
  for (const m of rels.matchAll(/<Relationship [^>]*Target="([^"]+)"[^>]*Id="([^"]+)"[^>]*\/?>/g)) target[m[2]] ||= m[1];
  return [...pres.matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)]
    .map(m => target[m[1]])
    .filter(Boolean)
    .map(t => 'ppt/' + t.replace(/^\.?\//, '').replace(/^\.\.\//, ''));
}

/** Adds a yellow highlight to every text run on a slide (except inside tables). */
function highlightAll(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return xml;   // leave untouched if unreadable
  const runs = doc.getElementsByTagNameNS(A_NS, 'r');
  for (const r of [...runs]) {
    if (insideTable(r)) continue;
    const t = r.getElementsByTagNameNS(A_NS, 't')[0];
    if (!t || !t.textContent.trim()) continue;
    let rPr = [...r.children].find(c => c.localName === 'rPr');
    if (!rPr) { rPr = doc.createElementNS(A_NS, 'a:rPr'); rPr.setAttribute('lang', 'en-US'); r.insertBefore(rPr, r.firstChild); }
    [...rPr.children].filter(c => c.localName === 'highlight').forEach(c => c.remove());
    const hl = doc.createElementNS(A_NS, 'a:highlight');
    const clr = doc.createElementNS(A_NS, 'a:srgbClr');
    clr.setAttribute('val', 'FFFF00');
    hl.appendChild(clr);
    const before = [...rPr.children].find(c => AFTER_HIGHLIGHT.includes(c.localName));
    rPr.insertBefore(hl, before || null);
  }
  const decl = (xml.match(/^<\?xml[^>]*\?>/) || [''])[0];
  const out = new XMLSerializer().serializeToString(doc);
  return out.startsWith('<?xml') ? out : decl + out;
}
function insideTable(el) {
  for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (p.localName === 'tbl') return true;
  return false;
}
