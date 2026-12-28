import { randomUUID } from 'node:crypto';
import {
  lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  changeCoaching, checkUndo, coachingContext, coachingTools, emptyState, enforcePlan, followPhases, recordLimits, soreFrom, validState,
} from './lib/coaching.mjs';
import { getPhotos, photoTools, savePhoto, undonePhoto } from './lib/photos.mjs';
import { deleteEverything, renameExercise, tidyTools } from './lib/tidy-up.mjs';
import { backUp, backupStatus, backupTools, describeData, keepCurrent, openBackup, otherBackups, restored, setBackup } from './lib/backup.mjs';
import { breakTools, planBreak } from './lib/breaks.mjs';
import { getMealIdeas, mealIdeaTools } from './lib/meal-ideas.mjs';
import { getMealPlan, mealPlanTools, saveMealPlan, updateShopping } from './lib/meal-plan.mjs';
import { namesInEnglish } from './lib/names.mjs';
import { inMiles, milesToKm } from './lib/units.mjs';
import { coachNow, dayStartsAt } from './lib/clock.mjs';
import { noteTools, saveExerciseNote } from './lib/exercise-notes.mjs';
import { dayKey } from './lib/planner.js';
import { managePeople, peopleTools, personField, whoFor } from './lib/people.mjs';
import { checkReminder } from './lib/reminder-check.mjs';
import { reminderSummary, reminderTools, saveReminder } from './lib/reminders.mjs';
import { equipmentTools, saveEquipment } from './lib/equipment.mjs';
import { getForecast, goalsToClose } from './lib/forecast.mjs';
import { readUserPath } from './lib/files.mjs';
import { importTools, importWorkouts } from './lib/import-workouts.mjs';
import { changeLog, emptyLog, logContext, loggingTools, readLog, recordPain, recordWeight, validLog } from './lib/logging.mjs';
import { bodyAreas, isRecord } from './lib/schema.mjs';
import { productTools, searchProduct } from './lib/products.mjs';
import { programTools, saveProgram } from './lib/program.mjs';
import { getProgress, progressTools } from './lib/progress-report.mjs';
import { getToday, getWeek, getWeight, trainingTools } from './lib/training.mjs';
import { checkInStatus, getReview, saveCheckIn, weeklyTools } from './lib/weekly.mjs';

