import assert from 'node:assert/strict';
import test from 'node:test';
import { changeCoaching, emptyState } from './plugin/lib/coaching.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { dayKey } from './plugin/lib/planner.js';
import { getToday, getWeight } from './plugin/lib/training.mjs';
import { checkInStatus, getReview, saveCheckIn } from './plugin/lib/weekly.mjs';

const now = new Date(2026, 11, 23, 18); // A Wednesday.
const ago = days => { const date = new Date(now); date.setDate(date.getDate() - days); return dayKey(date); };
function person(plan = {}) {
  const state = { ...emptyState([]), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 });
  changeCoaching(state, 'save_goal', { text: 'Get stronger', plan });
  Object.assign(state.goals[0], { startedOn: ago(60), foodSince: ago(60) });
  return state;
}
function workout(state, days, exercises, { unit = 'kg', ...extra } = {}) {
  return changeLog(state, 'log_workout', { day: ago(days), again: true, ...extra, exercises: Object.entries(exercises).map(([name, [weight, ...reps]]) => ({
    name, unit, sets: reps.map(value => (Array.isArray(value) ? { weight, reps: value[0], repsLeft: value[1] } : { weight, reps: value })),
  })) }, now);
}
const weight = (state, name, { reps, ...how } = {}) => getWeight(state, { exercises: [{ name, ...(reps ? { reps } : {}) }], ...how }, now).exercises[0];
const expects = (result, change, kilos, aim, why) => {
  assert.deepEqual([result.change, result.weight, result.aim], [change, kilos, aim], result.why);
  if (why) assert.match(result.why, why);
};

test('weights go up in small steps only when the last session earned it', () => {
  const state = person();
  workout(state, 3, { 'Bench press': [60, 8, 8, 8] });
  expects(weight(state, 'bench presses'), 'same', 60, 10, /8, 8, 8 reps at 60 kg/);
  expects(weight(state, 'Bench press', { reps: [6, 8] }), 'up', 62.5, 6, /Every set reached 8, so add 2.5 kg/);

  const full = person();
  workout(full, 3, { 'Bench press': [60, 12, 12, 12], Squat: [100, 12, 12], 'Dumbbell press': [22.5, 12, 12], 'Dumbbell curl': [12, 12, 12], Dips: [0, 12, 10], 'Assisted pull-up': [30, 12, 12] });
  expects(weight(full, 'Bench press'), 'up', 62.5, 9);
  expects(weight(full, 'Squat'), 'up', 105, 9);
  assert.equal(weight(full, 'DB press').weight, 25);
  assert.equal(weight(full, 'Dumbbell press').perHand, true);
  expects(weight(full, 'Dumbbell curl'), 'same', 12, 14, /big jump/);
  expects(weight(full, 'Dips'), 'up', 0, 13, /one more rep/);
  expects(weight(full, 'Assisted pull-up'), 'up', 27.5, 8, /less help/);

  const easy = person();
  workout(easy, 3, { 'Bench press': [60, [8, 4], [8, 3]] });
  expects(weight(easy, 'Bench press'), 'up', 62.5, 8, /plenty left/);
  const pounds = person();
  workout(pounds, 3, { 'Bench press': [135, 12, 12] }, { unit: 'lb' });
  expects(weight(pounds, 'Bench press'), 'up', 140, 10, /add 5 lb/);
});

test('missed reps hold the weight, two misses step back, and warm-ups are ignored', () => {
  const state = person();
  workout(state, 10, { 'Bench press': [60, 12, 12] });
  workout(state, 6, { 'Bench press': [62.5, 7, 6] });
  state.log.workouts.at(-1).exercises[0].sets.unshift({ weight: 30, reps: 12 });
  expects(weight(state, 'Bench press'), 'same', 62.5, 8, /Stay here/);
  workout(state, 2, { 'Bench press': [62.5, 7, 7] });
  expects(weight(state, 'Bench press'), 'down', 57.5, 8, /twice in a row/);
});

