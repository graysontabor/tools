// Part 1: find spots in a rough draft that probably need attributes, then check the attributed
// version against the draft and the plan. Depends on global Diff (vendor/diff.min.js) and JSZip.
import { norm, tokenize, joinTokens } from './compare.js';

const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Patterns for fill-in spots, most specific first. `each` = every occurrence is its own spot
// (two "______" blanks are usually different attributes); otherwise identical text is one spot.
export const SPOT_PATTERNS = [
  { kind: 'Bracketed text', re: /\[[^\[\]\n]{1,80}\]|\{\{?[^{}\n]{1,80}\}?\}|«[^»\n]{1,80}»|<<[^<>\n]{1,80}>>/g },
  { kind: 'Blank', re: /_{3,}|\$_{2,}|\[\s*\]|\(\s{2,}\)/g, each: true },
  { kind: 'Placeholder', re: /\bX{2,}(?:[\/-]X{2,})+\b|\bTBD\b|\bTBA\b|\b(?:INSERT|insert|Insert)\b[^.,;\n]{0,40}/g },
  { kind: 'Date', re: /\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g },
  { kind: 'Year', re: /\b20\d\d\b/g },
  { kind: 'Amount', re: /\$\d[\d,]*(?:\.\d\d)?|\b\d+(?:\.\d+)?\s?%/g },
];

function contextAt(text, index, length, pad = 60) {
  const a = Math.max(0, index - pad), b = Math.min(text.length, index + length + pad);
  return { before: (a > 0 ? '…' : '') + text.slice(a, index).replace(/\s+/g, ' '), match: text.slice(index, index + length), after: text.slice(index + length, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '') };
}

// Text that is highlighted or shaded in a .docx, the usual way drafters mark fill-ins.
export async function highlightedText(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const out = new Set();
  const paras = doc.getElementsByTagName('w:p');
  for (let i = 0; i < paras.length; i++) {
    let cur = '';
    const runs = paras[i].getElementsByTagName('w:r');
    for (let j = 0; j < runs.length; j++) {
      const r = runs[j];
      const rPr = r.getElementsByTagName('w:rPr')[0];
      const hl = rPr && (rPr.getElementsByTagName('w:highlight')[0] || Array.from(rPr.getElementsByTagName('w:shd')).find(s => (s.getAttribute('w:fill') || 'auto') !== 'auto' && s.getAttribute('w:fill') !== 'FFFFFF'));
      const t = Array.from(r.getElementsByTagName('w:t')).map(x => x.textContent).join('');
      if (hl && (hl.getAttribute('w:val') || 'x') !== 'none') cur += t;
      else { if (cur.trim()) out.add(cur.trim()); cur = ''; }
    }
    if (cur.trim()) out.add(cur.trim());
  }
  return [...out];
}