const dataVersion = 19;
const pluginVersion = '0.19.0';
const lockWaitMs = 2000;
const lockOwnerPattern = /^([1-9]\d{0,8})-[0-9a-f-]{36}$/;
const protocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const factInput = {
  type: 'object',
  properties: { fact: { type: 'string', minLength: 1 } },
  required: ['fact'],
  additionalProperties: false,
};
const tools = [
  {
    name: 'get_coach_context',
    description: 'Read saved facts, details, goals, the plan, safety limits, targets, today’s date, and recent training, food, body weight, habits, and pain.',
    inputSchema: { type: 'object', additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'remember_fact',
    description: 'Save a short, lasting fact about the user, such as equipment, schedule, or likes and dislikes.',
    inputSchema: factInput,
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'forget_fact',
    description: 'Remove one fact by its exact saved text at the user’s request.',
    inputSchema: factInput,
    annotations: { destructiveHint: true, openWorldHint: false },
  },
  ...coachingTools,
  ...loggingTools,
  ...trainingTools,
  ...weeklyTools,
  ...progressTools,
  ...equipmentTools,
  ...programTools,
  ...importTools,
  ...breakTools,
  ...noteTools,
  ...mealIdeaTools,
  ...mealPlanTools,
  ...reminderTools,
  ...backupTools,
  ...photoTools,
  ...tidyTools,
  productTools.find(tool => tool.name === 'find_product'),
];
const listedTools = [...tools.map(tool => ({ ...tool, inputSchema: { ...tool.inputSchema, properties: { ...tool.inputSchema.properties, person: personField } } })), ...peopleTools];
const readers = { get_log: readLog, get_today: getToday, get_weight: getWeight, get_week: getWeek, review_week: getReview, get_progress: getProgress, find_product: searchProduct, get_meal_ideas: getMealIdeas, get_meal_plan: getMealPlan, check_reminder: checkReminder };
const savers = { save_photo: savePhoto, rename_exercise: renameExercise, finish_check_in: saveCheckIn, save_equipment: saveEquipment, save_program: saveProgram, plan_break: planBreak, save_exercise_note: (state, args, now) => saveExerciseNote(state, args, dayKey(now)), import_workouts: importWorkouts, save_meal_plan: saveMealPlan, update_shopping: updateShopping, save_reminder: saveReminder };
// Whether the person being helped thinks in miles. Requests are handled one at a time.
let miles = false;
const newState = facts => ({ ...emptyState(facts), log: emptyLog() });

function validData({ log, ...coaching } = {}) {
  return validState(coaching) && validLog(log);
}

function readData(dataDir) {
  const found = readFile(dataDir);
  const { dayStartsAt: hour, distanceUnit } = found.state.details ?? {};
  dayStartsAt(hour);
  miles = distanceUnit === 'miles';
  return found;
}

function readFile(dataDir) {
  const dataPath = join(dataDir, 'data.json');
  let entry;
  try {
    entry = lstatSync(dataPath);
  } catch (error) {
    if (error.code === 'ENOENT') return { state: newState(), undo: null, undoOf: null };
    throw error;
  }
  if (!entry.isFile()) throw new Error('~/.gym-coach/data.json must be a regular file.');

  return parseData(readFileSync(dataPath), '~/.gym-coach/data.json');
}

function parseData(bytes, what) {
  const invalidData = 'Cannot read ' + what + ' because it is damaged or has an unsupported format.';
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw Object.assign(new Error(invalidData), { damaged: true });
  }
  if (Number.isInteger(data?.version) && data.version > dataVersion) {
    throw new Error((what === 'this backup' ? 'This backup' : 'Coaching memory') + ' uses a newer data format. Update the Gym Coach plugin to read or change it.');
  }
  if (data?.version >= 3 && data.version <= dataVersion) {
    const { version, undo, undoOf, ...state } = data;
    // Version 3 had no check-ins, version 4 no products, version 5 no equipment or program, version 6 only one live goal, version 7 no goal results, version 8 no daily numbers, meal plan, or reminders, version 9 no conditions or places by weekday, and version 10 no diets, disabilities, listed weights, or settings, version 12 no photos or places, version 13 no sleds, sandbags, or suspension trainers, and version 14 no healed injuries, periods, or real calorie needs.
    if (version < dataVersion) for (const entry of [state, undo]) if (isRecord(entry?.log)) Object.assign(entry, { alsoActive: entry.alsoActive ?? [], log: { ...emptyLog(), ...entry.log } });
    if (validData(state) && (undo === null || (validData(undo) && typeof undoOf === 'string'))) { followPhases(state); return { state, undo, undoOf }; }
  } else if (data?.version === 2) {
    // Version 2 had goals and limits, but no log yet.
    const { version, undo, ...coaching } = data;
    for (const entry of [coaching, undo]) if (isRecord(entry)) entry.alsoActive = [];
    if (validState(coaching) && (undo === null || validState(undo))) {
      return { state: { ...coaching, log: emptyLog() }, undo: undo && { ...undo, log: emptyLog() }, undoOf: undo && 'an earlier change' };
    }
  } else if (Array.isArray(data?.facts) && data.facts.every(fact => typeof fact === 'string')) {
    const versioned = Object.hasOwn(data, 'version');
    if (Object.keys(data).length === (versioned ? 2 : 1) && (!versioned || data.version === 1)) {
      return { state: newState(data.facts), undo: null, undoOf: null };
    }
  }
  throw Object.assign(new Error(invalidData), { damaged: true });
}

