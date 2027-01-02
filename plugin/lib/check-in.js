import { calorieSteps, habitHistory, milestoneDates } from './goal.js';
import { calorieTarget, dayKey, proteinTarget, trainingDays } from './planner.js';
import {
  between, calorieAverage, calorieDays, change, convert, dayFromNumber, dayNumber, strengthHistory, weightLine, weightTrend,
} from './progress.js';

export const feelings = {
  right: 'About right', easy: 'Too easy', hard: 'Too hard or tiring', pain: 'Something hurt',
};
export const emptyCheckIns = { last: null, log: [] };
export const asksCheckIn = (text) => text.length < 80 && /\b(?:check[- ]?in|weekly review|review my week|how was my week)\b/i.test(text);

const count = (number, word) => number + ' ' + word + (number === 1 ? '' : 's');

export const mentionsPain = (note) => /\b(?:injur\w*|pain(?:ful)?|hurts?|hurting)\b/i.test(note)
  && !/\b(?:no|not|without|didn.t|doesn.t|nothing)\b[^.,;]{0,12}\b(?:injur\w*|pain\w*|hurt\w*)/i.test(note);

export function daysUntilCheckIn({ profile, checkIns }, now = new Date()) {
  if (!profile.goal) return null;
  if (!checkIns.last) return 0;
  return Math.max(0, 7 - (dayNumber(dayKey(now)) - dayNumber(checkIns.last)));
}

export function recordedGoalProgress(profile, progress, now = new Date()) {
  const today = dayKey(now);
  const start = dayFromNumber(dayNumber(today) - 6);
  const saved = profile.goal && progress?.goal === profile.goal ? progress : {};
  const history = habitHistory(saved);
  const week = Object.entries(history).filter(([day]) => day >= start && day <= today);
  const plan = profile.goal ? profile.plan : null;
  const habits = (plan?.habits ?? []).map((label) => ({
    label,
    checkedToday: (history[today] ?? []).includes(label),
    daysCheckedLast7: week.filter(([, checked]) => checked.includes(label)).length,
  }));
  const milestones = plan ? milestoneDates(plan, profile.goalStarted) : [];
  const completed = milestones.filter(({ label }) => (saved.milestones ?? []).includes(label));
  return {
    habits,
    milestones: {
      total: milestones.length,
      completed: completed.map(({ label }) => label),
      next: milestones.find(({ label }) => !(saved.milestones ?? []).includes(label)) ?? null,
    },
  };
}

function goalProgressFacts(profile, progress, now) {
  const { habits, milestones } = recordedGoalProgress(profile, progress, now);
  const facts = habits.map(({ label, daysCheckedLast7 }) =>
    '“' + label + '” was checked off on ' + count(daysCheckedLast7, 'day') + ' in the past 7 days.');
  const { total, completed, next } = milestones;
  if (total) {
    facts.push(completed.length + ' of ' + count(total, 'milestone') + ' marked complete'
      + (completed.length ? ': ' + completed.join('; ') : '') + '.');
    if (next) facts.push('Next milestone: ' + next.label + ' (due ' + next.due + ').');
  }
  return facts;
}