// Returns spots: {id, kind, text, at:[index...], context}. Overlapping matches keep the first (most specific).
export function findSpots(rawText, { keywords = [], highlights = [] } = {}) {
  const text = norm(rawText);
  const taken = [];
  const overlaps = (s, e) => taken.some(([a, b]) => s < b && e > a);
  const groups = new Map();
  const add = (kind, index, len, each) => {
    const raw = text.slice(index, index + len);
    index += raw.length - raw.trimStart().length; len = raw.trim().length;
    if (!len || overlaps(index, index + len)) return;
    taken.push([index, index + len]);
    const t = text.slice(index, index + len).trim();
    const key = each ? `${kind}@${index}` : `${kind}:${t.toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, { kind, text: t, at: [], lens: [], first: index, len });
    groups.get(key).at.push(index); groups.get(key).lens.push(len);
  };
  const scan = (kind, re, each = false) => { let m; re.lastIndex = 0; while ((m = re.exec(text))) { if (m[0].length) add(kind, m.index, m[0].length, each); else re.lastIndex++; } };
  for (const h of highlights) if (h.length > 1) scan('Highlighted', new RegExp(escRe(norm(h)).replace(/\s+/g, '\\s+'), 'g'));
  for (const p of SPOT_PATTERNS) scan(p.kind, new RegExp(p.re.source, p.re.flags), p.each);
  for (const k of keywords.map(k => k.trim()).filter(Boolean)) scan('Key word', new RegExp(`(?<![\\p{L}\\p{N}])${escRe(norm(k)).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu'));
  return [...groups.values()].sort((a, b) => a.first - b.first).map((g, i) => ({
    id: `sp${i}_${g.first}`, kind: g.kind, text: g.text, at: g.at, lens: g.lens, context: contextAt(text, g.first, g.len),
    decision: '', attribute: '',
  }));
}

// What the attributed template should say: the draft with every planned spot replaced by its attribute.
export function expectedText(draftText, plan) {
  const text = norm(draftText);
  const reps = [];
  for (const c of plan) {
    if (c.decision !== 'attr' || !c.attribute) continue;
    c.at.forEach((i, k) => reps.push([i, c.lens[k], c.attribute.trim()]));
  }
  reps.sort((a, b) => b[0] - a[0]);
  let out = text, limit = Infinity;
  for (const [i, len, a] of reps) { if (i + len > limit) continue; out = out.slice(0, i) + a + out.slice(i + len); limit = i; } // skip overlapping spots
  return out;
}

const attrRe = a => new RegExp(escRe(norm(a)).replace(/\s+/g, '[ \\t]+') + '(?![\\p{L}\\p{N}])', 'giu'); // never across a line break
const countOf = (text, needle) => (text.match(attrRe(needle)) || []).length;

// A spot the tool missed, typed by the person: every place that text appears.
export function manualSpot(rawText, find) {
  const text = norm(rawText);
  const re = new RegExp(escRe(norm(find.trim())).replace(/\s+/g, '\\s+'), 'gi');
  const at = [], lens = [];
  for (const m of text.matchAll(re)) { at.push(m.index); lens.push(m[0].length); }
  if (!at.length) return null;
  return { id: `sp_m${Date.now().toString(36)}`, kind: 'Added by you', text: find.trim(), at, lens, context: contextAt(text, at[0], lens[0]), decision: 'attr', attribute: '' };
}

// Compares the attributed version with the draft and the plan. Every problem is one plain sentence.
export function checkAttributed(draftText, attributedText, plan) {
  const attrs = [...new Set(plan.filter(c => c.decision === 'attr' && c.attribute).map(c => c.attribute.trim()))];
  const want = Object.fromEntries(attrs.map(a => [a, 0]));
  plan.forEach(c => { if (c.decision === 'attr' && c.attribute) want[c.attribute.trim()] += c.at.length; });
  // Count longest names first and blank them out, so "$ACO Signer" is not counted inside "$ACO Signer Title".
  let rest = norm(attributedText);
  const found = {};
  for (const a of [...attrs].sort((x, y) => y.length - x.length)) { found[a] = countOf(rest, a); rest = rest.replace(attrRe(a), ' '); }
  const attrRows = attrs.map(a => ({ attribute: a, expected: want[a], found: found[a] }));

  const leftovers = [];
  for (const p of SPOT_PATTERNS.slice(0, 3)) {
    const re = new RegExp(p.re.source, p.re.flags);
    let m; const t = norm(attributedText);
    while ((m = re.exec(t))) { if (!m[0].length) { re.lastIndex++; continue; } leftovers.push({ kind: p.kind, text: m[0], context: contextAt(t, m.index, m[0].length) }); }
  }

  // Attribute-looking tokens ($Word Word) that are not in the plan.
  const unplanned = new Set();
  const known = attrs.map(a => norm(a).toLowerCase());
  const t = norm(attributedText);
  for (const m of t.matchAll(/\$[A-Za-z][A-Za-z0-9_]*(?: [A-Z][A-Za-z0-9_]*)*/g)) {
    const s = m[0].toLowerCase();
    if (!known.some(k => s.startsWith(k) || k.startsWith(s))) unplanned.add(m[0]);
  }

  const exp = tokenize(expectedText(draftText, plan));
  const act = tokenize(attributedText);
  const parts = Diff.diffArrays(exp, act, { comparator: (a, b) => a.toLowerCase() === b.toLowerCase(), timeout: 15000 });
  const changes = [];
  if (!parts) changes.push({ removed: '', added: '', before: 'The two files are too different to compare word by word. Check that you uploaded the right files.' });
  else {
    let ei = 0, ai = 0, cur = null;
    for (const p of parts) {
      const n = p.count ?? p.value.length;
      if (!p.added && !p.removed) { ei += n; ai += n; cur = null; continue; }
      if (!cur) { cur = { removed: [], added: [], before: joinTokens(act.slice(Math.max(0, ai - 10), ai)) }; changes.push(cur); }
      if (p.removed) { cur.removed.push(...exp.slice(ei, ei + n)); ei += n; } else { cur.added.push(...act.slice(ai, ai + n)); ai += n; }
    }
    changes.forEach(c => { c.removed = joinTokens(c.removed); c.added = joinTokens(c.added); });
  }

  const attrOk = attrRows.every(r => r.found === r.expected);
  return {
    ok: attrOk && !leftovers.length && !unplanned.size && !changes.length,
    attributes: attrRows, leftovers, unplanned: [...unplanned], changes: changes.slice(0, 200), moreChanges: Math.max(0, changes.length - 200),
  };
}
