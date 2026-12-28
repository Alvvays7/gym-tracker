// The way back after time off, odd numbers in the log, goals that are reached, one-day things, and what people really do in the gym.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planBreak } from './plugin/lib/breaks.mjs';
import { cardioHistory } from './plugin/lib/cardio.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { saveExerciseNote } from './plugin/lib/exercise-notes.mjs';
import { weightGoalDone } from './plugin/lib/goal-weight.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps = 10) => ({ name, sets: [1, 2, 3].map(() => ({ weight, reps })) });
const run = (km, minutes = km * 6) => ({ name: 'Running', sets: [{ distanceKm: km, seconds: Math.round(minutes * 60) }] });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const plan = (state, day, name = 'Bench press') => getWeight(state, { exercises: [{ name }] }, at(day)).exercises[0];
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };
const weigh = (state, day, kg) => changeLog(state, 'log_weight', { weight: Math.round(kg * 10) / 10, unit: 'kg', day: key(day) }, at(day));
const eat = (state, day, calories) => changeLog(state, 'log_meal', { label: 'Everything', calories, protein: 130, day: key(day) }, at(day));
const lessFood = ({ suggested }) => suggested.some(({ key: field, from, to }) => /calorie/.test(field) && to < from);

function person(details = {}, text = 'Get fitter', goal = {}, startedOn = -60) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan: goal });
  Object.assign(state.goals[0], { startedOn: key(startedOn), foodSince: key(startedOn), ...(state.goals[0].dietSince ? { dietSince: key(startedOn) } : {}) });
  return state;
}
// Follows the plan from a day on and returns the weights it gave.
function follow(state, day, times, name = 'Bench press') {
  return Array.from({ length: times }, (_, index) => {
    const { weight, aim } = plan(state, day + index * 3, name);
    log(state, day + index * 3, [set(name, weight, aim)]);
    return weight;
  });
}
const benched = (weight = 80) => { const state = person(); for (const day of [0, 3, 6, 9]) log(state, day, [set('Bench press', weight)]); return state; };

test('after weeks off the old weight is back within a few sessions', () => {
  const month = benched();
  const back = follow(month, 37, 6);
  assert.ok(back[0] < 70 && back[0] >= 55, back.join());
  assert.ok(back.includes(80) && back.every((weight, index) => !index || (weight >= back[index - 1] && weight - back[index - 1] <= 10)), back.join());
  // Longer away means a longer way back.
  const half = follow(benched(), 209, 6);
  assert.ok(half[0] < back[0] && half.at(-1) < 80, half.join());
});

test('after being sick the weight drops once, and not again', () => {
  const state = benched();
  planBreak(state, { kind: 'sick', until: key(17) }, at(11));
  const back = follow(state, 18, 5);
  assert.ok(back[0] < 80 && back[1] >= back[0] && back.at(-1) >= 80, back.join());
});

test('a week of light hotel dumbbells doesn’t lower the weight at home', () => {
  const state = person();
  for (const day of [0, 3, 6, 9]) log(state, day, [set('Dumbbell bench press', 32)]);
  saveEquipment(state, { place: 'Hotel', have: ['dumbbells', 'bench'], heaviestDumbbell: 20, until: key(17) }, at(11));
  for (const day of [12, 15]) log(state, day, [set('Dumbbell bench press', 20, 15)]);
  assert.ok(plan(state, 16, 'Dumbbell bench press').weight <= 20);
  assert.ok(plan(state, 19, 'Dumbbell bench press').weight >= 30);
});

test('a weight in pounds or both dumbbells added up isn’t planned until they say it’s right', () => {
  for (const wrong of [176, 160]) {
    const state = benched();
    const saved = log(state, 12, [set('Bench press', wrong)]);
    assert.match(saved.check.join(' '), /Ask before celebrating/);
    const next = plan(state, 15);
    assert.ok(next.weight <= 85 && next.check, next.weight);
  }
  const state = benched();
  const { workoutId } = log(state, 12, [set('Bench press', 160)]);
  changeLog(state, 'log_workout', { workoutId, sure: true }, at(12));
  assert.ok(plan(state, 15).weight >= 160);
  assert.ok(!plan(state, 15).check);
  valid(state);
});

test('a run with an impossible speed or ten times the distance isn’t believed', () => {
  const state = person({}, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 } });
  for (const day of [0, 2, 4, 7, 9]) log(state, day, [run(5)]);
  assert.ok(log(state, 11, [run(50, 28)]).check);
  assert.match(log(state, 12, [run(55, 330)]).check.join(' '), /55/);
  assert.equal(Math.max(...cardioHistory(state.log.workouts, 'Running', key(13)).map(({ distanceKm }) => distanceKm)), 5);
  // A half marathon by someone who runs 5 km is a surprise and not a typing mistake.
  assert.equal(log(state, 14, [run(21.1, 130)]).check?.some(line => /typ|really/.test(line)) ?? false, false);
});

