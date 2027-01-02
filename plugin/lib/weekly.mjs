import { coachNow } from './clock.mjs';
import { daysUntilCheckIn, feelings, mentionsPain, readChanges, reviewWeek, suggestChanges } from './check-in.js';
import { neglectedAreas } from './balance.mjs';
import { easyWeekDue } from './breaks.mjs';
import { bulkCheck, dietBreakDue, nearDietBreak } from './diet-break.mjs';
import { practiceOnly, practiceWeek } from './practice.mjs';
import { gymOnly } from './schedule.mjs';
import { datePassed } from './goal-weight.mjs';
import { setsPerMuscle } from './muscle-sets.mjs';
import { cardioWeeks, isOffDay } from './cardio.mjs';
import { dailyAverages, dailyTargets } from './daily.mjs';
import { coachingContext, coachProfile, foodOnly, gymDays, hidesNumbers, liveGoals, setPlan } from './coaching.mjs';
import { painInNote, seriousInNote } from './conditions.mjs';
import { countsFood } from './food-guide.mjs';
import { getForecast } from './forecast.mjs';
import { repSets } from './logging.mjs';
import { measurementChanges } from './measurements.mjs';
import { cycleToday, sameTimeLastCycle } from './periods.mjs';
import { comesDown, hardInARow } from './hard-weeks.mjs';
import { realNeeds } from './real-needs.mjs';
import { calorieTarget, dayKey } from './planner.js';
import { believable, calorieDays, convert, dayFromNumber, dayNumber, weekdayOf } from './progress.js';
import { choice, flag, list, number, object, problem, text, tool } from './schema.mjs';
import { daysInARow, stuckLifts } from './training.mjs';

const changeable = ['workoutDays', 'sets', 'rest', 'calories', 'calorieOverride'];
const answers = { feeling: choice(Object.keys(feelings)), note: text(600) };

export const weeklyTools = [
  tool('review_week', 'Review the past week: what they did, trends, stuck lifts, and small changes worth making. Ask how training felt first and pass feeling. Nothing is saved.', object(answers)),
  tool('finish_check_in', 'Save the weekly check-in after the user says which changes they want. Leave changes out for none. The limits are applied again here.',
    object({ ...answers, changes: list(object({ key: choice(changeable), to: number(-20, 7000) }, ['key', 'to']), 0, 4),
      useRealNeeds: { ...flag, description: 'True when they agree to go by the realNeeds that review_week showed, instead of the formula. False goes back to the formula.' } }, ['feeling'])),
];
weeklyTools[0].annotations.readOnlyHint = true;

// A sudden jump after steady loss is water, from salt, hard training, travel, or a period. Fat doesn't come back in a week.
function waterJump(entries, today) {
  const points = entries.map(({ day, kg }) => ({ ago: today - dayNumber(day), kg }));
  const recent = points.filter(({ ago }) => ago >= 0 && ago < 8);
  const before = points.filter(({ ago }) => ago >= 8 && ago <= 42);
  if (!recent.length || before.length < 4) return null;
  const mean = values => values.reduce((all, value) => all + value, 0) / values.length;
  const [x, y] = [mean(before.map(({ ago }) => ago)), mean(before.map(({ kg }) => kg))];
  const spread = before.reduce((all, { ago }) => all + (ago - x) ** 2, 0);
  // How much they lost each day before the jump, from the straight line through those days.
  const daily = spread && before.reduce((all, { ago, kg }) => all + (ago - x) * (kg - y), 0) / spread;
  if (Math.max(...before.map(({ ago }) => ago)) - Math.min(...before.map(({ ago }) => ago)) < 12 || daily * 7 < y * 0.001) return null;
  const latest = mean(recent.map(({ kg }) => kg));
  const jump = latest - (y - daily * (x - mean(recent.map(({ ago }) => ago))));
  return jump >= Math.max(0.7, y * 0.009) ? { jump, lost: daily * 7 } : null;
}

// The same jump one or two weeks later still makes the whole month look flat.
// A weekly average hides that the week is fine and two days undo it.
function weekendFood(meals, profile, { rate, target, halfLogged }, today) {
  const cut = profile.plan?.calories;
  if (!(cut < 0) || !target || halfLogged || profile.foodHold || profile.notCounting || (rate !== null && rate <= cut * 0.03 * 0.7)) return null;
  const days = calorieDays(meals, dayFromNumber(today)).filter(({ day, complete }) => complete && today - dayNumber(day) <= 28);
  const mean = list => list.reduce((all, { calories }) => all + calories, 0) / list.length;
  const pairs = [['Saturday', 'Sunday'], ['Friday', 'Saturday'], ['Thursday', 'Friday']].flatMap(names => {
    const on = days.filter(({ day }) => names.includes(weekdayOf(day)));
    const off = days.filter(({ day }) => !names.includes(weekdayOf(day)));
    return on.length >= 5 && off.length >= 8 ? [{ names, on, more: mean(on) - mean(off), rest: mean(off), high: mean(on) }] : [];
  });
  const most = pairs.sort((first, second) => second.more - first.more)[0];
  // One party isn't a habit.
  if (!most || most.more < Math.max(350, target * 0.15) || most.rest > target * 1.05 || mean(days) < target * 1.03 || most.on.filter(({ calories }) => calories > target * 1.1).length < most.on.length * 0.6) return null;
  const round = value => Math.round(value / 50) * 50;
  // Hardly eating all week is what makes the weekend so big.
  if (most.rest < target * 0.8) return 'The food swings a lot: about ' + round(most.rest) + ' kcal on most days, far under the target of ' + target + ', and about ' + round(most.high) + ' on ' + most.names.join('s and ') + 's. Eating that little is what makes the big days come, so the first change is eating more on the other days, up to the target, with a proper breakfast or lunch and enough protein. The weekend usually gets smaller by itself then. No blame, no skipped meals, and no extra training to make up for it. Ask kindly how the big days feel. If it’s eating without being able to stop, or they’re afraid of food or make themselves sick, report it with report_limit and leave all numbers alone.';
  return 'Most days fit the food target, at about ' + round(most.rest) + ' kcal. ' + most.names.join('s and ') + 's come to about ' + round(most.high) + ', and that takes back much of what the other days save. Nothing is wrong with the other days, so don’t make them stricter without asking. Let them pick: plan the one meal or evening that matters most and keep the rest of those days normal, watch the drinks and snacks, or eat about ' + Math.min(200, round((mean(days) - target) * 7 / 5)) + ' kcal less on the other five and keep the weekends freer. No blame, and no skipped meals to make up for it.';
}

