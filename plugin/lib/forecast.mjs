import { coachNow } from './clock.mjs';
import { cardioHistory, cardioStep, clock, isOffDay, reachOf, timeFor } from './cardio.mjs';
import { hidesNumbers, liveGoals } from './coaching.mjs';
import { liftsOf } from './lift-goals.mjs';
import { resultsOf } from './results.mjs';
import { repSets } from './logging.mjs';
import { cardioKind, dayKey, exerciseKey } from './planner.js';
import { raceEstimate } from './run-week.mjs';
import { believable, bodyShare, convert, dayFromNumber, dayNumber, estimatedMax, strengthHistory, weightTrend } from './progress.js';

const one = value => Math.round(value * 10) / 10;

// The straight line that fits the points best, as change per week and where it is today.
function trendOf(points, today) {
  const at = points.map(({ day }) => dayNumber(day) - today);
  const middle = at.reduce((sum, value) => sum + value, 0) / at.length;
  const mean = points.reduce((sum, { value }) => sum + value, 0) / points.length;
  const spread = at.reduce((sum, value) => sum + (value - middle) ** 2, 0);
  const slope = spread ? points.reduce((sum, { value }, index) => sum + (at[index] - middle) * (value - mean), 0) / spread : 0;
  return slope * 7;
}

function verdict(needed, left) {
  if (left === null) return 'no date';
  if (left <= 0) return 'date passed';
  return needed <= left * 0.85 ? 'on track' : needed <= left * 1.1 ? 'tight' : 'too soon';
}

function answer(goal, today, needed, details) {
  const left = goal.plan.by ? (dayNumber(goal.plan.by) - today) / 7 : null;
  return {
    goal: goal.text, by: goal.plan.by, ...details, verdict: verdict(needed, left),
    ...(needed > 260 ? {} : { likelyBy: dayFromNumber(today + Math.ceil(needed * 7)) }),
  };
}

// A sprint is about tenths of a second, and those come slowly.
function sprintForecast({ text: name, plan: { by, cardio: { distanceKm, minutes } } }, sessions) {
  const metres = Math.round(distanceKm * 1000) + ' m';
  const wanted = minutes ? Math.round(minutes * 600) / 10 : null;
  const times = sessions.map(session => timeFor(session, distanceKm)).filter(Boolean);
  const base = { goal: name, by, target: metres + (wanted ? ' in ' + wanted + ' seconds' : '') };
  if (!times.length) return { ...base, verdict: 'unknown', why: 'There’s no time for ' + metres + ' yet. One all-out try after a long warm-up gives something to judge.' };
  const best = Math.round(Math.min(...times) * 10) / 10;
  const now = best + ' seconds';
  if (!wanted || best <= wanted) return { ...base, now, verdict: 'reached' };
  const share = Math.round((1 - wanted / best) * 100);
  return { ...base, now, verdict: 'unknown', why: 'That’s about ' + Math.max(1, share) + '% faster than now. Someone new to sprinting often gains 3 to 5% in a few months, and after that it’s tenths a year.' + (share > 6 ? ' So agree on a step in between first, such as ' + Math.round(best * 0.96 * 10) / 10 + ' seconds.' : ' With regular sprinting and strength work, that’s realistic.') };
}

// How far someone gets who hasn't logged anything: a beginner, and a person with some training behind them.
const starts = { running: [2, 5], walking: [5, 10], cycling: [10, 30], swimming: [0.1, 0.4] };
const startOf = (activity, experience) => starts[cardioKind(activity)]?.[experience === 'new' ? 0 : 1] ?? 0;
function weeksTo(reach, enough, activity, distanceKm) {
  let weeks = 0;
  for (; reach < enough; weeks += 1) reach = Math.max(reach * 1.1, reach + (distanceKm ? cardioStep(activity) : 2));
  return weeks;
}

