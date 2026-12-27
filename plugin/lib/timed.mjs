// Workouts done against the clock, such as Fran, or as many rounds as possible.
import { clock } from './cardio.mjs';
import { exerciseKey } from './planner.js';

const plain = title => title.trim().toLowerCase().replace(/\s+/g, ' ');
const heaviest = workout => Object.fromEntries(workout.exercises.map(({ name, sets }) => [exerciseKey(name), Math.max(0, ...sets.map(({ weight }) => weight ?? 0))]));
const sameWeights = (first, second) => { const [one, two] = [heaviest(first), heaviest(second)]; return Object.keys({ ...one, ...two }).every(key => (one[key] ?? 0) === (two[key] ?? 0)); };
const scoreOf = ({ finishedIn, rounds }) => (finishedIn ? -finishedIn : rounds ?? null);
const say = ({ finishedIn, rounds }) => (finishedIn ? clock(finishedIn) : rounds + ' rounds');
const isScored = entry => Boolean(entry.title) && (entry.finishedIn || entry.rounds);
const alike = (first, second) => isScored(second) && plain(first.title) === plain(second.title) && Boolean(first.finishedIn) === Boolean(second.finishedIn);

export function timedResult(entry, past) {
  if (!isScored(entry)) return null;
  const earlier = past.filter(other => other.id !== entry.id && alike(entry, other));
  if (!earlier.length) return { workout: entry.title, now: say(entry), first: true };
  const best = earlier.reduce((top, other) => (scoreOf(other) > scoreOf(top) ? other : top));
  const last = earlier.at(-1);
  return {
    workout: entry.title, now: say(entry), last: say(last), lastDay: last.day, best: say(best), bestDay: best.day, record: scoreOf(entry) > scoreOf(best),
    ...(sameWeights(entry, best) ? {} : { note: 'The weights weren’t the same as for their best, so compare with care.' }),
  };
}

export function timedProgress(workouts) {
  const kinds = new Map();
  for (const entry of workouts.filter(isScored)) {
    const key = plain(entry.title) + (entry.finishedIn ? '|time' : '|rounds');
    kinds.set(key, [...(kinds.get(key) ?? []), entry]);
  }
  return [...kinds.values()].map(all => ({
    workout: all.at(-1).title, times: all.length, from: { day: all[0].day, result: say(all[0]) }, now: { day: all.at(-1).day, result: say(all.at(-1)) },
    best: say(all.reduce((top, other) => (scoreOf(other) > scoreOf(top) ? other : top))),
  }));
}