// Measures the week and the trend behind it. Everything a suggestion relies on comes from here.
export function reviewWeek({ profile, sets, sessions, meals, weights, checkIns, goalProgress, steadier, settles }, now = new Date()) {
  const today = dayKey(now);
  const ago = (days) => dayFromNumber(dayNumber(today) - days);
  const trained = trainingDays(sets, sessions);
  const inWeek = (start, end) => trained.filter((day) => day >= ago(start) && day <= ago(end)).length;
  // Today isn't missed yet, so without a workout today the week is the seven days before it.
  const shift = trained.includes(today) ? 0 : 1;
  const thisWeek = inWeek(6 + shift, shift);
  const lastWeek = inWeek(13 + shift, 7 + shift);
  // Only judge the week before if the person had already started.
  const hadLastWeek = trained.length > 0 && trained[0] <= ago(13);

  const lifts = strengthHistory(sets).flatMap(({ name, unit, points }) => {
    const recent = between(points, ago(27), today);
    return recent.length < 3 ? [] : [{ name, unit, value: change(recent).value, share: change(recent).value / recent[0].value }];
  });
  const up = lifts.filter(({ share }) => share > 0.01);

  // After a food change, earlier weigh-ins and meals say nothing about the new target.
  // settles is when the first water of a new diet or bulk is gone. Only the scale waits for it, and not the meals.
  const since = (days) => [ago(days), profile.foodSince ?? ''].sort()[1];
  const weighed = (days) => [since(days), settles ?? ''].sort()[1];
  const points = between(weightTrend(weights.entries.filter(({ day }) => !settles || day >= settles)), weighed(20), today);
  const moved = change(points);
  const span = moved ? dayNumber(moved.to.day) - dayNumber(moved.from.day) : 0;
  // Percent of body weight a week. Fewer weigh-ins or days would mostly measure water.
  // steadier is a fairer comparison from the coach, such as the same time last cycle, or null when it's too early for one.
  const measured = span >= 13 && points.length >= 4 ? (moved.value / moved.from.value) * 100 * (7 / span) : null;
  const line = weightLine(between(weights.entries, weighed(27), today));
  // Someone who weighs in once a week still has a trend. It only takes longer to see.
  const slow = !steadier && measured === null ? weightLine(between(weights.entries, weighed(41), today)) : null;
  const rough = slow?.span >= 20 ? slow : null;
  const share = ({ daily, mean }) => daily * 700 / mean;
  const rate = steadier ? steadier.rate : measured ?? (rough ? share(rough) : null);
  const weekly = rate == null ? 0 : convert(steadier ? steadier.kg : rough ? rough.daily * 7 : moved.value * 7 / span, 'kg', weights.unit);
  const best = steadier ? null : rough ?? line;
  // How fast the plan means to go, in percent of body weight a week.
  const trend = best ? { rate: share(best), wobble: best.wobble * 700 / best.mean } : null;

  const days = calorieDays(meals, today);
  const eaten = calorieAverage(between(days, since(14), ago(1)));
  const target = calorieTarget(profile)?.calories ?? null;
  const protein = proteinTarget(profile);
  const proteinDays = new Map();
  for (const meal of meals) {
    if (meal.day >= ago(7) && meal.day < today && meal.protein != null) proteinDays.set(meal.day, (proteinDays.get(meal.day) ?? 0) + meal.protein);
  }
  const usual = proteinDays.size ? [...proteinDays.values()].reduce((sum, grams) => sum + grams, 0) / proteinDays.size : null;

  const facts = [
    ...goalProgressFacts(profile, goalProgress, now),
    'You trained ' + count(thisWeek, 'day') + ' out of ' + profile.workoutDays + ' planned.',
    lifts.length ? up.length + ' of ' + count(lifts.length, 'regular lift') + ' went up over the last four weeks'
      + (up.length ? ', led by ' + up.reduce((best, lift) => (lift.share > best.share ? lift : best)).name : '') + '.' : '',
    rate == null ? '' : 'Your average weight ' + (Math.abs(weekly) < 0.05 ? 'held steady'
      : 'went ' + (weekly < 0 ? 'down ' : 'up ') + Math.abs(weekly).toFixed(1) + ' ' + weights.unit + ' a week') + (steadier ? ' ' + steadier.over : ' over the last ' + count(rough ? rough.span : span, 'day')) + '.',
    eaten.days ? 'You averaged ' + Math.round(eaten.average) + ' kcal on ' + count(eaten.days, 'logged day') + ' in the last two weeks'
      + (target ? ', with a target of ' + target : '') + '.' : '',
    usual && protein ? 'Protein averaged ' + Math.round(usual) + ' g against a target of ' + protein + ' g.' : '',
  ].filter(Boolean);
  // Losing fast while eating far less than planned is a reason to eat what was planned, not to change the plan.
  const looksUnder = Boolean(target && eaten.days >= 4 && eaten.average < target * 0.82);
  // What they'd use a day if the log were complete. Far below what a body needs, the log is missing food.
  const usesAbout = target ? target / (1 + (profile.plan?.calories ?? 0) / 100) : null;
  const kilos = weights.entries.at(-1)?.kg ?? profile.weight;
  const byLog = rate !== null && kilos ? eaten.average - rate / 100 * kilos * 7700 / 7 : null;
  const halfLogged = looksUnder && (byLog !== null ? byLog < usesAbout * 0.7 : eaten.average < Math.min(800, target * 0.45));
  const farUnder = looksUnder && !halfLogged;
  // The scale going up while the plan is to stay the same.
  const farOver = Boolean(!profile.foodHold && target && profile.plan && profile.plan.calories <= 0 && rate > 0.4 && eaten.days >= 4 && eaten.average > target * 1.1);
  // The target can't work while they eat well past it, or well under it when they want to gain.
  const notDown = Boolean(!farOver && !profile.foodHold && target && profile.plan?.calories < 0 && rate !== null && rate > -0.1 && eaten.days >= 4 && eaten.average > target * 1.1);
  const notUp = Boolean(!farUnder && !profile.foodHold && target && profile.plan?.calories > 0 && rate !== null && rate < 0.05 && eaten.days >= 8 && eaten.average < target * 0.93);
  // Without a food log nobody knows why, but the scale going the wrong way for weeks is still worth saying.
  const gaining = profile.plan?.calories > 0;
  // A bulk goes so slowly that four weeks can hide it. Eight weeks show whether anything comes on at all.
  const eight = gaining && !steadier ? weightLine(between(weights.entries, weighed(55), today)) : null;
  const planned = (profile.plan?.calories ?? 0) * 0.03;
  const standsStill = Boolean(eight?.span >= 35 && share(eight) < planned * 0.25 && planned - share(eight) >= eight.wobble * 700 / eight.mean);
  const wrongWay = Boolean(!profile.foodHold && !profile.notCounting && target && profile.plan?.calories && rate !== null && eaten.days < (gaining ? 8 : 4) && !farUnder && !halfLogged
    && (standsStill || ((gaining ? rate < 0.05 : rate > -0.1) && (!trend || Math.abs(trend.rate - planned) >= trend.wobble))));
  const missing = [
    halfLogged ? 'The log shows about ' + Math.round(eaten.average) + ' kcal a day, ' + (byLog !== null ? 'but the scale says they eat clearly more than that' : 'which is hardly a whole day of food') + ', so meals are missing from it. Ask kindly which ones, and don’t tell them to eat more or less because of this number. If logging everything is too much, offer to go by portions instead.' : '',
    notDown ? 'Your weight isn’t going down because you eat about ' + Math.round((eaten.average - target) / 50) * 50 + ' kcal a day more than your target of ' + target + '. The target itself is fine. Pick one or two things to change, such as drinks, snacks, or portions, or make the goal slower if this one is too hard to keep.' : '',
    notUp ? 'Your weight isn’t going up because you eat about ' + Math.round((target - eaten.average) / 50) * 50 + ' kcal a day less than your target of ' + target + '. Add one snack or a bigger portion a day before changing the target.' : '',
    farOver ? 'Your weight is going up, and you eat about ' + Math.round((eaten.average - target) / 50) * 50 + ' kcal a day more than your target of ' + target + '. If you don’t want to gain, look at where that comes from first.' : '',
    !profile.foodHold && target && profile.plan?.calories === 0 && rate > 0.4 && eaten.days < 4 ? 'Your weight is going up, and the plan is to stay about the same. If you don’t want that, log meals for two weeks, so it’s clear what to change.' : '',
    farUnder ? 'You eat about ' + Math.round((target - eaten.average) / 50) * 50 + ' kcal a day less than your target of ' + target + ', if everything you ate is logged.'
      + (rate < -1 ? ' That’s why your weight is dropping so fast.' : '') + ' Eat up to the target. Going far under costs muscle, energy, and sleep, and it doesn’t last.' : '',
    rate < -1 && (profile.foodHold || !target) ? 'You’re losing more than 1% of your weight a week, which is fast. Eat a little more, and talk to a doctor if you weren’t trying to lose weight.' : '',
    rate == null && !settles && profile.plan?.track === 'weight' ? 'Weigh in a few times a week so I can judge your weight trend.' : '',
    wrongWay ? 'Your weight ' + (Math.abs(rate) < 0.15 || (standsStill && rate > 0) ? 'has hardly moved' : 'has gone ' + (weekly < 0 ? 'down' : 'up')) + ' for weeks, and the plan is to ' + (profile.plan.calories < 0 ? 'lose' : 'gain') + '. ' + (eaten.days < 4 ? 'Nearly no food' : 'Food on only ' + eaten.days + ' of the last 14 days') + ' is logged, so nobody can say why. Pick one: log everything for two weeks, go by portions instead, or change one thing now, such as '
      + (profile.plan.calories < 0 ? 'one sugary drink, snack, or spoon of oil less a day.' : 'one extra snack, a glass of milk, or a handful of nuts a day. That’s about 200 kcal, and two weeks on the scale show if it’s enough.') : '',
    eaten.days < 8 && !halfLogged && !wrongWay && profile.plan?.calories ? 'Log meals on more days so I can tell whether the calorie target fits.' : '',
  ].filter(Boolean);
  const changed = (days) => checkIns.log.some(({ keys, day }) => day > ago(days) && keys.some((key) => ['sets', 'rest', 'workoutDays'].includes(key)));
  return {
    today, thisWeek, lastWeek, hadLastWeek, lifts, up: up.length, rate, facts, missing, target, farUnder, halfLogged, wrongWay, trend,
    eaten: eaten.days ? { average: eaten.average, days: eaten.days } : null,
    // Give a change time to show before making training harder, and never ease off twice in one week.
    changedLately: changed(13), changedThisWeek: changed(5),
  };
}

