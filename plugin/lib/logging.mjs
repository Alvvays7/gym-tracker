import { coachNow, lateNote, onDay, stillYesterday } from './clock.mjs';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { allergensIn, mealNames } from './allergies.mjs';
import { breakOn, storedBreaks } from './breaks.mjs';
import { cardioImprovements, oddDistance, quickest } from './cardio.mjs';
import { coachingContext, coachProfile, painGroups, liveGoals, hiddenNumbers as hidden, hidesNumbers, recordLimits, soreFrom, storedInjuries } from './coaching.mjs';
import { painInNote, seriousInNote, signInNote } from './conditions.mjs';
import { saveSore, soreNote } from './soreness.mjs';
import { createFood, foodTotals, impossible, mealTotals, nutrients, plainFoods, scaleFoods } from './meal-foods.js';
import { allowedMoves, cardioKind, dayKey, exerciseKey, movementGroups, startOfWeek } from './planner.js';
import { believable, bodyShare, convert, dayFromNumber, dayNumber, estimatedMax, isAssisted, localDate, weightTrend } from './progress.js';
import { unlikely } from './first-weights.mjs';
import { overAllowed } from './weight-cap.mjs';
import { currentKit, storedEquipment } from './equipment.mjs';
import { finishedProgram, programSummary, storedProgram } from './program.mjs';
import { bodyAreas, choice, date, flag, integer, list, number, object, orNull, problem, string, text, tool } from './schema.mjs';
import { dailySummary, dailyTools, logDay, storedDays } from './daily.mjs';
import { planSummary, storedMealPlan, storedNames } from './meal-plan.mjs';
import { logMeasurement, measurementChanges, measurementTools, storedMeasurements } from './measurements.mjs';
import { storedPhotos } from './photos.mjs';
import { storedReminders } from './reminders.mjs';
import { keepNote, storedNotes } from './exercise-notes.mjs';
import { countsFood, foodGuide, portionsInput, portionsOn } from './food-guide.mjs';
import { canEat, fastingOn } from './fasting.mjs';
import { timedResult } from './timed.mjs';
import { painPatterns } from './pain.mjs';
import { storedPeriods } from './periods.mjs';
import { storedNeeds } from './real-needs.mjs';
import { productFood, productTools, saveProduct, storedProducts } from './products.mjs';
import { newRecords } from './records.mjs';
import { runKinds } from './run-week.mjs';
import { logResult, resultTools, storedResults } from './results.mjs';
import { bodyweightMoves, improvements, lastSets } from './workout-log.js';

const units = ['kg', 'lb'];

const setFields = {
  weight: number(0, 2000), setting: text(40), reps: { ...integer(0, 999), description: '0 for a try that failed.' }, seconds: number(1, 86_400), distanceKm: number(0.01, 1000), repsLeft: integer(0, 20),
  climbM: integer(1, 9000), side: choice(['left', 'right']),
};
// How the day went. Exact weights and bad-day sessions depend on these.
const workoutFields = {
  title: text(80), felt: choice(['easy', 'right', 'hard']), minutes: integer(1, 1440), shortened: flag,
  sleepHours: number(0, 24), energy: choice(['low', 'normal', 'high']), note: text(600),
  finishedIn: integer(1, 86_400), rounds: number(0.1, 500),
  sure: { ...flag, description: 'Only after a check, when they confirm that the numbers are right.' },
  place: { ...text(60), description: 'Which saved place it was at, only when it isn’t the usual one for that day. The same machine can feel different in another gym.' },
};
const nutrition = {
  calories: orNull(number(0, 10_000)), protein: orNull(number(0, 1500)), carbs: orNull(number(0, 1500)), fat: orNull(number(0, 1500)),
};
const itemFields = { name: text(120), amount: number(0.01, 100_000), unit: text(20), ...nutrition };
const mealFields = { label: text(120), ...nutrition, estimated: flag, assumption: text(400), portions: portionsInput };

export const loggedExercise = { name: text(80), unit: choice(units), sets: list(object(setFields), 1) };
const painInput = { text: text(600), area: choice(bodyAreas), exercise: text(80) };