test('someone who trains in fives keeps fives, and progresses on them', () => {
  const state = person();
  workout(state, 9, { Squat: [100, 5, 5, 5] });
  workout(state, 6, { Squat: [100, 6, 6, 6] });
  expects(weight(state, 'Squat'), 'same', 100, 7);
  workout(state, 3, { Squat: [100, 7, 7, 7] });
  expects(weight(state, 'Squat'), 'up', 105, 5);
  expects(weight(state, 'Squat', { reps: [12, 15] }), 'down', 82.5, 12, /to fit 12 to 15 reps/);
});

test('a lift that was never logged, or logged without a weight, gets no made-up number', () => {
  const state = person();
  expects(weight(state, 'Bench press'), 'first', null, undefined, /Never logged/);
  changeLog(state, 'log_workout', { day: ago(2), exercises: [{ name: 'Lat pulldown', sets: [{ reps: 10 }] }, { name: 'Plank', sets: [{ seconds: 45 }] }] }, now);
  expects(weight(state, 'Lat pulldown'), 'unknown', null, undefined, /Ask what they used/);
  assert.match(weight(state, 'Plank').why, /45 seconds/);
});

test('a lift stuck for three weeks changes, but never because of bad days or eating less', () => {
  const stuck = (plan, extra = () => ({}), kilos = 60) => {
    const state = person(plan);
    for (let day = 28; day > 0; day -= 4) workout(state, day, { 'Bench press': [kilos, 9, 9, 8] }, extra(day));
    return state;
  };
  const plain = weight(stuck(), 'Bench press');
  expects(plain, 'down', 52.5, 12, /Stuck at 60 kg for 3 weeks/);
  assert.equal(plain.stuckSince, ago(28));
  expects(weight(stuck({ calories: -10 }), 'Bench press'), 'same', 60, 9, /eating less/);
  for (const bad of [{ shortened: true }, { sleepHours: 4 }, { energy: 'low' }]) {
    assert.equal(weight(stuck({}, day => (day < 16 ? bad : {})), 'Bench press').stuckSince, undefined);
  }
  const again = stuck({}, () => ({}), 52.5);
  workout(again, 32, { 'Bench press': [60, 9, 9] });
  expects(weight(again, 'Bench press'), 'swap', 52.5, 9, /Swap to a similar exercise/);
});

test('tired days, time off, pain, and pregnancy never raise a weight', () => {
  const ready = () => { const state = person(); workout(state, 3, { 'Bench press': [60, 12, 12] }); return state; };
  expects(weight(ready(), 'Bench press', { sleepHours: 4 }), 'down', 52.5, 8, /tired day/);
  expects(weight(ready(), 'Bench press', { energy: 'low' }), 'down', 52.5, 8);
  const away = person();
  workout(away, 30, { 'Bench press': [60, 12, 12], 'Overhead press': [20, 12, 12] });
  expects(weight(away, 'Bench press'), 'down', 47.5, 8, /4 weeks/);
  expects(weight(away, 'Overhead press'), 'same', 20, 9, /already the lightest/);
  workout(away, 2, { 'Bench press': [40, 8] }, { shortened: true });
  expects(weight(away, 'Bench press'), 'up', 45, 8, /before the break they did 60 kg/);
  const steady = person();
  for (const day of [16, 12, 8, 4]) workout(steady, day, { 'Bench press': [60, 9, 9] }, day < 16 ? { shortened: true } : {});
  assert.equal(weight(steady, 'Bench press').weight, 60);
  const hurt = person();
  workout(hurt, 8, { Dips: [10, 12, 12] }, { pain: { text: 'Shoulder hurt', exercise: 'Dips' } });
  expects(weight(hurt, 'Dips'), 'down', 2.5, 8, /It hurt on/);
  const pregnant = ready();
  changeCoaching(pregnant, 'report_limit', { kind: 'health', text: 'I’m pregnant' });
  expects(weight(pregnant, 'Bench press'), 'same', 60, 12, /care team/);
});