// Water that came on in a holiday goes again in the two or three weeks after it, and then it looks like losing far too fast.
// It is water when they're now about where they would be without the jump.
function waterLeaving(entries, today) {
  const points = entries.map(({ day, kg }) => ({ ago: today - dayNumber(day), kg }));
  const mean = values => values.reduce((all, value) => all + value, 0) / values.length;
  const latest = points.filter(({ ago }) => ago >= 0 && ago < 7);
  if (!latest.length) return null;
  for (const back of [11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33]) {
    const then = points.filter(({ ago }) => ago >= back && ago < back + 7);
    const before = points.filter(({ ago }) => ago >= back + 7 && ago <= back + 45);
    if (!then.length || before.length < 4) continue;
    const [x, y] = [mean(before.map(({ ago }) => ago)), mean(before.map(({ kg }) => kg))];
    if (Math.max(...before.map(({ ago }) => ago)) - Math.min(...before.map(({ ago }) => ago)) < 10) continue;
    const spread = before.reduce((all, { ago }) => all + (ago - x) ** 2, 0);
    // The pace before, but never faster than 1% a week, and never upwards.
    const daily = Math.max(0, Math.min(y * 0.01 / 7, before.reduce((all, { ago, kg }) => all + (ago - x) * (kg - y), 0) / spread));
    const expected = ago => y - daily * (x - ago);
    const jump = mean(then.map(({ kg, ago }) => kg - expected(ago)));
    if (jump >= Math.max(0.7, y * 0.009) && mean(latest.map(({ kg, ago }) => kg - expected(ago))) >= -y * 0.006) return { jump };
  }
  return null;
}
// A stomach bug empties the gut and the muscles within days. None of that is fat, and it comes back with normal meals.
function suddenDrop(entries, today) {
  const points = entries.map(({ day, kg }) => ({ ago: today - dayNumber(day), kg }));
  const mean = values => values.reduce((all, value) => all + value, 0) / values.length;
  for (let back = 0; back <= 20; back += 1) {
    const before = points.filter(({ ago }) => ago > back && ago <= back + 7);
    const after = points.filter(({ ago }) => ago <= back && ago > back - 4);
    const earlier = points.filter(({ ago }) => ago > back + 7 && ago <= back + 21);
    if (before.length < 3 || after.length < 2 || !earlier.length) continue;
    const usual = mean(before.map(({ kg }) => kg));
    const pace = Math.max(0, Math.min(usual * 0.01, (mean(earlier.map(({ kg }) => kg)) - usual) / (mean(earlier.map(({ ago }) => ago)) - mean(before.map(({ ago }) => ago))) * 7));
    const drop = usual - mean(after.map(({ kg }) => kg)) - pace * (mean(before.map(({ ago }) => ago)) - mean(after.map(({ ago }) => ago))) / 7;
    if (drop >= Math.max(1, usual * 0.013)) return { drop, back };
  }
  return null;
}
function recentWaterJump(entries, today, rate) {
  for (const back of [0, 4, 7, 11, 14]) {
    const found = waterJump(entries, today - back);
    if (!found) continue;
    const mean = (from, to) => { const kilos = entries.filter(({ day }) => dayNumber(day) > today - from && dayNumber(day) <= today - to).map(({ kg }) => kg); return kilos.length ? kilos.reduce((all, kg) => all + kg, 0) / kilos.length : null; };
    const [then, latest] = [mean(back + 8, back), mean(7, 0)];
    // Still climbing after it isn't water.
    if (back && latest !== null && latest > then * 1.004) return null;
    // Going down well again, there's nothing to explain any more.
    if (back && rate !== null && rate <= -0.35) return null;
    return { ...found, back };
  }
  return null;
}

