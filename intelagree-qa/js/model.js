// Data model, defaults and the seed workflow built from the LEAD Fee Reduction CAP.

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const nowIso = () => new Date().toISOString();

export const PATHS = {
  settings: 'config/settings.json',
  people: 'config/people.json',
  workflowsDir: 'config/workflows',
  runsDir: 'runs',
  defectsDir: 'defects',
  evidenceDir: runId => `evidence/${runId}`,
};

export const DEFAULT_ROLES = [
  'Template builder (IA config)',
  'Requester (submits in IA)',
  'Daily reviewer / contract generation',
  'Final approver / leadership',
];

// Field generator kinds used by the test-case generator.
export const GENERATORS = ['aco', 'party', 'tin', 'address', 'person', 'title', 'list', 'date', 'year', 'text'];

export const DEFAULT_FIELDS = [
  { key: 'acoName', label: 'ACO legal business name', iaAttribute: '$Legal Entity Name', generator: 'aco', mustAppear: true },
  { key: 'partyName', label: 'Participant / Preferred Provider legal business name', iaAttribute: '$party name', generator: 'party', mustAppear: true },
  { key: 'tin', label: 'TIN', iaAttribute: '$TIN', generator: 'tin', mustAppear: true },
  { key: 'noticeAddress', label: 'TIN address for notifications', iaAttribute: '$Notice Address', generator: 'address', mustAppear: true },
  { key: 'cmsModel', label: 'CMS model', iaAttribute: '$CMS Model', generator: 'list', options: ['LEAD'], mustAppear: true },
  { key: 'perfYear', label: 'Performance year', iaAttribute: '$Performance Year', generator: 'year', options: ['2027'], mustAppear: true },
  { key: 'effectiveDate', label: 'Agreement effective date (as it should print)', iaAttribute: '$Effective Date', generator: 'date', options: ['January 1, 2027'], mustAppear: true },
  { key: 'acoSigner', label: 'ACO signer name', iaAttribute: '$ACO Signer', generator: 'person', mustAppear: true },
  { key: 'acoSignerTitle', label: 'ACO signer title', iaAttribute: '$ACO Signer Title', generator: 'title', mustAppear: false },
  { key: 'partySigner', label: 'Participant signer name', iaAttribute: '$Party Signer', generator: 'person', mustAppear: true },
  { key: 'partySignerTitle', label: 'Participant signer title', iaAttribute: '$Party Signer Title', generator: 'title', mustAppear: false },
];

// CAP section 1: Contract Template Validation Checklist.
export const CAP_CHECKLIST = [
  'Correct ACO legal business name ($Legal Entity Name) in every location',
  'Correct Participant/Preferred Provider legal business name ($party name) in every location',
  'TIN address for notifications is correct',
  'Correct TIN',
  'Correct CMS model',
  'Correct performance year',
  'Correct mapping of all population fields (every attribute pulls the right source field)',
  'Correct agreement effective date',
  'Correct signature blocks and signing parties',
  'Test-generated agreement compared against IntelAgree request and contracting board',
  'Correct template is being used',
  'No additional blank pages or widows/orphans (hanging lines from one page to another)',
  'Correct footer',
  'Agreement name includes "Non-standard" when non-standard terms are applied',
];

const item = (text, extra = {}) => ({ id: uid('i'), text, required: true, evidence: false, appliesTo: 'all', ...extra });

export function capItems() {
  return CAP_CHECKLIST.map(t => item(t, t.startsWith('Agreement name includes') ? { appliesTo: 'Non-standard' } : {}));
}