const limits = {
  workoutDays: { step: 2, low: 1, high: 7, label: 'Workouts a week' },
  sets: { step: 1, low: 1, high: 5, label: 'Sets on main lifts' },
  rest: { step: 60, low: 30, high: 300, label: 'Rest between main lifts' },
  calories: { step: 5, low: -20, high: 15, label: 'Calories' },
  calorieOverride: { step: 150, low: 1500, high: 7000, label: 'Daily calorie target' },
};
const current = (profile, key) => (key in profile ? Number(profile[key]) : profile.plan[key]);
const shown = {
  calories: (value) => (value ? Math.abs(value) + '% ' + (value < 0 ? 'below' : 'above') + ' maintenance' : 'maintenance'),
  calorieOverride: (value) => value + ' kcal', rest: (value) => value + ' seconds',
};

export function applyChanges(profile, changes) {
  const next = { ...profile, plan: { ...profile.plan } };
  // Skip a change if that number was edited after it was suggested.
  for (const { key, from, to } of changes) if (current(profile, key) === from) (key in profile ? next : next.plan)[key] = to;
  return next;
}

// Every suggestion, from the rules or the AI, has to be small, allowed, and an actual change.
function allow(profile, key, to, why) {
  const limit = Object.hasOwn(limits, key) ? limits[key] : null;
  const from = limit ? current(profile, key) : null;
  if (!limit || typeof to !== 'number' || !Number.isFinite(to)) return null;
  if (profile.paused && key !== 'calories' && key !== 'calorieOverride') return null;
  const food = key === 'calories' || key === 'calorieOverride';
  if (food && profile.foodHold) return null;
  // Someone with their own target follows that number, not the estimate.
  if (food && (key === 'calorieOverride') !== Boolean(Number(profile.calorieOverride))) return null;
  const high = key === 'sets' && profile.plan.experience === 'new' ? 3 : limit.high;
  let value = Math.round(Math.min(high, limit.high, from + limit.step, Math.max(limit.low, from - limit.step, to)));
  if (key === 'calories' && !calorieSteps.includes(value)) value = Math.round(value / 5) * 5;
  // A limit must never turn a decrease into an increase.
  if (value === from || (value > from) !== (to > from)) return null;
  const changed = { key, from, to: value, why };
  // Dropping below the lowest target the app will show is never an improvement.
  const next = food && calorieTarget(applyChanges(profile, [changed]));
  if (food && (!next || (value < from && next.calories >= (calorieTarget(profile)?.calories ?? 0)))) return null;
  const text = shown[key] ?? String;
  return { ...changed, label: limit.label + ': ' + text(from) + ' → ' + text(value) };
}

