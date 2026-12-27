// What regular running, riding, or swimming uses on top of the activity level they chose.
import { cardioKind } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';

// Calories above resting, per kilo of body weight: per km where that's steady, and otherwise per hour.
const perKm = { running: 0.95, walking: 0.5 };
const perHour = { cycling: 6, swimming: 6, 'rowing machine': 6, elliptical: 5 };
const pace = { cycling: 3, swimming: 25, 'rowing machine': 5.5, elliptical: 7 };

export function sessionBurn({ name, sets }, kg) {
  const kind = cardioKind(name);
  if (!kind) return 0;
  return sets.reduce((all, { distanceKm = 0, seconds = 0 }) => {
    if (perKm[kind] && distanceKm) return all + distanceKm * perKm[kind] * kg;
    if (perKm[kind]) return all + seconds / 3600 * (kind === 'running' ? 8 : 2.5) * kg;
    return all + (seconds / 3600 || distanceKm * pace[kind] / 60) * (perHour[kind] ?? 5) * kg;
  }, 0);
}

// The daily average over two weeks, less what the activity level already covers, in steps of 50.
export function cardioBurn(state, today, activity) {
  const { weight, height, age, sex } = state.details;
  if (!state.log?.workouts.length || !weight || !activity) return 0;
  const from = dayFromNumber(dayNumber(today) - 13);
  const used = state.log.workouts.filter(({ day }) => day >= from && day <= today).flatMap(({ exercises }) => exercises).reduce((all, exercise) => all + sessionBurn(exercise, weight), 0) / 14;
  const resting = 10 * weight + 6.25 * (height ?? 170) - 5 * (age ?? 30) + (sex === 'male' ? 5 : -161);
  const covered = resting * (Number(activity) - 1.2) + 100;
  // A little less than the sum says, because people move less on the days after.
  const extra = Math.min(1500, Math.round((used - covered) * 0.85 / 50) * 50);
  return extra >= 100 ? extra : 0;
}
