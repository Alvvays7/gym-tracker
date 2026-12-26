import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, isAbsolute } from 'node:path';
import { validDate } from './goal.js';
import { describeSet, loggedExercise, readExercises } from './logging.mjs';
import { dayKey, exerciseKey } from './planner.js';
import { choice, date, flag, list, object, problem, text, tool } from './schema.mjs';

const units = ['kg', 'lb'];
const mostBytes = 30_000_000;

export const importTools = [
  tool('import_workouts', 'Bring in training from another app or from notes. For an export, pass its path in file, or pasted CSV in csv. Hevy, Strong, and FitNotes are known, and similar files work too. For notes or photos, write out workouts yourself, only with what they say. '
    + 'The first call saves nothing and returns a summary with questions. Read it back, then call again with the answers and confirm: true.',
  object({
    file: text(1000), csv: text(400_000), workouts: list(object({ day: date, title: text(80), exercises: list(object(loggedExercise, ['name', 'sets']), 1) }, ['day', 'exercises']), 1, 100),
    unit: choice(units), distanceUnit: choice(['km', 'mi']), dateOrder: choice(['day first', 'month first']), dumbbells: choice(['one', 'both']), confirm: flag,
  })),
];

export function readUserPath(path) {
  const full = path.trim().replace(/^~(?=$|[\\/])/, () => homedir());
  if (!isAbsolute(full)) throw new Error('Give the full path, such as ~/Downloads/workouts.csv.');
  return full;
}

export function fileProblem(error, what) {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Error('There’s no ' + what + ' at that path.');
  if (error.code === 'EACCES' || error.code === 'EPERM') return new Error('This computer doesn’t let the coach open that ' + what + '. Try another folder, or allow access in the system’s privacy settings.');
  return error;
}

function readFile(path) {
  const full = readUserPath(path);
  if (!['.csv', '.tsv', '.txt'].includes(extname(full).toLowerCase())) throw new Error('Workouts can be read from a CSV file. If it’s a zip, unpack it first.');
  try {
    const info = statSync(full);
    if (!info.isFile()) throw new Error('That path isn’t a file.');
    if (info.size > mostBytes) throw new Error('That file is too big to be a workout export.');
    const bytes = readFileSync(full);
    return new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes);
  } catch (error) {
    throw fileProblem(error, 'file');
  }
}