test('today follows the plan, the week, and the saved limits', () => {
  const state = person();
  const today = getToday(state, {}, now);
  assert.deepEqual([today.type, today.exercises.length, today.week], ['train', 6, { done: 0, planned: 3, daysLeft: 5 }]);
  assert.ok(today.exercises.every(({ exercise, weight: kilos, sets, why }) => kilos === null && sets === (/crunch/.test(exercise) ? 2 : 3) && why));
  changeCoaching(state, 'report_limit', { kind: 'movement', text: 'Bad knee', blockedGroups: ['knees'] });
  assert.ok(getToday(state, {}, now).exercises.every(({ exercise }) => !/leg press|squat/i.test(exercise)));
  assert.deepEqual(getToday(state, { exercises: [{ name: 'Squat' }, { name: 'Bench press' }] }, now).leftOut, ['Squat']);
  assert.deepEqual(getWeight(state, { exercises: [{ name: 'Lunges' }] }, now).leftOut, ['Lunges']);

  workout(state, 0, { 'Bench press': [60, 8] });
  // One lift is only the start of the session.
  assert.deepEqual(getToday(state, {}, now).soFar.done, ['Bench press']);
  assert.equal(getToday(state, { anyway: true }, now).type, 'train');
  workout(state, 1, { 'Bench press': [60, 8] });
  workout(state, 2, { 'Bench press': [60, 8] });
  assert.equal(getToday(state, {}, new Date(2026, 11, 24)).type, 'rest');
  changeCoaching(state, 'report_limit', { kind: 'injury', text: 'My back hurts' });
  assert.deepEqual([getToday(state, { anyway: true }, now).type, getWeight(state, { exercises: [{ name: 'Bench press' }] }, now).type], ['hold', 'hold']);
  assert.equal(getToday({ ...emptyState([]), log: emptyLog() }, {}, now).type, 'setup');
  assert.match(getToday(person(), {}, new Date(2026, 11, 26)).week.note, /room for 2 more this week, not 3/);
});

test('a bad day gives a shorter, lighter session that fits, and says how to log it', () => {
  const state = person();
  workout(state, 9, { 'Dumbbell bench press': [20, 12, 12], 'Leg press': [100, 12, 12] });
  workout(state, 8, { Row: [40, 10] }); workout(state, 7, { Row: [40, 10] }); workout(state, 6, { Row: [40, 10] });
  const normal = getToday(state, {}, now);
  const bad = getToday(state, { sleepHours: 4, minutes: 25 }, now);
  assert.ok(bad.minutes <= 25 && bad.exercises.length < normal.exercises.length);
  assert.ok(normal.exercises.find(({ exercise }) => exercise === 'Leg press').weight > 100);
  assert.ok(bad.exercises.find(({ exercise }) => exercise === 'Leg press').weight < 100);
  assert.deepEqual(bad.logWith, { title: 'Full-body session', shortened: true, sleepHours: 4 });
  assert.ok(bad.restIsFine && bad.cutForTime.length);
  // They row with a bar every time, so that's in the plan now instead of the machine.
  const long = getToday(state, { minutes: 120 }, now);
  assert.deepEqual(long.theirChoice.map(({ exercise, insteadOf }) => [exercise, insteadOf]), [['Row', 'Chest-supported row']]);
  assert.deepEqual(long.logWith, { title: 'Full-body session' });
  for (const minutes of [5, 10, 15, 20, 40]) assert.ok(getToday(state, { minutes }, now).minutes <= Math.max(minutes, 8));
});

test('people with their own routine get the session they did longest ago, and catch up on big lifts', () => {
  const routine = {
    Push: { 'Bench press': [60, 8, 8], 'Overhead press': [40, 8, 8], Dips: [0, 8, 8] },
    Pull: { Deadlift: [100, 8, 8], 'Barbell row': [60, 8, 8], 'Pull-ups': [0, 8, 8] },
    Legs: { 'Back squat': [80, 8, 8], 'Romanian deadlift': [70, 8, 8], Lunges: [20, 8, 8] },
  };
  const state = person();
  for (const [day, title] of [[13, 'Push'], [11, 'Pull'], [9, 'Legs'], [6, 'Push'], [4, 'Pull']]) workout(state, day, routine[title], { title });
  const today = getToday(state, {}, now);
  assert.deepEqual([today.title, today.exercises.map(({ exercise }) => exercise)], ['Legs', Object.keys(routine.Legs)]);
  assert.equal(today.exercises[0].weight, 80);

  workout(state, 1, { 'Back squat': [80, 8, 8] }, { title: 'Legs', shortened: true });
  const next = getToday(state, {}, now);
  assert.equal(next.title, 'Push');
  assert.deepEqual(next.exercises.filter(({ caughtUp }) => caughtUp).map(({ exercise }) => exercise), ['Romanian deadlift', 'Lunges']);
  assert.equal(getToday(state, { energy: 'low' }, now).exercises.some(({ caughtUp }) => caughtUp), false);
});

