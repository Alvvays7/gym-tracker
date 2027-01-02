// How much they really use, from what they ate and what the scale did. The formula can be a few hundred kcal off, and this isn't, as long as they log the same way.
import { coachNow } from './clock.mjs';
import { cycleToday } from './periods.mjs';
import { calorieTarget, dayKey } from './planner.js';
import { believable, calorieDays, dayFromNumber, dayNumber, weightLine } from './progress.js';
import { date, integer, list, number, object } from './schema.mjs';

export const storedNeeds = list(object({ day: date, calories: integer(600, 8000), share: number(0.5, 1.6) }, ['day', 'calories', 'share']), 0, Infinity);
export const needsShare = state => state.log?.needs?.at(-1)?.share ?? 1;

// A kilo of body weight holds about 7,700 kcal.
const perKilo = 7700;
const mean = values => values.reduce((all, value) => all + value, 0) / values.length;
const fifty = value => Math.round(value / 50) * 50;

// What the formula says without any plan, for the same body and training.
const formula = profile => calorieTarget({ ...profile, calorieOverride: '', prescribed: false, needsShare: 1, foodHold: false, leastCalories: 0, plan: { ...profile.plan, calories: 0 } })?.calories ?? null;

// A kilo or more that came on, or went, within days and stayed is water or another scale. What the weight does before and after it says more.
function withoutStep(weighed) {
  const points = weighed.map(({ day, kg }) => ({ x: dayNumber(day), kg }));
  const fit = on => {
    const groups = [points.filter(({ x }) => x < on), points.filter(({ x }) => x >= on)].filter(({ length }) => length);
    const centred = groups.map(group => { const [x, y] = [mean(group.map(point => point.x)), mean(group.map(({ kg }) => kg))]; return { x, y, points: group.map(point => [point.x - x, point.kg - y]) }; });
    const all = centred.flatMap(group => group.points);
    const spread = all.reduce((sum, [x]) => sum + x * x, 0);
    const daily = spread ? all.reduce((sum, [x, y]) => sum + x * y, 0) / spread : 0;
    const off = all.reduce((sum, [x, y]) => sum + (y - daily * x) ** 2, 0);
    const jump = centred.length > 1 ? centred[1].y - centred[0].y - daily * (centred[1].x - centred[0].x) : 0;
    return { daily, off, jump };
  };
  const plain = fit(-Infinity);
  let best = null;
  for (let on = points[0].x + 5; on <= points.at(-1).x; on += 1) {
    if (points.filter(({ x }) => x < on && x >= on - 10).length < 3 || points.filter(({ x }) => x >= on && x < on + 7).length < 2) continue;
    const found = fit(on);
    if (!best || found.off < best.off) best = found;
  }
  const clear = best && points.length > 8 && Math.abs(best.jump) >= Math.max(0.7, points[0].kg * 0.009) && (plain.off - best.off) / (best.off / (points.length - 3)) >= 10;
  return clear ? best : null;
}

