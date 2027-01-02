import { coachNow } from './clock.mjs';
import { neglectedAreas } from './balance.mjs';
import { cardioProgress, isOffDay } from './cardio.mjs';
import { dailyAverages } from './daily.mjs';
import { coachProfile, coachingContext, liveGoals, hidesNumbers, hiddenNumbers } from './coaching.mjs';
import { getForecast } from './forecast.mjs';
import { describeSet, repSets } from './logging.mjs';
import { measurementChanges } from './measurements.mjs';
import { gymOnly } from './schedule.mjs';
import { setsPerMuscle } from './muscle-sets.mjs';
import { allRecords } from './records.mjs';
import { countsFood } from './food-guide.mjs';
import { timedProgress } from './timed.mjs';
import { resultChanges } from './results.mjs';
import { calorieTarget, dayKey, exerciseKey, proteinTarget } from './planner.js';
import { believable, between, bodyShare, calorieAverage, calorieDays, convert, dayFromNumber, dayNumber, isAssisted, strengthHistory, weightTrend } from './progress.js';
import { integer, object, problem, text, tool } from './schema.mjs';

export const progressTools = [
  tool('get_progress', 'Show how far the user has come: lifts and cardio then and now, training days, body weight, food, habits, and milestones. Pass exercise for the history of that lift or activity.',
    object({ weeks: integer(1, 520), exercise: text(80) })),
];
progressTools[0].annotations.readOnlyHint = true;

const one = value => Math.round(value * 10) / 10;
const setOn = ({ day, set }) => ({ day, set: describeSet({ weight: set.weight, reps: set.reps }, set.unit) });

// Their own body is most of the work in these, so going from 4 to 14 kg in the hands isn't three times as strong.
const bodyPart = name => bodyShare(name) || (/\bleg (?:press|curl|extension)|\bmachine\b|\bseated\b/i.test(name) ? 0 : /\b(?:split squats?|lunges?|step[- ]?ups?|pistols?|calf|goblet|single[- ]leg|one[- ]leg|back extensions?|glute bridges?|cossack|sit[- ]?ups?)\b/i.test(name) ? 0.75 : 0);

function thenAndNow({ name, unit, points }, bodyKg) {
  const first = points[0];
  const now = points.at(-1);
  const best = points.reduce((top, point) => (point.value > top.value ? point : top));
  if (isAssisted(name) && unit !== 'reps') {
    const less = one(convert(first.set.weight, first.set.unit, now.set.unit) - now.set.weight);
    return { exercise: name, sessions: points.length, from: setOn(first), now: setOn(now), trend: less ? (less > 0 ? 'up' : 'down') : 'steady', change: less ? Math.abs(less) + ' ' + now.set.unit + (less > 0 ? ' less help' : ' more help') : 'same help' };
  }
  const change = now.value - first.value;
  const own = unit === 'reps' ? 0 : convert((bodyKg ?? 0) * bodyPart(name), 'kg', unit);
  // Without a body weight, or from a very small start, a percentage says something silly.
  const silly = unit !== 'reps' && ((bodyPart(name) && !own) || change > first.value + own);
  const heavier = one(convert(now.set.weight, now.set.unit, unit) - convert(first.set.weight, first.set.unit, unit));
  return {
    exercise: name, sessions: points.length, from: setOn(first), now: setOn(now), ...(best !== now && best !== first ? { best: setOn(best) } : {}),
    trend: Math.abs(change) < first.value * 0.01 ? 'steady' : change > 0 ? 'up' : 'down',
    change: unit === 'reps' ? change + ' reps' : silly && heavier ? Math.abs(heavier) + ' ' + unit + (heavier > 0 ? ' heavier' : ' lighter') : Math.abs(one(change / (first.value + own) * 100)) + '% ' + (change < 0 ? 'weaker' : 'stronger') + ' by estimate',
  };
}

