import { dayKey, exerciseKey } from './planner.js';
import { isAssisted } from './progress.js';

const inKg = (set) => set.weight * (set.unit === 'lb' ? 0.45359237 : 1);
export const bodyweightMoves = /^(?!.*\b(?:cable|rope|machine)\b).*\b(?:push[- ]?ups?|press[- ]?ups?|pull[- ]?ups?|chin[- ]?ups?|chins|pistols|toes[- ]to[- ]bar|(?:box|broad|squat|star|tuck) jumps?|nordic (?:hamstring )?curls?|glute[- ]ham raises?|(?:back|hyper)[- ]?extensions?|muscle[- ]?ups?|sit[- ]?ups?|dips?|planks?|crunch(?:es)?|burpees?|mountain climbers?|(?:hanging )?(?:leg|knee) raises?|dead bugs?|bird dogs?|neck (?:curls?|extensions?)|bodyweight [a-z -]+|inverted rows?|pistol squats?|hollow (?:body )?holds?|(?:trx|suspension) [a-z -]+|doorway towel [a-z -]+|towel [a-z -]+|supermans?|shoulder taps?|reverse snow angels?|wall sits?|jumping jacks)\b/i;

// The sets from the most recent day this exercise was logged, in the order they were done.
export function lastSets(sets, name) {
  const key = exerciseKey(name);
  const matching = sets.filter((set) => exerciseKey(set.exercise) === key)
    .sort((first, second) => first.loggedAt - second.loggedAt);
  if (!matching.length) return [];
  const day = dayKey(new Date(matching.at(-1).loggedAt));
  return matching.filter((set) => dayKey(new Date(set.loggedAt)) === day);
}

// Reads a planned load such as "62.5 kg", "2 x 20 kg", or "bodyweight".
function plannedLoad(text = '') {
  if (/body/i.test(text ?? '')) return { weight: 0 };
  const [, amount, unit] = String(text ?? '').match(/(\d+(?:\.\d+)?)\s*(kg|lb)/i) ?? [];
  return amount ? { weight: Number(amount), unit: unit.toLowerCase() } : {};
}

export function createExercise(move, sets, usualUnit = 'kg') {
  const last = lastSets(sets, move.name);
  const planned = plannedLoad(move.weight);
  const unit = last.at(-1)?.unit ?? planned.unit ?? usualUnit;
  const comparable = last.filter((set) => set.unit === unit);
  const count = Math.min(Math.max(move.sets ?? (last.length || 3), 1), 20);
  const firstWeight = planned.weight ?? (bodyweightMoves.test(move.name) ? 0 : '');
  const firstReps = Number(String(move.reps ?? '').match(/\d+/)?.[0]) || '';
  return {
    name: move.name,
    unit,
    target: [move.sets && move.reps ? move.sets + ' × ' + move.reps : '', move.weight].filter(Boolean).join(' · '),
    note: move.note ?? null,
    last: last.map(({ weight, unit: setUnit, reps }) => ({ weight, unit: setUnit, reps })),
    sets: Array.from({ length: count }, (_, index) => {
      const previous = comparable[index] ?? comparable.at(-1);
      return { weight: previous?.weight ?? firstWeight, reps: previous?.reps ?? firstReps, done: null };
    }),
  };
}

const usualUnit = (sets) => sets.reduce((latest, set) => (set.loggedAt > (latest?.loggedAt ?? 0) ? set : latest), null)?.unit;

export function createWorkout(title, moves, sets, now = new Date()) {
  return {
    day: dayKey(now),
    title,
    exercises: moves.map((move) => createExercise(move, sets, usualUnit(sets))),
  };
}

export function isComplete({ weight, reps }) {
  return weight !== '' && weight >= 0 && weight <= 9999 && Number.isInteger(reps) && reps >= 1 && reps <= 999;
}

// After a heavier or lighter set, later sets that were still on the old weight follow it.
export function carryWeight(exercise, index, before) {
  const { weight } = exercise.sets[index];
  exercise.sets.slice(index + 1).forEach((set) => {
    if (!set.done && set.weight === before) set.weight = weight;
  });
}

const started = (exercise) => exercise.sets.some((set) => set.done);

// A changed plan replaces only what has not been started, so ticked sets are never lost.
export function mergeSession(workout, title, moves, sets) {
  const kept = workout.exercises.filter(started);
  const keptKeys = new Set(kept.map((exercise) => exerciseKey(exercise.name)));
  return {
    ...workout,
    title,
    exercises: [
      ...kept,
      ...moves.filter((move) => !keptKeys.has(exerciseKey(move.name)))
        .map((move) => createExercise(move, sets, usualUnit(sets))),
    ],
  };
}

// A workout that runs past midnight still belongs to the day it started.
export function completedSets(workout) {
  const [year, month, date] = workout.day.split('-').map(Number);
  const endOfDay = new Date(year, month - 1, date, 23, 59, 59).getTime();
  return workout.exercises.flatMap(({ name, unit, sets }) => sets.filter((set) => set.done && isComplete(set))
    .map(({ weight, reps, done }) => ({ exercise: name, weight, unit, reps, loggedAt: Math.min(done, endOfDay) })));
}

const load = (set) => (isAssisted(set.exercise) ? -inKg(set) : inKg(set));

const topSet = (sets) => sets.reduce((best, set) => {
  if (!best) return set;
  const difference = load(set) - load(best);
  return difference > 0.01 || (Math.abs(difference) <= 0.01 && set.reps > best.reps) ? set : best;
}, null);

// Compares each exercise with the last time it was logged, before this workout is saved.
export function improvements(completed, earlierSets) {
  const names = [...new Set(completed.map((set) => set.exercise))];
  return names.flatMap((name) => {
    const now = topSet(completed.filter((set) => set.exercise === name));
    const before = topSet(lastSets(earlierSets, name));
    if (!before) return [];
    const difference = load(now) - load(before);
    if (difference > 0.01) {
      const from = before.weight === 0 ? 'bodyweight' : before.weight + (before.unit === now.unit ? '' : ' ' + before.unit);
      return [name + ' (' + from + ' → ' + now.weight + ' ' + now.unit + ')'];
    }
    return Math.abs(difference) <= 0.01 && now.reps > before.reps
      ? [name + ' (' + before.reps + ' → ' + now.reps + ' reps)'] : [];
  });
}

export function workoutNote(workout, completed) {
  const counts = new Map();
  for (const set of completed) counts.set(set.exercise, (counts.get(set.exercise) ?? 0) + 1);
  return workout.title + ': ' + [...counts].map(([name, count]) => name + ' × ' + count).join(', ');
}
