// When the body weight they wanted is there, or the date they had in mind has passed. A diet has no end of its own.
import { dayKey } from './planner.js';
import { believable, convert, dayFromNumber, dayNumber } from './progress.js';

const mean = values => values.reduce((all, value) => all + value, 0) / values.length;

// The average of the last ten days is at the target. past means clearly further than that. Null when it isn't there, or isn't what they eat for.
export function weightGoalDone(goal, weights = [], now) {
  const { calories, targetWeight, phases } = goal?.plan ?? {};
  if (!targetWeight || !calories || phases) return null;
  const today = dayNumber(dayKey(now));
  const all = believable(weights).filter(({ day }) => dayNumber(day) <= today);
  const since = all.filter(({ day }) => day >= goal.startedOn);
  const lately = since.filter(({ day }) => today - dayNumber(day) < 10).map(({ kg }) => kg);
  const start = all.filter(({ day }) => day <= dayFromNumber(dayNumber(goal.startedOn) + 7)).at(-1)?.kg ?? since[0]?.kg;
  const way = Math.sign(calories);
  if (lately.length < 2 || !start || (targetWeight - start) * way <= 0) return null;
  const kg = mean(lately);
  if ((kg - targetWeight) * way < 0) return null;
  const { unit } = all.at(-1);
  const show = value => Math.round(convert(value, 'kg', unit) * 10) / 10 + ' ' + unit;
  return { losing: way < 0, past: (kg / targetWeight - 1) * way >= 0.02, target: show(targetWeight), now: show(kg) };
}

export const doneWords = ({ losing, past, target, now }) => 'They’ve reached the ' + target + ' they wanted. Their average is ' + now + ' now. Celebrate it. '
  + (past ? 'They’re already past it, so the food target is back at what they use. ' : 'Now they can eat as much as they use, so offer that change. Never suggest ' + (losing ? 'less' : 'more') + ' food. ')
  + 'Then close the goal as reached with finish_goal and ask what’s next: staying there, getting stronger, or something new.' + (losing ? ' The first kilo that comes back is water and food.' : '');

// Goals whose date has gone by without anyone closing them.
export function datePassed(goals, now) {
  const today = dayKey(now);
  return goals.filter(({ plan }) => plan.by && plan.by < today && !plan.phases)
    .map(({ text, plan }) => 'The date for “' + text + '”, ' + plan.by + ', has passed. Ask kindly how it went. Then close it with finish_goal, or agree on a new date and save the goal again. Don’t push harder to make up for it.');
}
