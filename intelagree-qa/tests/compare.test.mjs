// Run: node tests/compare.test.mjs
import './node-setup.mjs';
import fs from 'fs';
import assert from 'assert';
import { seedWorkflow } from '../js/model.js';
import { extractDocx } from '../js/extract.js';
import { compareAgreement } from '../js/compare.js';

const wf = seedWorkflow();
const cases = JSON.parse(fs.readFileSync('samples/demo-test-cases.json', 'utf8'));
const load = async f => extractDocx(fs.readFileSync(`samples/${f}`));
const template = await load('business-template-LEAD-Fee-Reduction.docx');

async function run(file, tcLabel, useTemplate = true) {
  const tc = cases.find(c => c.label === tcLabel);
  const generated = await load(file);
  return compareAgreement({ generated, template: useTemplate ? template : null, workflow: wf, testCase: tc, allTestCases: cases, fileName: file });
}
const cats = r => r.findings.filter(f => f.severity !== 'info').map(f => `${f.severity}: ${f.category}: ${f.message}`);

let r = await run('generated-TC1-correct.docx', 'TC1');
console.log('\nCORRECT:', r.status, cats(r));
assert.equal(r.status, 'pass');
assert.equal(r.summary.critical + r.summary.major, 0);

r = await run('generated-TC1-wrong-attribute.docx', 'TC1');
console.log('\nWRONG ATTRIBUTE:', r.status, cats(r));
assert.equal(r.status, 'fail');
assert.ok(r.findings.some(f => f.category === 'Wrong attribute' && /Participant/.test(f.message)));

r = await run('generated-TC1-wrong-attribute.docx', 'TC1', false);
console.log('\nWRONG ATTRIBUTE, NO TEMPLATE:', r.status, cats(r));
const party = r.occurrences.find(o => o.key === 'partyName');
console.log('party name occurrences:', party.count, party.contexts);
const wfA = structuredClone(wf); wfA.anchorRules = [{ anchor: 'ACO:', field: 'acoName' }, { anchor: 'PARTICIPANT:', field: 'partyName' }];
const tc1 = cases[0];
const rA = compareAgreement({ generated: await load('generated-TC1-wrong-attribute.docx'), template: null, workflow: wfA, testCase: tc1, allTestCases: cases, fileName: 'x.docx' });
console.log('ANCHOR RULES:', cats(rA));
assert.ok(rA.findings.some(f => f.category === 'Wrong attribute'));
const rOk = compareAgreement({ generated: await load('generated-TC1-correct.docx'), template: null, workflow: wfA, testCase: tc1, allTestCases: cases, fileName: 'x.docx' });
assert.equal(rOk.status, 'pass');

r = await run('generated-TC2-multiple-errors.docx', 'TC2');
console.log('\nMULTIPLE:', r.status);
cats(r).forEach(c => console.log('  ', c));
const has = c => r.findings.some(f => f.category === c);
for (const c of ['Unfilled attribute or broken field', 'Data from another test case', 'Footer', 'Agreement name', 'Possible blank page', 'Differs from business template']) assert.ok(has(c), 'missing ' + c);
console.log('\nALL TESTS PASSED');
