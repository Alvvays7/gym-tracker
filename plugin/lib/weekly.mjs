import { coachNow } from './clock.mjs';
import { daysUntilCheckIn, feelings, mentionsPain, readChanges, reviewWeek, suggestChanges } from './check-in.js';
import { neglectedAreas } from './balance.mjs';
import { easyWeekDue } from './breaks.mjs';
import { dietBreakDue, nearDietBreak } from './diet-break.mjs';
import { practiceOnly, practiceWeek } from './practice.mjs';
import { gymOnly } from './schedule.mjs';
import { setsPerMuscle } from './muscle-sets.mjs';
import { cardioWeeks, isOffDay } from './cardio.mjs';
import { dailyAverages, dailyTargets } from './daily.mjs';
import { coachingContext, coachProfile, foodOnly, gymDays, hidesNumbers, liveGoals, setPlan } from './coaching.mjs';
import { countsFood } from './food-guide.mjs';
import { getForecast } from './forecast.mjs';
import { repSets } from './logging.mjs';
import { measurementChanges } from './measurements.mjs';
import { cycleToday, sameTimeLastCycle } from './periods.mjs';
import { realNeeds } from './real-needs.mjs';
import { calorieTarget, dayKey } from './planner.js';
import { calorieDays, dayFromNumber, dayNumber, weekdayOf } from './progress.js';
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

