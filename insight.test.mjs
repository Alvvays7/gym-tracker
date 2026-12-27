import assert from 'node:assert/strict';
import test from 'node:test';
import { changeCoaching, emptyState } from './plugin/lib/coaching.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { painPatterns } from './plugin/lib/pain.mjs';
import { dayKey } from './plugin/lib/planner.js';
import { searchProduct } from './plugin/lib/products.mjs';
import { getProgress } from './plugin/lib/progress-report.mjs';
import { getToday, getWeight } from './plugin/lib/training.mjs';

const now = new Date(2026, 11, 23, 18);
const ago = days => { const date = new Date(now); date.setDate(date.getDate() - days); return dayKey(date); };
function person(plan = {}) {
  const state = { ...emptyState([]), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 });
  changeCoaching(state, 'save_goal', { text: 'Get stronger', plan });
  return state;
}
const log = (state, name, args) => changeLog(state, name, args, now);
const train = (state, days, names, extra = {}) => log(state, 'log_workout', { day: ago(days), again: true, ...extra, exercises: names.map(name => ({ name, unit: 'kg', sets: [{ weight: 40, reps: 12 }] })) });
const hurts = (state, days, text = 'My shoulder hurt', more = {}) => state.log.pain.push({ id: 'pain-' + state.log.pain.length, day: ago(days), text, area: 'shoulder', ...more });

test('three separate pains after the same exercise become a pattern, two do not', () => {
  const state = person();
  for (const day of [40, 30, 20]) { train(state, day, ['Dips', 'Squat']); train(state, day - 3, ['Squat', 'Barbell row']); }
  hurts(state, 39); hurts(state, 29);
  assert.deepEqual(painPatterns(state, now), []);
  hurts(state, 19);
  const [pattern] = painPatterns(state, now);
  assert.equal(pattern.summary, 'The shoulder has hurt 3 separate times, each time the day after Dips.');
  assert.deepEqual([pattern.exercises, pattern.days, pattern.painFreeTimes], [['Dips'], [ago(39), ago(29), ago(19)], 0]);
  assert.match(pattern.caution, /not a diagnosis.*physiotherapist/);
});

test('repeat reports of one sore spell, common exercises, and old pain are not patterns', () => {
  const sore = person();
  train(sore, 20, ['Dips']);
  for (const day of [19, 18, 17, 16]) hurts(sore, day, 'Still sore');
  assert.deepEqual(painPatterns(sore, now), []);

  const common = person();
  for (let day = 60; day > 0; day -= 2) train(common, day, ['Dips', 'Barbell row']);
  for (const day of [49, 29, 9]) hurts(common, day);
  const [unclear] = painPatterns(common, now);
  assert.deepEqual(unclear.exercises, []);
  assert.match(unclear.summary, /no single exercise clearly behind it/);

  const old = person();
  for (const day of [110, 100, 90]) { train(old, day, ['Dips']); hurts(old, day - 1); }
  assert.deepEqual(painPatterns(old, now), []);
});

test('exercises always done together are named together, and the related ones come first', () => {
  const state = person();
  for (const day of [40, 30, 20]) { train(state, day, ['Dips', 'Overhead press', 'Leg extension']); hurts(state, day); }
  const [pattern] = painPatterns(state, now);
  assert.deepEqual(pattern.exercises, ['Dips', 'Overhead press']);
  assert.match(pattern.summary, /on the same day as Dips and Overhead press\. They were done together/);
  const back = person();
  for (const day of [40, 30, 20]) { train(back, day, ['Deadlift', 'Overhead press', 'Pull-ups', 'Dips']); hurts(back, day - 1); }
  assert.deepEqual(painPatterns(back, now)[0].exercises, ['Overhead press', 'Pull-ups', 'Dips']);
  assert.equal(getToday(back, {}, now).leftOutForPain, undefined);
  const chest = person();
  for (const day of [40, 30, 20]) { train(chest, day, ['Bench press']); hurts(chest, day, 'chest pain', { area: 'chest' }); }
  assert.match(painPatterns(chest, now)[0].caution, /needs a doctor before more training/);
});