export const loggingTools = [
  tool('log_workout', 'Save training the user did, after they confirm it. One entry per set. Leave weight out only if they didn’t say it; bodyweight is 0. For a band, or a machine that shows no kilos, put what it says in setting, such as “red band” or “pin 7”. For a run with walking breaks, each running part is its own set, and the walking isn’t logged. '
    + 'repsLeft is how many more reps they had in them. For one arm or leg at a time, set side when the two differ. For hikes, climbM is metres climbed and weight is the backpack. For more exercises in the same session use addTo. To correct a saved workout use workoutId; exercises then replaces the whole list.',
  object({
    exercises: list(object({ ...loggedExercise, sets: list(object({ ...setFields, distanceMiles: number(0.01, 600) }), 1), note: { ...text(200), description: 'Something to remember for this exercise from now on, such as seat 4.' }, run: { ...choice(runKinds), description: 'What kind of run it was, as get_today called it.' } }, ['name', 'sets']), 1), ...workoutFields,
    finishedIn: { ...workoutFields.finishedIn, description: 'Seconds the whole workout took, for one done for time, such as Fran. Give it the same title every time.' },
    rounds: { ...workoutFields.rounds, description: 'Rounds done, for “as many rounds as possible”.' }, day: date,
    pain: object(painInput, ['text']), addTo: string, workoutId: string, again: flag,
  })),
  tool('log_meal', 'Save food the user had, after they confirm it. Prefer items with amounts; the totals are added up here. For packaged food, set product to its barcode or productId and give only amount and unit. Use null for numbers nobody knows. '
    + 'Set estimated for guesses and say what you assumed. copyOf repeats an earlier meal, scaled by portion. For a planned meal give its plannedId as planned; that brings the food too, unless you give what they really had. To correct a saved meal use mealId; items then replaces the whole list.',
  object({ ...mealFields, items: list(object({ ...itemFields, product: text(60) }), 1), day: date, copyOf: string, planned: string, portion: number(0.1, 10), mealId: string, again: flag })),
  tool('log_weight', 'Save a body weight the user told you. One per day; a new one replaces that day’s.',
    object({ weight: number(1, 1000), unit: choice(units), day: date, sure: { ...flag, description: 'Only after a check, when they confirm that the number is right.' } }, ['weight', 'unit'])),
  tool('check_off', 'Mark habits or milestones from the current goal as done, using their saved wording. Use done: false to untick.',
    object({ habits: list(string, 1, 3), milestones: list(string, 1, 3), day: date, done: flag })),
  tool('get_log', 'Look up saved entries, newest first, when the recent ones in the coaching context aren’t enough.',
    object({ kind: choice(['workouts', 'meals', 'weights', 'pain', 'habits', 'checkIns', 'measurements', 'results', 'days']), from: date, to: date, exercise: text(80), limit: integer(1, 100) }, ['kind'])),
  tool('delete_entry', 'Delete one logged workout, meal, body weight, measurement, result, day’s numbers, pain report, or saved product by ID when the user asks.', object({ id: string }, ['id']), true),
];
loggingTools.find(({ name }) => name === 'get_log').annotations.readOnlyHint = true;
loggingTools.push(productTools.find(({ name }) => name === 'save_product'), ...measurementTools, ...resultTools, ...dailyTools);

const storedSet = object({
  weight: orNull(setFields.weight), setting: setFields.setting, reps: setFields.reps, seconds: setFields.seconds, distanceKm: setFields.distanceKm, repsLeft: setFields.repsLeft, climbM: setFields.climbM, side: setFields.side,
}, ['weight']);
const stored = {
  workouts: object({
    id: string, day: date, ...workoutFields, exercises: list(object({ ...loggedExercise, run: choice(runKinds), sets: list(storedSet, 1, 200) }, ['name', 'unit', 'sets']), 1, 200),
  }, ['id', 'day', 'exercises']),
  meals: object({ id: string, day: date, ...mealFields, planned: string, partial: flag, items: list(object(itemFields, ['name', 'amount', 'unit']), 1) }, ['id', 'day', 'label', ...nutrients]),
  weights: object({ id: string, day: date, kg: number(20, 400), unit: choice(units), sure: flag }, ['id', 'day', 'kg', 'unit']),
  pain: object({ id: string, day: date, ...painInput, workoutId: string }, ['id', 'day', 'text']),
  ticks: object({ goalId: string, kind: choice(['habit', 'milestone']), label: string, day: date }, ['goalId', 'kind', 'label', 'day']),
  checkIns: object({ day: date, feeling: string, note: text(600), keys: list(string), labels: list(string) }, ['day', 'feeling', 'keys', 'labels']),
};

export const emptyLog = () => ({ workouts: [], meals: [], weights: [], pain: [], ticks: [], checkIns: [], products: [], equipment: [], program: [], breaks: [], measurements: [], results: [], days: [], mealPlan: [], notes: [], staples: [], extras: [], reminders: [], photos: [], healed: [], periods: [], needs: [] });
const storedLog = object({ ...Object.fromEntries(Object.entries(stored).map(([key, entry]) => [key, list(entry, 0, Infinity)])), products: storedProducts, equipment: storedEquipment, program: storedProgram, breaks: storedBreaks, measurements: storedMeasurements, results: storedResults, days: storedDays, notes: storedNotes, mealPlan: storedMealPlan, staples: storedNames, extras: storedNames, photos: storedPhotos, reminders: storedReminders, healed: storedInjuries, periods: storedPeriods, needs: storedNeeds }, Object.keys(emptyLog()));
export const validLog = log => !problem(storedLog, log, 'log');

const byDay = (first, second) => first.day.localeCompare(second.day);
const find = (entries, id, what) => {
  const entry = entries.find(item => item.id === id);
  if (!entry) throw new Error('No saved ' + what + ' has that ID. Use get_log to find it.');
  return entry;
};
const given = fields => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
const pick = (fields, keys) => given(Object.fromEntries(Object.keys(keys).map(key => [key, fields[key]])));

function entryDay(day, now) {
  return onDay(day, dayKey(now));
}

// The shared progress code works on single sets with a time, and only on sets with reps and a known weight.
export function repSets(workouts, bodyKg) {
  return [...workouts].sort(byDay).flatMap(({ day, exercises }) => {
    const noon = localDate(day).getTime() + 43_200_000;
    return exercises.flatMap(({ name, unit, sets }) => sets.filter(set => set.reps && set.weight !== null)
      .map((set, index) => ({ exercise: name, weight: set.weight, unit, reps: set.reps, ...(bodyKg && bodyShare(name) ? { carried: convert(bodyKg * bodyShare(name), 'kg', unit) } : {}), loggedAt: noon + index })));
  });
}