function reviewed(state, feeling, now) {
  // Matches and stretching are welcome, but they aren't the sessions the plan is about.
  const { log } = practiceOnly(state) ? state : gymOnly(state);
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
  const review = reviewWeek({
    profile, checkIns, ...(sameTime ? { steadier: { ...sameTime, over: 'compared with the same time last cycle' } } : {}),
    // Every session counts as training, but only normal ones say whether a lift is moving.
    sets: repSets(log.workouts.filter(workout => !isOffDay(workout)), state.details.weight),
    sessions: log.workouts.map(({ day }) => ({ kind: 'workout', day })),
    meals: quiet ? [] : log.meals.map(meal => (meal.partial ? { ...meal, calories: null } : meal)),
    weights: { unit: log.weights.at(-1)?.unit ?? 'kg', entries: quiet ? [] : log.weights },
    goalProgress: { goal: profile.goal, habitsByDay, milestones: ticks.filter(({ kind }) => kind === 'milestone').map(({ label }) => label) },
  }, now);
  const today = dayNumber(dayKey(now));
  // Up to about 1.7% a week can still be water until there's a whole cycle to compare.
  const tooEarly = Boolean(cycle?.length && !sameTime && review.rate !== null && Math.abs(review.rate) <= 1.7);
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
  const water = quiet || !(profile.plan?.calories < 0) ? null : waterJump(log.weights, today);
  if (water) {
    const shown = kg => Math.round((log.weights.at(-1).unit === 'lb' ? kg / 0.45359237 : kg) * 10) / 10 + ' ' + log.weights.at(-1).unit;
    review.facts.push('Their weight was going down by about ' + shown(water.lost) + ' a week and then jumped by about ' + shown(water.jump) + ' within days. That’s almost surely water, ' + (cycle?.water ? 'because their period is close' : 'from salty food, hard training, travel, or a period') + ', and not fat. Keep the plan and look again next week.');
  }
  // Two quiet weeks on the scale with meals missing says more about the missing days than about the target.
  const gaps = profile.notCounting ? null : unloggedFood(log.meals, today);
  const needs = quiet || gaps ? null : realNeeds(state, profile, now);
  // Planned time off isn't a sign that the plan is too much or too little, and a shrinking waist means the food already works.
  const suggested = (profile.plan ? suggestChanges(profile, review, feeling) : []).filter(({ key, from, to }) => !(key === 'workoutDays' && to > gymDays(state.details).length) && !((practiceOnly(state) || foodOnly(state)) && ['workoutDays', 'sets', 'rest'].includes(key))
    && !(gaps && ['calories', 'calorieOverride'].includes(key) && to < from)
    && !(rested.length && ['workoutDays', 'sets'].includes(key)) && !((shrinking || water) && ['calories', 'calorieOverride'].includes(key) && to < from)
    && !(['calories', 'calorieOverride'].includes(key) && nearDietBreak(state, dayKey(now)))
    && !(cycle?.long && ['calories', 'calorieOverride'].includes(key) && to < from)
    // Learning what they really use fixes the target better than one more step on a wrong estimate.
    && !(needs && key === 'calories')
    // Numbers from a dietitian or doctor are theirs to change.
    && !(key === 'calorieOverride' && profile.prescribed)
    // With a health condition, more training is their doctor's call.
    && !(coachingContext(state).limits.careful && ['workoutDays', 'sets'].includes(key) && to > from));
  if (gaps && !quiet && profile.plan?.calories < 0 && review.rate !== null && review.rate > -0.1) {
    review.missing = review.missing.filter(line => !/^Log meals/.test(line));
    review.missing.push(gaps === 'weekends' ? 'Their weight holds steady, and no full weekend day is logged in the last two weeks. Weekends are where most of it usually is, so ask kindly what they looked like, and log the next two weekends before changing the target. Don’t suggest eating less yet.'
      : 'Their weight holds steady, but ' + gaps + ' of the last 14 days have no full food log, so nobody knows whether the target works. Ask what those days looked like, and log them for two weeks before changing the target. Don’t suggest eating less yet.');
  }
  if (foodOnly(state)) review.facts = review.facts.filter(fact => !/^You trained/.test(fact));
  if (profile.prescribed && Math.abs(review.rate ?? 0) > 1) review.facts.push('Their weight is changing by more than 1% a week. Their food numbers come from a professional, so ask them to say so there soon.');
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
  return { profile, checkIns, review, suggested, needs };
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
  const { review, suggested, needs } = reviewed(state, args.feeling, now);
  const stuck = stuckLifts(state, now);
  const due = limits.trainingPaused || practiceOnly(state) || foodOnly(state) ? null : easyWeekDue(state, stuck.length, now, args.feeling);
  const dietBreak = dietBreakDue(state, now, args.feeling === 'hard' || stuck.length >= 2);
  return {
    checkIn: checkInStatus(state, now), trainedDays: review.thisWeek, facts: review.facts, missing: review.missing,
    forecast: getForecast(state, now), practice: limits.trainingPaused ? [] : practiceWeek(state, dayFromNumber(dayNumber(dayKey(now)) - 6), dayKey(now)),
    cardio: cardioWeeks(state, dayFromNumber(dayNumber(dayKey(now)) - 6), dayFromNumber(dayNumber(dayKey(now)) - 13)),
    daily: dailyAverages(state, dayFromNumber(dayNumber(dayKey(now)) - 6), dayKey(now)), dailyTargets: dailyTargets(state),
    stuck: limits.trainingPaused ? [] : stuck.map(({ exercise, stuckSince, why }) => ({ exercise, since: stuckSince, why })),
    ...(!foodOnly(state) && !practiceOnly(state) && setsPerMuscle(state, now) ? { setsPerMuscle: setsPerMuscle(state, now) } : {}),
    ...(due ? { easyWeekDue: due } : {}), ...(dietBreak ? { dietBreakDue: dietBreak } : {}), neglected: foodOnly(state) ? [] : neglectedAreas(state, limits.blockedGroups, now), measurements: measurementChanges(state, dayFromNumber(dayNumber(dayKey(now)) - 42)),
    ...(needs ? { realNeeds: needs.doubtful ? { why: needs.why } : { theyUse: needs.calories, estimate: needs.estimate, ...(needs.targetThen ? { targetNow: needs.targetNow, targetThen: needs.targetThen } : {}), why: needs.why, how: needs.targetThen ? 'Offer to go by this. On a yes, pass useRealNeeds true to finish_check_in.' : 'They follow their own number, so this is only good to know.' } } : {}),
    suggested: suggested.map(({ key, from, to, label, why }) => ({ key, from, to, label, why })),
    notices: [...notices, ...painNotices(args), ...(args.feeling ? [] : [foodOnly(state) ? 'Ask how the week of eating felt before suggesting changes: too easy, about right, or too hard.' : 'Ask how training felt before suggesting changes: too easy, about right, too hard, or something hurt.'])],
  };
}

export function saveCheckIn(state, args, now = coachNow()) {
  checked('finish_check_in', args);
  const goal = state.goals.find(({ id }) => id === state.activeGoalId);
  if (!goal) throw new Error('There’s no goal yet, so there’s nothing to check in on.');
  const { feeling, note, changes: asked = [], useRealNeeds } = args;
  const { profile, review, suggested, needs } = reviewed(state, feeling, now);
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
  const labels = [...allowed.map(({ label }) => label), ...(useRealNeeds ? ['Real needs: about ' + needs.calories + ' kcal a day'] : [])];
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
    notices: painNotices(args),
  };
}
