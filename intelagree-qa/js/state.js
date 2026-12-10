// Shared app state and persistence helpers.
import { PATHS, seedWorkflow, defaultPeople, nowIso } from './model.js';
import { ls } from './ui.js';

export const S = {
  store: null,
  people: defaultPeople(),
  workflows: [],
  me: ls.get('iaqa.me') || '',
};

export function setMe(name) { S.me = name; ls.set('iaqa.me', name); }

export async function initData() {
  const st = S.store;
  let settings = await st.readJSON(PATHS.settings);
  if (!settings) { settings = { app: 'IntelAgree Template QA', createdAt: nowIso(), dataVersion: 1 }; await st.writeJSON(PATHS.settings, settings); }
  let people = await st.readJSON(PATHS.people);
  if (!people) { people = defaultPeople(); await st.writeJSON(PATHS.people, people); }
  S.people = people;
  S.workflows = await st.listJSON(PATHS.workflowsDir);
  if (!S.workflows.length) {
    const wf = seedWorkflow();
    await saveWorkflow(wf);
  }
  S.workflows.sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveWorkflow(wf) {
  wf.updatedAt = nowIso();
  wf._savedBy = S.me;
  await S.store.saveRecord(`${PATHS.workflowsDir}/${wf.id}.json`, wf);
  const i = S.workflows.findIndex(w => w.id === wf.id);
  if (i >= 0) S.workflows[i] = wf; else S.workflows.push(wf);
  return wf;
}
export async function reloadWorkflows() { S.workflows = (await S.store.listJSON(PATHS.workflowsDir)).sort((a, b) => a.name.localeCompare(b.name)); }

export async function savePeople() {
  S.people._savedBy = S.me;
  await S.store.saveRecord(PATHS.people, S.people);
}
export async function reloadPeople() { S.people = (await S.store.readJSON(PATHS.people)) || defaultPeople(); }

export async function listRuns() {
  const runs = await S.store.listJSON(PATHS.runsDir);
  return runs.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
export const loadRun = id => S.store.readJSON(`${PATHS.runsDir}/${id}.json`);
export async function saveRun(run) {
  run._savedBy = S.me;
  return S.store.saveRecord(`${PATHS.runsDir}/${run.id}.json`, run);
}
export function log(run, action) { run.log.push({ at: nowIso(), by: S.me, action }); }

export const listDefects = () => S.store.listJSON(PATHS.defectsDir);
export const saveDefect = d => S.store.writeJSON(`${PATHS.defectsDir}/${d.id}.json`, d);

export async function saveEvidence(runId, name, blob) {
  const path = `${PATHS.evidenceDir(runId)}/${name}`;
  await S.store.writeFile(path, blob);
  return path;
}

export function personRoles(name) { return S.people.people.find(p => p.name === name)?.roles || []; }