export function describeSet(set, unit) {
  const load = set.weight === null ? set.setting ?? 'weight unknown' : set.weight ? set.weight + ' ' + unit : '';
  if (set.reps === 0 && !set.seconds && !set.distanceKm) return (load || 'bodyweight') + ', failed';
  const work = [set.reps && (load || 'bodyweight') + ' x ' + set.reps, set.seconds && (set.seconds % 60 ? set.seconds + ' s' : set.seconds / 60 + ' min'),
    set.distanceKm && set.distanceKm + ' km', set.climbM && set.climbM + ' m up', set.side].filter(Boolean).join(', ');
  return work + (!set.reps && load ? ' with ' + load : '') + (set.repsLeft === undefined ? '' : ' (' + set.repsLeft + ' left)');
}

const describeWorkout = ({ exercises, ...workout }) => ({
  ...workout, exercises: Object.fromEntries(exercises.map(({ name, unit, sets }) => [name, sets.map(set => describeSet(set, unit))])),
});

export function readExercises(exercises, workouts) {
  const newest = [...workouts].sort(byDay).reverse().flatMap(workout => workout.exercises);
  return exercises.reduce((all, { name, unit, sets, run }) => {
    const key = exerciseKey(name);
    // A run outside isn't “Treadmill” because that came first.
    const inside = one => /\btreadmill\b/i.test(one);
    const known = newest.find(exercise => exerciseKey(exercise.name) === key && (!cardioKind(name) || inside(exercise.name) === inside(name)));
    const bare = sets.find(set => set.reps === undefined && !set.seconds && !set.distanceKm);
    if (bare) throw new Error(name + ' needs reps, seconds, or a distance for every set.');
    const entry = {
      ...(run && cardioKind(name) === 'running' ? { run } : {}), name: known?.name ?? name.trim(), unit: unit ?? known?.unit ?? newest[0]?.unit ?? 'kg',
      // A band has no kilos, so there’s nothing missing to ask for.
      sets: sets.map(set => (set.reps && !set.weight && /\bbands?(?:ed)?\b/i.test(name) && !isAssisted(name) ? given({ ...set, weight: null, setting: set.setting ?? 'band' }) : given({ ...set, weight: set.weight ?? (set.reps === undefined || bodyweightMoves.test(name) ? 0 : null) }))),
    };
    return addSets(all, entry);
  }, []);
}

// The same exercise mentioned twice is one exercise with more sets, as long as the unit matches.
function addSets(exercises, entry) {
  const same = exercises.find(exercise => exerciseKey(exercise.name) === exerciseKey(entry.name) && exercise.unit === entry.unit);
  if (!same) return [...exercises, entry];
  same.sets.push(...entry.sets);
  if (entry.run) same.run ??= entry.run;
  return exercises;
}

const heaviest = sets => Math.max(0, ...sets.map(set => convert(set.weight, set.unit, 'kg')));

// Slower than strolling, in minutes per km, or further than a day allows.
const slowest = { running: 20, walking: 45, swimming: 120 };
const furthest = { running: 100, walking: 80, cycling: 350, swimming: 20, 'rowing machine': 60, elliptical: 60 };
function numberChecks(name, unit, sets, details) {
  const kind = cardioKind(name);
  const far = sets.filter(({ distanceKm }) => distanceKm);
  const top = sets.filter(({ weight, reps }) => weight > 0 && reps).map(set => ({ ...set, kg: convert(estimatedMax(set), unit, 'kg') })).sort((first, second) => second.kg - first.kg)[0];
  const many = Math.max(0, ...sets.map(({ reps }) => reps ?? 0));
  return [
    top && unlikely(name, top.kg, details) && name + ' at ' + top.weight + ' ' + unit + ' for ' + top.reps + ' is more than nearly anyone lifts. ' + askFirst + ' are the number and the unit right? Correct it if not.',
    many > (sets.some(({ weight }) => weight > 0) ? 100 : 300) && name + ' has ' + many + ' reps in one set. Ask if that’s right.',
    kind && far.some(({ distanceKm, seconds }) => distanceKm >= 0.4 && seconds && seconds / 60 / distanceKm < quickest[kind]) && name + ' would be faster than the best in the world, so the plan doesn’t go by it. ' + askFirst + ' what were the distance and the time really?',
    ['running', 'walking', 'swimming'].includes(kind) && far.some(({ distanceKm, seconds }) => distanceKm >= 0.4 && seconds / 60 / distanceKm > slowest[kind]) && name + ' would be slower than strolling. Ask for the distance and the time again.',
    kind && far.reduce((all, { distanceKm }) => all + distanceKm, 0) > furthest[kind] && name + ' is a very long way for one day. Ask if the distance is right.',
    sets.some(({ seconds }) => seconds > 12 * 3600) && name + ' lasted more than twelve hours. Ask if the time is right.',
  ];
}

// One set far heavier than all the others, for about as many reps: 60, 160, 60. Not even the first time is that how anyone trains.
export function strangeSet(unit, sets) {
  const done = sets.filter(({ weight, reps }) => weight > 0 && reps).map(set => ({ set, reps: set.reps, kg: convert(set.weight, unit, 'kg') }));
  if (done.length < 3) return null;
  const top = done.reduce((best, entry) => (entry.kg > best.kg ? entry : best));
  const others = done.filter(entry => entry !== top);
  const next = Math.max(...others.map(({ kg }) => kg));
  const usual = others.map(({ reps }) => reps).sort((first, second) => first - second)[others.length >> 1];
  // Warming up in big steps, such as 20, 40, 80, isn't a typo: every set is heavier, and the last step is like the one before.
  if (top === done.at(-1) && done.every(({ kg }, index) => !index || kg > done[index - 1].kg) && top.kg / next <= next / done.at(-3).kg * 1.35) return null;
  // After warming up, the heavy set comes last and has fewer reps.
  return top.kg >= next * 1.8 && top.kg - next >= 8 && top.reps >= usual * (top === done.at(-1) ? 0.9 : 0.6) ? top.set : null;
}