test('a pattern keeps the exercise out of today’s plan and its weight from rising', () => {
  const state = person();
  for (const day of [40, 30, 20, 10]) train(state, day, ['Dumbbell bench press', 'Dips']);
  for (const day of [39, 29, 19]) hurts(state, day, 'shoulder', { exercise: 'Dumbbell bench press' });
  state.log.pain.forEach(entry => { entry.exercise = 'Dumbbell bench press'; });
  const [bench] = getWeight(state, { exercises: [{ name: 'Dumbbell bench press' }] }, now).exercises;
  assert.deepEqual([bench.change, bench.weight, bench.painPattern], ['same', 40, 'shoulder']);
  const today = getToday(state, {}, now);
  assert.ok(today.exercises.every(({ exercise }) => exercise !== 'Dumbbell bench press'));
  assert.match(today.leftOutForPain[0].why, /shoulder has hurt 3 separate times/);
});

test('the third report shows the pattern at once, and the area is read from the words', () => {
  const state = person();
  for (const day of [30, 20]) log(state, 'log_workout', { day: ago(day), exercises: [{ name: 'Squat', sets: [{ weight: 80, reps: 5 }] }], pain: { text: 'My knee hurt', exercise: 'Squat' } });
  const third = log(state, 'log_workout', { day: ago(10), exercises: [{ name: 'Squat', sets: [{ weight: 80, reps: 5 }] }], pain: { text: 'the other day my knees hurt again', exercise: 'Squat' } });
  assert.equal(third.painPatterns[0].area, 'knee');
  log(state, 'log_workout', { day: ago(9), exercises: [{ name: 'Row', sets: [{ weight: 40, reps: 5 }] }], pain: { text: 'My back hurts' } });
  assert.equal(state.log.pain.at(-1).area, 'lower back');
});

test('progress compares then and now, ignores bad days, and says what is missing', () => {
  const state = person({ habits: ['Walk'], by: '2027-06-01', milestones: ['10 push-ups'] });
  const pushUps = (day, reps, extra) => log(state, 'log_workout', { day: ago(day), ...extra, exercises: [{ name: 'Push-ups', sets: [{ reps }] }] });
  pushUps(60, 5); pushUps(30, 9); pushUps(5, 14); pushUps(1, 6, { sleepHours: 3 });
  for (const [day, weight] of [[60, 82], [30, 81], [2, 79]]) log(state, 'log_weight', { weight, unit: 'kg', day: ago(day) });
  log(state, 'log_meal', { label: 'Lunch', calories: 2000, protein: 100, day: ago(3) });
  log(state, 'log_meal', { label: 'Lunch', calories: 2400, day: ago(2) });
  log(state, 'check_off', { habits: ['Walk'], milestones: ['10 push-ups'], day: ago(4) });
  const progress = getProgress(state, {}, now);
  assert.deepEqual(progress.lifts, [{ exercise: 'Push-ups', sessions: 3, from: { day: ago(60), set: 'bodyweight x 5' }, now: { day: ago(5), set: 'bodyweight x 14' }, trend: 'up', change: '9 reps' }]);
  assert.deepEqual([progress.training.days, progress.bodyWeight.change, progress.bodyWeight.unit], [4, -3, 'kg']);
  assert.deepEqual([progress.food.averageCalories, progress.food.averageProtein, progress.food.daysWithFullCalories], [2200, 100, 2]);
  assert.deepEqual([progress.habits, progress.milestonesDone], [[{ label: 'Walk', days: 1 }], [{ label: '10 push-ups', day: ago(4) }]]);
  assert.equal(getProgress(state, { exercise: 'pushups' }, now).history.length, 3);
  assert.equal(getProgress(state, { weeks: 5 }, now).lifts[0].from.set, 'bodyweight x 9');
  assert.match(getProgress(state, { exercise: 'Squat' }, now).missing[0], /No normal sessions/);
  const empty = getProgress(person(), {}, now);
  assert.deepEqual([empty.lifts, empty.bodyWeight, empty.food, empty.training.days, empty.missing.length], [[], null, null, 0, 2]);

  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I have an eating disorder' });
  const quiet = getProgress(state, {}, now);
  assert.deepEqual([quiet.bodyWeight, quiet.food, quiet.missing], [null, null, []]);
});