export function suggestChanges(profile, review, feeling = 'right') {
  const { plan } = profile;
  const { rate, trend, eaten, target, farUnder, thisWeek, lastWeek, hadLastWeek, lifts, up, changedLately, changedThisWeek } = review;
  const changes = [];
  const add = (key, to, why) => {
    const allowed = allow(profile, key, to, why);
    if (allowed) changes.push(allowed);
  };

  if (rate != null) {
    const food = (direction, why) => {
      // Eating less makes it harder to recover from a week that already felt too hard.
      if (direction < 0 && ['hard', 'pain'].includes(feeling)) return;
      if (Number(profile.calorieOverride)) add('calorieOverride', Number(profile.calorieOverride) + direction * 100, why);
      else add('calories', plan.calories + direction * 5, why);
    };
    // Daily weight jumps around, so a few weeks can look slow or fast by chance. Wait until it's clearly not what the plan does.
    const meant = plan.calories && target ? (target - target / (1 + plan.calories / 100)) * 7 / 77 / (profile.weight || 75) : 0;
    const clearly = (up, times = 2) => !trend || (trend.rate - meant) * (up ? 1 : -1) >= trend.wobble * times;
    // Changing the target only makes sense when the person is roughly eating to it.
    const followed = profile.notCounting || eaten?.days >= 8 && target && Math.abs(eaten.average - target) <= target * 0.1;
    if (rate < -1 && farUnder) { /* The target is fine. They need to eat it. */ }
    else if (rate < -1 && clearly(false, 1)) food(1, 'You’re losing weight faster than about 1% a week, which makes it harder to keep muscle.');
    else if (plan.calories < 0 && rate > -0.1 && followed && clearly(true)) food(-1, 'You’ve stayed close to your target, but your weight has held steady for two weeks or more.');
    else if (plan.calories > 0 && rate > 0.5 && clearly(true, 2.5)) food(-1, 'You’re gaining quickly, so more of it is likely to be fat.');
    else if (plan.calories > 0 && rate < 0.05 && followed && clearly(false, 2.5)) food(1, 'You’ve stayed close to your target, but your weight isn’t going up yet.');
    else if (plan.calories === 0 && rate > 0.4 && followed && clearly(true)) food(-1, 'You’re gaining weight close to your target, and your goal is to stay about the same.');
    else if (plan.calories >= 0 && rate < -0.5 && clearly(false)) food(1, 'Your weight is drifting down, and your goal doesn’t call for that.');
  }

  const best = Math.max(thisWeek, lastWeek);
  if (feeling === 'pain' || changedThisWeek) return changes;
  if (hadLastWeek && best < profile.workoutDays - 1) {
    // After nothing at all, two short sessions are a start. One a week is easy to forget.
    add('workoutDays', best || Math.min(2, Math.max(1, profile.workoutDays - 1)), 'Two weeks came in under the plan. A number you can hit beats one you can’t.');
  } else if (feeling === 'hard') {
    if (plan.sets > 2) add('sets', plan.sets - 1, 'Training felt too hard, so give yourself more room to recover.');
    // Beyond three minutes, longer breaks only make the session longer.
    else if (plan.rest < 180) add('rest', Math.min(180, plan.rest + 30), 'Training felt too hard, so take longer between sets.');
  } else if (feeling === 'easy' && thisWeek >= profile.workoutDays && !changedLately) {
    add('sets', plan.sets + 1, 'You did every session and it felt easy, so there’s room for more.');
  } else if (feeling === 'right' && lifts.length >= 2 && !up && plan.calories >= 0 && thisWeek >= profile.workoutDays - 1 && !changedLately) {
    // Holding steady while eating less is a good result, so this only applies otherwise.
    add('sets', plan.sets + 1, 'You’ve been consistent, but your regular lifts have stalled for a few weeks.');
  }
  return changes;
}

