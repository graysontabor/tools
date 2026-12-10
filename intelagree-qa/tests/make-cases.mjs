import './node-setup.mjs';
import { seedWorkflow } from '../js/model.js';
import { generateTestCases, validateTestCases } from '../js/testcases.js';
import fs from 'fs';
const wf = seedWorkflow();
const cases = generateTestCases(wf, { count: 4, acos: 2 });
console.log(validateTestCases(wf, cases));
fs.writeFileSync('samples/demo-test-cases.json', JSON.stringify(cases, null, 2));
console.log(cases.map(c => c.label + ' ' + c.variant + ' ' + JSON.stringify(c.values)).join('\n'));
