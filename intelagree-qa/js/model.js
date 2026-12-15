// Data model: validated templates (part 1), testing scripts and the tests people do of them (part 2).

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const nowIso = () => new Date().toISOString();

// Folders from the old version (config/workflows, runs, evidence, defects) are left untouched.
export const PATHS = {
  settings: 'config/settings.json',
  people: 'config/people.json',
  templatesDir: 'templates',
  scriptsDir: 'scripts',
  testsDir: 'tests',
  issuesDir: 'issues',
  files: (kind, id) => `files/${kind}/${id}`,
};

export const ROOT_CAUSES = ['Wrong IA attribute mapped', 'Business template issue', 'IA configuration / workflow', 'Request data entry', 'Formatting / layout', 'Review did not catch it', 'Test design gap', 'Other'];

// Words that usually mark a spot in a rough draft that should become an IntelAgree attribute.
export const DEFAULT_KEYWORDS = ['ACO Name', 'Participant Name', 'Legal Entity Name', 'Legal Business Name', 'Provider Name', 'TIN', 'Tax Identification Number', 'NPI', 'Effective Date', 'Performance Year', 'Notice Address', 'Signer', 'Signatory'];

export function newTemplate({ name, version, by }) {
  return { id: uid('tpl'), name, version, status: 'Draft', keywords: [...DEFAULT_KEYWORDS], draft: null, plan: [], attributed: null, check: null, validated: null, createdBy: by, createdAt: nowIso() };
}

// Every attribute the plan says the template should contain, in first-seen order.
export const planAttributes = tpl => [...new Set(tpl.plan.filter(c => c.decision === 'attr' && c.attribute).map(c => c.attribute.trim()))];

export const newCheck = (text = '', kind = 'action') => ({ id: uid('c'), text, kind });
export const newScriptStep = (title = '') => ({ id: uid('s'), title, instructions: '', who: '', checks: [newCheck()], askAgreement: false });

// The LEAD Fee Reduction CAP workflow from the earlier version, as a ready-made script.
export function starterScript(by = '') {
  const capItems = ['Correct ACO legal business name in every location', 'Correct Participant / Preferred Provider legal business name in every location', 'TIN address for notifications is correct', 'Correct TIN', 'Correct CMS model', 'Correct performance year', 'Every attribute pulls the right source field', 'Correct agreement effective date', 'Correct signature blocks and signing parties', 'Agreement matches the IntelAgree request and the contracting board', 'No extra blank pages, and no lines hanging from one page to the next', 'Correct footer', 'Agreement name includes "Non-standard" when non-standard terms are applied'];
  const step = (title, instructions, checks, extra = {}) => ({ ...newScriptStep(title), instructions, checks: checks.map(([t, k]) => newCheck(t, k)), ...extra });
  return {
    id: uid('scr'), name: 'LEAD Fee Reduction Agreement test', templateId: '',
    intro: 'Test the LEAD Fee Reduction Agreement template from request to approval, the way a real agreement is produced.',
    testValues: {},
    steps: [
      step('Check the template build', 'Open the template in IntelAgree and compare it with the validated template.', [['The IntelAgree template uses the validated template version', 'action'], ['Every attribute is mapped to the right IntelAgree field (ACO fields vs Participant fields checked one by one)', 'element']]),
      step('Submit a test request', 'Submit one IntelAgree request using exactly the test values shown on this page. Use the real request workflow, not a template preview.', [['Request submitted through the normal request workflow', 'action'], ['Request values match the test values', 'action'], ['Correct template selected on the request', 'action']]),
      step('Generate and review the agreement', 'Run the normal daily review and generate the agreement. Upload the generated Word file below, then read it and answer each item.', capItems.map(t => [t, 'element']), { askAgreement: true }),
      step('Final check and approval', 'Read the generated agreement once more on your own. Your sign-off confirms it is accurate and ready.', capItems.map(t => [t, 'element'])),
    ],
    createdBy: by, createdAt: nowIso(), updatedAt: nowIso(),
  };
}

export function newTest({ script, template, assignee, by }) {
  return {
    id: uid('tst'), scriptId: script.id,
    script: structuredClone(script), // frozen: later edits to the script never change this test
    template: template ? { id: template.id, name: template.name, version: template.version } : null,
    assignee: assignee || '', status: 'Not started', stepIdx: 0,
    answers: {}, notes: {}, files: {}, agreements: {}, stepsDone: {}, signoff: null,
    createdBy: by, createdAt: nowIso(),
  };
}

// Who the current step is waiting on ('' means anyone).
export function waitingOn(test) {
  if (test.signoff) return null;
  const step = test.script.steps[Math.min(test.stepIdx, test.script.steps.length - 1)];
  return step?.who || test.assignee || '';
}

export const stepAnswered = (test, step) => step.checks.every(c => test.answers[c.id]);

// Guess what kind of made-up value an attribute needs, from its name.
export function guessGenerator(attr) {
  const a = attr.toLowerCase();
  if (/title/.test(a)) return { generator: 'title' };
  if (/signer|signatory|\bby\b|contact|person/.test(a)) return { generator: 'person' };
  if (/party|participant|provider|practice/.test(a)) return { generator: 'party' };
  if (/aco|legal entity|entity name/.test(a)) return { generator: 'aco' };
  if (/\btin\b|tax/.test(a)) return { generator: 'tin' };
  if (/address/.test(a)) return { generator: 'address' };
  if (/year/.test(a)) return { generator: 'year', options: ['2027'] };
  if (/date/.test(a)) return { generator: 'date', options: ['January 1, 2027'] };
  if (/model/.test(a)) return { generator: 'list', options: ['LEAD'] };
  return { generator: 'text' };
}

// Builds the settings the auto-compare engine expects from a validated template's attributes.
export function compareProfile(attrs, templateName = '') {
  const fields = attrs.map(a => ({ key: a, label: a, iaAttribute: a, mustAppear: true, ...guessGenerator(a) }));
  return {
    fields,
    placeholders: attrs.map(a => ({ token: a, field: a })),
    expectedFooter: '', anchorRules: [], nonStandardKeyword: 'Non-standard',
    variant: /non[-\s]?standard/i.test(templateName) ? 'Non-standard' : 'Standard',
    leftoverPatterns: ['\\$[A-Za-z][A-Za-z_]{2,}', '\\{\\{[^}]*\\}\\}', '\\[\\[[^\\]]*\\]\\]', '«[^»]*»', 'Error! Reference source not found', 'Error! Bookmark not defined'],
  };
}