// The AI can reword, drop, or add training changes inside the same limits. Food changes need the
// measured trend behind them, so only the ones the app suggested are accepted.
export function readChanges(raw, profile, { review, suggested, feeling }) {
  if (!Array.isArray(raw)) return suggested;
  const changes = new Map();
  for (const { key, to, why } of raw) {
    const own = suggested.find((change) => change.key === key);
    const food = key === 'calories' || key === 'calorieOverride';
    const training = !food && !review.changedThisWeek && feeling !== 'pain';
    const change = food ? own && { ...own, why: why || own.why } : training && allow(profile, key, to, why || own?.why || '');
    if (!change || changes.has(key)) continue;
    const harder = key === 'rest' ? change.to < change.from : change.to > change.from;
    if (!food && harder && (feeling === 'hard' || review.changedLately)) continue;
    changes.set(key, change);
  }
  // Eating more when weight is dropping too fast is not up to the AI to leave out.
  const protective = suggested.filter(({ key, from, to }) => !changes.has(key) && to > from && ['calories', 'calorieOverride'].includes(key));
  return [...protective, ...changes.values()].slice(0, 3);
}

export function finishCheckIn(checkIns, day, changes) {
  return { last: day, log: [...checkIns.log, { day, keys: changes.map(({ key }) => key), labels: changes.map(({ label }) => label) }].slice(-26) };
}