// Lines with this are about numbers nobody should cheer for yet.
const askFirst = 'Ask before celebrating:';
function workoutChecks(workout, earlier, details) {
  if (workout.sure) return [];
  return workout.exercises.flatMap(({ name, unit, sets }) => {
    const known = sets.filter(set => set.reps && set.weight !== null).map(set => ({ ...set, unit }));
    const before = heaviest(lastSets(earlier, name));
    const now = heaviest(known);
    const strange = isAssisted(name) ? null : strangeSet(unit, sets);
    // What they've lifted before says whether it can be right.
    const odd = strange && !(before * 1.4 >= convert(strange.weight, unit, 'kg')) && !unlikely(name, convert(estimatedMax(strange), unit, 'kg'), details) ? strange : null;
    if (odd) {
      return [...numberChecks(name, unit, sets, details), name + ' has one set at ' + odd.weight + ' ' + unit + ', far heavier than the others. ' + askFirst + ' is that a typo? Correct it, or if it’s right, correct this workout with just sure. Until then the plan goes by the other sets.'].filter(Boolean);
    }
    return [
      ...numberChecks(name, unit, sets, details),
      sets.some(set => set.weight === null && !set.setting) && 'No weight was given for ' + name + '. Ask, then correct it.',
      before && now > before * 1.8 && now - before > 10 && !isAssisted(name) && !known.some(set => unlikely(name, convert(estimatedMax(set), unit, 'kg'), details))
        ? name + ' is about ' + (Math.round(now / before * 10) / 10) + ' times last time (' + Math.round(convert(before, 'kg', unit)) + ' to ' + Math.round(convert(now, 'kg', unit)) + ' ' + unit + '). ' + askFirst + ' was it pounds instead of kilos, or both dumbbells added up? If it’s right, correct this workout with just sure.'
        : before && now && (now > before * 1.4 && now - before > 10 || now < before * 0.4)
        && name + ' is very different from last time (' + Math.round(convert(before, 'kg', unit)) + ' to ' + Math.round(convert(now, 'kg', unit)) + ' ' + unit + '). Make sure it’s right.',
    ].filter(Boolean);
  });
}

// Pain stays in the log after its limit is cleared, so patterns can be found later.
export function recordPain(state, pain, day = dayKey(coachNow()), workoutId) {
  const words = pain.text.trim();
  if (state.log.pain.some(entry => entry.day === day && entry.text === words)) return;
  // Patterns are found by area, so read it from the words when it wasn't given.
  const area = pain.area ?? bodyAreas.find(name => name !== 'other' && new RegExp('\\b' + name + 's?\\b', 'i').test(words))
    ?? (/\bmy back\b/i.test(words) ? 'lower back' : undefined);
  state.log.pain.push(given({ id: randomUUID(), day, text: words, area, exercise: pain.exercise, workoutId }));
  state.log.pain.sort(byDay);
}

const isRepeat = (entries, entry) => entries.find(item => isDeepStrictEqual({ ...item, id: null }, { ...entry, id: null }));

// “Pull-ups, 80 kg, 8 reps” from someone who weighs 80 kg nearly always means their own body and nothing extra.
function withoutOwnWeight(state, exercises, workouts) {
  const body = state.details.weight;
  if (!body) return [];
  return exercises.flatMap(({ name, unit, sets }) => {
    if (!bodyweightMoves.test(name) || isAssisted(name) || /\b(?:weighted|machine)\b/i.test(name)) return [];
    const own = sets.filter(({ weight }) => weight > 0 && Math.abs(convert(weight, unit, 'kg') - body) <= Math.max(1, body * 0.02));
    const before = workouts.some(workout => workout.exercises.some(other => exerciseKey(other.name) === exerciseKey(name) && other.sets.some(set => convert(set.weight ?? 0, other.unit, 'kg') >= body * 0.6)));
    if (!own.length || before) return [];
    const typed = own[0].weight;
    for (const set of own) set.weight = 0;
    return [name + ' was saved as bodyweight, because ' + typed + ' ' + unit + ' is about what they weigh. Say so in a few words. If they really had ' + typed + ' ' + unit + ' extra hanging on them, correct it with sure.'];
  });
}