export function seedWorkflow() {
  return {
    id: uid('wf'),
    name: 'LEAD Fee Reduction Agreement',
    description: 'Standard and non-standard LEAD Fee Reduction Agreements generated in IntelAgree.',
    variants: ['Standard', 'Non-standard'],
    fields: structuredClone(DEFAULT_FIELDS),
    // Tokens as they appear in the BUSINESS template file (Word/PDF), mapped to a field.
    placeholders: DEFAULT_FIELDS.map(f => ({ token: f.iaAttribute, field: f.key })),
    expectedFooter: '',
    // Optional checks that work without a business template: label text that must be followed by a field.
    anchorRules: [],
    nonStandardKeyword: 'Non-standard',
    leftoverPatterns: ['\\$[A-Za-z][A-Za-z_]{2,}', '\\{\\{[^}]*\\}\\}', '\\[\\[[^\\]]*\\]\\]', '«[^»]*»', 'Error! Reference source not found', 'Error! Bookmark not defined'],
    rules: { minTestCases: 4, minAcos: 2, requireDistinctSigners: true, requireAutoCompare: true },
    steps: [
      {
        id: uid('s'), name: 'Template build & self-test', role: DEFAULT_ROLES[0], assignee: '',
        instructions: 'Build or revise the template in IntelAgree. Map every attribute against the business template. Record the template version below.',
        autoCompare: false,
        checklist: [
          item('Template built from the latest approved business template (version recorded)'),
          item('Every variable is mapped to the correct IntelAgree attribute (ACO attributes vs Party attributes checked one by one)'),
          item('Attribute mapping sheet saved to evidence', { evidence: true }),
          item('Standard and non-standard versions built where applicable'),
        ],
      },
      {
        id: uid('s'), name: 'Request in IntelAgree', role: DEFAULT_ROLES[1], assignee: '',
        instructions: 'Submit one IntelAgree request for EACH test case, using exactly the values from the Test cases tab. Use the real production request workflow, not a template preview.',
        autoCompare: false,
        checklist: [
          item('Request submitted through the production request workflow (not a preview)'),
          item('Request values match the test case and the contracting board entry'),
          item('Correct template / variant selected on the request'),
        ],
      },
      {
        id: uid('s'), name: 'Daily review & contract generation', role: DEFAULT_ROLES[2], assignee: '',
        instructions: 'Run the standard daily review and generate the agreement, as you would for a real one. Upload each generated .docx to the auto-compare, then read the agreement and confirm every item.',
        autoCompare: true,
        checklist: capItems(),
      },
      {
        id: uid('s'), name: 'Final validation & approval', role: DEFAULT_ROLES[3], assignee: '',
        instructions: 'Independently validate each generated agreement. Your approval confirms you completed the review and the document is accurate and ready.',
        autoCompare: true,
        checklist: capItems(),
      },
    ],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function blankWorkflow() {
  const wf = seedWorkflow();
  wf.id = uid('wf');
  wf.name = 'New workflow';
  wf.description = '';
  wf.steps = [{ id: uid('s'), name: 'Step 1', role: DEFAULT_ROLES[0], assignee: '', instructions: '', autoCompare: false, checklist: [] }];
  return wf;
}

export function newItem(text = '') { return item(text); }
export function newStep(n) { return { id: uid('s'), name: `Step ${n}`, role: DEFAULT_ROLES[0], assignee: '', instructions: '', autoCompare: false, checklist: [] }; }

export function defaultPeople() {
  return { roles: [...DEFAULT_ROLES], people: [] };
}

// A run freezes a copy of the workflow so later edits never rewrite history.
export function newRun({ workflow, templateName, templateVersion, by, testCases }) {
  return {
    id: uid('run'),
    workflowId: workflow.id,
    workflow: structuredClone(workflow),
    templateName, templateVersion,
    status: 'In progress',
    createdBy: by, createdAt: nowIso(),
    testCases,
    steps: workflow.steps.map(s => ({ stepId: s.id, results: {}, autoChecks: [], evidence: [], signoff: null, override: null })),
    issues: [],
    log: [{ at: nowIso(), by, action: `Run created for "${templateName}" (${templateVersion || 'no version'}) from workflow "${workflow.name}"` }],
  };
}

export function itemApplies(item, tc) { return !item.appliesTo || item.appliesTo === 'all' || item.appliesTo === tc.variant; }
