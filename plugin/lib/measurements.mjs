import { randomUUID } from 'node:crypto';
import { onDay } from './clock.mjs';
import { coachingContext, hiddenNumbers, hidesNumbers } from './coaching.mjs';
import { dayKey } from './planner.js';
import { dayNumber } from './progress.js';
import { choice, date, list, number, object, string, tool } from './schema.mjs';

const parts = ['waist', 'hips', 'chest', 'shoulders', 'neck', 'arm', 'thigh', 'calf', 'body fat'];
const ranges = { waist: [40, 250], hips: [50, 250], chest: [50, 250], shoulders: [60, 250], neck: [20, 80], arm: [12, 80], thigh: [25, 130], calf: [15, 80], 'body fat': [3, 70] };
const units = ['cm', 'in', '%'];

export const measurementTools = [
  tool('log_measurement', 'Save a body measurement the user gave, such as their waist, or body fat in % from a smart scale or a scan. One per part a day; a new one replaces that day’s.',
    object({ part: choice(parts), value: number(1, 300), unit: choice(units), day: date }, ['part', 'value', 'unit'])),
];
export const storedMeasurements = list(object({ id: string, day: date, part: choice(parts), cm: number(10, 260), percent: number(3, 70), unit: choice(units) }, ['id', 'day', 'part', 'unit']), 0, Infinity);

const one = value => Math.round(value * 10) / 10;
const shown = (cm, unit) => one(unit === 'in' ? cm / 2.54 : cm);
const sizeOf = ({ cm, percent }) => cm ?? percent;

export function logMeasurement(state, { part, value, unit, day }, now) {
  const today = dayKey(now);
  const fat = part === 'body fat';
  if (fat !== (unit === '%')) throw new Error(fat ? 'Body fat is saved in %.' : 'A ' + part + ' measurement is in cm or in.');
  const cm = Math.round(value * (unit === 'in' ? 2.54 : 1) * 100) / 100;
  const [low, high] = ranges[part];
  if (cm < low || cm > high) throw new Error('That ' + part + ' measurement looks wrong. Check the number and the unit.');
  const on = onDay(day, today);
  const { measurements } = state.log;
  const same = measurements.find(entry => entry.day === on && entry.part === part);
  const before = measurements.filter(entry => entry.part === part && entry.day < on).at(-1);
  const entry = { id: same?.id ?? randomUUID(), day: on, part, ...(fat ? { percent: cm } : { cm }), unit };
  state.log.measurements = [...measurements.filter(item => item !== same), entry].sort((first, second) => first.day.localeCompare(second.day));
  if (hidesNumbers(state)) return { saved: true, measurementId: entry.id, check: [], notices: [...coachingContext(state).notices, hiddenNumbers] };
  return {
    saved: true, measurementId: entry.id, ...(before ? { change: one(value - shown(sizeOf(before), unit)), since: before.day, unit } : {}),
    // A smart scale only guesses, so say how much a number like that is worth.
    ...(fat ? { how: fatNote(state.details.sex, cm) } : {}),
    check: fat ? (before && Math.abs(cm - before.percent) >= 6 ? ['That’s very different from ' + before.day + '. Check the number, and whether it’s the same scale.'] : []) : before && Math.abs(cm - before.cm) / before.cm > 0.12 ? ['That’s very different from ' + before.day + '. Check the number, the unit, and where the tape was.'] : [],
    notices: coachingContext(state).notices,
  };
}

const fatNote = (sex, percent) => 'Smart scales can be five points or more off, and water moves them from day to day. So compare only with the same scale, in the morning, over two months or more, and trust the waist and the weekly weight more. Change no food because of one reading.'
  + (percent < (sex === 'male' ? 6 : sex === 'female' ? 14 : 8) ? ' If this one is right, it’s lower than is healthy for long. Don’t suggest losing more, and suggest seeing a doctor if they’re often tired, cold, or miss periods.' : '');

// First and latest of each part. A tape is only good to about a centimetre, and a smart scale to about two points.
export function measurementChanges(state, from = '', to = '9999') {
  if (hidesNumbers(state)) return [];
  return parts.flatMap(part => {
    const found = state.log.measurements.filter(entry => entry.part === part && entry.day >= from && entry.day <= to);
    if (!found.length) return [];
    const [first, last] = [found[0], found.at(-1)];
    const days = dayNumber(last.day) - dayNumber(first.day);
    return [{
      part, now: shown(sizeOf(last), last.unit), unit: last.unit, day: last.day,
      ...(days ? { from: shown(sizeOf(first), last.unit), since: first.day, change: one(shown(sizeOf(last), last.unit) - shown(sizeOf(first), last.unit)), trend: Math.abs(sizeOf(last) - sizeOf(first)) < (part === 'body fat' ? 2 : 1) ? 'steady' : sizeOf(last) > sizeOf(first) ? 'up' : 'down' } : {}),
    }];
  });
}