// In the first weeks of a diet there's no line to compare with yet. But half a kilo or more within days, while eating less, isn't fat.
function suddenStep(entries, today) {
  const middle = list => { const sorted = list.map(({ kg }) => kg).sort((first, second) => first - second); return sorted[sorted.length >> 1]; };
  let found = null;
  for (let on = today - 27; on <= today; on += 1) {
    const between = (from, to) => entries.filter(({ day }) => dayNumber(day) >= from && dayNumber(day) < to);
    const [before, after] = [between(on - 8, on), between(on, on + 6)];
    if (before.length < 3 || after.length < 2) continue;
    const jump = middle(after) - middle(before);
    // Every weigh-in after it is higher than nearly all before it. One salty dinner isn't enough.
    if (jump < Math.max(0.7, middle(before) * 0.009) || Math.min(...after.map(({ kg }) => kg)) < middle(before) + jump * 0.4) continue;
    if (!found || jump > found.jump) found = { jump, back: today - on, level: middle(after) };
  }
  const latest = entries.filter(({ day }) => dayNumber(day) > today - 7);
  // Still climbing after it isn't water.
  return found && latest.length && middle(latest) <= found.level * 1.006 ? found : null;
}

// The first ten days or so of eating less are mostly water, and so are the first ones of eating more.
// Gives the day the scale starts to count, or null when that's long ago or the direction didn't change.
function settlesOn(state, profile, today) {
  const goal = state.goals.find(({ id }) => id === state.activeGoalId);
  const way = Math.sign(profile.plan?.calories ?? 0);
  if (!goal || !way) return null;
  const from = way < 0 ? goal.dietSince ?? goal.startedOn : [goal.foodSince, goal.startedOn].filter(Boolean).sort().at(-1);
  // A small step at a check-in isn't a new start.
  if (way > 0 && (state.log.needs.some(({ day }) => day === from) || state.log.checkIns.some(({ day, keys }) => day === from && keys.some(key => /^calorie/.test(key))))) return null;
  const earlier = goal.revisions.findLast(({ plan }) => (plan?.calories ?? 0) !== profile.plan.calories)?.plan
    ?? state.goals.filter(other => other !== goal && other.finished && dayNumber(from) - dayNumber(other.finished.day) <= 14).at(-1)?.plan;
  if (way > 0 && earlier?.calories > 0) return null;
  const day = dayNumber(from) + 8;
  return today - day < 28 ? dayFromNumber(day) : null;
}

// What the week is short of, with one small thing to do about it. A number alone helps nobody.
function weekAdvice(state, { profile, review, nights, quiet, today }) {
  const { log, details, limits } = state;
  const lines = [];
  const protein = coachingContext(state).targets.proteinGrams;
  if (protein && countsFood(state) && !review.halfLogged) {
    const perDay = new Map();
    for (const meal of log.meals) if (meal.protein != null && !meal.partial && dayNumber(meal.day) >= today - 7 && dayNumber(meal.day) < today) perDay.set(meal.day, (perDay.get(meal.day) ?? 0) + meal.protein);
    const average = perDay.size ? [...perDay.values()].reduce((sum, grams) => sum + grams, 0) / perDay.size : null;
    if (perDay.size >= 4 && average < protein * 0.75) lines.push('Protein is about ' + Math.round(average) + ' g a day, and ' + protein + ' g is the target. ' + (profile.plan?.calories < 0 ? 'On a diet, that’s what keeps the muscle, so it comes before any other change.' : 'It’s what muscle is built from, so it comes before any other change.') + ' Look at what they usually eat, and add one portion of about 25 g to the two meals with the least. get_meal_ideas has ideas that fit how they eat.');
  }
  if (nights) lines.push('They sleep about ' + nights.average + ' hours a night over ' + nights.days + ' nights. That slows down strength, and it makes people hungrier. Ask what gets in the way, and agree on one small thing, such as a fixed time to put the phone away. With a baby or night shifts, only say that shorter sessions are fine for now. If they sleep long enough and still wake up tired for months, or snore loudly, a doctor should look at it.');
  if (!quiet && profile.plan?.calories && !profile.foodHold && !limits.some(({ kind }) => kind === 'health')) {
    const goal = state.goals.find(({ id }) => id === state.activeGoalId);
    const waist = log.measurements.findLast(({ part }) => part === 'waist')?.day;
    const last = [log.weights.at(-1)?.day, waist, goal.startedOn].filter(Boolean).sort().at(-1);
    const days = today - dayNumber(last);
    if (days >= 21) {
      review.missing = review.missing.filter(line => !/^Weigh in a few times/.test(line));
      lines.push('No weigh-in or waist measurement for ' + Math.floor(days / 7) + ' weeks, so nobody can tell whether the food plan works. Two or three mornings a week, before breakfast, are enough. If they don’t like the scale, a tape around the waist every two weeks works too.');
    }
  }
  return lines;
}

// The weekends, or how many days, that are missing from the last two weeks of food. Null when there's enough to go by.
function unloggedFood(meals, today) {
  const full = new Set(calorieDays(meals.map(meal => (meal.partial ? { ...meal, calories: null } : meal)), dayFromNumber(today)).filter(({ complete }) => complete).map(({ day }) => day));
  const days = Array.from({ length: 14 }, (_, back) => dayFromNumber(today - 1 - back));
  const weekend = days.filter(day => ['Saturday', 'Sunday'].includes(weekdayOf(day)));
  const logged = list => list.filter(day => full.has(day)).length;
  if (logged(days) < 5) return null;
  if (logged(weekend) <= 1 && logged(days) - logged(weekend) >= 5) return 'weekends';
  return logged(days) <= 9 ? 14 - logged(days) : null;
}

