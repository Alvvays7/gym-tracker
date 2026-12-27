import assert from 'node:assert/strict';
import { test } from 'node:test';
import { neglectedAreas } from './plugin/lib/balance.mjs';
import { breakOn, planBreak } from './plugin/lib/breaks.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { getForecast } from './plugin/lib/forecast.mjs';
import { changeLog, emptyLog, logContext, validLog } from './plugin/lib/logging.mjs';
import { getMealIdeas } from './plugin/lib/meal-ideas.mjs';
import { saveProgram } from './plugin/lib/program.mjs';
import { getProgress } from './plugin/lib/progress-report.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

// A Monday. Days count from here, so -7 is a week earlier.
const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const adult = { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 };

function person(plan = {}, details = {}, goal = 'Get stronger') {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { ...adult, ...details });
  if (goal) changeCoaching(state, 'save_goal', { text: goal, plan });
  return state;
}
const lift = (name, weight = 50, reps = [10, 10, 10]) => ({ name, unit: 'kg', sets: reps.map(count => ({ weight, reps: count })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const run = km => ({ name: 'Running', sets: [{ distanceKm: km, seconds: Math.round(km * 400) }] });
const weigh = (state, day, weight) => changeLog(state, 'log_weight', { weight, unit: 'kg', day: key(day) }, at(day));

test('two goals run side by side, and the first one leads', () => {
  const state = person({ focus: ['arms'], calories: 10, habits: ['Eat protein'], sets: 4 }, { workoutDays: 4 }, 'Bigger arms');
  const second = changeCoaching(state, 'save_goal', { text: 'Run 5 km', alongside: true, plan: { calories: -10, sets: 2, habits: ['Walk'], focus: ['legs'], cardio: { activity: 'Running', distanceKm: 5 } } });
  assert.match(second.conflict, /Bigger arms/);
  const { goal, alongside, plan } = coachingContext(state);
  assert.deepEqual([goal.text, alongside.map(({ text }) => text), plan.calories, plan.sets, plan.focus, plan.habits, plan.cardio.distanceKm], ['Bigger arms', ['Run 5 km'], 10, 4, ['arms', 'legs'], ['Eat protein', 'Walk'], 5]);
  const { log: _, ...saved } = state;
  assert.ok(validState(saved));
  // Both kinds of training come up in the week, with lifting in the lead.
  const titles = getWeek(state, {}, at(0)).days.map(({ title }) => title).filter(Boolean);
  assert.deepEqual([titles.length, titles.filter(title => title === 'Running').length], [4, 2]);
  const { habits } = changeLog(state, 'check_off', { habits: ['walk'] }, at(0));
  assert.deepEqual(habits.map(({ doneToday }) => doneToday), [false, true]);

  // Rewording the second goal leaves the order alone.
  changeCoaching(state, 'save_goal', { goalId: second.goalId, text: 'Run 5 km easily', plan: {} });
  assert.equal(coachingContext(state).goal.text, 'Bigger arms');
  changeCoaching(state, 'set_active_goals', { goalIds: [second.goalId] });
  assert.deepEqual([coachingContext(state).goal.text, coachingContext(state).alongside], ['Run 5 km easily', undefined]);
  assert.deepEqual(changeCoaching(state, 'save_goal', { text: 'Rest', plan: {} }).paused, ['Run 5 km easily']);
  assert.throws(() => changeCoaching(state, 'set_active_goals', { goalIds: ['nope'] }), /never saved/);
  // Limits reach every live goal.
  changeCoaching(state, 'save_goal', { text: 'Get lean', alongside: true, plan: { calories: -20, targetWeight: 70 } });
  changeCoaching(state, 'report_limit', { text: 'I am pregnant', kind: 'health' });
  assert.equal(coachingContext(state).plan.targetWeight, undefined);
});

test('the forecast is honest about dates', () => {
  const by = weeks => key(weeks * 7);
  const runner = weeks => { const state = person({ by: by(weeks), cardio: { activity: 'Running', distanceKm: 21 } }); for (const day of [-15, -8, -1]) log(state, day, [run(5)]); return getForecast(state, at(0))[0]; };
  assert.deepEqual([4, 12, 24].map(weeks => runner(weeks).verdict), ['too soon', 'tight', 'on track']);
  assert.ok(runner(4).likelyBy > by(10));
  assert.equal(getForecast(person({ cardio: { activity: 'Running', distanceKm: 5 } }), at(0))[0].verdict, 'unknown');

  const bench = (weeks, step) => {
    const state = person({ by: by(weeks), targetLift: { exercise: 'Bench press', weight: 100, unit: 'kg' } });
    for (let week = 8; week > 0; week -= 1) log(state, -week * 7, [lift('Barbell bench press', 70 + (8 - week) * step, [5, 5, 5])]);
    return getForecast(state, at(0))[0].verdict;
  };
  assert.deepEqual([bench(30, 1), bench(3, 1), bench(30, 0)], ['on track', 'too soon', 'not moving']);

  const weight = (weeks, perWeek, targetWeight = 75) => {
    const state = person({ by: by(weeks), calories: -10, targetWeight });
    state.goals[0].startedOn = key(-28);
    for (let day = -28; day <= 0; day += 3) weigh(state, day, 80 + (day + 28) / 7 * perWeek);
    return getForecast(state, at(0))[0];
  };
  assert.deepEqual([weight(12, -0.5).verdict, weight(3, -0.5).verdict, weight(12, 0).verdict, weight(12, -0.2).verdict], ['on track', 'too soon', 'not moving', 'behind']);
  assert.match(weight(3, -0.5).why, /Never speed it up/);
  // A target in the underweight range isn't saved, and an eating disorder hides it all.
  assert.deepEqual(getForecast(person({ targetWeight: 50 }), at(0)), []);
  const quiet = person({ targetWeight: 75 });
  changeCoaching(quiet, 'report_limit', { text: 'I had anorexia', kind: 'health' });
  assert.deepEqual(getForecast(quiet, at(0)), []);
});

test('an easy week is offered when it’s due, and halves the work without looking like lost strength', () => {
  const steady = (weeks, more = {}) => { const state = person(); for (let day = -weeks * 7; day < 0; day += 1) if (((day % 7) + 7) % 7 % 2 === 0 && ((day % 7) + 7) % 7 < 5) log(state, day, [lift('Squat', 100, [8, 8, 8]), lift('Barbell row', 60, [8, 8, 8])], more); return state; };
  assert.equal(getToday(steady(3, { felt: 'hard' }), {}, at(0)).easyWeekDue, undefined);
  assert.match(getToday(steady(5, { felt: 'hard' }), {}, at(0)).easyWeekDue.why, /felt hard/);
  const state = steady(9);
  assert.ok(getToday(state, {}, at(0)).easyWeekDue.weeks >= 8);
  planBreak(state, { kind: 'easy' }, at(0));
  assert.ok(validLog(state.log));
  const easy = getToday(state, {}, at(0));
  assert.deepEqual([easy.easyWeekDue, easy.exercises[0].sets, easy.exercises[0].weight, easy.logWith.shortened], [undefined, 2, 90, true]);
  assert.match(easy.exercises[0].why, /^An easy week/);
  assert.ok(getWeek(state, {}, at(0)).days[0].easyWeek);
  for (const day of [0, 2, 4]) log(state, day, [lift('Squat', 90, [8, 8]), lift('Barbell row', 52.5, [8, 8])], { shortened: true });
  const after = getToday(state, {}, at(7));
  assert.equal(after.exercises.find(({ exercise }) => exercise === 'Squat').weight, 100);
  assert.equal(after.easyWeekDue, undefined);
});

test('being sick or away pauses the plan, and coming back starts gently', () => {
  const state = person();
  for (const day of [-6, -4, -2]) log(state, day, [lift('Squat', 100, [8, 8, 8]), lift('Barbell row', 60)]);
  saveProgram(state, { sessions: [{ name: 'A', weekday: 'Monday', exercises: [{ name: 'Squat' }] }, { name: 'B', weekday: 'Friday', exercises: [{ name: 'Barbell row' }] }] }, at(-20));
  planBreak(state, { kind: 'sick', until: key(3) }, at(0));
  const sick = getToday(state, {}, at(0));
  assert.deepEqual([sick.type, sick.break.kind], ['rest', 'sick']);
  assert.deepEqual(getWeek(state, {}, at(0)).days.slice(0, 5).map(({ off, title }) => off ?? title), ['sick', 'sick', 'sick', 'sick', 'B']);
  const back = getToday(state, {}, at(4));
  assert.deepEqual([back.title, back.missed], ['B', undefined]);
  assert.match(back.exercises[0].why, /^Coming back/);
  assert.ok(back.exercises[0].weight < 60);
  // Still sick on Friday, then better early.
  planBreak(state, { kind: 'sick', until: key(6) }, at(3));
  assert.deepEqual(state.log.breaks, [{ kind: 'sick', from: key(0), until: key(2) }, { kind: 'sick', from: key(3), until: key(6) }]);
  assert.equal(getToday(state, {}, at(4)).type, 'rest');
  assert.equal(planBreak(state, { cancel: true }, at(5)).cancelled, true);
  assert.equal(breakOn(state, key(5)), null);
  assert.equal(breakOn(state, key(4)).kind, 'sick');
  assert.throws(() => planBreak(state, { kind: 'away' }, at(5)), /until when/);
  assert.throws(() => planBreak(state, { kind: 'easy', until: key(40) }, at(5)), /10 days/);

  // Time off isn't read as a plan that's too hard.
  const away = person({}, { workoutDays: 5 });
  for (const day of [-30, -28, -26, -23, -21, -13]) log(away, day, [lift('Squat')]);
  assert.ok(getReview(away, { feeling: 'right' }, at(0)).suggested.some(({ key: name }) => name === 'workoutDays'));
  planBreak(away, { kind: 'away', from: key(-12), until: key(-1) }, at(-12));
  assert.ok(!getReview(away, { feeling: 'right' }, at(0)).suggested.some(({ key: name }) => name === 'workoutDays'));
});

test('a month of only tired or easy runs still leaves something to plan from', () => {
  const state = person({ cardio: { activity: 'Running', distanceKm: 10 } });
  log(state, -44, [run(5)]);
  for (const day of [-34, -24, -14, -4]) log(state, day, [run(2)], { shortened: true });
  const [next] = getWeight(state, { exercises: [{ name: 'Running' }] }, at(0)).exercises;
  assert.ok(next.distanceKm >= 4 && next.distanceKm <= 6);
});

test('left-out muscles are noticed, offered, and never guessed', () => {
  const train = (names, limit) => { const state = person(); for (let day = -26; day < 0; day += 2) log(state, day, names.map(name => lift(name))); if (limit) changeCoaching(state, 'report_limit', limit); return state; };
  const vain = train(['Bench press', 'Barbell curl', 'Cable fly']);
  assert.deepEqual(neglectedAreas(vain, [], at(0)).map(({ area }) => area), ['back', 'front of the legs', 'back of the legs']);
  const today = getToday(vain, {}, at(0));
  assert.deepEqual(today.neglected.add.map(({ exercise }) => exercise), ['Seated cable row', 'Leg press']);
  assert.ok(!today.exercises.some(({ exercise }) => exercise === 'Leg press'));
  assert.deepEqual(neglectedAreas(train(['Bench press', 'Barbell row', 'Squat', 'Romanian deadlift']), [], at(0)), []);
  assert.deepEqual(neglectedAreas(train(['Bench press', 'Barbell row', 'Leg curl']), ['knees'], at(0)), []);
  // Names it can't read could be anything.
  assert.deepEqual(neglectedAreas(train(['Bench press', 'Kniebeuge', 'Rudern']), [], at(0)), []);
});

test('waist and other measurements are kept, and change what the food advice says', () => {
  const state = person({ calories: -10, track: 'weight' });
  const measure = (value, day, unit = 'cm') => changeLog(state, 'log_measurement', { part: 'waist', value, unit, day: key(day) }, at(0));
  measure(95, -28);
  assert.deepEqual([measure(92, -1).change, measure(36, 0, 'in').unit], [-3, 'in']);
  assert.ok(validLog(state.log));
  assert.match(measure(120, 0).check[0], /very different/);
  assert.throws(() => measure(20, 0), /looks wrong/);
  measure(92, 0);
  assert.deepEqual([logContext(state, at(0)).measurements[0].trend, logContext(state, at(0)).measurements[0].change], ['down', -3]);

  // The scale is flat and the food is on target, which would normally mean eating less.
  const flat = shrinking => {
    const steady = person({ calories: -10, track: 'weight' });
    steady.goals[0].foodSince = key(-60);
    for (let day = -20; day <= 0; day += 2) weigh(steady, day, 80);
    const { calories } = coachingContext(steady).targets;
    for (let day = -13; day < 0; day += 1) changeLog(steady, 'log_meal', { label: 'Day ' + day, calories, protein: 130, day: key(day) }, at(0));
    if (shrinking) for (const [value, day] of [[95, -28], [92, 0]]) changeLog(steady, 'log_measurement', { part: 'waist', value, unit: 'cm', day: key(day) }, at(0));
    return getReview(steady, { feeling: 'right' }, at(0));
  };
  assert.ok(flat(false).suggested.some(({ key: name, to }) => name === 'calories' && to === -15));
  assert.ok(!flat(true).suggested.some(({ key: name }) => name === 'calories'));
  assert.ok(flat(true).facts.some(fact => /waist went from 95 to 92/.test(fact)));
  changeCoaching(state, 'report_limit', { text: 'I had bulimia', kind: 'health' });
  assert.equal(logContext(state, at(0)).measurements, undefined);
});

test('programs can have different sets, percentages, repeats, and supersets', () => {
  const state = person({ rest: 120 });
  const wave = [{ reps: 5, percent: 75 }, { reps: 3, percent: 85 }, { reps: 1, percent: 95, more: true }];
  saveProgram(state, { sessions: [{ name: 'Squat day', exercises: [
    { name: 'Squat', setPlan: wave, max: 140, maxUnit: 'kg' }, { name: 'Squat', sets: 5, reps: [10, 10] }, { name: 'Dumbbell curl', superset: 'A' }, { name: 'Rope triceps pushdown', superset: 'A' }] }] }, at(0));
  assert.ok(validLog(state.log));
  const day = getToday(state, {}, at(0));
  assert.deepEqual(day.exercises[0].setPlan.map(({ weight, reps, more }) => [weight, reps, more]), [[105, 5, undefined], [117.5, 3, undefined], [132.5, 1, true]]);
  assert.deepEqual(day.exercises.map(({ exercise }) => exercise), ['Squat', 'Squat', 'Dumbbell curl', 'Rope triceps pushdown']);
  assert.deepEqual(day.exercises.slice(2).map(({ superset, restSeconds }) => [superset, restSeconds]), [['A', 0], ['A', 60]]);
  // A tired day drops the heaviest set, the extra reps, and some weight.
  const tired = getToday(state, { energy: 'low' }, at(0)).exercises[0].setPlan;
  assert.ok(tired.length === 2 && !tired.some(({ more }) => more));
  log(state, 0, [lift('Squat', 120, [5, 5, 5])], { title: 'Squat day' });
  assert.ok(getToday(state, { energy: 'low' }, at(2)).exercises[0].setPlan[0].weight < 105);

  // Without a max, it's worked out from the log.
  const unknown = person();
  saveProgram(unknown, { sessions: [{ name: 'A', exercises: [{ name: 'Bench press', setPlan: [{ reps: 5, percent: 80 }] }] }] }, at(0));
  assert.equal(getToday(unknown, {}, at(0)).exercises[0].change, 'first');
  log(unknown, 0, [lift('Bench press', 90, [5, 5, 5])]);
  assert.equal(getToday(unknown, {}, at(2)).exercises[0].setPlan[0].weight, 82.5);
  // A max in pounds is compared fairly with a log in kilos.
  saveProgram(unknown, { sessions: [{ name: 'A', exercises: [{ name: 'Bench press', max: 230, maxUnit: 'lb', setPlan: [{ reps: 5, percent: 80 }] }] }] }, at(0));
  const [pounds] = getToday(unknown, {}, at(2)).exercises;
  assert.deepEqual([pounds.unit, pounds.setPlan[0].weight, /offer to raise/.test(pounds.why)], ['lb', 180, false]);
  assert.throws(() => saveProgram(unknown, { sessions: [{ name: 'A', exercises: [{ name: 'Squat', max: 100 }] }] }, at(0)), /maxUnit/);
});

test('warm-ups and plates come with heavy lifts, and home plates limit the weight', () => {
  const state = person({ reps: [5, 8] });
  log(state, -3, [lift('Squat', 100, [6, 6, 6]), lift('Bench press', 60, [6, 6, 6]), lift('Dumbbell curl', 14, [8, 8])]);
  const [squat, curl] = getWeight(state, { exercises: [{ name: 'Squat' }, { name: 'Dumbbell curl' }] }, at(0)).exercises;
  assert.deepEqual([squat.weight, squat.plates], [100, '25 + 15 per side']);
  assert.deepEqual(squat.warmUp.map(({ weight, reps }) => weight + 'x' + reps), ['20x10', '50x5', '70x3', '85x1']);
  assert.deepEqual([curl.warmUp, curl.plates], [undefined, undefined]);
  // Later lifts need less.
  const session = getToday(state, { exercises: [{ name: 'Squat' }, { name: 'Bench press' }] }, at(0)).exercises;
  assert.deepEqual(session.map(({ warmUp }) => warmUp.length), [4, 2]);

  saveEquipment(state, { place: 'Garage', have: ['barbell', 'bench'], plates: [20, 10, 5], barWeight: 15, unit: 'kg' }, at(0));
  log(state, -1, [lift('Bench press', 65, [8, 8, 8])]);
  const [bench] = getWeight(state, { exercises: [{ name: 'Bench press' }] }, at(0)).exercises;
  assert.deepEqual([bench.weight, bench.change, bench.plates], [65, 'same', '20 + 5 per side']);
  assert.ok(bench.aim > 8);
  log(state, 1, [lift('Bench press', 65, [11, 11, 11])]);
  assert.equal(getWeight(state, { exercises: [{ name: 'Bench press' }] }, at(3)).exercises[0].weight, 75);
});

test('meal ideas fit what’s left, with food they already eat', () => {
  const state = person({ calories: 0 });
  const eat = (label, calories, protein, day) => changeLog(state, 'log_meal', { label, calories, protein, day: key(day) }, at(0));
  for (const day of [-3, -2]) { eat('Paneer bowl', 600, 40, day); eat('Biryani', 1100, 30, day); eat('Biscuits', 250, 3, day); }
  eat('Big lunch', 1700, 80, 0);
  const { left, meals, thisMeal } = getMealIdeas(state, {}, at(0));
  assert.ok(left.calories > 500 && thisMeal.calories === left.calories);
  assert.equal(meals[0].label, 'Paneer bowl');
  assert.ok(meals.every(({ calories }) => calories <= left.calories * 1.25));
  assert.ok(getMealIdeas(state, { mealsLeft: 2 }, at(0)).thisMeal.calories < left.calories);
  eat('Dinner', 900, 20, 0);
  const full = getMealIdeas(state, {}, at(0));
  assert.match(full.hint, /Never suggest skipping/);
  assert.equal(full.thisMeal.calories, 250);
  changeCoaching(state, 'report_limit', { text: 'I am pregnant', kind: 'health' });
  assert.equal(getMealIdeas(state, {}, at(0)).left.calories, null);
  changeCoaching(state, 'report_limit', { text: 'I have an eating disorder', kind: 'health' });
  assert.ok(!/\d{3}/.test(JSON.stringify(getMealIdeas(state, {}, at(0)).meals.map(({ label }) => label))));
  assert.equal(getMealIdeas(state, {}, at(0)).left, undefined);
});

test('on an assisted machine, lighter means more help and progress means less', () => {
  const state = person();
  const pull = (day, weight, reps = [12, 12, 12]) => log(state, day, [lift('Assisted pull-up', weight, reps)]);
  const next = (day, more) => getWeight(state, { exercises: [{ name: 'Assisted pull-up' }], ...more }, at(day)).exercises[0];
  pull(-9, 40);
  assert.match(pull(-6, 35).improved[0], /40 → 35/);
  assert.deepEqual(pull(-3, 40).improved, []);
  pull(-1, 30);
  assert.deepEqual([next(0).weight, next(0).change, next(0).warmUp], [27.5, 'up', undefined]);
  assert.ok(next(0, { energy: 'low' }).weight > 30);
  assert.ok(next(40).weight > 30);
  const [now] = getProgress(state, {}, at(0)).lifts;
  assert.deepEqual([now.trend, now.change], ['up', '10 kg less help']);
  // Steadily needing less help for weeks isn't being stuck.
  const steady = person();
  [50, 47.5, 45, 42.5, 40].forEach((weight, index) => log(steady, -30 + index * 7, [lift('Assisted pull-up', weight, [12, 12, 12])]));
  assert.equal(getWeight(steady, { exercises: [{ name: 'Assisted pull-up' }] }, at(0)).exercises[0].stuckSince, undefined);
});

test('a target that was really lifted counts as reached', () => {
  const state = person({ targetLift: { exercise: 'Bench press', weight: 100, unit: 'kg' } });
  log(state, -3, [lift('Bench press', 95, [3])]);
  assert.match(getForecast(state, at(0))[0].why, /By estimate/);
  log(state, -1, [lift('Bench press', 100, [1])]);
  assert.match(getForecast(state, at(0))[0].why, /lifted it/);
});
