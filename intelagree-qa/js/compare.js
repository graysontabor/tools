// Auto-compare engine: checks a generated agreement against the test case it was generated from
// and, when supplied, the approved business template.
// Depends on global Diff (vendor/diff.min.js).

export const SEVERITY = { critical: 'Critical', major: 'Major', minor: 'Minor', info: 'Info' };

export function norm(s) {
  return String(s ?? '')
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/[   ]/g, ' ')
    .replace(/­/g, '');
}
const flat = s => norm(s).replace(/\s+/g, ' ').trim().toLowerCase();
// Token form for safe "contains" checks: ' a b c ' includes ' b ' but never part of a word.
const tform = s => ` ${(Array.isArray(s) ? s : tokenize(s)).join(' ').toLowerCase()} `;

const TOKEN_RE = /\d+|[\p{L}\p{N}]+(?:['.\-&/][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu;
export const tokenize = s => norm(s).match(TOKEN_RE) || [];

export function joinTokens(tokens) {
  return tokens.join(' ').replace(/ ([.,;:)\]%!?])/g, '$1').replace(/([($[]) /g, '$1').replace(/ ' /g, "'");
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function snippet(text, idx, len, pad = 70) {
  const a = Math.max(0, idx - pad), b = Math.min(text.length, idx + len + pad);
  return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '');
}

function findAll(text, needle) {
  const out = [];
  if (!needle) return out;
  const re = new RegExp(escRe(norm(needle)).replace(/\s+/g, '\\s+'), 'gi');
  let m;
  while ((m = re.exec(text))) { out.push({ index: m.index, length: m[0].length }); if (m[0].length === 0) re.lastIndex++; }
  return out;
}

// Values that identify a party; used to spot data bleeding in from another test case.
const IDENTITY_GENERATORS = new Set(['aco', 'party', 'tin', 'address', 'person']);

export function compareAgreement({ generated, template = null, workflow, testCase, allTestCases = [], fileName = '' }) {
  const findings = [];
  const add = (severity, category, message, context = '') => findings.push({ severity, category, message, context });
  const fields = workflow.fields;
  const fieldByKey = Object.fromEntries(fields.map(f => [f.key, f]));
  const val = k => (testCase.values[k] || '').trim();
  const bodyText = norm(generated.body);
  const allText = [bodyText, ...generated.headers.map(norm), ...generated.footers.map(norm)].join('\n');

  // ---- 1. Unfilled attributes / broken fields ----
  for (const pat of workflow.leftoverPatterns || []) {
    let re;
    try { re = new RegExp(pat, 'g'); } catch { continue; }
    let m;
    while ((m = re.exec(allText))) {
      add('critical', 'Unfilled attribute or broken field', `"${m[0]}" printed in the agreement. An attribute did not populate.`, snippet(allText, m.index, m[0].length));
      if (findings.length > 400) break;
    }
  }

  // ---- 2. Data from another test case ----
  const own = new Set(fields.map(f => flat(val(f.key))).filter(Boolean));
  for (const other of allTestCases) {
    if (other.id === testCase.id) continue;
    for (const f of fields) {
      if (!IDENTITY_GENERATORS.has(f.generator)) continue;
      const v = (other.values[f.key] || '').trim();
      if (!v || own.has(flat(v))) continue;
      for (const hit of findAll(allText, v)) {
        add('critical', 'Data from another test case', `"${v}" (${f.label} of ${other.label}) appears in the agreement generated for ${testCase.label}.`, snippet(allText, hit.index, hit.length));
      }
    }
  }

  // ---- 3. Occurrence map: every place each value prints, for in-context reading ----
  const occurrences = fields.map(f => {
    const v = val(f.key);
    const hits = v ? findAll(allText, v).map(h => snippet(allText, h.index, h.length, 60)) : [];
    return { key: f.key, label: f.label, value: v, count: hits.length, expected: null, contexts: hits };
  });
  for (const o of occurrences) {
    const f = fieldByKey[o.key];
    if (f.mustAppear && o.value && o.count === 0) add('critical', 'Expected value missing', `${f.label} "${o.value}" does not appear anywhere in the agreement.`);
  }

  // ---- 3b. Anchor rules: "this label must be followed by this field" (works without a template) ----
  for (const rule of workflow.anchorRules || []) {
    if (!rule.anchor || !rule.field) continue;
    const f = fieldByKey[rule.field]; if (!f) continue;
    const want = tform(val(rule.field));
    for (const hit of findAll(allText, rule.anchor)) {
      const after = tokenize(allText.slice(hit.index + hit.length, hit.index + hit.length + 400)).slice(0, 40);
      const afterForm = tform(after);
      if (val(rule.field) && afterForm.startsWith(want)) continue;
      const other = fields.find(g => g.key !== rule.field && val(g.key) && afterForm.startsWith(tform(val(g.key))));
      const ctx = snippet(allText, hit.index, hit.length, 80);
      if (other) add('critical', 'Wrong attribute', `After "${rule.anchor}" the agreement prints the ${other.label} ("${val(other.key)}") instead of the ${f.label} ("${val(rule.field)}").`, ctx);
      else add('critical', 'Incorrect value', `After "${rule.anchor}" the agreement should print the ${f.label} ("${val(rule.field)}") but prints "${joinTokens(after.slice(0, 12))}…".`, ctx);
    }
  }

  // ---- 4. Template alignment (wrong attribute, wrong value, wording drift) ----
  let segments = null;
  if (template) {
    const res = alignWithTemplate({ template, generated, workflow, testCase, allTestCases, add });
    segments = res.segments;
    const expectedDoc = [template.body, ...template.headers, ...template.footers].map(t => substitutePlaceholders(norm(t), workflow, testCase)).join('\n');
    for (const o of occurrences) o.expected = o.value ? findAll(expectedDoc, o.value).length : 0;
    for (const o of occurrences) {
      if (!IDENTITY_GENERATORS.has(fieldByKey[o.key].generator)) continue;
      if (o.expected > 0 && o.count > o.expected) add('major', 'Value appears more often than the template expects', `${o.label} "${o.value}" prints ${o.count} times, but the business template has it in ${o.expected} place(s). It may be sitting where a different field belongs.`);
    }
  }

  // ---- 5. Footer ----
  const subst = s => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => val(k));
  // Page numbers vary by page; everything else in a footer must match exactly.
  const footNorm = s => flat(s).replace(/\bpage\s*\d+(\s*(of|\/)\s*\d+)?/g, 'page #').replace(/(^|\s)\d{1,3}(\s*$)/, '$1#$2');
  const genFooters = generated.footers.map(footNorm);
  if (workflow.expectedFooter?.trim()) {
    const exp = footNorm(subst(workflow.expectedFooter));
    if (!genFooters.some(f => f.includes(exp))) add('major', 'Footer', `Expected footer "${subst(workflow.expectedFooter)}" was not found. Footer(s) found: ${generated.footers.length ? generated.footers.map(f => `"${f.replace(/\s+/g, ' ')}"`).join('; ') : 'none'}.`);
  }
  if (template && template.footers.length) {
    const tmplFooters = template.footers.map(f => footNorm(substitutePlaceholders(norm(f), workflow, testCase)));
    for (let i = 0; i < tmplFooters.length; i++) {
      const tf = tmplFooters[i];
      if (!genFooters.some(g => g.includes(tf))) {
        add('major', 'Footer', `Business template footer "${template.footers[i].replace(/\s+/g, ' ')}" does not match the generated agreement. Generated footer(s): ${generated.footers.length ? generated.footers.map(f => `"${f.replace(/\s+/g, ' ')}"`).join('; ') : 'none'}.`);
      }
    }
  }

  // ---- 6. Non-standard naming ----
  const kw = (workflow.nonStandardKeyword || 'Non-standard').toLowerCase();
  const kwRe = new RegExp(escRe(kw).replace('\\-', '[-\\s]?'), 'i');
  const isNonStd = /non/i.test(testCase.variant || '');
  const nameSources = [fileName, generated.title, bodyText.slice(0, 400)];
  const labelled = nameSources.some(s => kwRe.test(s || ''));
  if (isNonStd && !labelled) add('major', 'Agreement name', `Non-standard test case, but "${workflow.nonStandardKeyword}" is not in the file name, document title or agreement heading.`, `File: ${fileName || '(none)'}; title: ${generated.title || '(none)'}`);
  if (!isNonStd && kwRe.test(fileName || '')) add('major', 'Agreement name', `Standard test case, but the file name says "${workflow.nonStandardKeyword}".`, fileName);

  // ---- 7. Document hygiene ----
  for (const w of generated.blankPageWarnings) add('minor', 'Possible blank page', w);
  if (generated.trackedChanges) add('major', 'Tracked changes', `The agreement contains ${generated.trackedChanges} tracked change mark(s). A production agreement should be clean.`);
  if (generated.hasComments) add('minor', 'Comments', 'The agreement contains Word comments.');
  add('info', 'Manual check', 'Widows/orphans and exact page layout cannot be verified from the file. Check them by eye in the PDF or print preview.');

  const summary = { critical: 0, major: 0, minor: 0, info: 0 };
  findings.forEach(f => summary[f.severity]++);
  const order = { critical: 0, major: 1, minor: 2, info: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    status: summary.critical || summary.major ? 'fail' : 'pass',
    summary, findings, occurrences, segments,
    usedTemplate: !!template,
  };
}

function placeholderList(workflow) {
  return (workflow.placeholders || []).filter(p => p.token && p.field).slice().sort((a, b) => b.token.length - a.token.length);
}

function substitutePlaceholders(text, workflow, testCase) {
  let out = text;
  for (const p of placeholderList(workflow)) out = out.replace(new RegExp(escRe(norm(p.token)), 'gi'), testCase.values[p.field] || '');
  return out;
}

function alignWithTemplate({ template, generated, workflow, testCase, allTestCases, add }) {
  const phs = placeholderList(workflow);
  const fields = workflow.fields;
  const fieldByKey = Object.fromEntries(fields.map(f => [f.key, f]));
  let tText = norm(template.body);
  const found = new Set();
  phs.forEach((p, i) => {
    const re = new RegExp(escRe(norm(p.token)), 'gi');
    tText = tText.replace(re, () => { found.add(i); return ` ${i} `; });
  });
  phs.forEach((p, i) => { if (!found.has(i)) add('info', 'Template mapping', `Placeholder "${p.token}" (${fieldByKey[p.field]?.label || p.field}) was not found in the business template.`); });
  for (const pat of workflow.leftoverPatterns || []) {
    let re; try { re = new RegExp(pat, 'g'); } catch { continue; }
    const left = new Set((tText.match(re) || []));
    for (const l of left) add('minor', 'Template mapping', `The business template contains "${l}", which looks like a placeholder but is not mapped to a field. Add it on the workflow's Placeholders tab.`);
  }

  // Expected token stream with the source placeholder recorded for each substituted token.
  const exp = []; const meta = []; const ranges = [];
  const expectedCounts = {};
  for (const tok of tokenize(tText)) {
    const m = /^(\d+)$/.exec(tok);
    if (m) {
      const p = phs[+m[1]];
      const vt = tokenize(testCase.values[p.field] || '');
      ranges.push({ start: exp.length, end: exp.length + vt.length, ph: p });
      expectedCounts[p.field] = (expectedCounts[p.field] || 0) + 1;
      vt.forEach(t => { exp.push(t); meta.push(p); });
    } else { exp.push(tok); meta.push(null); }
  }
  const act = tokenize(generated.body);
  const parts = Diff.diffArrays(exp, act, { comparator: (a, b) => a.toLowerCase() === b.toLowerCase(), timeout: 15000 });
  if (!parts) {
    add('critical', 'Template comparison', 'The agreement is too different from the business template to compare word by word. Check that the right template and file were used.');
    return { segments: null, expectedCounts };
  }

  const map = new Array(exp.length).fill(-1);
  const segments = [];
  let ei = 0, ai = 0;
  const hunks = [];
  let cur = null;
  for (const part of parts) {
    const n = part.count ?? part.value.length;
    if (!part.added && !part.removed) {
      for (let k = 0; k < n; k++) map[ei + k] = ai + k;
      segments.push({ t: 'eq', text: joinTokens(act.slice(ai, ai + n)) });
      ei += n; ai += n; cur = null;
    } else {
      if (!cur) { cur = { eStart: ei, eEnd: ei, aStart: ai, aEnd: ai }; hunks.push(cur); }
      if (part.removed) { segments.push({ t: 'del', text: joinTokens(exp.slice(ei, ei + n)) }); ei += n; cur.eEnd = ei; }
      else { segments.push({ t: 'ins', text: joinTokens(act.slice(ai, ai + n)) }); ai += n; cur.aEnd = ai; }
    }
  }

  // What printed in place of each placeholder? Anchor on the nearest matched tokens either side.
  const otherValues = [];
  for (const f of fields) {
    const v = (testCase.values[f.key] || '').trim();
    if (v) otherValues.push({ v: tform(v), label: f.label, key: f.key, own: true, attr: f.iaAttribute });
  }
  for (const tc of allTestCases) if (tc.id !== testCase.id) for (const f of fields) {
    const v = (tc.values[f.key] || '').trim();
    if (v && IDENTITY_GENERATORS.has(f.generator)) otherValues.push({ v: tform(v), label: `${f.label} of ${tc.label}`, key: f.key, own: false });
  }
  otherValues.sort((a, b) => b.v.length - a.v.length);
  const phActualSpans = [];
  let reported = 0;
  for (const r of ranges) {
    let s = r.start - 1; while (s >= 0 && map[s] < 0) s--;
    let e = r.end; while (e < exp.length && map[e] < 0) e++;
    const a0 = s >= 0 ? map[s] + 1 : 0;
    const a1 = e < exp.length ? map[e] : act.length;
    phActualSpans.push([a0, a1]);
    const printed = joinTokens(act.slice(a0, a1));
    const expected = (testCase.values[r.ph.field] || '').trim();
    const f = fieldByKey[r.ph.field];
    const pf = tform(act.slice(a0, a1));
    if (expected && pf.includes(tform(expected))) continue;
    if (!expected && !pf.trim()) continue;
    const ctx = `…${joinTokens(act.slice(Math.max(0, a0 - 12), a0))} [[${printed || '(nothing)'}]] ${joinTokens(act.slice(a1, a1 + 12))}…`;
    const hit = otherValues.find(o => o.key !== r.ph.field && pf.includes(o.v)) || otherValues.find(o => !o.own && pf.includes(o.v));
    if (reported++ > 300) break;
    if (!pf.trim()) add('critical', 'Blank value', `Where the business template has "${r.ph.token}" (${f?.label}), the agreement prints nothing.`, ctx);
    else if (hit && hit.own) add('critical', 'Wrong attribute', `Where the business template has "${r.ph.token}" (${f?.label}), the agreement prints "${printed}", which is the ${hit.label}. The IntelAgree template probably uses the ${hit.attr || hit.label} attribute here instead of ${f?.iaAttribute || f?.label}.`, ctx);
    else if (hit) add('critical', 'Data from another test case', `Where the business template has "${r.ph.token}" (${f?.label}), the agreement prints "${printed}" (${hit.label}).`, ctx);
    else add('critical', 'Incorrect value', `Where the business template has "${r.ph.token}" (${f?.label}), the agreement should print "${expected}" but prints "${printed}".`, ctx);
  }

  // Remaining differences are wording/structure drift from the business template.
  const inPh = (a0, a1) => phActualSpans.some(([s, e]) => a0 < e && a1 > s) || false;
  const inPhExp = (e0, e1) => ranges.some(r => e0 < r.end && e1 > r.start);
  let drift = 0;
  for (const h of hunks) {
    if (inPhExp(h.eStart, h.eEnd) || (h.aEnd > h.aStart && inPh(h.aStart, h.aEnd))) continue;
    drift++;
    if (drift > 150) continue;
    const removed = joinTokens(exp.slice(h.eStart, h.eEnd));
    const added = joinTokens(act.slice(h.aStart, h.aEnd));
    const before = joinTokens(act.slice(Math.max(0, h.aStart - 10), h.aStart));
    const msg = removed && added ? `Template says "${trim(removed)}" but agreement says "${trim(added)}".`
      : removed ? `Text in the business template is missing from the agreement: "${trim(removed)}".`
        : `Agreement has text that is not in the business template: "${trim(added)}".`;
    add('major', 'Differs from business template', msg, `…${before} ▸`);
  }
  if (drift > 150) add('major', 'Differs from business template', `${drift - 150} more wording differences not listed. Check that the right business template was used.`);
  return { segments, expectedCounts };
}

const trim = (s, n = 220) => (s.length > n ? s.slice(0, n) + '…' : s);