test('barcodes are looked up by number only, confirmed, and saved when first logged', async t => {
  const calls = [];
  const answers = { status: 200, body: { status: 1, product: { code: '3017620422003', product_name: 'Nutella', nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 }, serving_quantity: 15 } } };
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push([String(url), options]); return { ok: answers.status === 200, status: answers.status, json: async () => answers.body }; });
  const state = person();
  const found = await searchProduct(state, { barcode: '3017620422003' });
  assert.deepEqual([found.product.name, found.product.calories, found.product.serving, found.check], ['Nutella', 539, 15, []]);
  assert.match(calls[0][0], /\/product\/3017620422003\.json/);
  assert.deepEqual(calls[0][1].headers, { 'User-Agent': 'nutrition-lookup/1.0' });
  assert.equal(state.log.products.length, 0);

  const { meal } = log(state, 'log_meal', { label: 'Toast', items: [{ product: '3017620422003', amount: 2, unit: 'serving' }, { name: 'Bread', amount: 1, unit: 'slice', calories: 80 }] });
  assert.deepEqual([meal.items[0].name, meal.items[0].amount, meal.items[0].calories, meal.calories], ['Nutella', 30, 162, 242]);
  assert.equal(state.log.products.length, 1);
  await searchProduct(state, { barcode: '3017620422003' });
  assert.equal(calls.length, 1);
  assert.equal(validLog(state.log), true);

  answers.status = 404;
  assert.match((await searchProduct(state, { barcode: '8901058851298' })).next, /photo of the nutrition label/);
  answers.status = 503;
  await assert.rejects(searchProduct(state, { barcode: '5449000000996' }), /isn’t working right now/);
  await assert.rejects(searchProduct(state, {}), /Give a barcode or/);
  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I have an eating disorder' });
  assert.doesNotMatch(JSON.stringify(await searchProduct(state, { barcode: '3017620422003' })), /(?<![\w-])539(?![\w-])|"calories"/);
});

test('label mistakes are caught before they are saved', () => {
  const state = person();
  const label = { name: 'Biscuits', amount: 100, unit: 'g', calories: 480, protein: 7, carbs: 68, fat: 20 };
  assert.deepEqual(log(state, 'save_product', label).check, []);
  assert.throws(() => log(state, 'save_product', { ...label, calories: 2010 }), /Check that kJ wasn’t used as kcal/);
  assert.throws(() => log(state, 'save_product', { ...label, amount: 30 }), /more energy than any food has/);
  assert.throws(() => log(state, 'save_product', { ...label, protein: 70 }), /add up to more than the food weighs/);
  assert.throws(() => log(state, 'save_product', { ...label, calories: null }), /needs its calories/);
  assert.match(log(state, 'save_product', { ...label, calories: 120 }).check.join(' '), /don’t fit/);
  assert.equal(state.log.products.length, 1);
  assert.throws(() => log(state, 'log_meal', { label: 'Tea', items: [{ product: state.log.products[0].id, amount: 2, unit: 'serving' }] }), /no saved serving size/);
  assert.throws(() => log(state, 'log_meal', { label: 'Tea', items: [{ product: state.log.products[0].id, amount: 2, unit: 'cup' }] }), /measured in g/);
  assert.throws(() => log(state, 'log_meal', { label: 'Tea', items: [{ product: state.log.products[0].id, calories: 5 }] }), /already brings its numbers/);
  assert.throws(() => log(state, 'log_meal', { label: 'Tea', items: [{ amount: 1 }] }), /needs a name or a product/);
});