export function getProgress(state, args, now = coachNow()) {
  const found = problem(progressTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { weeks = 12, exercise } = args;
  const today = dayKey(now);
  const { workouts, meals, ticks } = state.log;
  const weights = believable(state.log.weights);
  const start = dayFromNumber(dayNumber(today) - weeks * 7 + 1);
  const inRange = ({ day }) => day >= start && day <= today;
  // Bad days count as training, but not as a sign of strength.
  const normal = workouts.filter(workout => inRange(workout) && !isOffDay(workout));
  const lifts = strengthHistory(repSets(normal, state.details.weight));

  if (exercise) {
    const lift = lifts.find(({ key }) => key === exerciseKey(exercise));
    const [cardio] = lift ? [] : cardioProgress(state, normal, exercise);
    if (cardio) return { weeks, ...cardio };
    if (!lift) return { exercise, weeks, sessions: 0, missing: ['No normal sessions of this exercise in the last ' + weeks + ' weeks.'] };
    return { weeks, ...thenAndNow(lift, state.details.weight), history: lift.points.slice(-30).map(setOn) };
  }

  const profile = coachProfile(state);
  const quiet = hidesNumbers(state);
  const trained = [...new Set(workouts.filter(inRange).map(({ day }) => day))].sort();
  // Someone who started two weeks ago shouldn't be averaged over twelve.
  const firstDay = [trained[0], ...meals.filter(inRange).slice(0, 1).map(({ day }) => day)].filter(Boolean).sort()[0];
  const span = trained.length ? Math.max(1, (dayNumber(today) - dayNumber(trained[0]) + 1) / 7) : 0;
  const cardio = cardioProgress(state, normal);
  const compared = lifts.filter(({ points }) => points.length > 1).map(lift => thenAndNow(lift, state.details.weight));

  const trend = quiet ? [] : between(weightTrend(weights, weights.at(-1)?.unit), start, today);
  const [from, to] = [trend[0], trend.at(-1)];
  const days = quiet ? [] : between(calorieDays(meals.map(meal => (meal.partial ? { ...meal, calories: null } : meal)), today), start, today);
  const eaten = calorieAverage(days);
  const proteinDays = new Map();
  for (const { day, protein } of quiet ? [] : meals.filter(meal => inRange(meal) && meal.day < today)) {
    proteinDays.set(day, protein === null || proteinDays.get(day) === null ? null : (proteinDays.get(day) ?? 0) + protein);
  }
  const protein = [...proteinDays.values()].filter(value => value !== null);
  const goalTicks = ticks.filter(tick => liveGoals(state).some(({ id }) => id === tick.goalId) && inRange(tick));
  const { plan, limits, notices } = coachingContext(state);

  return {
    weeks, from: start, goal: profile.goal || null, firstLogged: firstDay ?? null,
    training: { days: trained.length, perWeek: span ? one(trained.length / span) : 0, planned: profile.workoutDays },
    lifts: compared.sort((first, second) => second.sessions - first.sessions).slice(0, 10),
    ...(setsPerMuscle(state, now, 4) ? { setsPerMuscle: setsPerMuscle(state, now, Math.min(4, Math.max(1, Math.ceil(span)))) } : {}),
    forecast: getForecast(state, now),
    cardio,
    bodyWeight: from && dayNumber(to.day) - dayNumber(from.day) >= 7
      ? { fromAverage: one(from.value), nowAverage: one(to.value), change: one(to.value - from.value), unit: weights.at(-1).unit, since: from.day } : null,
    food: !countsFood(state) ? null : eaten.days || protein.length ? {
      daysWithFullCalories: eaten.days, averageCalories: eaten.days ? Math.round(eaten.average) : null, targetCalories: calorieTarget(profile)?.calories ?? null,
      averageProtein: protein.length ? Math.round(protein.reduce((sum, value) => sum + value, 0) / protein.length) : null, targetProtein: limits.foodHold && !profile.proteinOverride ? null : proteinTarget(profile),
    } : null,
    daily: { firstTwoWeeks: dailyAverages(state, start, dayFromNumber(dayNumber(start) + 13), today), lastTwoWeeks: dailyAverages(state, dayFromNumber(dayNumber(today) - 14), today) },
    ...(timedProgress(workouts.filter(inRange)).length ? { timed: timedProgress(workouts.filter(inRange)) } : {}),
    records: allRecords(state, workouts), results: resultChanges(state, start, today), finishedGoals: state.goals.filter(({ finished }) => finished).map(({ text: words, startedOn, finished }) => ({ text: words, startedOn, ...finished })),
    measurements: measurementChanges(state, start, today), neglected: neglectedAreas(state, limits.blockedGroups, now),
    habits: (plan?.habits ?? []).map(label => ({ label, days: goalTicks.filter(tick => tick.kind === 'habit' && tick.label === label).length })),
    milestonesDone: goalTicks.filter(({ kind }) => kind === 'milestone').map(({ label, day }) => ({ label, day })),
    missing: [
      ...(compared.length || cardio.length ? [] : ['No exercise has two normal sessions in this period yet, so strength can’t be compared.']),
      ...(quiet || (from && dayNumber(to.day) - dayNumber(from.day) >= 7) ? [] : ['There aren’t weigh-ins at least a week apart, so there’s no weight trend.']),
    ],
    notices: quiet ? [...notices, hiddenNumbers] : notices,
  };
}