function parseCsv(source) {
  const words = source.replace(/^\uFEFF/, '').replace(/^sep=.\r?\n/i, '');
  const header = words.slice(0, words.search(/[\r\n]|$/)).replace(/"[^"]*"/g, '');
  const separator = [',', ';', '\t'].map(mark => [mark, header.split(mark).length]).reduce((best, item) => (item[1] > best[1] ? item : best))[0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < words.length; index += 1) {
    const mark = words[index];
    if (quoted) {
      if (mark !== '"') cell += mark;
      else if (words[index + 1] === '"') { cell += '"'; index += 1; } else quoted = false;
    } else if (mark === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (mark === separator) { row.push(cell); cell = ''; } else if (mark === '\n' || mark === '\r') {
      if (mark === '\r' && words[index + 1] === '\n') index += 1;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += mark;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter(cells => cells.some(value => value.trim()));
}

// Header names with spaces, brackets, and underscores removed, so "Weight (kg)" and "weight_kg" are the same.
const columns = {
  date: /^(?:date|starttime|startdate|workoutdate|day|datetime)$/, exercise: /^(?:exercise|exercisename|exercisetitle|movement|lift)$/,
  title: /^(?:title|workoutname|workout|workouttitle|routine|routinename)$/, weight: /^weight(?:kgs?|lbs?)?$/, weightUnit: /^weightunit$/,
  reps: /^(?:reps|repetitions)$/, distance: /^distance(?:km|kms|kilometers|mi|miles|m|meters|metres)?$/, distanceUnit: /^distanceunit$/,
  seconds: /^(?:seconds|durationseconds|time)$/, order: /^setorder$/, type: /^settype$/, rpe: /^rpe$/, left: /^rir$/,
};

function readHeader(cells) {
  const names = cells.map(cell => cell.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const found = Object.fromEntries(Object.entries(columns).map(([key, pattern]) => [key, names.flatMap((name, index) => (pattern.test(name) ? [index] : []))]));
  if (!found.date.length || !found.exercise.length || !(found.reps.length || found.seconds.length || found.distance.length)) {
    throw new Error('This file doesn’t have the columns a workout export needs: a date, an exercise, and reps, time, or distance. Its columns are: ' + cells.slice(0, 15).map(cell => cell.trim().slice(0, 30)).join(', ') + '.');
  }
  const unitOf = index => (/kgs?$/.test(names[index]) ? 'kg' : /lbs?$/.test(names[index]) ? 'lb' : null);
  const lengthOf = index => names[index].match(/^distance(km|kms|kilometers|mi|miles|m|meters|metres)$/)?.[1] ?? null;
  return { found, unitOf, lengthOf };
}

const readNumber = cell => {
  const words = (cell ?? '').trim();
  if (!words) return null;
  const value = Number(/,\d{3}(?:\D|$)/.test(words) && words.includes('.') ? words.replace(/,/g, '') : words.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
};

function readSeconds(cell) {
  const parts = (cell ?? '').trim().split(':');
  if (parts.length === 1) return readNumber(cell);
  const values = parts.map(Number);
  return values.length <= 3 && values.every(value => value >= 0) ? values.reduce((all, value) => all * 60 + value, 0) : null;
}

const kmPer = { km: 1, kms: 1, kilometers: 1, mi: 1.609344, miles: 1.609344, mile: 1.609344, m: 0.001, meters: 0.001, metres: 0.001 };

// Apps write month names in the phone's language.
const plainMonth = name => name.toLowerCase().replace(/\.$/, '');
let months;
function monthNumber(name) {
  if (!months) {
    months = new Map();
    for (const language of ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'sv', 'pl', 'hi']) {
      for (const month of ['short', 'long']) {
        const format = new Intl.DateTimeFormat(language, { day: 'numeric', month, timeZone: 'UTC' });
        for (let index = 0; index < 12; index += 1) {
          months.set(plainMonth(format.formatToParts(new Date(Date.UTC(2024, index, 5))).find(({ type }) => type === 'month').value), index + 1);
        }
      }
    }
  }
  return months.get(plainMonth(name)) ?? 0;
}

const asDay = (year, month, day) => {
  const value = [String(year).padStart(4, '20'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  return validDate(value) ? value : null;
};

// Returns the day, or both possible readings of a date like 03/04/2026.
function readDay(cell) {
  const words = cell.trim();
  let match = words.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (match) return { day: asDay(match[1], match[2], match[3]) };
  match = words.match(/(?<!\d)(\d{1,2})\.?(?: de)? ([\p{L}\p{M}]{3,}\.?),?(?: de)? (\d{4})/u);
  if (match) return { day: asDay(match[3], monthNumber(match[2]), match[1]) };
  match = words.match(/([\p{L}\p{M}]{3,}\.?) (\d{1,2}),? (\d{4})/u);
  if (match) return { day: asDay(match[3], monthNumber(match[1]), match[2]) };
  match = words.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/);
  if (!match) return { day: null };
  // Dots are only used with the day first.
  return { dayFirst: asDay(match[4], match[3], match[1]), monthFirst: match[2] === '.' ? null : asDay(match[4], match[1], match[3]) };
}

const isDumbbell = name => /\b(?:dumbbells?|db)\b/i.test(name);

function readRows(source, args, today) {
  const [header, ...rows] = parseCsv(source);
  if (!header) throw new Error('That file is empty.');
  const { found, unitOf, lengthOf } = readHeader(header);
  const cell = (row, key) => found[key].map(index => (row[index] ?? '').trim()).find(Boolean) ?? '';
  const clockColumn = found.seconds.some(index => /^\s*time\s*$/i.test(header[index]));
  const skipped = { warmUps: 0, unreadable: 0 };
  const days = rows.map(row => readDay(cell(row, 'date')));
  // One date that only works one way settles the order for the whole file.
  const only = (key, other) => days.some(entry => entry[key] && !entry[other]);
  const [day, month] = [only('dayFirst', 'monthFirst'), only('monthFirst', 'dayFirst')];
  const order = args.dateOrder ?? (day && !month ? 'day first' : month && !day ? 'month first' : null);
  const needs = new Set();
  const workouts = new Map();

  rows.forEach((row, index) => {
    const { dayFirst, monthFirst } = days[index];
    if (dayFirst && monthFirst && dayFirst !== monthFirst && !order) needs.add('dateOrder');
    const on = days[index].day ?? (order === 'month first' ? monthFirst : dayFirst ?? monthFirst);
    const name = cell(row, 'exercise').slice(0, 80);
    const kind = cell(row, 'type').toLowerCase().replace(/[^a-z]/g, '');
    const place = cell(row, 'order').toLowerCase();
    // Strong writes rest timers and notes as rows of their own.
    if (place && !/^(?:\d+|[wdf])$/.test(place)) return;
    if (place === 'w' || kind === 'warmup') { skipped.warmUps += 1; return; }

    const weightAt = found.weight.find(at => (row[at] ?? '').trim());
    const weight = weightAt === undefined ? 0 : readNumber(row[weightAt]);
    const reps = Math.round(readNumber(cell(row, 'reps')) ?? 0);
    // With reps, a plain Time column is a clock time, not how long the set took.
    const seconds = reps && clockColumn ? 0 : Math.round(readSeconds(cell(row, 'seconds')) ?? 0);
    const distanceAt = found.distance.find(at => (row[at] ?? '').trim());
    const distance = distanceAt === undefined ? 0 : readNumber(row[distanceAt]) ?? 0;
    if (!on || on > today || !name || weight === null || weight < 0 || weight > 2000 || reps < 0 || reps > 999 || seconds > 86_400 || !(reps || seconds > 0 || distance > 0)) { skipped.unreadable += 1; return; }

    const unit = (cell(row, 'weightUnit').match(/^(kg|lb)/i)?.[1].toLowerCase() ?? (weightAt === undefined ? null : unitOf(weightAt))) ?? args.unit;
    if (!unit && weight) needs.add('unit');
    const measure = (cell(row, 'distanceUnit').toLowerCase() || (distanceAt === undefined ? null : lengthOf(distanceAt))) ?? args.distanceUnit;
    if (distance && !kmPer[measure]) needs.add('distanceUnit');
    const distanceKm = Math.round(distance * (kmPer[measure] ?? 1) * 100) / 100;
    const effort = readNumber(cell(row, 'rpe'));
    const left = readNumber(cell(row, 'left')) ?? (effort >= 5 && effort <= 10 ? Math.floor(10 - effort) : null);

    const title = cell(row, 'title').slice(0, 80);
    const id = cell(row, 'date') + '\n' + title;
    if (!workouts.has(id)) workouts.set(id, { day: on, ...(title ? { title } : {}), exercises: new Map() });
    const { exercises } = workouts.get(id);
    const key = exerciseKey(name) + '\n' + (unit ?? '');
    if (!exercises.has(key)) exercises.set(key, { name, unit: unit ?? 'kg', sets: [] });
    exercises.get(key).sets.push({
      weight, ...(reps ? { reps } : {}), ...(seconds > 0 ? { seconds } : {}), ...(distanceKm >= 0.01 && distanceKm <= 1000 ? { distanceKm } : {}),
      ...(left !== null && left >= 0 && left <= 20 ? { repsLeft: Math.floor(left) } : {}),
    });
  });
  return {
    skipped, needs,
    workouts: [...workouts.values()].map(({ exercises, ...workout }) => ({
      ...workout, exercises: [...exercises.values()].slice(0, 200).map(({ sets, ...rest }) => ({ ...rest, sets: sets.filter(set => set.reps || set.seconds || set.distanceKm).slice(0, 200) })).filter(({ sets }) => sets.length),
    })).filter(({ exercises }) => exercises.length),
  };
}

const questions = {
  unit: 'Are the weights in kg or lb? Pass unit.', distanceUnit: 'Are the distances in km or miles? Pass distanceUnit.',
  dateOrder: 'Dates like 03/04/2026 could be read two ways. Does the day or the month come first? Pass dateOrder.',
};

export function importWorkouts(state, args, now = new Date()) {
  const found = problem(importTools[0].inputSchema, args);
  if (found) throw new Error(found);
  if (['file', 'csv', 'workouts'].filter(key => args[key]).length !== 1) throw new Error('Give one of file, csv, or workouts.');
  const today = dayKey(now);
  const saved = state.log.workouts;
  const { workouts, skipped, needs } = args.workouts
    ? { workouts: args.workouts.map(({ exercises, ...workout }) => ({ ...workout, exercises: readExercises(args.unit ? exercises.map(entry => ({ unit: args.unit, ...entry })) : exercises, saved) })), skipped: { warmUps: 0, unreadable: 0 }, needs: new Set() }
    : readRows(args.csv ?? readFile(args.file), args, today);
  if (args.workouts?.some(({ day }) => day > today)) throw new Error('One of those days hasn’t happened yet. Today is ' + today + '.');

  // Bringing in a newer export of the same history only adds what isn't here yet.
  const known = new Map();
  for (const workout of saved) known.set(workout.day, [...(known.get(workout.day) ?? []), new Set(workout.exercises.map(({ name }) => exerciseKey(name)))]);
  const fresh = workouts.filter(({ day, exercises }) => {
    const keys = new Set(exercises.map(({ name }) => exerciseKey(name)));
    return !known.get(day)?.some(other => [...keys].filter(key => other.has(key)).length >= Math.min(keys.size, other.size) * 0.6);
  });
  if (args.dumbbells === 'both') {
    for (const { exercises } of fresh) for (const { name, sets } of exercises) if (isDumbbell(name)) for (const set of sets) if (set.weight) set.weight = Math.round(set.weight * 50) / 100;
  }
  fresh.sort((first, second) => first.day.localeCompare(second.day));

  const names = new Map(saved.flatMap(({ exercises }) => exercises.map(({ name }) => [exerciseKey(name), name])));
  const latest = new Map();
  for (const { day, exercises } of fresh) {
    for (const exercise of exercises) {
      const key = exerciseKey(exercise.name);
      if (!names.has(key)) names.set(key, exercise.name);
      exercise.name = names.get(key);
      const heaviest = exercise.sets.reduce((best, set) => ((set.weight ?? 0) > (best.weight ?? 0) ? set : best));
      latest.set(key, { name: exercise.name, times: (latest.get(key)?.times ?? 0) + 1, lastDay: day, lastTopSet: describeSet(heaviest, exercise.unit) });
    }
  }
  const summary = {
    workouts: fresh.length, ...(fresh.length ? { from: fresh[0].day, to: fresh.at(-1).day } : {}),
    sets: fresh.reduce((sum, { exercises }) => sum + exercises.reduce((all, { sets }) => all + sets.length, 0), 0),
    skipped: { ...skipped, alreadySaved: workouts.length - fresh.length },
    exercises: [...latest.values()].sort((first, second) => second.times - first.times).slice(0, 15), differentExercises: latest.size,
  };
  const ask = [...needs].map(key => questions[key]);
  if (!args.confirm) {
    const both = !args.dumbbells && [...latest.values()].some(({ name, lastTopSet }) => isDumbbell(name) && !lastTopSet.startsWith('bodyweight'));
    return {
      saved: false, ...summary, questions: [...ask, ...(both ? ['Are the dumbbell weights for one dumbbell or both together? Pass dumbbells. One is usual.'] : [])],
      next: fresh.length ? 'Nothing is saved yet. Read this back, ask the questions, and call again with confirm once they agree.' : 'There’s nothing new to bring in.',
    };
  }
  if (ask.length) throw new Error('Ask first: ' + ask.join(' '));
  if (!fresh.length) return { ...summary, saved: false, next: 'There’s nothing new to bring in.' };
  state.log.workouts = [...saved, ...fresh.map(workout => ({ id: randomUUID(), ...workout }))].sort((first, second) => first.day.localeCompare(second.day));
  return { saved: true, ...summary, next: 'undo_last_change takes the whole import back out.' };
}