// How long nobody has trained, from the last workout, the end of a break, or the start of the goal. Null when that's under two weeks.
function idleWeeks(state, log, today) {
  if (foodOnly(state) || coachProfile(state).paused) return null;
  const started = state.goals.find(({ id }) => id === state.activeGoalId)?.startedOn;
  const last = [log.workouts.at(-1)?.day, started, ...log.breaks.filter(({ kind }) => kind !== 'diet').map(({ until }) => until)].filter(Boolean).sort().at(-1);
  const weeks = last ? Math.floor((today - dayNumber(last)) / 7) : 0;
  return weeks >= 2 ? weeks : null;
}

function reviewed(state, feeling, now) {
  // Matches and stretching are welcome, but they aren't the sessions the plan is about.
  const { log: all } = practiceOnly(state) ? state : gymOnly(state);
  const log = { ...all, weights: believable(all.weights) };
  const profile = coachProfile(state);
  const quiet = hidesNumbers(state);
  // Without a weight or calorie focus, the review has no reason to ask for weigh-ins or meals.
  if (quiet && profile.plan) profile.plan = { ...profile.plan, track: 'strength', calories: 0 };
  const ticks = log.ticks.filter(({ goalId }) => liveGoals(state).some(({ id }) => id === goalId));
  const habitsByDay = {};
  for (const { kind, label, day } of ticks) if (kind === 'habit') (habitsByDay[day] ??= []).push(label);
  if (!countsFood(state)) profile.notCounting = true;
  const checkIns = { last: log.checkIns.at(-1)?.day ?? null, log: log.checkIns };
  // Water before a period hides what fat does, so the same days of the last cycle say more.
  const cycle = quiet ? null : cycleToday(state, now);
  const sameTime = cycle?.length ? sameTimeLastCycle(log.weights, cycle, dayKey(now), profile.foodSince) : null;
  const settles = quiet || sameTime ? null : settlesOn(state, profile, dayNumber(dayKey(now)));
  const review = reviewWeek({
    profile, checkIns, ...(settles ? { settles } : {}), ...(sameTime ? { steadier: { ...sameTime, over: 'compared with the same time last cycle' } } : {}),
    // Every session counts as training, but only normal ones say whether a lift is moving.
    sets: repSets(log.workouts.filter(workout => !isOffDay(workout)), state.details.weight),
    sessions: log.workouts.map(({ day }) => ({ kind: 'workout', day })),
    meals: quiet ? [] : log.meals.map(meal => (meal.partial ? { ...meal, calories: null } : meal)),
    weights: { unit: log.weights.at(-1)?.unit ?? 'kg', entries: quiet ? [] : log.weights },
    goalProgress: { goal: profile.goal, habitsByDay, milestones: ticks.filter(({ kind }) => kind === 'milestone').map(({ label }) => label) },
  }, now);
  const today = dayNumber(dayKey(now));
  const hardWeeks = feeling === 'hard' && !foodOnly(state) && !practiceOnly(state) ? hardInARow(log.checkIns, dayKey(now)) + 1 : 0;
  const idle = idleWeeks(state, log, today);
  if (idle) {
    // Someone who never got going needs a smaller plan as much as someone who stopped.
    review.hadLastWeek = true;
    review.missing.unshift('No workout is logged for ' + idle + ' weeks. Before anything else, ask kindly whether they trained without logging it, and if not, what got in the way. Then fix that one thing. Too little time: two short sessions a week, about 20 minutes each, with minutes in get_today. Not sure what to do or nervous in the gym: go through the first session step by step, at a quiet hour or at home. Something hurts: report_limit. Bored: another activity or other exercises. Tired or down for weeks: rest is fine, and a doctor can help. Agree on one day and time for the next session. Nothing has to be made up for' + (log.workouts.length ? ', and the weights for coming back are already lighter.' : '.'));
  }
  // Up to about 1.7% a week can still be water until there's a whole cycle to compare.
  const leaving = !quiet && !sameTime && review.rate < -0.8 ? waterLeaving(log.weights, today) : null;
  if (leaving) review.missing = review.missing.filter(line => !/losing more than 1%/.test(line)).map(line => line.replace(' That’s why your weight is dropping so fast.', ''));
  const fell = !quiet && !leaving && review.rate < -0.5 ? suddenDrop(log.weights, today) : null;
  const wasSick = log.breaks.some(({ kind, from, until }) => kind === 'sick' && dayNumber(until) > today - 15 && dayNumber(from) <= today);
  if (fell || wasSick) review.missing = review.missing.filter(line => !/losing more than 1%/.test(line)).map(line => line.replace(' That’s why your weight is dropping so fast.', ''));
  const tooEarly = Boolean(cycle?.length && !sameTime && (review.rate === null ? settles : Math.abs(review.rate) <= 1.7));
  if (tooEarly) {
    review.rate = null;
    review.missing = review.missing.filter(line => !/losing more than 1%|dropping so fast/.test(line));
    review.facts.push('Their period dates explain part of that: water comes on before a period and goes in its first week. Judge it against the same time next cycle, and change no food for it yet.');
  }
  if (cycle?.water && !sameTime) review.facts.push('It’s cycle day ' + cycle.day + ' of about ' + cycle.length + ', when a kilo or two of extra water is normal.');
  if (cycle?.long) review.facts.push('No period is saved for ' + cycle.days + ' days. Ask if they just stopped saving it. If it really stayed away for three months or more, and it isn’t pregnancy, menopause, or a contraceptive that stops periods, eating too little for the training is a common reason, so suggest seeing a doctor and don’t suggest eating less.');
  const rested = log.breaks.filter(({ kind, from, until }) => kind !== 'diet' && dayNumber(until) > today - 14 && dayNumber(from) <= today);
  if (rested.length) review.facts.push('Time off or easy days in the last two weeks: ' + rested.map(({ kind, from, until }) => kind + ' ' + from + ' to ' + until).join(', ') + '.');
  const inARow = Math.max(daysInARow(state, dayFromNumber(today + 1)), daysInARow(state, dayFromNumber(today)));
  if (inARow >= 7) review.facts.push('They’ve trained ' + inARow + ' days in a row. At least one day off a week builds more muscle than another session.');
  const waist = measurementChanges(state, dayFromNumber(today - 42)).find(({ part }) => part === 'waist');
  const shrinking = waist?.trend === 'down' && dayNumber(waist.day) - dayNumber(waist.since) >= 13;
  if (shrinking) review.facts.push('Their waist went from ' + waist.from + ' to ' + waist.now + ' ' + waist.unit + ' since ' + waist.since + '.');
  if (settles && review.rate === null && dayNumber(settles) + 13 > today && log.weights.filter(({ day }) => dayNumber(day) >= dayNumber(settles) - 8).length > 1) {
    const heavier = profile.plan.calories > 0;
    review.facts.push('It’s too early to judge the scale. In the first week or so of eating ' + (heavier ? 'more, a kilo or so comes on' : 'less, a kilo or two goes') + ' quickly, and most of that is water and food still in the gut. Say so, so ' + (heavier ? 'it doesn’t worry them' : 'they aren’t disappointed when it slows down') + ', keep the target, and judge it from about ' + dayFromNumber(dayNumber(settles) + 13) + '.');
  }
  // Too few weigh-ins for a trend. The first and the last one still say something, but only roughly.
  const start = [state.goals.find(({ id }) => id === state.activeGoalId)?.startedOn, profile.foodSince, dayFromNumber(today - 120)].filter(Boolean).sort().at(-1);
  const rare = quiet || tooEarly || review.rate !== null || !profile.plan?.calories ? [] : log.weights.filter(({ day }) => day >= start && day <= dayKey(now));
  const between = rare.length > 1 ? dayNumber(rare.at(-1).day) - dayNumber(rare[0].day) : 0;
  if (between >= 21 && today - dayNumber(rare.at(-1).day) < 21) {
    const { unit } = rare.at(-1);
    const kilos = ({ kg }) => Math.round((unit === 'lb' ? kg / 0.45359237 : kg) * 10) / 10;
    const pace = Math.round((kilos(rare.at(-1)) - kilos(rare[0])) / between * 70) / 10;
    review.facts.push('Only ' + rare.length + ' weigh-ins since ' + rare[0].day + ', so this is rough: from ' + kilos(rare[0]) + ' to ' + kilos(rare.at(-1)) + ' ' + unit + ', ' + (Math.abs(pace) < 0.1 ? 'about the same' : 'about ' + Math.abs(pace) + ' ' + unit + ' a week ' + (pace < 0 ? 'down' : 'up')) + '. One weigh-in can be a kilo or two off, so change no food because of it.');
    review.missing = review.missing.filter(line => !/^Weigh in a few times/.test(line));
    review.missing.push('Two or three weigh-ins a week, in the morning before breakfast, would show whether the food plan works. If they don’t like the scale, a tape around the waist every two weeks works too.');
  }
  const dietDays = profile.plan?.calories < 0 ? today - dayNumber(state.goals.find(({ id }) => id === state.activeGoalId)?.dietSince ?? dayKey(now)) : Infinity;
  const water = quiet || leaving || !(profile.plan?.calories < 0) ? null : recentWaterJump(settles ? log.weights.filter(({ day }) => day >= settles) : log.weights, today, review.rate);
  if (water) {
    const shown = kg => Math.round((log.weights.at(-1).unit === 'lb' ? kg / 0.45359237 : kg) * 10) / 10 + ' ' + log.weights.at(-1).unit;
    review.facts.push('Their weight was going down by about ' + shown(water.lost) + ' a week and then jumped by about ' + shown(water.jump) + ' within days' + (water.back ? ', about ' + (water.back < 7 ? 'a week' : water.back < 14 ? 'two weeks' : 'three weeks') + ' ago' : '') + '. That’s almost surely water, ' + (cycle?.water ? 'because their period is close' : 'from salty food, creatine, hard training, travel, or a period') + ', or a new scale, and not fat. ' + (water.back ? 'It makes the whole month look flat. Judge the weigh-ins since then, and keep the plan for now.' : 'Keep the plan and look again next week.'));
  }
  const step = water || quiet || leaving || dietDays > 56 || (review.rate ?? 0) <= -0.35 ? null : suddenStep(log.weights, today);
  if (step) {
    const { unit } = log.weights.at(-1);
    review.facts.push('Their weight jumped by about ' + Math.round(convert(step.jump, 'kg', unit) * 10) / 10 + ' ' + unit + ' within days, about ' + (step.back < 7 ? 'a week' : step.back < 14 ? 'two weeks' : step.back < 21 ? 'three weeks' : 'four weeks') + ' ago. That fast it’s almost never fat: it’s water, from salty food, creatine, hard training, travel, or a period, or a new scale. Ask which one fits. It hides what the diet does, so keep the food as it is, and judge the weigh-ins since then.');
  }
  if (leaving) review.facts.push('That drop is mostly water going again. About ' + Math.round(leaving.jump * (log.weights.at(-1).unit === 'lb' ? 1 / 0.45359237 : 1) * 10) / 10 + ' ' + log.weights.at(-1).unit + ' had come on within days a few weeks ago, such as on a holiday or before a period, and now they’re about where they would be without it. It isn’t losing too fast, so change no food for it, and judge the pace again in two weeks.');
  if (fell) review.facts.push('Their weight fell by about ' + Math.round(convert(fell.drop, 'kg', log.weights.at(-1).unit) * 10) / 10 + ' ' + log.weights.at(-1).unit + ' within days' + (fell.back >= 4 ? ', about ' + (fell.back < 11 ? 'a week' : fell.back < 18 ? 'two weeks' : 'three weeks') + ' ago' : '') + '. That fast it’s water and an empty stomach, from being ill, hardly eating, or far fewer carbs, and most of it comes back. ' + (wasSick ? 'They were sick, so that explains it.' : 'Ask if they were ill.') + ' Leave the food target alone for now and judge it in two weeks. If they weren’t ill and it keeps falling, a doctor should hear about it.');
  // Water and a shrinking waist explain a scale that stands still.
  if (review.wrongWay && (water || step || leaving || tooEarly || shrinking)) review.missing = review.missing.filter(line => !/^Your weight has .* for weeks, and the plan/.test(line));
  const weekend = quiet || !['calories', 'both'].includes(review.focus ?? 'both') ? null : weekendFood(log.meals, profile, review, today);
  if (weekend) review.facts.push(weekend);
  const nights = dailyAverages(state, dayFromNumber(today - 13), dayFromNumber(today)).sleepHours;
  const shortNights = nights?.days >= 4 && nights.average < 6;
  const advice = weekAdvice(state, { profile, review, nights: shortNights ? nights : null, quiet, today });
  review.missing.push(...advice);
  // Two quiet weeks on the scale with meals missing says more about the missing days than about the target.
  const dateGone = datePassed(liveGoals(state).slice(0, 1), now).length > 0;
  const gaps = profile.notCounting ? null : unloggedFood(log.meals, today);
  const learned = quiet || gaps || leaving || fell ? null : realNeeds(state, profile, now);
  // While water hides what the diet does, a lower target would be a guess.
  const needs = learned && (water || step) && !learned.doubtful && (learned.targetThen ?? learned.calories) < (learned.targetNow ?? learned.estimate) ? null : learned;
  // Planned time off isn't a sign that the plan is too much or too little, and a shrinking waist means the food already works.
  const suggested = (profile.plan ? suggestChanges(profile, review, feeling) : []).filter(({ key, from, to }) => !(key === 'workoutDays' && to > gymDays(state.details).length) && !((practiceOnly(state) || foodOnly(state)) && ['workoutDays', 'sets', 'rest'].includes(key))
    && !(gaps && ['calories', 'calorieOverride'].includes(key) && to < from)
    // Without a workout there's nothing that felt too hard or too easy.
    && !(idle && ['sets', 'rest'].includes(key))
    // Two short sessions are already the small version.
    && !(idle && key === 'workoutDays' && from <= 2)
    // Then it's the weights that come down, and longer breaks can wait.
    && !(comesDown(hardWeeks) && key === 'rest')
    && !(rested.length && ['workoutDays', 'sets'].includes(key)) && !((shrinking || water || step || profile.goalWeight || dateGone) && ['calories', 'calorieOverride'].includes(key) && to < from)
    && !((leaving || weekend || fell) && ['calories', 'calorieOverride'].includes(key))
    // Losing fast while ill isn't a diet that's too strict.
    && !(wasSick && ['calories', 'calorieOverride'].includes(key) && to > from)
    && !(['calories', 'calorieOverride'].includes(key) && nearDietBreak(state, dayKey(now)))
    // Near the bottom of the healthy range, or feeding a baby, the diet stays small.
    && !(profile.smallDiet && ['calories', 'calorieOverride'].includes(key) && to < from)
    // With five hours of sleep, more sets only make them more tired.
    && !(shortNights && key === 'sets' && to > from)
    && !(cycle?.long && ['calories', 'calorieOverride'].includes(key) && to < from)
    // Learning what they really use fixes the target better than one more step on a wrong estimate.
    && !(needs && key === 'calories')
    // Numbers from a dietitian or doctor are theirs to change.
    && !(key === 'calorieOverride' && profile.prescribed)
    // With a health condition, more training is their doctor's call.
    && !(coachingContext(state).limits.careful && ['workoutDays', 'sets'].includes(key) && to > from));
  // The weight they wanted is there, so the diet or the bulk has done its job.
  if (profile.goalWeight && !profile.prescribed) {
    for (let index = suggested.length - 1; index >= 0; index -= 1) if (['calories', 'calorieOverride'].includes(suggested[index].key)) suggested.splice(index, 1);
    const from = state.goals.find(({ id }) => id === state.activeGoalId).plan.calories;
    const why = 'You’ve reached the weight you wanted, so now you eat as much as you use.';
    const own = Number(profile.calorieOverride);
    const uses = own && calorieTarget({ ...profile, calorieOverride: '', plan: { ...profile.plan, calories: 0 } })?.calories;
    if (!own) suggested.unshift({ key: 'calories', from, to: 0, label: profile.notCounting ? 'Food: as much as they use again, about one more or one less cupped hand of carbs at two meals' : 'Calories: back to what they use', why });
    else if (uses && (uses - own) * from < 0) suggested.unshift({ key: 'calorieOverride', from: own, to: uses, label: 'Daily target: ' + own + ' → ' + uses + ' kcal', why });
  }
  // An easy week comes first when lifts are stuck. More sets on top of tired legs only add to it.
  const sets = suggested.findIndex(({ key, from, to }) => key === 'sets' && to > from);
  if (sets !== -1 && !practiceOnly(state) && easyWeekDue(state, stuckLifts(state, now).length, now, feeling)) suggested.splice(sets, 1);
  if (gaps && !quiet && profile.plan?.calories < 0 && review.rate !== null && review.rate > -0.1) {
    review.missing = review.missing.filter(line => !/^Log meals/.test(line));
    review.missing.push(gaps === 'weekends' ? 'Their weight holds steady, and no full weekend day is logged in the last two weeks. Weekends are where most of it usually is, so ask kindly what they looked like, and log the next two weekends before changing the target. Don’t suggest eating less yet.'
      : 'Their weight holds steady, but ' + gaps + ' of the last 14 days have no full food log, so nobody knows whether the target works. Ask what those days looked like, and log them for two weeks before changing the target. Don’t suggest eating less yet.');
  }
  if (hardWeeks >= 3 && !idle) review.missing.push(hardWeeks + ' check-ins in a row were too hard. By now it’s rarely the sets or the breaks. Ask about sleep, stress, work, and how much they eat, above all on a diet, and offer an easy week or one training day fewer. Tired for weeks without a reason is one for a doctor, who can check things such as iron and thyroid.');
  if (foodOnly(state)) review.facts = review.facts.filter(fact => !/^You trained/.test(fact));
  if (profile.prescribed && !leaving && Math.abs(review.rate ?? 0) > 1) review.facts.push('Their weight is changing by more than 1% a week. Their food numbers come from a professional, so ask them to say so there soon.');
  const least = calorieTarget(profile)?.lowest;
  if (least && profile.plan?.calories < 0 && Math.abs(review.rate ?? 1) < 0.1) review.facts.push('Their calorie target is already as low as it should go, so more steps and training are what’s left to change, not less food.');
  if (profile.notCounting) {
    review.facts = review.facts.filter(fact => !/\bkcal\b|^Protein averaged/.test(fact));
    review.missing = review.missing.filter(line => !/^Log meals/.test(line));
    for (const change of suggested) if (change.key === 'calories') Object.assign(change, {
      label: change.to < change.from ? 'Food: about one cupped hand of carbs or one thumb of fat less a day' : 'Food: about one cupped hand of carbs or one thumb of fat more a day',
      why: change.why.replace('You’ve stayed close to your target, but your', 'Your').replace('two weeks or more.', 'two weeks or more. Only if they’ve kept to the portions.'),
    });
  }
  if (!quiet && !log.periods.length && state.details.sex === 'female' && state.details.age >= 14 && state.details.age <= 52 && !state.limits.length && suggested.some(({ key }) => ['calories', 'calorieOverride'].includes(key))) {
    review.missing.push('Before changing food: if they get periods, the water around one can look just like this. Ask once, kindly, whether one is close or just started. If they want it counted, save the first day with log_day.');
  }
  return { profile, checkIns, review, suggested, needs, idle, lighter: comesDown(hardWeeks) && !idle && log.workouts.length > 0 };
}