function cardioForecast(state, goal, today) {
  const { activity, distanceKm, minutes } = goal.plan.cardio;
  const wanted = distanceKm ?? minutes;
  if (!wanted) return null;
  const sessions = cardioHistory(state.log.workouts, activity).filter(session => !session.off && today - dayNumber(session.day) <= 42);
  if (distanceKm < 0.4 && cardioKind(activity) === 'running') return sprintForecast(goal, sessions);
  const size = session => (distanceKm ? session.longestKm : session.longestSeconds / 60);
  const longest = Math.max(0, ...sessions.map(size));
  const unit = distanceKm ? 'km' : 'minutes';
  const target = activity + ' ' + wanted + ' ' + unit + (distanceKm && minutes ? ' in ' + clock(minutes * 60) : '');
  // For long races, about 80% of the distance in training is enough.
  const enough = distanceKm >= 15 ? distanceKm * 0.8 : wanted;
  if (!longest) {
    const { minutes: timed, guess } = distanceKm ? reachOf(state.log.workouts, activity, dayFromNumber(today)) : {};
    const from = guess ?? (distanceKm ? startOf(activity, goal.plan.experience) : 0);
    const weeks = from ? weeksTo(from, enough, activity, distanceKm) : 0;
    const base = { goal: goal.text, by: goal.plan.by, target };
    if (guess >= enough) return { ...base, now: 'about ' + timed + ' minutes, roughly ' + guess + ' km', verdict: 'close', why: 'They save only the time, so the distance is a guess. Ask how far their next one was.' };
    if (guess) return answer(goal, today, weeks, { target, now: 'about ' + timed + ' minutes, roughly ' + guess + ' km', why: 'They save only the time, so the distance is a guess. Ask for the distance of the next one. Safe growth is about 10% a week, which takes about ' + weeks + ' weeks from there.' });
    if (timed) return { ...base, now: 'about ' + timed + ' minutes', verdict: 'unknown', why: 'They save only the time. Ask for the distance of the next one to judge it.' };
    // Even without a single one logged, a marathon in three weeks is too soon, and they should hear it now.
    if (from && goal.plan.by && verdict(weeks, (dayNumber(goal.plan.by) - today) / 7) === 'too soon') {
      return answer(goal, today, weeks, { target, why: 'Nothing recent is logged, so ask what they can do now. ' + (goal.plan.experience === 'new' ? 'From zero' : 'From about ' + from + ' km') + ', building up safely takes about ' + weeks + ' weeks. If they aren’t already close to that distance, say it kindly and clearly before planning: a shorter distance at the same event, a later date, or walking most of it without a target time. Never speed the training up to make the date.' });
    }
    return { ...base, verdict: 'unknown', why: 'Nothing recent is logged. After the first one or two there’s something to judge.' };
  }
  if (longest >= enough) {
    const paced = sessions.filter(session => session.distanceKm && session.seconds && session.longestKm >= enough).map(session => session.seconds / session.distanceKm * distanceKm);
    const guess = distanceKm && minutes && cardioKind(activity) === 'running' ? raceEstimate(sessions, distanceKm) : null;
    if (distanceKm && minutes && !(Math.min(...paced) <= minutes * 60)) {
      return { goal: goal.text, by: goal.plan.by, target, now: one(longest) + ' km' + (paced.length ? ', at a pace of about ' + clock(Math.min(...paced)) + ' for the full distance' : ''), ...(guess ? { estimate: 'about ' + clock(guess) + ' in a race today, from their best recent run' } : {}), verdict: 'distance reached', why: 'The distance is there. The time is what’s left.' + (guess ? ' The estimate is rough, and it comes down as they get faster.' : ' Ask for the time of their next run to judge it.') };
    }
    if (longest < wanted) return { goal: goal.text, by: goal.plan.by, target, now: one(longest) + ' ' + unit, verdict: 'ready', why: 'That’s enough training to do the full distance on the day.' };
    return { goal: goal.text, by: goal.plan.by, target, now: one(longest) + ' ' + unit, verdict: 'reached' };
  }
  // After two weeks off, the old best isn't the starting point.
  const weeks = weeksTo(today - dayNumber(sessions.at(-1).day) >= 14 ? longest * 0.7 : longest, enough, activity, distanceKm);
  return answer(goal, today, weeks, { target, now: one(longest) + ' ' + unit, why: 'Safe growth is about 10% a week, which takes about ' + weeks + ' weeks' + (enough < wanted ? ' to reach ' + one(enough) + ' km in training, enough for the race' : '') + '.' });
}

// For a first pull-up or 50 push-ups, the most reps in one set is what counts.
function repsForecast(state, goal, today, { exercise, reps }) {
  const target = reps > 1 ? reps + ' ' + exercise.toLowerCase() + ' in one set' : 'one ' + exercise.toLowerCase().replace(/s$/, '');
  const count = value => value + (value === 1 ? ' rep' : ' reps');
  const base = { goal: goal.text, by: goal.plan.by, target };
  const best = new Map();
  for (const { day, exercises } of state.log.workouts.filter(workout => !isOffDay(workout))) {
    for (const { name, sets } of exercises) if (exerciseKey(name) === exerciseKey(exercise)) best.set(day, Math.max(best.get(day) ?? 0, ...sets.map(set => set.reps ?? 0)));
  }
  const all = [...best].map(([day, value]) => ({ day, value })).filter(({ value }) => value);
  const points = all.filter(({ day }) => today - dayNumber(day) <= 84);
  if (all.some(({ day, value }) => value >= reps && day >= goal.startedOn)) return { ...base, now: count(Math.max(...all.map(({ value }) => value))), verdict: 'reached' };
  if (!points.length) return { ...base, verdict: 'unknown', why: reps <= 2 ? 'They haven’t logged one yet. The sessions build up to it, so ask them to try one every two weeks or so.' : 'It isn’t logged lately, so there’s nothing to judge yet. Ask how many they can do now.' };
  const now = Math.max(...points.filter(({ day }) => dayNumber(day) >= dayNumber(points.at(-1).day) - 21).map(({ value }) => value));
  if (points.length < 4 || dayNumber(points.at(-1).day) - dayNumber(points[0].day) < 21) return { ...base, now: count(now), verdict: 'unknown', why: 'It takes at least four sessions over three weeks to see how fast this goes up.' };
  const rate = trendOf(points, today);
  if (rate <= 0.05) return { ...base, now: count(now), verdict: 'not moving', why: 'The reps haven’t gone up lately. More sets on more days, each stopping one short of the limit, usually gets it moving.' };
  return answer(goal, today, Math.max(0.5, (reps - now) / rate * 1.25), { target, now: count(now), why: 'Going up about ' + one(rate) + ' reps a week. Progress slows with time, and that’s allowed for.' });
}

