// After months of eating less, a week or two at maintenance. It doesn't make fat loss faster, but it makes a long diet easier to keep up.
import { dietBreakOn } from './breaks.mjs';
import { coachingContext, coachProfile, hidesNumbers, liveGoals } from './coaching.mjs';
import { dayKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';

// Weigh-ins right after a break mostly show water and food, so food suggestions wait.
export const nearDietBreak = (state, day) => state.log.breaks.some(({ kind, from, until }) => kind === 'diet' && from <= day && dayNumber(day) - dayNumber(until) <= 14);

export function dietBreakDue(state, now, tired = false) {
  const today = dayKey(now);
  const [goal] = liveGoals(state);
  const { limits } = coachingContext(state);
  if (!(goal?.plan.calories < 0) || limits.foodHold || limits.underweight || hidesNumbers(state) || dietBreakOn(state, today)) return null;
  const { breaks, meals, weights } = state.log;
  if (breaks.some(({ kind, from }) => kind === 'diet' && from > today)) return null;
  // Being ill or away for a week or more was a break from the diet too.
  const rested = breaks.filter(({ kind, from, until }) => until < today && (kind === 'diet' || (kind !== 'easy' && dayNumber(until) - dayNumber(from) >= 6))).map(({ until }) => until);
  const since = [goal.dietSince ?? goal.startedOn, ...rested].sort().at(-1);
  const weeks = Math.floor((dayNumber(today) - dayNumber(since)) / 7);
  if (weeks < (tired ? 8 : 12)) return null;
  // Only for someone who has really been at it.
  const lately = day => dayNumber(today) - dayNumber(day) <= 28;
  if (weights.filter(({ day }) => lately(day)).length < 4 && new Set(meals.filter(({ day }) => lately(day)).map(({ day }) => day)).size < 8) return null;
  const { targetWeight } = goal.plan;
  if (targetWeight && state.details.weight <= targetWeight * 1.02) return null;
  return {
    weeks, until: dayFromNumber(dayNumber(today) + 13),
    why: weeks + ' weeks of eating less' + (tired ? ', and it’s getting hard' : '') + '. Two weeks at maintenance make a long diet easier to keep up. They lose about as much fat in the end, and training usually feels better.',
    expect: 'The scale goes up by about a kilo within days. That’s water and food, not fat, and it goes again.',
  };
}

export const dietBreakNote = (state, day) => {
  const now = dietBreakOn(state, day);
  return now && liveGoals(state)[0]?.plan.calories < 0 ? { dietBreak: { until: now.until, why: 'They eat at maintenance until then, and the goal goes on afterwards by itself. A kilo or so more on the scale is water and food.' } } : {};
};