function checked(name, args) {
  const found = problem(weeklyTools.find(tool => tool.name === name).inputSchema, args);
  if (found) throw new Error(found);
}

const painNotices = ({ feeling, note }) => (feeling === 'pain' || (note && mentionsPain(note))
  ? ['Something hurt. Ask what and where, then use report_limit before suggesting more training.'] : []);

export function checkInStatus(state, now = coachNow()) {
  const goal = state.goals.find(({ id }) => id === state.activeGoalId);
  if (!goal) return null;
  const lastOn = state.log.checkIns.at(-1)?.day ?? null;
  // The first one comes a week after starting, when there is something to look back on.
  return { lastOn, dueInDays: daysUntilCheckIn({ profile: { goal: goal.text }, checkIns: { last: lastOn ?? goal.startedOn } }, now) };
}

export function getReview(state, args, now = coachNow()) {
  checked('review_week', args);
  const { limits, notices } = coachingContext(state);
  const { review, suggested, needs, idle, lighter } = reviewed(state, args.feeling, now);
  const stuck = stuckLifts(state, now);
  const due = limits.trainingPaused || practiceOnly(state) || foodOnly(state) ? null : easyWeekDue(state, stuck.length, now, args.feeling);
  const bulk = bulkCheck(state, now);
  const dietBreak = dietBreakDue(state, now, args.feeling === 'hard' || stuck.length >= 2);
  return {
    checkIn: checkInStatus(state, now), trainedDays: review.thisWeek, facts: review.facts, missing: review.missing,
    forecast: getForecast(state, now), practice: limits.trainingPaused ? [] : practiceWeek(state, dayFromNumber(dayNumber(dayKey(now)) - 6), dayKey(now)),
    cardio: cardioWeeks(state, dayFromNumber(dayNumber(dayKey(now)) - 6), dayFromNumber(dayNumber(dayKey(now)) - 13)),
    daily: dailyAverages(state, dayFromNumber(dayNumber(dayKey(now)) - 6), dayKey(now)), dailyTargets: dailyTargets(state),
    stuck: limits.trainingPaused ? [] : stuck.map(({ exercise, stuckSince, why }) => ({ exercise, since: stuckSince, why })),
    ...(!foodOnly(state) && !practiceOnly(state) && setsPerMuscle(state, now) ? { setsPerMuscle: setsPerMuscle(state, now) } : {}),
    ...(bulk ? { bulkCheck: bulk } : {}), ...(due ? { easyWeekDue: due } : {}), ...(dietBreak ? { dietBreakDue: dietBreak } : {}), neglected: foodOnly(state) ? [] : neglectedAreas(state, limits.blockedGroups, now), measurements: measurementChanges(state, dayFromNumber(dayNumber(dayKey(now)) - 42)),
    ...(needs ? { realNeeds: needs.doubtful ? { why: needs.why } : { theyUse: needs.calories, estimate: needs.estimate, ...(needs.targetThen ? { targetNow: needs.targetNow, targetThen: needs.targetThen } : {}), why: needs.why, how: needs.targetThen ? 'Offer to go by this. On a yes, pass useRealNeeds true to finish_check_in.' : 'They follow their own number, so this is only good to know.' } } : {}),
    ...(lighter ? { lighterWeights: 'The last check-in was too hard too. So once this one is saved, every weight starts about 10% lighter, bodyweight exercises get a few reps fewer, and both build back up by themselves. Say so, and that it’s how people get stronger and not a step back.' } : {}),
    suggested: suggested.map(({ key, from, to, label, why }) => ({ key, from, to, label, why })),
    notices: [...notices, ...painNotices(args), ...(args.feeling || idle ? [] : [foodOnly(state) ? 'Ask how the week of eating felt before suggesting changes: too easy, about right, or too hard.' : 'Ask how training felt before suggesting changes: too easy, about right, too hard, or something hurt.'])],
  };
}