function lockTicket(path) {
  try {
    const ticket = readdirSync(path).find(name => /^[1-9]\d*$/.test(name));
    return ticket ? BigInt(ticket) : 0n;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function ownerExited(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (error.code === 'ESRCH') return true;
    if (error.code === 'EPERM') return false;
    throw error;
  }
}

async function withDataLock(dataDir, update) {
  const lockDir = join(dataDir, 'data.lock');
  mkdirSync(lockDir, { mode: 0o700, recursive: true });
  const owner = `${process.pid}-${randomUUID()}`;
  const ownerPath = join(lockDir, owner);
  mkdirSync(ownerPath, { mode: 0o700 });

  try {
    const deadline = performance.now() + lockWaitMs;
    const contenders = () => readdirSync(lockDir).filter(name => name !== owner && lockOwnerPattern.test(name));

    // Publish a choosing entry first, then take a ticket greater than the tickets already published.
    let ticket = 1n;
    for (const other of contenders()) {
      const otherTicket = lockTicket(join(lockDir, other));
      if (otherTicket !== null && otherTicket >= ticket) ticket = otherTicket + 1n;
    }
    mkdirSync(join(ownerPath, String(ticket)));

    // Later arrivals see our ticket. Wait for current contenders to choose and for earlier tickets to leave.
    for (const other of contenders()) {
      const otherPath = join(lockDir, other);
      const pid = Number(other.match(lockOwnerPattern)[1]);
      while (true) {
        const otherTicket = lockTicket(otherPath);
        if (otherTicket === null) break;
        if (ownerExited(pid)) {
          // Each attempt has a unique path, so concurrent recovery cannot remove a replacement lock.
          rmSync(otherPath, { recursive: true, force: true });
          break;
        }
        if (otherTicket > ticket || (otherTicket === ticket && other > owner)) break;
        const remaining = deadline - performance.now();
        if (remaining <= 0) throw new Error('Coaching memory is locked. Try again shortly.');
        await delay(Math.min(25, remaining));
      }
    }
    return update(ownerPath);
  } finally {
    rmSync(ownerPath, { recursive: true, force: true });
  }
}

function changeFact(state, name, fact) {
  const { facts } = state;
  const index = facts.indexOf(fact);
  if (name === 'remember_fact') {
    if (index === -1) facts.push(fact);
    // A condition or injury counts even when it arrives as an ordinary fact.
    const limitIds = recordLimits(state, fact);
    return { fact, added: index === -1, ...(limitIds.length ? { limitIds, notices: coachingContext(state).notices } : {}) };
  }
  if (index !== -1) facts.splice(index, 1);
  return { fact, removed: index !== -1 };
}

const isLogging = name => loggingTools.some(tool => tool.name === name);
const isFact = name => name === 'remember_fact' || name === 'forget_fact';

// Keep the pain history and weigh-ins in step when they arrive through another tool.
function followUp(state, before, name, args) {
  if (name === 'save_details' && args.weight >= 20 && args.weight <= 400) recordWeight(state, args.weight, undefined, undefined, true);
  const known = new Set(before.limits.map(({ id }) => id));
  const reported = name === 'report_limit' && args.kind === 'injury' && soreFrom(state, args.text, 'injury', args.area) ? [] : name === 'report_limit' && args.kind === 'injury'
    ? [{ text: args.text, exercise: args.exercise, area: bodyAreas.includes(args.area) ? args.area : args.area && 'other' }]
    : name === 'clear_limit' ? [] : state.limits.filter(({ id, kind }) => kind === 'injury' && !known.has(id));
  for (const { text, area, exercise } of reported) recordPain(state, { text, area, exercise: exercise?.slice(0, 80) });
}

// A damaged file is the moment a backup matters most, so it can't block the restore.
function readOrStartOver(dataDir) {
  try {
    return readData(dataDir);
  } catch (error) {
    if (!error.damaged) throw error;
    return { state: newState(), undo: null, undoOf: null, damaged: true };
  }
}

// Lets them pick the right backup when a folder holds more than one person's.
function olderOnes(from, file) {
  if (resolve(readUserPath(from)) === resolve(file)) return {};
  const others = otherBackups(readUserPath(from), file).flatMap(path => {
    try { return [{ file: path, ...describeData(parseData(readFileSync(path), 'this backup').state) }]; } catch { return []; }
  });
  return others.length ? { otherBackupsHere: others } : {};
}

async function changeData(dataDir, name, args, person = null) {
  return withDataLock(dataDir, ownerPath => {
    const { state, undo, undoOf, damaged } = name === 'restore_backup' ? readOrStartOver(dataDir) : readData(dataDir);
    let next = structuredClone(state);
    let previous = state;
    let result;
    if (name === 'undo_last_change') {
      checkUndo(state, undo, args);
      if (!undo) return { undone: false, ...coachingContext(state) };
      next = undo;
      previous = null;
      result = { undone: true, change: undoOf, ...(undoOf === 'save_photo' ? undonePhoto(state, next, dataDir) : {}) };
    } else if (isLogging(name)) {
      result = changeLog(next, name, args);
      if (['log_workout', 'log_weight', 'log_result'].includes(name)) {
        const before = new Set(goalsToClose(state).map(({ goalId, why }) => goalId + why));
        const reached = goalsToClose(next).filter(({ goalId, why }) => why === 'reached' && !before.has(goalId + why));
        if (reached.length) result.goalReached = reached;
      }
    } else if (Object.hasOwn(savers, name)) {
      result = savers[name](next, args, name === 'save_reminder' ? new Date() : coachNow(), { person, dataDir });
    } else if (name === 'restore_backup') {
      const { file, bytes } = openBackup(dataDir, state, args);
      const backup = parseData(bytes, 'this backup').state;
      if (!args.confirm) return { restored: false, file, backup: describeData(backup), ...olderOnes(args.from, file), savedNow: describeData(state), next: 'Nothing has changed yet. Say what would be replaced, and call again with confirm once they agree.' };
      const { next: merged, keptLimits } = restored(state, backup);
      next = merged;
      result = { restored: true, ...describeData(next), keptLimits, previousCopy: keepCurrent(dataDir, damaged ? null : { version: dataVersion, ...state }) };
    } else {
      result = isFact(name) ? changeFact(next, name, args.fact) : changeCoaching(next, name, args);
      followUp(next, state, name, args);
    }
    enforcePlan(next);
    if (name === 'undo_last_change' || !isDeepStrictEqual(next, state)) {
      writeData(dataDir, ownerPath, { version: dataVersion, ...next, undo: previous, undoOf: previous && name });
      backUp(dataDir, { version: dataVersion, ...next });
    }
    return isFact(name) || isLogging(name) || Object.hasOwn(savers, name) ? result : { ...result, ...(name === 'save_goal' ? { forecast: getForecast(next) } : {}), ...coachingContext(next) };
  });
}

function writeData(dataDir, ownerPath, data) {
  const tempPath = join(ownerPath, 'data.json');
  writeFileSync(tempPath, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flush: true });
  renameSync(tempPath, join(dataDir, 'data.json'));
}

