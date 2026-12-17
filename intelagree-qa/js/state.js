// Shared app state and persistence helpers.
import { PATHS, nowIso, starterScript } from './model.js';
import { ls, safeName } from './ui.js';

export const S = {
  store: null,
  people: { people: [] },
  me: ls.get('iaqa.me') || '',
};

export function setMe(name) { S.me = name; ls.set('iaqa.me', name); }

export async function initData() {
  const st = S.store;
  const settings = await st.readJSON(PATHS.settings);
  if (!settings) await st.writeJSON(PATHS.settings, { app: 'IntelAgree Template QA', createdAt: nowIso(), dataVersion: 2 });
  S.people = (await st.readJSON(PATHS.people)) || { people: [] };
  if (!settings || settings.dataVersion !== 2) {
    // First use of this version: add the LEAD starter script once.
    if (!(await st.listJSON(PATHS.scriptsDir)).length) await save('scripts', starterScript(S.me));
    if (settings) await st.writeJSON(PATHS.settings, { ...settings, dataVersion: 2 });
  }
}

const DIRS = { templates: PATHS.templatesDir, scripts: PATHS.scriptsDir, tests: PATHS.testsDir, issues: PATHS.issuesDir };
const newestFirst = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');

export const list = async kind => (await S.store.listJSON(DIRS[kind])).sort(newestFirst);
export const load = (kind, id) => S.store.readJSON(`${DIRS[kind]}/${id}.json`);
export function save(kind, rec) {
  rec._savedBy = S.me;
  return S.store.saveRecord(`${DIRS[kind]}/${rec.id}.json`, rec);
}

export const remove = (kind, id) => S.store.remove(`${DIRS[kind]}/${id}.json`);

export async function saveFile(kind, id, name, blob) {
  const path = `${PATHS.files(kind, id)}/${Date.now().toString(36)}-${safeName(name)}`;
  await S.store.writeFile(path, blob);
  return { name, path, by: S.me, at: nowIso() };
}

export async function addPerson(name) {
  S.people = (await S.store.readJSON(PATHS.people)) || { people: [] };
  if (!S.people.people.some(p => p.name === name)) S.people.people.push({ name, roles: [] });
  S.people._savedBy = S.me;
  await S.store.saveRecord(PATHS.people, S.people);
}
export const peopleNames = () => S.people.people.map(p => p.name).filter(Boolean).sort();
