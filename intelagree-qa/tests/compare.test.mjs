// Run: node tests/compare.test.mjs
import './node-setup.mjs';
import fs from 'fs';
import assert from 'assert';
import { compareProfile } from '../js/model.js';
import { extractDocx } from '../js/extract.js';
import { compareAgreement } from '../js/compare.js';

const tc1Values = JSON.parse(fs.readFileSync('samples/demo-test-values.json', 'utf8'));
const tc2Values = { ...tc1Values, '$party name': 'Rosemere Test Family Practice, PLLC', '$TIN': '00-4101731', '$Notice Address': '111 Lantern Test Road, Suite 2A, Nashville, TN 37203', '$ACO Signer': 'Casey Thornbury', '$ACO Signer Title': 'Managing Partner', '$Party Signer': 'Devon Ellsworth', '$Party Signer Title': 'Chief Operating Officer' };
const profile = compareProfile(Object.keys(tc1Values), 'LEAD Fee Reduction Agreement');
const TC1 = { id: 'tc1', label: 'test values', variant: 'Standard', values: tc1Values };
const TC2 = { id: 'tc2', label: 'test values', variant: 'Non-standard', values: tc2Values };
const load = async f => extractDocx(fs.readFileSync(`samples/${f}`));
const template = await load('business-template-LEAD-Fee-Reduction.docx');
const run = async (file, tc, opts = {}) => compareAgreement({ generated: await load(file), template, workflow: profile, testCase: tc, allTestCases: [], fileName: file, ...opts });
const cats = r => r.findings.filter(f => f.severity !== 'info').map(f => `${f.severity}: ${f.category}: ${f.message}`);

let r = await run('generated-TC1-correct.docx', TC1);
console.log('\nCORRECT:', r.status, cats(r));
assert.equal(r.status, 'pass');

r = await run('generated-TC1-wrong-attribute.docx', TC1);
console.log('\nWRONG ATTRIBUTE:', r.status, cats(r));
assert.ok(r.findings.some(f => f.category === 'Wrong attribute' && /\$party name/.test(f.message)));

r = await run('generated-TC1-wrong-attribute.docx', TC1, { template: null });
const party = r.occurrences.find(o => o.key === '$party name');
assert.equal(party.count, 3, 'without a template the party name still shows up one extra time for reviewers to read');

r = await run('generated-TC2-multiple-errors.docx', TC2);
console.log('\nMULTIPLE:', r.status); cats(r).forEach(c => console.log('  ', c));
for (const c of ['Unfilled attribute or broken field', 'Incorrect value', 'Footer', 'Agreement name', 'Possible blank page', 'Differs from validated template']) assert.ok(r.findings.some(f => f.category === c), 'missing ' + c);
console.log('\nALL COMPARE TESTS PASSED');