export function realNeeds(state, profile, now = coachNow()) {
  if (!profile.goal || profile.foodHold || profile.feeding || profile.notCounting) return null;
  const estimate = formula(profile);
  if (!estimate) return null;
  const today = dayNumber(dayKey(now));
  const meals = state.log.meals.map(meal => (meal.partial ? { ...meal, calories: null } : meal));
  const all = calorieDays(meals, dayFromNumber(today)).filter(({ complete }) => complete);
  const goal = state.goals.find(({ id }) => id === state.activeGoalId);
  // The first week of eating differently is mostly water.
  const settled = [profile.foodSince, goal?.startedOn].filter(Boolean).map(day => dayNumber(day) + 7);
  // The last week against a week some weeks earlier. Whole cycles between them keep the water before a period out of it.
  const cycles = cycleToday(state, now)?.length ?? (state.details.sex === 'female' ? 28 : null);
  const least = cycles ?? 21;
  const room = Math.min(63, today - Math.max(0, ...settled)) - 6;
  const between = cycles ? Math.floor(room / least) * least : room;
  if (between < least) return null;
  const from = today - between - 6;
  if (state.log.breaks.some(({ kind, from: start, until }) => ['sick', 'away'].includes(kind) && dayNumber(until) >= from && dayNumber(start) < today)) return null;
  // Food counts from the middle of the first week to the middle of the last one.
  const eaten = all.filter(({ day }) => dayNumber(day) >= from + 3 && dayNumber(day) < Math.min(today, from + 3 + between));
  const weekends = eaten.filter(({ day }) => [0, 6].includes(new Date(day + 'T12:00').getDay())).length;
  // Days that aren't logged are often the bigger ones.
  if (eaten.length < between * 0.75 || weekends < between / 7) return null;
  const weights = believable(state.log.weights);
  const weighed = weights.filter(({ day }) => dayNumber(day) >= from && dayNumber(day) <= today);
  const week = end => weights.filter(({ day }) => dayNumber(day) <= end && dayNumber(day) > end - 7).map(({ kg }) => kg);
  const [last, first] = [week(today), week(today - between)];
  if (last.length < 3 || first.length < 3) return null;
  const line = weightLine(weighed);
  // Without a cycle to think of, every weigh-in counts, not only the first and last week.
  const daily = cycles ? (mean(last) - mean(first)) / between : line.daily;
  const scatter = line.wobble * Math.sqrt(weighed.reduce((sum, { day }) => sum + (dayNumber(day) - mean(weighed.map(entry => dayNumber(entry.day)))) ** 2, 0));
  const wobble = cycles ? scatter * Math.sqrt(1 / last.length + 1 / first.length) / between : line.wobble;
  const average = mean(eaten.map(({ calories }) => calories));
  const used = needsShare(state);
  const plainShare = (average - daily * perKilo) / estimate;
  const step = withoutStep(weighed);
  const steadyShare = step ? (average - (cycles ? daily - step.jump / between : step.daily) * perKilo) / estimate : plainShare;
  // When the jump is all there is to it, nothing is known yet.
  if ((plainShare - used) * (steadyShare - used) <= 0) return null;
  const share = Math.abs(steadyShare - used) < Math.abs(plainShare - used) ? steadyShare : plainShare;
  // Water alone can look like a few hundred kcal. Say nothing until the difference is clearly more than that.
  if (Math.abs(share - used) < Math.max(used === 1 ? 0.06 : 0.08, 3 * wobble * perKilo / estimate)) return null;
  const facts = { averageEaten: Math.round(average), perWeekKg: Math.round(daily * 70) / 10, days: between };
  // So far off means the log is missing food or the details are wrong.
  if (share < 0.65 || share > 1.4) return { ...facts, doubtful: true, why: 'By their log they’d use about ' + fifty(share * estimate) + ' kcal a day, and the estimate is ' + fifty(estimate * used) + '. That’s too far apart to be right. Check their height, weight, and activity, and ask what isn’t logged, such as drinks, oil, and snacks.' };
  const rounded = Math.round(share * 100) / 100;
  const target = calorieTarget({ ...profile, needsShare: rounded })?.calories ?? null;
  return {
    ...facts, share: rounded, calories: fifty(share * estimate), estimate: fifty(estimate * used), ...(profile.calorieOverride ? {} : { targetNow: calorieTarget(profile)?.calories ?? null, targetThen: target }),
    why: 'They ate about ' + fifty(average) + ' kcal a day and ' + (Math.abs(daily * 7) < 0.05 ? 'stayed the same' : (daily < 0 ? 'lost ' : 'gained ') + Math.abs(daily * 7).toFixed(1) + ' kg a week') + ' over ' + between + ' days, so they really use about ' + fifty(share * estimate) + ' kcal a day, not ' + fifty(estimate * used) + '.',
  };
}