function logWorkout(state, args, now) {
  const { workouts } = state.log;
  const { workoutId, addTo, again, pain, exercises } = args;
  if (workoutId && addTo) throw new Error('Use workoutId to correct a workout or addTo to add to it, not both.');
  if (!workoutId && !addTo && !exercises) throw new Error('Say what they did in exercises.');
  const saved = workoutId || addTo ? find(workouts, workoutId ?? addTo, 'workout') : null;
  const done = exercises && readExercises(exercises, workouts);
  const day = saved && !args.day ? saved.day : entryDay(args.day, now);
  const entry = {
    id: saved?.id ?? randomUUID(), day, ...pick(saved ?? {}, workoutFields), ...pick(args, workoutFields),
    exercises: addTo && done ? done.reduce(addSets, structuredClone(saved.exercises)) : done ?? saved.exercises,
  };
  const asBody = done && !entry.sure ? withoutOwnWeight(state, entry.exercises, workouts.filter(other => other !== saved)) : [];
  // With more than one place, remember where it was, because machines differ.
  const { equipment } = state.log;
  if (args.place && !equipment.some(({ place }) => plain(place) === plain(args.place))) delete entry.place;
  else if (args.place) entry.place = equipment.find(({ place }) => plain(place) === plain(args.place)).place;
  else if (!saved && (equipment.length > 1 || equipment[0]?.until) && currentKit(state, day)) entry.place = currentKit(state, day).place;
  const repeat = !saved && !again && isRepeat(workouts, entry);
  if (repeat) return { saved: false, alreadySaved: repeat.id, hint: 'The same workout is already saved for that day. If they really did it twice, use again.' };

  if (saved) workouts[workouts.indexOf(saved)] = entry;
  else workouts.push(entry);
  workouts.sort(byDay);
  const sore = pain ? soreFrom(state, pain.text, 'injury', pain.area) : null;
  if (sore) saveSore(state, sore, dayKey(now), randomUUID());
  else if (pain) {
    recordPain(state, pain, day, entry.id);
    // Old pain is history. Pain from the last few days pauses training like any other report.
    if (dayNumber(dayKey(now)) - dayNumber(day) <= 3) recordLimits(state, pain.text.trim(), 'injury', painGroups(pain), null, pain.area);
  }

  for (const { name, note } of exercises ?? []) if (note) keepNote(state, name, note, dayKey(now));

  const past = workouts.filter(workout => workout.day < day);
  const timed = timedResult(entry, workouts.filter(workout => workout.day <= day));
  const earlier = repSets(past, state.details.weight);
  const bests = newRecords(state, entry, past);
  const finished = !saved && programSummary(state, now)?.finished === day;
  const { limits, notices } = coachingContext(state);
  const checks = [...workoutChecks(entry, earlier, state.details), ...entry.exercises.flatMap(({ name }) => { const odd = !entry.sure && oddDistance(workouts, name, day); return odd ? [name + ' is ' + odd.km + ' km, about ' + odd.times + ' times their longest lately. ' + askFirst + ' is the distance right? A missing point makes 5.5 into 55. Until then the plan doesn’t go by it. If it’s right, correct this workout with just sure.'] : []; })];
  const doubted = line => entry.exercises.some(({ name }) => line.startsWith(name) && checks.some(check => check.startsWith(name) && check.includes(askFirst)));
  // Fainting tucked away in a note matters more than the weights.
  const serious = entry.note && dayNumber(dayKey(now)) - dayNumber(day) <= 14 ? seriousInNote(entry.note) : null;
  const sign = entry.note && !serious?.first && !pain && !limits.trainingPaused && dayNumber(dayKey(now)) - dayNumber(day) <= 3 ? signInNote(entry.note) : null;
  const signed = sign && 'The note says “' + entry.note + '”. Talk about that before the workout. ' + sign + ' If it did happen, save it with report_limit, kind condition, in their words.';
  const aching = !sign && entry.note && !pain && !limits.trainingPaused && dayNumber(dayKey(now)) - dayNumber(day) <= 3 && painInNote(entry.note);
  const avoided = allowedMoves(entry.exercises, limits.blockedGroups).removed.map(({ name }) => name);
  const records = bests.filter(line => !doubted(line));
  return {
    saved: true, workoutId: entry.id, workout: describeWorkout(entry), improved: [...improvements(repSets([entry], state.details.weight), earlier), ...cardioImprovements(state, entry, past)].filter(line => !doubted(line)), ...(records.length ? { records } : {}), ...(finished ? { programFinished: finishedProgram.why } : {}), ...(timed ? { timed } : {}),
    ...(serious?.first ? { first: serious.first } : signed ? { first: signed } : {}),
    ...(serious?.ask && !aching ? { askAbout: serious.ask } : aching ? { askAbout: 'The note says “' + entry.note + '”. Ask which exercise brought it on and how bad it was. If it hurt during the workout, correct this workout with pain, so the next session goes by it. If it’s sharp, swollen, or still there tomorrow, leave it out with report_limit.' } : {}),
    check: [...entry.exercises.flatMap(exercise => overAllowed(state.limits.filter(({ reportedOn }) => !(day < reportedOn)), exercise) ?? []), ...asBody, ...checks, ...(avoided.length ? ['They should be avoiding ' + avoided.join(', ') + '. Ask how it felt.'] : [])], notices,
    ...(sore ? { savedAsSoreness: soreNote(sore) } : pain ? { painPatterns: painPatterns(state, now) } : {}), ...(silent(entry, past, now) ? { ask: 'Nobody knows how hard these were. Ask how many more reps they had in their main lifts, and save it as repsLeft by correcting this workout with its workoutId. With plenty left, the weights go up much faster.' } : {}),
  };
}

// Three lifting sessions in a row without a word on how hard they were. Someone far too light would stay there for months.
function silent(entry, past, now) {
  const quiet = ({ felt, exercises }) => !felt && exercises.some(({ sets }) => sets.some(({ weight, reps }) => weight > 0 && reps)) && !exercises.some(({ sets }) => sets.some(({ repsLeft }) => repsLeft !== undefined));
  const last = past.filter(({ exercises }) => exercises.some(({ sets }) => sets.some(({ weight, reps }) => weight > 0 && reps))).slice(-2);
  return dayNumber(dayKey(now)) - dayNumber(entry.day) <= 2 && last.length === 2 && [...last, entry].every(quiet);
}

