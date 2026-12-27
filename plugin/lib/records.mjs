import { cardioHistory, clock, isCardio } from './cardio.mjs';
import { exerciseKey } from './planner.js';
import { convert, isAssisted } from './progress.js';

const namesIn = workouts => [...new Map(workouts.flatMap(({ exercises }) => exercises.map(({ name }) => [exerciseKey(name), name])))];

// The best set ever: the most weight, or the most reps when there's none. On an assisted machine it's the least help.
function bestSet(workouts, key, assisted) {
  let best = null;
  for (const { day, exercises } of workouts) {
    for (const { name, unit, sets } of exercises) {
      if (exerciseKey(name) !== key) continue;
      for (const { weight, reps } of sets) {
        if (!reps || weight === null || weight === undefined) continue;
        const load = convert(weight, unit, 'kg') * (assisted ? -1 : 1);
        if (!best || load > best.load + 0.05 || (load > best.load - 0.05 && reps > best.reps)) best = { load, reps, weight, unit, day };
      }
    }
  }
  return best;
}

const say = ({ weight, reps, unit }) => (weight ? weight + ' ' + unit + ' x ' + reps : reps + ' reps');

export function allRecords(state, workouts, limit = 12) {
  return namesIn(workouts).map(([key, name]) => {
    const sessions = workouts.filter(({ exercises }) => exercises.some(exercise => exerciseKey(exercise.name) === key)).length;
    if (isCardio(state, name)) {
      const history = cardioHistory(workouts, name);
      const furthest = history.filter(({ longestKm }) => longestKm).sort((first, second) => second.longestKm - first.longestKm)[0];
      const longest = history.filter(({ longestSeconds }) => longestSeconds).sort((first, second) => second.longestSeconds - first.longestSeconds)[0];
      const best = furthest ? furthest.longestKm + ' km' : longest && clock(longest.longestSeconds);
      return best && { exercise: name, sessions, record: best, day: (furthest ?? longest).day };
    }
    const best = bestSet(workouts, key, isAssisted(name));
    return best && { exercise: name, sessions, record: say(best), day: best.day };
  }).filter(Boolean).sort((first, second) => second.sessions - first.sessions).slice(0, limit).map(({ sessions, ...record }) => record);
}

// New bests in one workout. The first few sessions of a lift are always bests, so they don't count.
export function newRecords(state, workout, earlier) {
  return namesIn([workout]).flatMap(([key, name]) => {
    const past = earlier.filter(({ exercises }) => exercises.some(exercise => exerciseKey(exercise.name) === key));
    if (past.length < 3 || isCardio(state, name)) return [];
    const [now, before] = [bestSet([workout], key, isAssisted(name)), bestSet(past, key, isAssisted(name))];
    if (!now || !before || now.load < before.load - 0.05 || (now.load <= before.load + 0.05 && now.reps <= before.reps)) return [];
    return [name + ': ' + say(now) + ', the best ever (was ' + say(before) + ')'];
  });
}
