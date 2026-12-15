// Run: node tests/prep.test.mjs
import './node-setup.mjs';
import fs from 'fs';
import assert from 'assert';
import { extractDocx } from '../js/extract.js';
import { findSpots, highlightedText, checkAttributed, manualSpot } from '../js/prep.js';
import { DEFAULT_KEYWORDS } from '../js/model.js';

const read = f => fs.readFileSync(`samples/${f}`);
const draftBuf = read('draft-LEAD-Fee-Reduction.docx');
const draft = (await extractDocx(draftBuf)).body;
const spots = findSpots(draft, { keywords: DEFAULT_KEYWORDS, highlights: await highlightedText(draftBuf) });
const kinds = new Set(spots.map(s => s.kind));
for (const k of ['Bracketed text', 'Blank', 'Date', 'Year', 'Highlighted', 'Key word']) assert.ok(kinds.has(k), `no ${k} spot found`);

// Decide every spot the way the template builder would.
const byText = { '[ACO NAME]': '$Legal Entity Name', '[PARTICIPANT NAME]': '$party name', '[MODEL]': '$CMS Model', '2027': '$Performance Year', 'January 1, 2027': '$Effective Date', 'Participant notice address': '$Notice Address' };
const blanks = ['$TIN', '$ACO Signer', '$ACO Signer Title', '$Party Signer', '$Party Signer Title'];
for (const s of spots) {
  if (byText[s.text]) { s.decision = 'attr'; s.attribute = byText[s.text]; }
  else if (s.kind === 'Blank') { s.decision = 'attr'; s.attribute = blanks.shift(); }
  else s.decision = 'text';
}
assert.equal(blanks.length, 0);

const good = checkAttributed(draft, (await extractDocx(read('business-template-LEAD-Fee-Reduction.docx'))).body, spots);
console.log('GOOD:', good.attributes.filter(a => a.found !== a.expected), good.leftovers, good.unplanned, good.changes);
assert.ok(good.ok, 'the correct attributed template should pass');

const bad = checkAttributed(draft, (await extractDocx(read('attributed-with-mistakes-LEAD-Fee-Reduction.docx'))).body, spots);
console.log('MISTAKES:', bad.attributes.filter(a => a.found !== a.expected), bad.changes);
assert.ok(!bad.ok);
assert.deepEqual(bad.attributes.find(a => a.attribute === '$Notice Address'), { attribute: '$Notice Address', expected: 1, found: 0 });
assert.ok(bad.changes.some(c => /thirty/.test(c.added) && /ninety/.test(c.removed)));

// A leftover blank and an attribute nobody planned are both reported.
const extra = checkAttributed(draft, (await extractDocx(read('business-template-LEAD-Fee-Reduction.docx'))).body.replace('$TIN', '$Tax ID ____'), spots);
assert.ok(extra.leftovers.length && extra.unplanned.includes('$Tax ID'));

const m = manualSpot(draft, 'exhibit a');
assert.equal(m.at.length, 1);
console.log('\nALL PREP TESTS PASSED');
