import { randomUUID } from 'node:crypto';
import { onDay } from './clock.mjs';
import { savePeriod } from './periods.mjs';
import { coachingContext, hiddenNumbers, hidesNumbers } from './coaching.mjs';
import { dayKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';
import { choice, date, flag, integer, list, number, object, string, tool } from './schema.mjs';
import { soreNote, soreParts } from './soreness.mjs';

const units = { ml: 1, l: 1000, cups: 240, 'fl oz': 29.5735 };
const kinds = ['steps', 'water', 'sleepHours'];

export const dailyTools = [
  tool('log_day', 'Save steps, water, hours slept, sore muscles, or the first day of a period for one day, after they confirm it. Each replaces what that day had. Set more when the water is on top of what’s saved, such as another glass. Sleep belongs to the day they woke up.',
    object({ steps: integer(0, 200_000), water: number(0, 1000), waterUnit: choice(Object.keys(units)), more: flag, sleepHours: number(0, 24), sore: { ...list(choice(soreParts), 0, soreParts.length), description: 'Muscles that ache the normal way after training. Today’s and tomorrow’s sessions then train something else. An empty list means they’re fine again. Not for pain in a joint, or sharp or one-sided pain.' },
      periodStarted: { ...flag, description: 'True when their period started on that day, only when they bring it up or want it counted. Weigh-ins are then compared with the same time last cycle. False removes a wrong date.' }, day: date })),
];
export const storedDays = list(object({ id: string, day: date, steps: integer(0, 200_000), waterMl: number(0, 20_000), waterUnit: choice(Object.keys(units)), sleepHours: number(0, 24), sore: list(choice(soreParts), 0, soreParts.length) }, ['id', 'day']), 0, Infinity);

const tidy = value => Math.round(value * 10) / 10;
const shownWater = (ml, unit = 'ml') => tidy(ml / units[unit]);

// Counting steps can feed an eating disorder, and how much to drink can be a medical question.
export function dailyTargets(state) {
  const { steps, waterMl, sleepHours } = state.details.dailyTargets ?? {};
  const medical = state.limits.some(({ kind }) => kind === 'health');
  return Object.fromEntries(Object.entries({ steps: hidesNumbers(state) ? undefined : steps, waterMl: medical ? undefined : waterMl, sleepHours }).filter(([, value]) => value));
}

export const sleptBefore = (state, day) => state.log.days.find(entry => entry.day === day)?.sleepHours;

const shown = (state, { steps, waterMl, waterUnit, sleepHours, sore }) => ({
  ...(steps === undefined || hidesNumbers(state) ? {} : { steps }), ...(waterMl === undefined ? {} : { water: shownWater(waterMl, waterUnit), waterUnit }), ...(sleepHours === undefined ? {} : { sleepHours }), ...(sore?.length ? { sore } : {}),
});

export function logDay(state, args, now) {
  const { steps, water, waterUnit, more, sleepHours, sore, periodStarted, day } = args;
  const today = dayKey(now);
  if ([...kinds, 'sore', 'periodStarted'].every(key => args[key] === undefined)) throw new Error('Give steps, water, sleepHours, sore, or periodStarted.');
  if (water !== undefined && !waterUnit) throw new Error('Say which waterUnit: ' + Object.keys(units).join(', ') + '.');
  if (more && water === undefined) throw new Error('more only works with water.');
  const on = onDay(day, today);
  const period = periodStarted === undefined ? {} : { period: savePeriod(state, periodStarted, on) };
  if ([...kinds, 'sore'].every(key => args[key] === undefined)) return { saved: true, day: on, ...period, notices: coachingContext(state).notices };
  const same = state.log.days.find(entry => entry.day === on);
  const waterMl = water === undefined ? undefined : Math.round(water * units[waterUnit]) + (more ? same?.waterMl ?? 0 : 0);
  if (waterMl > 20_000) throw new Error('Nobody drinks that much in a day. Check the number and the unit.');
  const entry = {
    ...(same ?? { id: randomUUID(), day: on }), ...(steps === undefined ? {} : { steps }), ...(waterMl === undefined ? {} : { waterMl, waterUnit }), ...(sleepHours === undefined ? {} : { sleepHours }), ...(sore ? { sore: [...new Set(sore)] } : {}),
  };
  state.log.days = [...state.log.days.filter(item => item !== same), entry].sort((first, second) => first.day.localeCompare(second.day));
  const check = [
    waterMl > 6000 && 'That’s a lot of water for one day. Check the number. If it’s right, tell them that drinking very much in a short time can be dangerous.',
    steps > 60_000 && 'That’s an unusual number of steps. Check it.',
    sleepHours > 14 && 'That’s a very long sleep. Check it.',
  ].filter(Boolean);
  return { saved: true, dayId: entry.id, day: on, ...period, now: shown(state, entry), targets: dailyTargets(state), ...(sore?.length ? { soreness: soreNote(sore).why } : {}), check, notices: [...coachingContext(state).notices, ...(hidesNumbers(state) ? [hiddenNumbers] : [])] };
}

// Averages only count days with a number. Today’s steps and water aren’t finished yet.
export function dailyAverages(state, from, to, today = to) {
  const days = state.log.days.filter(({ day }) => day >= from && day <= to);
  const one = (key, entries) => {
    const values = entries.map(entry => entry[key]).filter(value => value !== undefined);
    return values.length ? { average: key === 'sleepHours' ? tidy(values.reduce((sum, value) => sum + value, 0) / values.length) : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length), days: values.length } : undefined;
  };
  const finished = days.filter(({ day }) => day < today);
  const result = { steps: hidesNumbers(state) ? undefined : one('steps', finished), waterMl: one('waterMl', finished), sleepHours: one('sleepHours', days) };
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value));
}

export function dailySummary(state, today) {
  const entry = state.log.days.find(({ day }) => day === today);
  const targets = dailyTargets(state);
  const last7Days = dailyAverages(state, dayFromNumber(dayNumber(today) - 7), today, today);
  if (!entry && !Object.keys(targets).length && !Object.keys(last7Days).length) return null;
  return { today: entry ? shown(state, entry) : {}, targets, last7Days };
}
