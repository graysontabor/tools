// Text extraction from Word (.docx) and PDF files, entirely in the browser.
// Depends on globals: JSZip (vendor/jszip.min.js), DOMParser, and pdfjsLib (loaded on demand).

const W_CONTENT_TAGS = new Set(['w:drawing', 'w:pict', 'w:object']);

function parseXml(str) { return new DOMParser().parseFromString(str, 'application/xml'); }

// Flattens a WordprocessingML part into paragraphs and page-boundary events, in document order.
function walkPart(doc) {
  const events = []; // {type:'p', text, hasContent} | {type:'page', why}
  const body = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
  const paras = body.getElementsByTagName('w:p');
  let tracked = 0;
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    let anc = p.parentNode, skip = false;
    while (anc && anc.nodeType === 1) { if (anc.nodeName === 'mc:Fallback') { skip = true; break; } anc = anc.parentNode; }
    if (skip) continue;
    const pPr = p.getElementsByTagName('w:pPr')[0];
    if (pPr && pPr.getElementsByTagName('w:pageBreakBefore').length) {
      const v = pPr.getElementsByTagName('w:pageBreakBefore')[0].getAttribute('w:val');
      if (v !== '0' && v !== 'false') events.push({ type: 'page', why: 'page break before paragraph' });
    }
    let text = '';
    let content = false;
    const walk = node => {
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        const n = c.nodeName;
        if (n === 'mc:Fallback' || n === 'w:pPr' || n === 'w:rPr' || n === 'w:instrText' || n === 'w:delText' || n === 'w:del') { if (n === 'w:del') tracked++; continue; }
        if (n === 'w:ins') tracked++;
        if (n === 'w:t') { text += c.textContent; if (c.textContent.trim()) content = true; }
        else if (n === 'w:tab') text += '\t';
        else if (n === 'w:noBreakHyphen') text += '-';
        else if (n === 'w:softHyphen') { /* invisible */ }
        else if (n === 'w:cr') text += '\n';
        else if (n === 'w:br') {
          const t = c.getAttribute('w:type');
          if (t === 'page') {
            events.push({ type: 'p', text, hasContent: content, partial: true });
            events.push({ type: 'page', why: 'manual page break' });
            text = ''; content = false;
          } else text += '\n';
        } else if (W_CONTENT_TAGS.has(n)) content = true;
        else if (n === 'w:p') { /* nested paragraph (text box) handled by outer loop */ }
        else walk(c);
      }
    };
    walk(p);
    events.push({ type: 'p', text, hasContent: content });
    const sect = pPr && pPr.getElementsByTagName('w:sectPr')[0];
    if (sect) {
      const t = sect.getElementsByTagName('w:type')[0];
      const kind = t ? t.getAttribute('w:val') : 'nextPage';
      if (kind !== 'continuous') events.push({ type: 'page', why: `section break (${kind})` });
    }
  }
  return { events, tracked };
}

function blankPageHeuristic(events) {
  const findings = [];
  let contentSinceBoundary = false;
  let boundaries = 0;
  let lastText = '';
  for (const e of events) {
    if (e.type === 'p') {
      if (e.hasContent) { contentSinceBoundary = true; lastText = e.text.trim().slice(0, 80); }
    } else {
      if (boundaries > 0 || lastText) {
        if (!contentSinceBoundary) findings.push(`A ${e.why} follows a page with no text (after "${lastText || 'start of document'}").`);
      }
      boundaries++;
      contentSinceBoundary = false;
    }
  }
  if (boundaries > 0 && !contentSinceBoundary) findings.push(`Blank page likely at the end of the document (after "${lastText}").`);
  return findings;
}

function eventsToText(events) {
  const out = [];
  let buf = '';
  for (const e of events) {
    if (e.type !== 'p') continue;
    buf += e.text;
    if (!e.partial) { out.push(buf); buf = ''; } else buf += '\n';
  }
  if (buf) out.push(buf);
  return out.join('\n');
}

export async function extractDocx(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const main = zip.file('word/document.xml');
  if (!main) throw new Error('This file is not a Word .docx document (word/document.xml missing).');
  const { events, tracked } = walkPart(parseXml(await main.async('string')));
  const parts = async re => {
    const out = [];
    for (const name of Object.keys(zip.files).filter(n => re.test(n)).sort()) {
      const { events: ev } = walkPart(parseXml(await zip.file(name).async('string')));
      const t = eventsToText(ev).trim();
      if (t) out.push(t);
    }
    return [...new Set(out)];
  };
  let title = '';
  const core = zip.file('docProps/core.xml');
  if (core) {
    const d = parseXml(await core.async('string'));
    const t = d.getElementsByTagName('dc:title')[0];
    title = t ? t.textContent.trim() : '';
  }
  return {
    kind: 'docx',
    body: eventsToText(events),
    headers: await parts(/^word\/header\d*\.xml$/),
    footers: await parts(/^word\/footer\d*\.xml$/),
    title,
    trackedChanges: tracked,
    hasComments: !!zip.file('word/comments.xml'),
    blankPageWarnings: blankPageHeuristic(events),
  };
}

let pdfjsReady = null;
function loadPdfJs() {
  if (!pdfjsReady) {
    pdfjsReady = new Promise((resolve, reject) => {
      if (globalThis.pdfjsLib) return resolve(globalThis.pdfjsLib);
      const s = document.createElement('script');
      s.src = 'vendor/pdf.min.js';
      s.onload = () => { globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; resolve(globalThis.pdfjsLib); };
      s.onerror = () => reject(new Error('Could not load the PDF reader.'));
      document.head.appendChild(s);
    });
  }
  return pdfjsReady;
}

// PDF text. Lines repeated on most pages (running headers/footers, page numbers) are split out.
export async function extractPdf(arrayBuffer) {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const tc = await (await pdf.getPage(i)).getTextContent();
    let s = '';
    for (const it of tc.items) { s += it.str; s += it.hasEOL ? '\n' : (it.str.endsWith(' ') ? '' : ' '); }
    pages.push(s.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean));
  }
  const key = l => l.replace(/\d+/g, '#');
  const counts = new Map();
  pages.forEach(lines => new Set(lines.map(key)).forEach(k => counts.set(k, (counts.get(k) || 0) + 1)));
  const repeated = new Set([...counts].filter(([, n]) => pdf.numPages > 1 && n >= Math.ceil(pdf.numPages * 0.6)).map(([k]) => k));
  const footers = new Set();
  const body = pages.map(lines => lines.filter(l => { if (repeated.has(key(l))) { footers.add(l); return false; } return true; }).join('\n')).join('\n');
  return {
    kind: 'pdf', body, headers: [], footers: [...footers], title: '', trackedChanges: 0, hasComments: false,
    blankPageWarnings: pages.map((l, i) => (l.length === 0 ? `Page ${i + 1} has no text (possible blank page).` : null)).filter(Boolean),
  };
}

export async function extractFile(file) {
  const buf = await file.arrayBuffer();
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.docx')) return extractDocx(buf);
  if (name.endsWith('.pdf')) return extractPdf(buf);
  throw new Error(`Unsupported file type: ${file.name}. Use .docx (preferred) or .pdf.`);
}