function foodDay(meals, day) {
  const eaten = meals.filter(meal => meal.day === day);
  return { ...foodTotals(eaten.map(createFood)), unknown: eaten.filter(meal => meal.calories === null || meal.partial).length };
}

function foodSummary(state, day) {
  const { targets, limits } = coachingContext(state);
  const eaten = foodDay(state.log.meals, day);
  const left = (target, had) => (target === null || (limits.foodHold && !targets.from) ? null : Math.round(target - (had ?? 0)));
  if (!countsFood(state)) return { day, portions: portionsOn(state, day), ...(targets.notForThem ? { foodGuide: foodGuide(state, coachProfile(state), targets.proteinGrams) } : {}) };
  return { day, eaten, targets, left: { calories: left(targets.calories, eaten.calories), protein: left(targets.proteinGrams, eaten.protein), ...(targets.carbsGrams === undefined ? {} : { carbs: left(targets.carbsGrams, eaten.carbs) }), ...(targets.fatGrams ? { fat: left(targets.fatGrams, eaten.fat) } : {}) } };
}

function logMeal(state, args, now) {
  const { meals } = state.log;
  const { mealId, copyOf, planned, portion = 1, again } = args;
  if (mealId && (copyOf || planned)) throw new Error('Use mealId to correct a meal or copyOf to repeat one, not both.');
  if (copyOf && planned) throw new Error('Use copyOf or planned, not both.');
  // What they really had wins over what was planned.
  const changed = args.items || nutrients.some(key => Object.hasOwn(args, key));
  if (portion !== 1 && !copyOf && !(planned && !changed)) throw new Error('portion only works with copyOf. Otherwise give the amounts they had.');
  if (copyOf && changed) throw new Error('copyOf already brings the numbers. Use portion to change the size.');
  const saved = mealId ? find(meals, mealId, 'meal') : null;
  const plan = planned && state.log.mealPlan.find(({ id }) => id === planned);
  if (planned && !plan) throw new Error('No planned meal has that ID. Use get_meal_plan to find it.');
  const twice = planned && !again && meals.find(meal => meal.planned === planned);
  if (twice) return { saved: false, alreadySaved: twice.id, hint: 'That planned meal is already logged. If they had it twice, use again.' };
  const source = copyOf ? find(meals, copyOf, 'meal') : plan && !changed ? plan : null;
  const base = saved ?? source ?? (plan ? { label: plan.label } : null);
  if (!base && !args.label) throw new Error('Give the meal a short label.');

  const entry = {
    id: saved?.id ?? randomUUID(), day: saved && !args.day ? saved.day : entryDay(args.day, now),
    ...Object.fromEntries(nutrients.map(key => [key, null])), ...pick(base ?? {}, { ...mealFields, partial: flag, items: true }), ...pick(args, mealFields), ...given({ planned: planned ?? saved?.planned }),
  };
  let foods = args.items?.map(item => {
    if (!item.product && !item.name) throw new Error('Every item needs a name or a product.');
    return createFood(item.product ? productFood(state, item) : item);
  });
  if (source) {
    foods = (source.items ?? [source]).map(createFood);
    scaleFoods(foods, portion);
    if (!source.items) Object.assign(entry, foodTotals(foods));
  }
  if (args.items || source?.items) {
    entry.items = plainFoods(foods);
    // An ingredient list added to a plain meal doesn't take its numbers away.
    const own = source ? (source.partial ? { ...source, calories: null } : source) : { ...(saved && !saved.items ? pick(saved, mealFields) : {}), ...args };
    const { totals, whole } = mealTotals(foods, own, source ? portion : 1);
    Object.assign(entry, totals);
    delete entry.partial;
    if (entry.calories !== null && !whole) entry.partial = true;
  } else if (saved?.items && nutrients.some(key => Object.hasOwn(args, key))) {
    // New totals no longer match the old food list.
    delete entry.items;
    delete entry.partial;
  }

  const repeat = !saved && !again && isRepeat(meals, entry);
  if (repeat) return { saved: false, alreadySaved: repeat.id, hint: 'The same meal is already saved for that day. If they had it twice, use again.' };
  if (saved) meals[meals.indexOf(saved)] = entry;
  else meals.push(entry);
  meals.sort(byDay);

  const risky = allergensIn(state, mealNames(entry));
  const danger = risky.length ? ['This may contain ' + risky.join(' and ') + ', which they can’t eat. Ask if it did. If it’s an allergy, ask how they feel. Swelling, trouble breathing, or feeling faint needs emergency help now.'] : [];
  if (hidesNumbers(state)) {
    return { saved: true, mealId: entry.id, meal: { id: entry.id, day: entry.day, label: entry.label }, check: danger, notices: [...coachingContext(state).notices, hidden] };
  }
  const { calories, protein } = entry;
  const check = [
    ...danger,
    ...impossible(entry),
    (calories > 3000 || entry.items?.some(item => item.calories > 2000)) && 'That’s a lot for one meal. Check the numbers and the amounts, in case of a typo or a whole pack.',
    protein > 200 && 'More than 200 g of protein in one meal is unusual. Check it.',
    calories === null && countsFood(state) && 'No calories are saved for this meal, so the day’s total is incomplete.',
    entry.partial && 'Some foods have no calories, so the total is too low.',
  ].filter(Boolean);
  return { saved: true, mealId: entry.id, meal: entry, check, ...foodSummary(state, entry.day), notices: coachingContext(state).notices };
}

