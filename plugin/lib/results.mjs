import { randomUUID } from 'node:crypto';
import { coachingContext, liveGoals } from './coaching.mjs';
import { dayKey } from './planner.js';
import { date, list, number, object, string, text, tool } from './schema.mjs';

const value = number(-100_000, 100_000);
export const resultTools = [
  tool('log_result', 'Save a new number for a goal that has its own measure in the plan, such as how far their fingers are from the floor or how long a handstand lasts. goalId is only needed when more than one goal has a measure.',
    object({ value, goalId: string, day: date }, ['value'])),
];
export const storedResults = list(object({ id: string, day: date, goalId: string, value, name: text(60), unit: text(20) }, ['id', 'day', 'goalId', 'value', 'name', 'unit']), 0, Infinity);

const tidy = number => Math.round(number * 100) / 100;
export const resultsOf = (state, { id, plan: { measure } }) => (measure ? state.log.results.filter(entry => entry.goalId === id && entry.unit === measure.unit) : []);

export function logResult(state, { value: amount, goalId, day }, now) {
  const today = dayKey(now);
  if (day > today) throw new Error('That day hasn’t happened yet. Today is ' + today + '.');
  const measured = liveGoals(state).filter(({ plan }) => plan.measure);
  const goal = goalId ? measured.find(({ id }) => id === goalId) : measured.length === 1 ? measured[0] : null;
  if (!goal) throw new Error(measured.length > 1 ? 'Say which goal with goalId.' : 'No current goal has a measure like that. Add measure to its plan with save_goal first.');
  const { name, unit, target, lessIsBetter } = goal.plan.measure;
  const on = day ?? today;
  const same = state.log.results.find(entry => entry.day === on && entry.goalId === goal.id);
  const before = resultsOf(state, goal).filter(entry => entry.day < on).at(-1);
  const entry = { id: same?.id ?? randomUUID(), day: on, goalId: goal.id, value: amount, name, unit };
  state.log.results = [...state.log.results.filter(item => item !== same), entry].sort((first, second) => first.day.localeCompare(second.day));
  const change = before && tidy(amount - before.value);
  return {
    saved: true, resultId: entry.id, measure: name, value: amount, unit, ...(target === undefined ? {} : { target }),
    ...(before ? { change, since: before.day, better: change === 0 ? null : lessIsBetter ? change < 0 : change > 0 } : {}), notices: coachingContext(state).notices,
  };
}

export function resultChanges(state, from = '', to = '9999') {
  return liveGoals(state).flatMap(goal => {
    const found = resultsOf(state, goal).filter(({ day }) => day >= from && day <= to);
    if (!found.length) return [];
    const { name, unit, target, lessIsBetter } = goal.plan.measure;
    const [first, last] = [found[0], found.at(-1)];
    const best = found.reduce((top, entry) => ((lessIsBetter ? entry.value < top.value : entry.value > top.value) ? entry : top));
    return [{ goal: goal.text, measure: name, unit, from: first.value, since: first.day, now: last.value, day: last.day, best: best.value, ...(target === undefined ? {} : { target }) }];
  });
}