function liftForecast(state, goal, today, lift) {
  if (!lift.weight) return repsForecast(state, goal, today, lift);
  const { exercise, weight, unit, reps } = lift;
  const target = exercise + ' ' + weight + ' ' + unit + (reps > 1 ? ' x ' + reps : '');
  const history = strengthHistory(repSets(state.log.workouts.filter(workout => !isOffDay(workout)), state.details.weight)).find(({ key }) => key === exerciseKey(exercise));
  const points = (history && history.unit !== 'reps' ? history.points : []).filter(({ day }) => today - dayNumber(day) <= 84).map(point => ({ ...point, value: convert(point.value, history.unit, unit) }));
  const carried = convert((state.details.weight ?? 0) * bodyShare(exercise), 'kg', unit);
  const wanted = estimatedMax({ weight, reps, carried });
  if (!points.length) return { goal: goal.text, by: goal.plan.by, target, verdict: 'unknown', why: 'This lift isn’t logged lately, so there’s nothing to judge yet.' };
  const best = Math.max(...points.filter(({ day }) => today - dayNumber(day) <= 42).map(({ value }) => value), points.at(-1).value);
  const now = 'about ' + one(best / wanted * 100) + '% of the way there';
  const lifted = repSets(state.log.workouts).some(set => exerciseKey(set.exercise) === exerciseKey(exercise) && set.reps >= reps && convert(set.weight, set.unit, unit) >= weight - 0.01);
  if (lifted) return { goal: goal.text, by: goal.plan.by, target, verdict: 'reached', why: 'They’ve lifted it. Celebrate, then ask what’s next.' };
  if (best >= wanted) return { goal: goal.text, by: goal.plan.by, target, now: 'an estimated max of ' + one(best) + ' ' + unit, verdict: 'within reach', why: 'By estimate. It counts once they’ve lifted it.' };
  if (points.length < 4 || dayNumber(points.at(-1).day) - dayNumber(points[0].day) < 21) return { goal: goal.text, by: goal.plan.by, target, now, verdict: 'unknown', why: 'It takes at least four sessions over three weeks to see how fast this lift is going up.' };
  const rate = trendOf(points, today);
  if (rate <= wanted * 0.0005) return { goal: goal.text, by: goal.plan.by, target, now, verdict: 'not moving', why: 'This lift hasn’t gone up lately, so at this pace it won’t get there. Something in the training, food, or sleep has to change.' };
  // Progress slows down, so allow a quarter more time than a straight line says.
  const weeks = (wanted - best) / rate * 1.25;
  return answer(goal, today, weeks, { target, now, why: 'Going up about ' + one(rate) + ' ' + unit + ' a week by estimate. Progress slows with time, and that’s allowed for.' });
}

