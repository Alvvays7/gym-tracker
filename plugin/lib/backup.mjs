import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileProblem, readUserPath, replaceFile } from './files.mjs';
import { dayKey } from './planner.js';
import { flag, isRecord, object, problem, text, tool } from './schema.mjs';

const keep = 30;
const pattern = /^gym-coach-backup-\d{4}-\d{2}-\d{2}-([0-9a-f]{8})\.json$/;

export const backupTools = [
  tool('set_backup', 'Keep a copy of everything in a folder the user chose, updated after every change. A folder that syncs, such as iCloud Drive or Dropbox, survives a lost computer. The copy includes health and food details, so say that first. Use stop to end it; existing copies stay.',
    object({ folder: text(1000), stop: flag })),
  tool('restore_backup', 'Bring everything back from a backup, for example on a new computer. Give the backup file, or the folder for the newest one. The first call only shows what’s in it. Call again with confirm: true after they agree, because it replaces what’s saved now.',
    object({ from: text(1000), confirm: flag }, ['from']), true),
];

const settingsPath = dataDir => join(dataDir, 'backup.json');

// Where the copies go belongs to this computer, so it isn't part of the data that moves.
function readSettings(dataDir) {
  try {
    const settings = JSON.parse(readFileSync(settingsPath(dataDir), 'utf8'));
    return isRecord(settings) && typeof settings.folder === 'string' && /^[0-9a-f]{8}$/.test(settings.id) ? settings : null;
  } catch {
    return null;
  }
}

const saveSettings = (dataDir, settings) => replaceFile(settingsPath(dataDir), JSON.stringify(settings, null, 2) + '\n');
const plainCopy = data => JSON.stringify({ ...data, undo: null, undoOf: null }, null, 2) + '\n';

function writeCopy({ folder, id }, data, now) {
  if (!statSync(folder).isDirectory()) throw new Error('That path isn’t a folder.');
  const name = 'gym-coach-backup-' + dayKey(now) + '-' + id + '.json';
  replaceFile(join(folder, name), plainCopy(data));
  // Only this computer's own oldest copies are cleared.
  const own = readdirSync(folder).filter(file => file.match(pattern)?.[1] === id).sort();
  for (const file of own.slice(0, -keep)) rmSync(join(folder, file), { force: true });
  return join(folder, name);
}

// A backup that can't be written must never stop the save itself.
export function backUp(dataDir, data, now = new Date()) {
  const settings = readSettings(dataDir);
  if (!settings) return;
  try {
    writeCopy(settings, data, now);
    if (settings.lastOn !== dayKey(now) || settings.problem) saveSettings(dataDir, { id: settings.id, folder: settings.folder, lastOn: dayKey(now) });
  } catch (error) {
    try { saveSettings(dataDir, { ...settings, problem: fileProblem(error, 'folder').message }); } catch { /* The save already worked. */ }
  }
}

// Only this computer's own copies, never anyone else's in a shared folder.
export function removeCopies(dataDir) {
  const settings = readSettings(dataDir);
  if (!settings) return 0;
  try {
    const own = readdirSync(settings.folder).filter(file => file.match(pattern)?.[1] === settings.id);
    for (const file of own) rmSync(join(settings.folder, file), { force: true });
    return own.length;
  } catch (error) {
    throw fileProblem(error, 'folder');
  }
}

export function backupStatus(dataDir) {
  const settings = readSettings(dataDir);
  return settings && { folder: settings.folder, lastOn: settings.lastOn ?? null, ...(settings.problem ? { problem: settings.problem } : {}) };
}

const copies = (folder, skip) => readdirSync(folder).filter(file => pattern.test(file) && file.match(pattern)[1] !== skip)
  .map(file => ({ path: join(folder, file), at: statSync(join(folder, file)).mtimeMs })).sort((first, second) => second.at - first.at);
const newest = (folder, skip) => copies(folder, skip)[0]?.path;
// A shared folder can hold several people's backups, so the newest one might be someone else's.
export function otherBackups(folder, chosen) {
  const id = basename(chosen).match(pattern)?.[1];
  const seen = new Set([id]);
  return id ? copies(folder).filter(({ path }) => { const [, other] = basename(path).match(pattern); return !seen.has(other) && seen.add(other); }).slice(0, 8).map(({ path }) => path) : [];
}