const shown = value => (miles ? inMiles(value) : value);

function toolResult(value, isError = false) {
  return {
    content: [{ type: 'text', text: isError ? value : JSON.stringify(shown(value)) }],
    isError,
  };
}

async function callTool(home, { name, arguments: given = {} }) {
  miles = false;
  dayStartsAt();
  try {
    if (!given || typeof given !== 'object' || Array.isArray(given)) {
      throw new Error('Tool arguments must be an object.');
    }
    if (name === 'manage_people') return toolResult(await managePeople(home, given, withDataLock));
    const { person: wanted, ...said } = given;
    const args = milesToKm(namesInEnglish(said));
    const { dataDir, person, names } = whoFor(home, wanted);
    if (name === 'get_coach_context' && Object.keys(args).length === 0) {
      const { state } = readData(dataDir);
      const closing = goalsToClose(state);
      return toolResult({ ...(person ? { person, people: names } : {}), ...coachingContext(state), ...logContext(state), ...(closing.length ? { goalsToClose: closing } : {}), checkIn: checkInStatus(state), backup: backupStatus(dataDir), ...(state.log.reminders.length ? { reminders: reminderSummary(state) } : {}) });
    }
    if (name === 'set_backup') {
      return toolResult(await withDataLock(dataDir, () => setBackup(dataDir, readData(dataDir).state, args, dataVersion)));
    }
    if (name === 'get_photos') return toolResult(getPhotos(readData(dataDir).state, args, dataDir));
    // A damaged file can be deleted too.
    if (name === 'delete_everything') return toolResult(await withDataLock(dataDir, () => deleteEverything(dataDir, readOrStartOver(dataDir).state, args, person)));
    if (Object.hasOwn(readers, name)) return toolResult(await readers[name](readData(dataDir).state, args));
    if ((name === 'remember_fact' || name === 'forget_fact') && Object.keys(args).length === 1 &&
        typeof args.fact === 'string' && args.fact.trim()) {
      const fact = name === 'remember_fact' ? args.fact.trim() : args.fact;
      return toolResult(await changeData(dataDir, name, { fact }));
    }
    if (isLogging(name) || Object.hasOwn(savers, name) || name === 'restore_backup' || coachingTools.some(tool => tool.name === name)) {
      return toolResult(await changeData(dataDir, name, args, person));
    }
    throw new Error('Unknown tool or invalid tool arguments.');
  } catch (error) {
    return toolResult(error.message, true);
  }
}

async function handleRequest(dataDir, line) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return { id: null, error: { code: -32700, message: 'Parse error' } };
  }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return { id: request?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
  }
  const { id, method, params } = request;
  if (id === undefined) return;

  switch (method) {
    case 'initialize':
      return { id, result: {
        protocolVersion: protocolVersions.includes(params?.protocolVersion)
          ? params.protocolVersion : protocolVersions[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'gym-coach', version: pluginVersion },
      } };
    case 'ping':
      return { id, result: {} };
    case 'tools/list':
      return { id, result: { tools: listedTools } };
    case 'tools/call':
      return { id, result: await callTool(dataDir, params ?? {}) };
    default:
      return { id, error: { code: -32601, message: 'Method not found' } };
  }
}

export async function serve(dataDir, input = process.stdin, output = process.stdout) {
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    const response = await handleRequest(dataDir, line);
    if (response) output.write(JSON.stringify({ jsonrpc: '2.0', ...response }) + '\n');
  }
}

function isServerEntryPoint(path) {
  if (!path) return false;
  try {
    return pathToFileURL(realpathSync(path)).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isServerEntryPoint(process.argv[1])) {
  await serve(join(homedir(), '.gym-coach'));
}
