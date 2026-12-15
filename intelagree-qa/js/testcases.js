// Test-case generator. Every value is fictional and deliberately distinct, so a value that lands
// in the wrong place (e.g. the party name where the ACO name belongs) can be detected automatically.
import { guessGenerator } from './model.js';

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

// One set of made-up values for a script, keyed by attribute name. Each value is distinct,
// so a value that prints in the wrong place can be spotted.
export function makeTestValues(attrs, seed = 0) {
  const ctx = { caseIdx: seed, acoIdx: seed, personIdx: seed * 3, titleIdx: seed * 3 };
  const out = {};
  for (const a of attrs) {
    const f = { label: a, ...guessGenerator(a) };
    out[a] = valueFor(f, ctx);
    if (f.generator === 'person') ctx.personIdx++;
    if (f.generator === 'title') ctx.titleIdx++;
  }
  return out;
}