test('two runs on one day don’t count as one long run', () => {
  const twice = person({}, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 } });
  for (const day of [0, 2, 4, 7]) for (const title of ['Morning', 'Evening']) log(twice, day, [run(4)], { title });
  assert.equal(cardioHistory(twice.log.workouts, 'Running', key(9)).at(-1).distanceKm, 4);
});

test('cycling to work doesn’t use up the gym days', () => {
  const state = person();
  for (const day of [0, 1, 2, 3, 7, 8, 9]) log(state, day, [{ name: 'Cycling', sets: [{ seconds: 1200, distanceKm: 6 }] }], { title: 'Commute' });
  for (const day of [0, 2, 7]) log(state, day, [set('Leg press', 100), set('Dumbbell bench press', 20)], { title: 'Full-body session' });
  assert.equal(getToday(state, {}, at(10)).type, 'train');
});

test('a diet or a bulk ends at the weight they wanted', () => {
  const cut = person({}, 'Lose 5 kg', { calories: -15, targetWeight: 75 }, 0);
  for (let day = 0; day < 85; day += 1) { weigh(cut, day, 80 - day * 0.07); eat(cut, day, 2050); }
  assert.equal(weightGoalDone(cut.goals[0], cut.log.weights, at(50)), null);
  assert.equal(weightGoalDone(cut.goals[0], cut.log.weights, at(80)).past, false);
  assert.equal(weightGoalDone(cut.goals[0], cut.log.weights.map(entry => ({ ...entry, kg: entry.kg - 2 })), at(80)).past, true);
  const bulk = person({}, 'Gain', { calories: 10, targetWeight: 83 }, 0);
  for (let day = 0; day < 85; day += 1) weigh(bulk, day, 80 + day * 0.04);
  assert.equal(weightGoalDone(bulk.goals[0], bulk.log.weights, at(80)).losing, false);
  assert.equal(weightGoalDone(bulk.goals[0], bulk.log.weights, at(40)), null);
  // Someone who already weighs less than their target didn't reach anything.
  const odd = person({ weight: 74 }, 'Lose', { calories: -15, targetWeight: 75 }, 0);
  for (let day = 0; day < 20; day += 1) weigh(odd, day, 74);
  assert.equal(weightGoalDone(odd.goals[0], odd.log.weights, at(19)), null);
});

test('when the date has passed, nobody is offered less food', () => {
  const state = person({}, 'Lose 5 kg for my wedding', { calories: -15, targetWeight: 70, by: key(60) }, 0);
  for (let day = 0; day < 75; day += 1) { weigh(state, day, 80); eat(state, day, 2050); }
  assert.equal(lessFood(getReview(state, { feeling: 'right' }, at(74))), false);
});

test('a jump of water early in a diet is named, and food stays', () => {
  for (const from of [14, 21, 28]) {
    const state = person({}, 'Lose', { calories: -15 }, 0);
    for (let day = 0; day < from + 20; day += 1) { weigh(state, day, 80 - day * 0.05 + (day >= from ? 1.4 : 0) + Math.sin(day * 2.3) * 0.3); eat(state, day, 2100); }
    const reviews = [7, 13, 19].map(later => getReview(state, { feeling: 'right' }, at(from + later)));
    assert.ok(reviews.every(review => !lessFood(review)), 'from day ' + from);
    assert.ok(reviews.some(({ facts }) => facts.some(fact => /new scale/.test(fact))), 'from day ' + from);
  }
});

test('things that pass in a day aren’t saved for good, and serious ones still are', () => {
  for (const [kind, text] of [['health', 'I had a vaccination today'], ['health', 'period cramps'], ['condition', 'got a new tattoo on my shoulder'], ['condition', 'hungover'], ['condition', 'sunburn on my back'], ['movement', 'torn callus on my hand'], ['condition', 'giving blood on Friday']]) {
    const state = person({}, 'Lose', { calories: -15 });
    const before = coachingContext(state).targets.calories;
    const { limitIds, next, rest } = changeCoaching(state, 'report_limit', { text, kind });
    assert.deepEqual([limitIds, rest, state.limits], [[], undefined, []], text);
    assert.ok(next, text);
    assert.equal(coachingContext(state).targets.calories, before);
  }
  const donor = person();
  assert.ok(changeCoaching(donor, 'report_limit', { text: 'I gave blood this morning', kind: 'condition' }).rest);
  const today = getToday(donor, {});
  assert.equal(today.type, 'rest');
  assert.match(today.why, /giving blood/);
  valid(donor);
  for (const text of ['I gave blood and fainted', 'chest pain after my vaccination', 'terrible period cramps every month', 'blood clot', 'infected tattoo', 'wisdom tooth surgery yesterday']) {
    const state = person();
    assert.equal(changeCoaching(state, 'report_limit', { text, kind: 'health' }).limitIds.length, 1, text);
  }
});