function weightForecast(state, goal, today) {
  const target = goal.plan.targetWeight;
  const weights = believable(state.log.weights);
  const unit = weights.at(-1)?.unit ?? 'kg';
  const show = kg => one(convert(kg, 'kg', unit)) + ' ' + unit;
  const trend = weightTrend(weights, 'kg').filter(({ day }) => today - dayNumber(day) <= 28);
  const now = trend.at(-1)?.value ?? state.details.weight;
  const base = { goal: goal.text, by: goal.plan.by, target: show(target) };
  if (!now) return { ...base, verdict: 'unknown', why: 'There’s no current body weight. Ask for a weigh-in.' };
  const started = weights.find(({ day }) => day >= goal.startedOn)?.kg ?? now;
  const losing = target < started;
  if (losing ? now <= target : now >= target) return { ...base, now: show(now), verdict: 'reached' };
  const gap = Math.abs(now - target);
  // Losing up to 1% a week keeps muscle, and gaining faster than 0.5% is mostly fat. Plan for a bit under that.
  const steady = now * (losing ? 0.0075 : 0.0035);
  const fastest = now * (losing ? 0.01 : 0.005);
  const left = goal.plan.by ? (dayNumber(goal.plan.by) - today) / 7 : null;
  const measured = trend.length >= 4 && dayNumber(trend.at(-1).day) - dayNumber(trend[0].day) >= 13 ? trendOf(trend, today) * (losing ? -1 : 1) : null;
  const facts = { now: show(now), ...(left > 0 ? { neededPerWeek: show(gap / left) } : {}), ...(measured === null ? {} : { actualPerWeek: (measured < 0 ? '-' : '') + show(Math.abs(measured)) }) };
  if (left > 0 && gap / left > fastest) {
    return { ...base, ...facts, verdict: 'too soon', likelyBy: dayFromNumber(today + Math.ceil(gap / steady * 7)), why: 'That needs a faster change than is healthy. A steady pace gets there later. Never speed it up with a bigger deficit.' };
  }
  if (measured === null) return { ...base, ...facts, verdict: left === null ? 'no date' : left <= 0 ? 'date passed' : 'possible', likelyBy: dayFromNumber(today + Math.ceil(gap / steady * 7)), why: 'Possible at a healthy pace. A few weigh-ins over two weeks will show whether it’s happening.' };
  if (measured <= 0) return { ...base, ...facts, verdict: left <= 0 && left !== null ? 'date passed' : 'not moving', why: 'The weekly average isn’t moving towards it yet.' };
  const result = answer(goal, today, gap / Math.min(measured, fastest), { target: show(target), ...facts, why: 'From the weekly average of the last four weeks.' });
  // The date itself is fine, only the current pace isn't.
  return result.verdict === 'too soon' ? { ...result, verdict: 'behind', why: 'The date is possible at a healthy pace, but the last four weeks were slower than that.' } : result;
}

// The person's own measure, such as fingertips to floor.
function resultForecast(state, goal, today) {
  const { name, unit, target, lessIsBetter } = goal.plan.measure;
  if (target === undefined) return null;
  const sign = lessIsBetter ? -1 : 1;
  const points = resultsOf(state, goal).map(entry => ({ ...entry, value: entry.value * sign }));
  const base = { goal: goal.text, by: goal.plan.by, target: name + ' ' + target + ' ' + unit };
  if (!points.length) return { ...base, verdict: 'unknown', why: 'Nothing is measured yet. Measure it once now, then every week or two.' };
  const now = points.at(-1).value;
  const gap = target * sign - now;
  const shown = one(now * sign) + ' ' + unit;
  if (gap <= 0) return { ...base, now: shown, verdict: 'reached' };
  const recent = points.filter(({ day }) => today - dayNumber(day) <= 84);
  if (recent.length < 3 || dayNumber(recent.at(-1).day) - dayNumber(recent[0].day) < 14) return { ...base, now: shown, verdict: 'unknown', why: 'It takes at least three measurements over two weeks to see a trend.' };
  const rate = trendOf(recent, today);
  if (rate <= gap * 0.005) return { ...base, now: shown, verdict: 'not moving', why: 'It hasn’t improved lately. Change the practice, or do it more often.' };
  return answer(goal, today, gap / rate * 1.25, { target: base.target, now: shown, why: 'Improving by about ' + one(rate) + ' ' + unit + ' a week. Progress slows with time, and that’s allowed for.' });
}

// Whether each number in the live goals is realistic by its date, from what's actually logged.
const forecastsFor = (state, now) => {
  const today = dayNumber(dayKey(now));
  const quiet = hidesNumbers(state);
  return liveGoals(state).map(goal => ({ goal, forecasts: [
    goal.plan.cardio && cardioForecast(state, goal, today),
    ...liftsOf(goal.plan).map(lift => liftForecast(state, goal, today, lift)),
    goal.plan.targetWeight && !quiet && weightForecast(state, goal, today),
    goal.plan.measure && resultForecast(state, goal, today),
  ].filter(Boolean) }));
};
export const getForecast = (state, now = coachNow()) => forecastsFor(state, now).flatMap(({ forecasts }) => forecasts);

// Goals that are done or whose date has gone by, so the coach can celebrate or ask how it went.
export const goalsToClose = (state, now = coachNow()) => forecastsFor(state, now).flatMap(({ goal, forecasts }) => {
  if (forecasts.length && forecasts.every(({ verdict }) => verdict === 'reached')) return [{ goalId: goal.id, text: goal.text, why: 'reached' }];
  return goal.plan.by && goal.plan.by < dayKey(now) ? [{ goalId: goal.id, text: goal.text, why: goal.plan.event ? 'the event was on ' + goal.plan.by : 'the date was ' + goal.plan.by }] : [];
});