export function saveCheckIn(state, args, now = coachNow()) {
  checked('finish_check_in', args);
  const goal = state.goals.find(({ id }) => id === state.activeGoalId);
  if (!goal) throw new Error('There’s no goal yet, so there’s nothing to check in on.');
  const { feeling, note, changes: asked = [], useRealNeeds } = args;
  const serious = note ? seriousInNote(note) : null;
  const { profile, review, suggested, needs, lighter } = reviewed(state, feeling, now);
  // The shared rules can add a protective food change. Here the person has already decided, so only what they chose counts.
  const allowed = readChanges(asked, profile, { review, suggested, feeling }).filter(({ key }) => asked.some(change => change.key === key));
  if (useRealNeeds && !(needs?.share)) throw new Error('There’s no realNeeds to go by right now. It takes about four weeks of full food days and regular weigh-ins.');
  if (useRealNeeds !== undefined) {
    state.log.needs = useRealNeeds ? [...state.log.needs, { day: dayKey(now), calories: needs.calories, share: needs.share }].slice(-20) : [];
    goal.foodSince = dayKey(now);
  }
  const { workoutDays, calorieOverride, ...plan } = Object.fromEntries(allowed.map(({ key, to }) => [key, to]));
  if (workoutDays) state.details.workoutDays = workoutDays;
  if (calorieOverride) {
    const { calories, restDayCalories } = state.details.foodTargets ?? {};
    // With two numbers, both move by the same amount.
    const moved = calorieOverride - Number(profile.calorieOverride);
    state.details.foodTargets = { ...state.details.foodTargets, ...(restDayCalories ? { calories: calories + moved, restDayCalories: restDayCalories + moved } : { calories: calorieOverride }) };
    goal.foodSince = dayKey(now);
  }
  if (Object.keys(plan).length) {
    goal.revisions.push({ text: goal.text, plan: goal.plan });
    setPlan(goal, { ...goal.plan, ...plan });
  }

  const today = dayKey(now);
  const earlier = state.log.checkIns.find(({ day }) => day === today);
  const labels = [...allowed.map(({ label }) => label), ...(lighter && !earlier ? ['Weights: about 10% lighter next time, then back up'] : []), ...(useRealNeeds ? ['Real needs: about ' + needs.calories + ' kcal a day'] : [])];
  // A second check-in on the same day adds to the first.
  state.log.checkIns = [...state.log.checkIns.filter(entry => entry !== earlier), {
    day: today, feeling, ...(note ? { note } : earlier?.note ? { note: earlier.note } : {}),
    keys: [...new Set([...(earlier?.keys ?? []), ...allowed.map(({ key }) => key)])], labels: [...(earlier?.labels ?? []), ...labels],
  }];
  return {
    saved: true, applied: labels,
    notApplied: asked.filter(({ key, to }) => !allowed.some(change => change.key === key && change.to === to)).map(({ key, to }) => {
      const change = allowed.find(entry => entry.key === key);
      return { key, asked: to, saved: change?.to ?? null };
    }),
    ...(serious?.first ? { first: serious.first } : {}),
    notices: [...(serious?.ask ? [serious.ask] : []), ...(!serious && feeling !== 'pain' && note && painInNote(note) ? ['The note says “' + note + '”. Ask what hurts, since when, and with which exercise. If it’s more than a sore muscle, use report_limit before suggesting more training.'] : []), ...painNotices(args)],
  };
}