test('beginners at home start with push-ups on a table', () => {
  const pushUp = state => getToday(state, {}, at(0)).exercises.map(({ exercise }) => exercise).find(name => /push-ups/i.test(name));
  const home = { equipment: 'bodyweight' };
  assert.equal(pushUp(person({}, 'Get fitter', { ...home, experience: 'new' })), 'Incline push-ups');
  assert.equal(pushUp(person({ age: 74 }, 'Get fitter', { ...home, experience: 'some' })), 'Incline push-ups');
  assert.equal(pushUp(person({}, 'Get fitter', { ...home, experience: 'some' })), 'Push-ups');
  const able = person({}, 'Get fitter', { ...home, experience: 'new' });
  for (const day of [-4, -2]) log(able, day, [set('Push-ups', 0, 12)]);
  assert.equal(pushUp(able), 'Push-ups');
});

test('machines go up by the plates they have', () => {
  const state = person();
  for (const [day, kg] of [[0, 28], [3, 35]]) log(state, day, [set('Machine chest press', kg, 12)]);
  assert.equal(plan(state, 5, 'Machine chest press').weight, 35);
  log(state, 6, [set('Machine chest press', 35, 16)]);
  assert.equal(plan(state, 8, 'Machine chest press').weight, 42);
  log(state, 9, [set('Machine chest press', 42, 4)]);
  assert.equal(plan(state, 11, 'Machine chest press').weight, 35);
  // Once they say it, one weight is enough.
  const told = person();
  log(told, 0, [set('Leg extension', 40, 16)]);
  assert.deepEqual(saveExerciseNote(told, { exercise: 'Leg extension', step: 5, unit: 'kg' }, key(1)).step, 5);
  assert.equal(plan(told, 2, 'Leg extension').weight % 5, 0);
  saveExerciseNote(told, { exercise: 'Leg extension', note: 'Seat 4' }, key(1));
  assert.deepEqual([told.log.notes[0].note, told.log.notes[0].step], ['Seat 4', 5]);
  valid(told);
  const fine = person();
  for (const [day, kg] of [[0, 50], [3, 52.5], [6, 55]]) log(fine, day, [set('Lat pulldown', kg, 12)]);
  assert.equal(plan(fine, 8, 'Lat pulldown').weight, 57.5);
});

test('what they always do instead becomes the plan', () => {
  const names = (state, day) => getToday(state, { anyway: true }, at(day)).exercises.map(({ exercise }) => exercise);
  const squats = person();
  for (const day of [0, 2]) log(squats, day, [set('Barbell squat', 60), set('Row', 40), set('Dumbbell bench press', 20), set('Seated leg curl', 30)], { title: 'Full-body session' });
  const today = getToday(squats, { anyway: true }, at(7));
  assert.ok(names(squats, 7).includes('Barbell squat') && !names(squats, 7).includes('Leg press'));
  assert.deepEqual(today.theirChoice.map(({ exercise, insteadOf }) => [exercise, insteadOf]), [['Barbell squat', 'Leg press'], ['Row', 'Chest-supported row']]);
  // Once isn't a habit, and what they simply skip stays in the plan.
  const once = person();
  log(once, 0, [set('Barbell squat', 60)]);
  log(once, 2, [set('Dumbbell bench press', 20)]);
  assert.ok(names(once, 7).includes('Leg press'));
});

test('minutes of cardio count on any machine', () => {
  const state = person({}, 'Fitter heart', { cardio: { activity: 'Cardio', minutes: 45, days: 3 } });
  const minutes = [];
  for (let week = 0; week < 6; week += 1) for (const [index, name] of ['Elliptical', 'Cycling', 'Rowing machine'].entries()) {
    const today = getToday(state, {}, at(week * 7 + index * 2));
    minutes.push(today.exercises[0].minutes);
    log(state, week * 7 + index * 2, [{ name, sets: [{ seconds: minutes.at(-1) * 60 }] }]);
  }
  assert.ok(Math.max(...minutes.slice(-3)) >= Math.max(...minutes.slice(0, 3)) + 8, minutes.join());
});