test('the weekly review measures the week and only suggests what the trend supports', () => {
  const state = person({ calories: -10 });
  assert.deepEqual(checkInStatus(state, now), { lastOn: null, dueInDays: 0 });
  state.goals[0].dietSince = ago(60);
  for (let day = 20; day >= 0; day -= 2) changeLog(state, 'log_weight', { weight: 80 + day * 0.2, unit: 'kg', day: ago(day) }, now);
  workout(state, 1, { 'Bench press': [60, 8] });
  const before = JSON.stringify(state);
  const review = getReview(state, { feeling: 'right' }, now);
  assert.equal(JSON.stringify(state), before);
  assert.match(review.facts.join(' '), /trained 1 day out of 3.*went down/);
  assert.deepEqual(review.suggested.filter(({ key }) => key === 'calories').map(({ from, to }) => [from, to]), [[-10, -5]]);

  const saved = saveCheckIn(state, { feeling: 'right', note: 'Good week', changes: [{ key: 'calories', to: -5 }, { key: 'sets', to: 9 }] }, now);
  assert.match(saved.applied.join(' '), /Calories: 10% below maintenance → 5% below maintenance/);
  assert.deepEqual([state.goals[0].plan.calories, state.goals[0].revisions.length, state.goals[0].plan.sets], [-5, 1, 4]);
  assert.deepEqual(saved.notApplied, [{ key: 'sets', asked: 9, saved: 4 }]);
  assert.deepEqual(checkInStatus(state, now), { lastOn: ago(0), dueInDays: 7 });
  assert.deepEqual(getReview(state, { feeling: 'hard' }, now).suggested, []);
  assert.equal(validLog(state.log), true);
});

test('a check-in without changes is saved, declined changes stay off, and pain comes first', () => {
  const state = person({ calories: -10 });
  for (let day = 20; day >= 0; day -= 2) changeLog(state, 'log_weight', { weight: 80 + day * 0.2, unit: 'kg', day: ago(day) }, now);
  changeLog(state, 'log_workout', { exercises: [{ name: 'Leg press', sets: [{ weight: 50, reps: 10 }] }], day: ago(3) }, now);
  const saved = saveCheckIn(state, { feeling: 'pain' }, now);
  assert.deepEqual([saved.applied, state.goals[0].plan.calories, state.log.checkIns.length], [[], -10, 1]);
  assert.match(saved.notices.join(' '), /report_limit/);
  assert.match(getReview(state, { feeling: 'right', note: 'my knee hurts' }, now).notices.join(' '), /report_limit/);
  assert.match(getReview(state, {}, now).notices.join(' '), /Ask how training felt/);
  saveCheckIn(state, { feeling: 'hard', changes: [{ key: 'sets', to: 2 }] }, now);
  assert.deepEqual([state.log.checkIns.length, state.goals[0].plan.sets], [1, 2]);
  assert.throws(() => saveCheckIn({ ...emptyState([]), log: emptyLog() }, { feeling: 'right' }, now), /no goal yet/);
  assert.throws(() => saveCheckIn(state, { feeling: 'great' }, now), /must be one of/);
});

test('the review hides food and weight from someone with an eating disorder', () => {
  const state = person({ track: 'weight', calories: -10 });
  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I have an eating disorder' });
  for (let day = 20; day >= 0; day -= 2) changeLog(state, 'log_weight', { weight: 80 + day * 0.2, unit: 'kg', day: ago(day) }, now);
  changeLog(state, 'log_meal', { label: 'Soup', calories: 200, day: ago(1) }, now);
  const { facts, missing, suggested } = getReview(state, { feeling: 'right' }, now);
  assert.doesNotMatch(JSON.stringify([facts, missing, suggested]), /kcal|weigh|calorie|protein/i);
});