export const isEmpty = ({ facts, goals, details, limits, log }) => ![facts, goals, limits, Object.keys(details), ...Object.values(log)].some(entries => entries.length);

export function setBackup(dataDir, state, args, version, now = new Date()) {
  const found = problem(backupTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const before = readSettings(dataDir);
  if (args.stop) {
    if (args.folder) throw new Error('Use folder to start or stop to end, not both.');
    rmSync(settingsPath(dataDir), { force: true });
    return { stopped: Boolean(before), ...(before ? { copiesStayIn: before.folder } : {}) };
  }
  if (!args.folder) throw new Error('Ask which folder to use.');
  const folder = readUserPath(args.folder);
  // Someone added later has their folder inside the shared one.
  const inside = relative(basename(dirname(dataDir)) === 'people' ? dirname(dirname(dataDir)) : dataDir, folder);
  if (!inside || !(inside.startsWith('..') || /^(?:[a-z]:)?[\\/]/i.test(inside))) throw new Error('That’s where the coach already keeps its data. Choose a folder somewhere else.');
  try {
    if (!statSync(folder).isDirectory()) throw new Error('That path isn’t a folder.');
    const other = isEmpty(state) && newest(folder, before?.id);
    if (other) return { started: false, foundBackup: other, hint: 'Nothing is saved on this computer yet, and this folder already has a backup. Offer to restore it first.' };
    const settings = { id: before?.id ?? randomUUID().slice(0, 8), folder };
    const file = writeCopy(settings, { version, ...state }, now);
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    saveSettings(dataDir, { ...settings, lastOn: dayKey(now) });
    return { started: true, file, note: 'It updates after every change and keeps the last ' + keep + ' days it was used.' };
  } catch (error) {
    throw fileProblem(error, 'folder');
  }
}

export function openBackup(dataDir, state, args) {
  const found = problem(backupTools[1].inputSchema, args);
  if (found) throw new Error(found);
  const path = readUserPath(args.from);
  try {
    const file = statSync(path).isDirectory() ? newest(path, isEmpty(state) ? readSettings(dataDir)?.id : null) ?? newest(path) : path;
    if (!file) throw new Error('There’s no Gym Coach backup in that folder.');
    if (statSync(file).size > 200_000_000) throw new Error('That file is too big to be a backup.');
    return { file, bytes: readFileSync(file) };
  } catch (error) {
    throw fileProblem(error, 'backup');
  }
}

export function describeData({ facts, goals, activeGoalId, log }) {
  const days = [log.workouts, log.meals, log.weights].flatMap(entries => (entries.length ? [entries[0].day, entries.at(-1).day] : [])).sort();
  return {
    goal: goals.find(({ id }) => id === activeGoalId)?.text ?? null, facts: facts.length, workouts: log.workouts.length, meals: log.meals.length, weighIns: log.weights.length,
    ...(days.length ? { from: days[0], to: days.at(-1) } : {}),
  };
}

// Limits added since the backup stay. An old copy must not quietly switch off a safety limit.
export function restored(current, backup) {
  const next = structuredClone(backup);
  const missing = current.limits.filter(({ id }) => !next.limits.some(limit => limit.id === id));
  next.limits.push(...structuredClone(missing));
  const young = current.details.age < 18 && !(next.details.age < 18);
  if (young) { const { age, ageOn, birthday } = current.details; delete next.details.birthday; Object.assign(next.details, { age }, ageOn ? { ageOn } : {}, birthday ? { birthday } : {}); }
  return { next, keptLimits: missing.map(({ text: words }) => words) };
}

export function keepCurrent(dataDir, data, now = new Date()) {
  if (data && isEmpty(data)) return null;
  const path = join(dataDir, 'before-restore-' + dayKey(now) + '-' + now.getTime() + '.json');
  // Without readable data, keep the damaged file itself.
  if (data) replaceFile(path, plainCopy(data));
  else renameSync(join(dataDir, 'data.json'), path);
  return path;
}
