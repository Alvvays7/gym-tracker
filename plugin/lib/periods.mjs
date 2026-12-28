// Period dates, only for people who want them counted. Weight goes up by a kilo or two of water before a period and drops again in the first days, so it's compared with the same time last cycle.
import { dayKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';
import { date, list } from './schema.mjs';

export const storedPeriods = list(date, 0, Infinity);
const usualLength = 28;

export function cycleOn(state, day) {
  const starts = (state.log.periods ?? []).filter(start => start <= day);
  const last = starts.at(-1);
  if (!last || state.limits.some(({ condition }) => ['pregnancy', 'after birth', 'pregnancy loss', 'fertility treatment'].includes(condition))) return null;
  const gaps = starts.slice(-7).map((start, index, all) => (index ? dayNumber(start) - dayNumber(all[index - 1]) : 0)).filter(gap => gap >= 20 && gap <= 45).sort((first, second) => first - second);
  const length = gaps.length ? gaps[Math.floor(gaps.length / 2)] : usualLength;
  const on = dayNumber(day) - dayNumber(last) + 1;
  // A long gap means they stopped saving them, or that something else is going on.
  if (on > length + 21) return on > 90 ? { last, long: true, days: on - 1 } : null;
  return { last, day: on, length, ...(gaps.length ? {} : { guessed: true }), next: dayFromNumber(dayNumber(last) + length), water: on <= 3 || on >= length - 5 };
}

export function savePeriod(state, started, day) {
  const near = state.log.periods.find(start => Math.abs(dayNumber(start) - dayNumber(day)) <= 10);
  if (!started) {
    if (!near) throw new Error('No period is saved around that day.');
    state.log.periods = state.log.periods.filter(start => start !== near);
    return { removed: near };
  }
  // Two starts within ten days are the same period, and the new date corrects it.
  state.log.periods = [...state.log.periods.filter(start => start !== near), day].sort();
  const { next, guessed } = cycleOn(state, day) ?? {};
  return { started: day, ...(near && near !== day ? { insteadOf: near } : {}), ...(next ? { nextAround: next, ...(guessed ? { guess: 'With one date it’s only a guess. It gets better with each one.' } : {}) } : {}) };
}

// The change since the same days of the last cycle, in percent a week. Null until there are weigh-ins at both times.
export function sameTimeLastCycle(entries, { length }, today, since) {
  const at = dayNumber(today);
  const week = end => entries.filter(({ day }) => dayNumber(day) <= end && dayNumber(day) > end - 7).map(({ kg }) => kg);
  if (since && dayNumber(since) > at - length - 6) return null;
  const [now, before] = [week(at), week(at - length)];
  if (now.length < 2 || before.length < 2) return null;
  const mean = values => values.reduce((all, value) => all + value, 0) / values.length;
  return { kg: (mean(now) - mean(before)) * 7 / length, rate: (mean(now) - mean(before)) / mean(before) * 100 * 7 / length };
}
export const cycleToday = (state, now) => cycleOn(state, dayKey(now));
