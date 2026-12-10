// Test-case generator. Every value is fictional and deliberately distinct, so a value that lands
// in the wrong place (e.g. the party name where the ACO name belongs) can be detected automatically.
import { uid } from './model.js';

const ACO_NAMES = ['Aurora Valley Test ACO, LLC', 'Birchline Test ACO, LLC', 'Cobalt Ridge Test ACO, Inc.', 'Driftwood Test ACO, LLC', 'Evergale Test ACO, LLC', 'Foxhollow Test ACO, LLC', 'Granite Bay Test ACO, LLC', 'Harborlight Test ACO, Inc.'];
const PARTY_NAMES = ['Quillan Test Medical Group, P.C.', 'Rosemere Test Family Practice, PLLC', 'Sablewood Test Clinic, P.A.', 'Tamarind Test Cardiology Associates, LLC', 'Umberly Test Pediatrics, P.C.', 'Vantorre Test Orthopedics, PLLC', 'Wexcombe Test Health Partners, LLC', 'Yarrowby Test Internal Medicine, P.C.', 'Zellmore Test Oncology Group, P.A.', 'Ashgrove Test Primary Care, PLLC', 'Brackenridge Test Surgical Associates, LLC', 'Cindervale Test Neurology, P.C.'];
const STREETS = ['Kestrel Test Way', 'Lantern Test Road', 'Marigold Test Avenue', 'Northwind Test Boulevard', 'Orchard Test Lane', 'Pinecrest Test Drive', 'Quarry Test Street', 'Redfern Test Court', 'Silverleaf Test Parkway', 'Thistle Test Plaza', 'Upland Test Circle', 'Violet Test Terrace'];
const CITIES = ['Columbus, OH 43215', 'Nashville, TN 37203', 'Raleigh, NC 27601', 'Richmond, VA 23219', 'Atlanta, GA 30303', 'Tampa, FL 33602'];
const FIRST = ['Avery', 'Blake', 'Casey', 'Devon', 'Emerson', 'Finley', 'Harper', 'Jordan', 'Kendall', 'Logan', 'Morgan', 'Parker', 'Quinn', 'Reese', 'Sawyer', 'Taylor', 'Rowan', 'Skyler', 'Dakota', 'Marlowe'];
const LAST = ['Abernathy', 'Bellweather', 'Castellano', 'Dunmore', 'Ellsworth', 'Fairbanks', 'Galloway', 'Hollister', 'Iverson', 'Kingsley', 'Lockhart', 'Montrose', 'Northcott', 'Ostrander', 'Prescott', 'Radcliffe', 'Sterling', 'Thornbury', 'Underhill', 'Whitlock'];
const TITLES = ['Chief Executive Officer', 'President', 'Managing Partner', 'Chief Operating Officer', 'Medical Director', 'Executive Director', 'Chief Financial Officer', 'Practice Administrator'];

function pick(list, i) { return list[i % list.length]; }

function valueFor(field, ctx) {
  const { caseIdx, acoIdx, personIdx, titleIdx } = ctx;
  const opts = (field.options || []).filter(Boolean);
  switch (field.generator) {
    case 'aco': return pick(ACO_NAMES, acoIdx);
    case 'party': return pick(PARTY_NAMES, caseIdx);
    case 'tin': return `00-${String(4100000 + caseIdx * 1731 + acoIdx * 97).padStart(7, '0')}`;
    case 'address': return `${100 + caseIdx * 11} ${pick(STREETS, caseIdx)}, Suite ${caseIdx + 1}${'ABCDEF'[acoIdx % 6]}, ${pick(CITIES, caseIdx)}`;
    case 'person': return `${pick(FIRST, personIdx)} ${pick(LAST, personIdx * 7 + 3)}`;
    case 'title': return pick(TITLES, titleIdx);
    case 'list': case 'year': case 'date': return opts.length ? pick(opts, caseIdx) : '';
    default: return opts.length ? pick(opts, caseIdx) : `${field.label} TEST ${caseIdx + 1}`;
  }
}

// Builds `count` cases across `acos` distinct ACOs, covering every ACO x variant pair first.
export function generateTestCases(workflow, { count, acos }) {
  const variants = workflow.variants?.length ? workflow.variants : ['Standard'];
  const combos = [];
  for (let a = 0; a < acos; a++) for (const v of variants) combos.push([a, v]);
  const cases = [];
  let personIdx = 0, titleIdx = 0;
  for (let i = 0; i < count; i++) {
    const [acoIdx, variant] = combos[i % combos.length];
    const values = {};
    for (const f of workflow.fields) {
      values[f.key] = valueFor(f, { caseIdx: i, acoIdx, personIdx, titleIdx });
      if (f.generator === 'person') personIdx++;
      if (f.generator === 'title') titleIdx++;
    }
    cases.push({ id: uid('tc'), label: `TC${i + 1}`, variant, values, notes: '' });
  }
  return cases;
}

// Warnings that make a test set weak or would let a mix-up go undetected.
export function validateTestCases(workflow, cases) {
  const warn = [];
  const r = workflow.rules || {};
  if (r.minTestCases && cases.length < r.minTestCases) warn.push(`Only ${cases.length} test case(s); this workflow requires at least ${r.minTestCases}.`);
  const acoField = workflow.fields.find(f => f.generator === 'aco');
  if (acoField) {
    const n = new Set(cases.map(c => c.values[acoField.key])).size;
    if (r.minAcos && n < r.minAcos) warn.push(`Only ${n} distinct ACO(s); this workflow requires at least ${r.minAcos}.`);
  }
  for (const v of workflow.variants || []) if (!cases.some(c => c.variant === v)) warn.push(`No test case covers the "${v}" variant.`);
  for (const c of cases) {
    const entries = workflow.fields.map(f => [f, (c.values[f.key] || '').trim()]).filter(([, v]) => v);
    for (const [f, v] of entries) for (const [g, w] of entries) {
      if (f === g) continue;
      if (v === w) { if (f.key < g.key) warn.push(`${c.label}: "${f.label}" and "${g.label}" have the same value. A swap between them could not be detected.`); }
      else if (v.length >= 4 && w.includes(v) && f.generator !== 'list' && f.generator !== 'year') warn.push(`${c.label}: "${f.label}" value is contained in "${g.label}". Use clearly different values.`);
    }
    for (const f of workflow.fields) if (f.mustAppear && !(c.values[f.key] || '').trim()) warn.push(`${c.label}: "${f.label}" is blank.`);
  }
  const names = workflow.fields.filter(f => f.generator === 'aco' || f.generator === 'party').map(f => f.key);
  const seen = new Map();
  for (const c of cases) for (const k of names) {
    const v = c.values[k]; if (!v) continue;
    const other = seen.get(v);
    if (other && other.k !== k) warn.push(`"${v}" is used as both an ACO and a Participant name across test cases.`);
    seen.set(v, { k });
  }
  return [...new Set(warn)];
}

export function testCasesToCsv(workflow, cases) {
  const cols = ['Test case', 'Variant', ...workflow.fields.map(f => `${f.label}${f.iaAttribute ? ` [${f.iaAttribute}]` : ''}`)];
  const q = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = cases.map(c => [c.label, c.variant, ...workflow.fields.map(f => c.values[f.key])]);
  return [cols, ...rows].map(r => r.map(q).join(',')).join('\r\n');
}
