import { randomUUID } from 'node:crypto';
import { coachingContext, hiddenNumbers, hidesNumbers } from './coaching.mjs';
import { dayKey } from './planner.js';
import { dayNumber } from './progress.js';
import { choice, date, list, number, object, string, tool } from './schema.mjs';

const parts = ['waist', 'hips', 'chest', 'shoulders', 'neck', 'arm', 'thigh', 'calf'];
const ranges = { waist: [40, 250], hips: [50, 250], chest: [50, 250], shoulders: [60, 250], neck: [20, 80], arm: [12, 80], thigh: [25, 130], calf: [15, 80] };
const units = ['cm', 'in'];

export const measurementTools = [
  tool('log_measurement', 'Save a body measurement the user gave, such as their waist. One per part a day; a new one replaces that day’s.',
    object({ part: choice(parts), value: number(1, 300), unit: choice(units), day: date }, ['part', 'value', 'unit'])),
];
export const storedMeasurements = list(object({ id: string, day: date, part: choice(parts), cm: number(10, 260), unit: choice(units) }, ['id', 'day', 'part', 'cm', 'unit']), 0, Infinity);

const one = value => Math.round(value * 10) / 10;
const shown = (cm, unit) => one(unit === 'in' ? cm / 2.54 : cm);

export function logMeasurement(state, { part, value, unit, day }, now) {
  const today = dayKey(now);
  if (day > today) throw new Error('That day hasn’t happened yet. Today is ' + today + '.');
  const cm = Math.round(value * (unit === 'in' ? 2.54 : 1) * 100) / 100;
  const [low, high] = ranges[part];
  if (cm < low || cm > high) throw new Error('That ' + part + ' measurement looks wrong. Check the number and the unit.');
  const on = day ?? today;
  const { measurements } = state.log;
  const same = measurements.find(entry => entry.day === on && entry.part === part);
  const before = measurements.filter(entry => entry.part === part && entry.day < on).at(-1);
  const entry = { id: same?.id ?? randomUUID(), day: on, part, cm, unit };
  state.log.measurements = [...measurements.filter(item => item !== same), entry].sort((first, second) => first.day.localeCompare(second.day));
  if (hidesNumbers(state)) return { saved: true, measurementId: entry.id, check: [], notices: [...coachingContext(state).notices, hiddenNumbers] };
  return {
    saved: true, measurementId: entry.id, ...(before ? { change: one(value - shown(before.cm, unit)), since: before.day, unit } : {}),
    check: before && Math.abs(cm - before.cm) / before.cm > 0.12 ? ['That’s very different from ' + before.day + '. Check the number, the unit, and where the tape was.'] : [],
    notices: coachingContext(state).notices,
  };
}

// First and latest of each part. A tape is only good to about a centimetre.
export function measurementChanges(state, from = '', to = '9999') {
  if (hidesNumbers(state)) return [];
  return parts.flatMap(part => {
    const found = state.log.measurements.filter(entry => entry.part === part && entry.day >= from && entry.day <= to);
    if (!found.length) return [];
    const [first, last] = [found[0], found.at(-1)];
    const days = dayNumber(last.day) - dayNumber(first.day);
    return [{
      part, now: shown(last.cm, last.unit), unit: last.unit, day: last.day,
      ...(days ? { from: shown(first.cm, last.unit), since: first.day, change: one(shown(last.cm, last.unit) - shown(first.cm, last.unit)), trend: Math.abs(last.cm - first.cm) < 1 ? 'steady' : last.cm > first.cm ? 'up' : 'down' } : {}),
    }];
  });
}