// The newest weigh-in is the weight the targets use.
function useLatestWeight(state) {
  // A slip of the finger must not set the food target.
  const latest = believable(state.log.weights).at(-1);
  if (latest) state.details.weight = Math.round(latest.kg * 10) / 10;
  else delete state.details.weight;
}

export function recordWeight(state, kg, unit = state.log.weights.at(-1)?.unit ?? 'kg', day = dayKey(coachNow()), sure = false) {
  const { weights } = state.log;
  const same = weights.find(entry => entry.day === day);
  const entry = { id: same?.id ?? randomUUID(), day, kg: Math.round(kg * 100) / 100, unit, ...(sure ? { sure } : {}) };
  state.log.weights = [...weights.filter(item => item !== same), entry].sort(byDay);
  useLatestWeight(state);
  return entry;
}

const rounded = value => Math.round(value * 10) / 10;

function weightSummary(all) {
  const weights = believable(all);
  const latest = weights.at(-1);
  if (!latest) return null;
  const trend = weightTrend(weights, latest.unit);
  const now = trend.at(-1);
  const before = trend.filter(({ day }) => dayNumber(now.day) - dayNumber(day) >= 21 && dayNumber(now.day) - dayNumber(day) <= 42).at(-1);
  return {
    latest: rounded(now.weight), unit: latest.unit, day: latest.day, weekAverage: rounded(now.value),
    ...(before ? { averageChange: rounded(now.value - before.value), since: before.day } : {}),
  };
}

function logWeight(state, { weight, unit, day, sure }, now) {
  const kg = convert(weight, unit, 'kg');
  if (kg < 20 || kg > 400) throw new Error('That body weight looks wrong. Check the number and the unit.');
  const on = entryDay(day, now);
  const before = state.log.weights.filter(entry => entry.day < on).at(-1);
  // The first one has nothing to compare with but what they said about themselves.
  const toldBefore = !before && state.details.weight;
  const said = toldBefore && Math.abs(kg - toldBefore) / toldBefore > 0.12;
  const entry = recordWeight(state, kg, unit, on, sure);
  if (hidesNumbers(state)) return { saved: true, weightId: entry.id, check: [], notices: [...coachingContext(state).notices, hidden] };
  const jump = !sure && before && dayNumber(on) - dayNumber(before.day) <= 14 && Math.abs(kg - before.kg) / before.kg > 0.05;
  return {
    saved: true, weightId: entry.id, weight: weightSummary(state.log.weights),
    check: jump ? ['That’s more than 5% different from ' + before.day + '. Check the number and the unit. Until another weigh-in agrees, it changes no food target and no trend. If they’re sure, save it again with sure.'] : said ? ['Their details said ' + Math.round(convert(toldBefore, 'kg', unit)) + ' ' + unit + ', which is quite different. Ask which one is right, and correct the other.'] : [], notices: coachingContext(state).notices,
  };
}

const plain = label => label.trim().toLowerCase().replace(/\s+/g, ' ');
const ticksFor = (state, kind) => state.log.ticks.filter(tick => tick.kind === kind && liveGoals(state).some(({ id }) => id === tick.goalId));

function habitSummary(state, now) {
  const today = dayKey(now);
  const start = dayFromNumber(dayNumber(today) - 6);
  return (coachingContext(state).plan?.habits ?? []).map(label => {
    const days = ticksFor(state, 'habit').filter(tick => tick.label === label).map(tick => tick.day);
    return { label, doneToday: days.includes(today), daysOfLast7: days.filter(day => day >= start && day <= today).length };
  });
}

function milestoneSummary(state) {
  return (coachingContext(state).plan?.milestones ?? []).map(({ label, due }) => ({
    label, due, doneOn: ticksFor(state, 'milestone').find(tick => tick.label === label)?.day ?? null,
  }));
}

function checkOff(state, { habits = [], milestones = [], day, done = true }, now) {
  const goals = liveGoals(state);
  if (!goals.length) throw new Error('There’s no goal yet, so there are no habits or milestones to tick.');
  if (!habits.length && !milestones.length) throw new Error('Say which habit or milestone.');
  const on = entryDay(day, now);
  const saved = key => goals.flatMap(goal => goal.plan[key].map(label => ({ goal, label })));
  const match = (labels, options, kind) => labels.map(label => {
    const { goal, label: found } = options.find(option => plain(option.label) === plain(label)) ?? {};
    if (!found) throw new Error('“' + label + '” isn’t a saved ' + kind + '. ' + (options.length ? 'Choose from: ' + options.map(option => option.label).join('; ') + '.' : 'The plan has none.'));
    return { goalId: goal.id, kind, label: found, day: on };
  });
  for (const tick of [...match(habits, saved('habits'), 'habit'), ...match(milestones, saved('milestones'), 'milestone')]) {
    // A milestone happens once. A habit can be ticked once a day.
    const same = item => item.goalId === tick.goalId && item.kind === tick.kind && item.label === tick.label && (tick.kind === 'milestone' || item.day === on);
    const already = state.log.ticks.some(same);
    if (done && !already) state.log.ticks.push(tick);
    if (!done && already) state.log.ticks = state.log.ticks.filter(item => !same(item));
  }
  return { saved: true, habits: habitSummary(state, now), milestones: milestoneSummary(state) };
}

function deleteEntry(state, { id }) {
  const { log } = state;
  const kind = ['workouts', 'meals', 'weights', 'pain', 'products', 'measurements', 'results', 'days'].find(key => log[key].some(entry => entry.id === id));
  if (!kind) return { deleted: false };
  const entry = log[kind].find(item => item.id === id);
  log[kind] = log[kind].filter(item => item !== entry);
  if (kind === 'workouts') log.pain = log.pain.filter(({ workoutId }) => workoutId !== id);
  if (kind === 'weights') useLatestWeight(state);
  return { deleted: true, kind, entry: kind === 'workouts' ? describeWorkout(entry) : entry, notices: coachingContext(state).notices };
}

export function changeLog(state, name, args, now = coachNow()) {
  const schema = loggingTools.find(tool => tool.name === name).inputSchema;
  const found = problem(schema, args);
  if (found) throw new Error(found);
  return { log_workout: logWorkout, log_meal: logMeal, log_weight: logWeight, check_off: checkOff, delete_entry: deleteEntry, save_product: saveProduct, log_measurement: logMeasurement, log_result: logResult, log_day: logDay }[name](state, args, now);
}

export function readLog(state, args) {
  const found = problem(loggingTools.find(({ name }) => name === 'get_log').inputSchema, args);
  if (found) throw new Error(found);
  const { kind, from = '', to = '9999', exercise, limit = 20 } = args;
  const { log } = state;
  let entries = kind === 'habits' ? log.ticks.filter(tick => tick.kind === 'habit').map(({ label, day }) => ({ label, day })).sort(byDay) : log[kind];
  entries = entries.filter(({ day }) => day >= from && day <= to);
  if (exercise && kind === 'workouts') {
    const key = exerciseKey(exercise);
    entries = entries.map(workout => ({ ...workout, exercises: workout.exercises.filter(({ name }) => exerciseKey(name) === key) }))
      .filter(({ exercises }) => exercises.length);
  }
  const newest = entries.slice(-limit).reverse();
  return { kind, total: entries.length, entries: kind === 'workouts' ? newest.map(describeWorkout) : newest };
}

// Meals they have had more than once lately, so "my usual breakfast" has something to point at.
function usualMeals(meals, today) {
  const counts = new Map();
  for (const meal of meals.filter(({ day }) => dayNumber(today) - dayNumber(day) <= 30)) {
    const key = plain(meal.label);
    counts.set(key, { times: (counts.get(key)?.times ?? 0) + 1, meal });
  }
  return [...counts.values()].filter(({ times }) => times > 1).sort((first, second) => second.times - first.times).slice(0, 5)
    .map(({ times, meal }) => ({ mealId: meal.id, label: meal.label, calories: meal.calories, times }));
}

export function logContext(state, now = coachNow()) {
  const { log } = state;
  const today = dayKey(now);
  const past = dayFromNumber(dayNumber(today) - 7);
  const days = [...new Set(log.meals.map(meal => meal.day))].filter(day => day >= past && day < today).map(day => foodDay(log.meals, day));
  const complete = days.filter(({ calories, unknown }) => calories !== null && !unknown);
  const { eaten, left } = foodSummary(state, today);
  const fast = fastingOn(state, today);
  const week = startOfWeek(now);
  const quiet = hidesNumbers(state);
  const eatenToday = log.meals.filter(({ day }) => day === today);
  return {
    today: today + ' ' + new Intl.DateTimeFormat('en', { weekday: 'long' }).format(now) + (stillYesterday(today) ? ' (' + lateNote() + ')' : ''),
    equipment: { now: currentKit(state, today), all: log.equipment },
    program: programSummary(state, now),
    ...(log.breaks.some(({ until }) => until >= today) ? { breaks: log.breaks.filter(({ until }) => until >= today), onBreak: breakOn(state, today)?.kind ?? null } : {}),
    ...(quiet || !log.measurements.length ? {} : { measurements: measurementChanges(state) }),
    ...(fast ? { fasting: { ...fast, now: canEat(fast, new Date()) ? 'eating time' : 'fasting until ' + fast.eatFrom } } : {}),
    training: {
      daysThisWeek: new Set(log.workouts.filter(({ day }) => day >= week && day <= today).map(({ day }) => day)).size,
      recent: log.workouts.slice(-6).reverse().map(describeWorkout),
    },
    food: !quiet && !countsFood(state) ? { today: { portions: portionsOn(state, today), meals: eatenToday.map(({ id, label, portions }) => ({ id, label, ...(portions ? { portions } : {}) })) }, usual: usualMeals(log.meals, today).map(({ mealId, label, times }) => ({ mealId, label, times })), note: 'They don’t count food. Talk in portions, never in calories.' } : quiet ? { today: { meals: eatenToday.map(({ id, label }) => ({ id, label })) }, note: hidden } : {
      today: { eaten, left, meals: eatenToday.map(({ id, label, calories, protein }) => ({ id, label, calories, protein })) },
      last7Days: { daysWithFullCalories: complete.length, averageCalories: complete.length ? Math.round(complete.reduce((sum, { calories }) => sum + calories, 0) / complete.length) : null },
      usual: usualMeals(log.meals, today),
      savedProducts: log.products.slice(-8).map(({ id, name }) => ({ productId: id, name })),
    },
    bodyWeight: quiet ? null : weightSummary(log.weights),
    ...(dailySummary(state, today) ? { daily: dailySummary(state, today) } : {}), ...(planSummary(state, today) ? { mealPlan: planSummary(state, today) } : {}),
    habits: habitSummary(state, now),
    milestones: milestoneSummary(state),
    painPatterns: painPatterns(state, now),
    recentPain: log.pain.filter(({ day }) => dayNumber(today) - dayNumber(day) <= 60).slice(-6).reverse(),
  };
}
