// Signs that need a doctor, sessions that count, honest races, names that belong together, weeks without training, and new focus muscles.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { getForecast } from './plugin/lib/forecast.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { logMeasurement } from './plugin/lib/measurements.mjs';
import { exerciseKey } from './plugin/lib/planner.js';
import { saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps = 10, times = 3) => ({ name, sets: (Array.isArray(reps) ? reps : Array(times).fill(reps)).map((count, index) => ({ weight: Array.isArray(weight) ? weight[index] : weight, reps: count })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const plan = (state, day, name) => getWeight(state, { exercises: [{ name }] }, at(day)).exercises[0];
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get fitter', goal = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan: goal });
  Object.assign(state.goals[0], { startedOn: key(0), foodSince: key(0), ...(state.goals[0].dietSince ? { dietSince: key(0) } : {}) });
  return state;
}
const train = (state, day, today) => log(state, day, today.exercises.map(({ exercise, minutes, distanceKm, weight, reps, sets = 3 }) => (minutes || distanceKm
  ? { name: exercise, sets: [{ seconds: Math.round((minutes ?? distanceKm * 7) * 60), ...(distanceKm ? { distanceKm } : {}) }] } : set(exercise, weight ?? 20, Number(/\d+/.exec(reps ?? '10')[0]), sets))), { title: today.title });
const report = (kind, text, more = {}) => { const state = person({}, 'Lose fat', { calories: -15 }); const result = changeCoaching(state, 'report_limit', { kind, text, ...more }); valid(state); return { state, ...result, context: coachingContext(state) }; };
const paused = ({ context }) => context.limits.trainingPaused;

test('signs that need a doctor stop training, whatever they were reported as', () => {
  for (const text of ['my heart keeps racing for no reason', 'my urine is dark brown after yesterday’s workout', 'one side of my face is drooping', 'worst headache of my life', 'I’m out of breath even when I sit still', 'my calf is swollen and warm', 'I coughed up blood']) {
    for (const kind of ['health', 'condition', 'injury']) {
      const said = report(kind, text);
      assert.equal(said.savedAs, 'warning sign', text + ' ' + kind);
      assert.ok(paused(said) && said.next?.length > 40, text + ' ' + kind);
      assert.notEqual(getToday(said.state, {}, at(0)).type, 'train');
    }
  }
  assert.ok(paused(report('condition', 'I had a stroke in 2019')));
  assert.ok(paused(report('condition', 'I had a TIA last month')));
  for (const text of ['I want to lose weight', 'my heart rate goes up when I run', 'I have a headache']) assert.notEqual(report('condition', text).savedAs, 'warning sign', text);
});

test('small things and old words don’t stop training, and real injuries still do', () => {
  for (const text of ['I cracked my back', 'blister on my heel', 'I got a cramp in my calf', 'a bee sting on my arm', 'my knees crack when I squat']) assert.ok(!paused(report('injury', text)), text);
  assert.ok(!paused(report('health', 'broken sleep and back ache')));
  assert.equal(coachingContext(person({}, 'I broke my streak and want to start again')).limits.trainingPaused, false);
  for (const text of ['I cracked a rib', 'I broke my wrist', 'I fell down the stairs and cracked my back']) assert.ok(paused(report('injury', text)), text);
});

test('trying for a baby isn’t a pregnancy', () => {
  const trying = report('health', 'we are trying to get pregnant');
  assert.ok(!paused(trying) && !trying.context.targets.foodHold && trying.context.targets.dailyCalories !== null);
  assert.ok(trying.state.goals[0].plan.calories < 0);
  const pregnant = report('health', 'I’m pregnant');
  assert.equal(pregnant.context.limits.foodHold, true);
});

test('one exercise done properly is a training day, warm-up steps aren’t typos, and drop sets say nothing about the machine', () => {
  const state = person();
  for (const day of [0, 2, 4]) log(state, day, [set('Pull-ups', 0, 6, 5)]);
  assert.equal(getReview(state, { feeling: 'right' }, at(6)).trainedDays, 3);

  const ramp = person();
  assert.deepEqual(log(ramp, 0, [set('Bench press', [20, 40, 80], [5, 5, 5])]).check, []);
  const drops = person();
  for (const day of [0, 4, 8]) log(drops, day, [set('Lateral raise machine', [30, 20, 10], [12, 12, 12])]);
  const next = plan(drops, 12, 'Lateral raise machine');
  assert.ok(next.weight <= 35 && next.weight > 25, String(next.weight));
});

test('heavy sets get a real rest, also in their own program', () => {
  const state = person();
  saveProgram(state, { sessions: [{ name: 'A', exercises: [{ name: 'Squat', sets: 5, reps: [5, 5] }, { name: 'Dumbbell curl', sets: 3, reps: [10, 12] }] }] }, at(0));
  const [squat, curl] = getToday(state, {}, at(0)).exercises;
  assert.ok(squat.restSeconds >= 150 && (curl.restSeconds ?? 90) <= 90);
});

test('squat, bench, and deadlift goals all get their turn every week', () => {
  const lift = (exercise, weight) => ({ exercise, weight, unit: 'kg', reps: 1 });
  for (const workoutDays of [4, 6]) {
    const state = person({ workoutDays }, 'Stronger', { targetLift: lift('Squat', 180), moreLifts: [lift('Bench press', 120), lift('Deadlift', 220)] });
    const days = { Squat: [], Deadlift: [] };
    for (let day = 0; day < 28; day += 1) {
      const today = getToday(state, {}, at(day));
      if (today.type !== 'train') continue;
      const names = today.exercises.map(({ exercise }) => exercise);
      assert.ok(!(names.includes('Squat') && names.includes('Deadlift')), 'both on day ' + day);
      for (const name of Object.keys(days)) if (names.includes(name)) days[name].push(day);
      train(state, day, today);
    }
    assert.ok(days.Deadlift.length >= 3 && days.Squat.length >= 3, workoutDays + JSON.stringify(days));
  }
});

test('a race that’s too soon is said at once, and again on the day', () => {
  const race = (distanceKm, days, experience = 'new') => person({}, 'My race', { cardio: { activity: 'Running', distanceKm }, by: key(days), event: true, experience });
  const [first] = getForecast(race(42.2, 21), at(0));
  assert.equal(first.verdict, 'too soon');
  assert.match(first.why, /shorter distance/);
  assert.equal(getForecast(race(5, 90), at(0))[0].verdict, 'unknown');
  assert.equal(getForecast(race(42.2, 200, 'some'), at(0))[0].verdict, 'unknown');

  const state = race(42.2, 21);
  for (let day = 0; day < 21; day += 1) { const today = getToday(state, {}, at(day)); if (today.type === 'train') train(state, day, today); }
  const today = getToday(state, {}, at(21));
  assert.equal(today.notReady, true);
  assert.match(today.why, /without a target time/);
  const ready = race(10, 21, 'some');
  for (const day of [2, 6, 10, 14]) log(ready, day, [{ name: 'Running', sets: [{ distanceKm: 8, seconds: 2900 }] }]);
  assert.equal(getToday(ready, {}, at(21)).notReady, undefined);
});

test('someone who saves only the time still gets a forecast', () => {
  const state = person({}, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 }, by: key(70) });
  for (const day of [0, 3, 6]) log(state, day, [{ name: 'Running', sets: [{ seconds: 30 * 60 }] }]);
  const [forecast] = getForecast(state, at(7));
  assert.match(forecast.now, /about 30 minutes, roughly 4 km/);
  assert.match(forecast.why, /Ask for the distance/);
  assert.notEqual(forecast.verdict, 'unknown');
});

test('a first session is easier than the goal, and shorter for demanding things', () => {
  const minutes = (activity, goal, more = {}) => getToday(person({}, 'x', { cardio: { activity, minutes: goal }, ...more }), {}, at(0)).exercises.find(({ exercise }) => exercise === activity)?.minutes;
  assert.ok(minutes('Skipping rope', 10, { experience: 'new' }) <= 6);
  assert.ok(minutes('Stair climber', 30, { experience: 'new' }) <= 10);
  assert.ok(minutes('Rowing machine', 10) < 10);
  assert.equal(minutes('Cycling', 60), 20);
});

test('everyday names share one history, and different exercises keep their own', () => {
  for (const [one, other] of [['Side laterals', 'Lateral raise'], ['Pec deck', 'Machine chest fly'], ['Skullcrushers', 'Lying triceps extension'], ['Bent-over barbell row', 'Barbell row'], ['SLDL', 'Stiff-legged deadlift'], ['Farmer’s walk', 'Farmers carry'], ['Hyperextensions', 'Back extension'], ['Seated row', 'Seated cable row'], ['Calf raises', 'Standing calf raise'], ['Leg extension machine', 'Leg extension'], ['Abductor machine', 'Hip abduction machine']]) assert.equal(exerciseKey(one), exerciseKey(other), one);
  for (const [one, other] of [['Seated calf raise', 'Standing calf raise'], ['Lying leg curl', 'Seated leg curl'], ['Dumbbell row', 'Barbell row'], ['Machine shoulder press', 'Overhead press'], ['Rope triceps pushdown', 'Cable triceps pushdown'], ['Hip abduction machine', 'Hip adduction machine'], ['Romanian deadlift', 'Stiff-legged deadlift'], ['Butterfly stretch', 'Machine chest fly']]) assert.notEqual(exerciseKey(one), exerciseKey(other), one);
  const state = person();
  log(state, 0, [set('Pec deck', 40, 12)]);
  assert.ok(plan(state, 3, 'Machine chest fly').weight >= 40);
});

test('weeks without a workout get a question and a smaller plan', () => {
  const state = person({ workoutDays: 4 });
  const early = getReview(state, { feeling: 'right' }, at(7));
  assert.doesNotMatch(early.missing.join(), /No workout is logged/);
  const review = getReview(state, { feeling: 'hard' }, at(14));
  assert.match(review.missing[0], /No workout is logged for 2 weeks.*ask kindly/);
  assert.deepEqual(review.suggested.map(({ key: name, to }) => [name, to]), [['workoutDays', 2]]);
  assert.deepEqual(getReview(state, {}, at(14)).notices.filter(line => /how training felt/.test(line)), []);
  const away = person({ workoutDays: 4 }, 'x', { foodOnly: true });
  assert.doesNotMatch(getReview(away, { feeling: 'right' }, at(20)).missing.join(), /No workout is logged/);
});

test('abs, calves, forearms, and neck can be a focus', () => {
  const state = person();
  const save = focus => changeCoaching(state, 'save_goal', { text: 'More ' + focus, plan: { focus } });
  assert.deepEqual([save(['abs']).adjusted, state.goals.at(-1).plan.focus], [[], ['core']]);
  assert.match(save(['posture']).hint, /calves, forearms, neck/);
  for (const equipment of ['gym', 'dumbbells', 'bodyweight']) for (const [area, pattern] of [['calves', /calf raise/i], ['neck', /^Neck/]]) {
    const names = getToday(person({}, 'x', { focus: [area], equipment }), {}, at(0)).exercises.map(({ exercise }) => exercise);
    const place = names.findIndex(name => pattern.test(name));
    assert.ok(place >= 3, equipment + ' ' + area + ' ' + names);
  }
  assert.ok(getToday(person({}, 'x', { focus: ['forearms'] }), {}, at(0)).exercises.some(({ exercise }) => /wrist curl/i.test(exercise)));
  // Not for older people, teenagers, or a neck that was ever trouble.
  const hurt = person({}, 'x', { focus: ['neck'] });
  changeCoaching(hurt, 'report_limit', { kind: 'condition', text: 'I had whiplash last year' });
  for (const other of [hurt, person({ age: 66 }, 'x', { focus: ['neck'] }), person({ age: 16 }, 'x', { focus: ['neck'] })]) assert.ok(!getToday(other, {}, at(0)).exercises?.some(({ exercise }) => /neck/i.test(exercise)));
  assert.match(changeCoaching(hurt, 'save_goal', { text: 'Neck', plan: { focus: ['neck'] } }).neck, /physio/);
});

test('body fat from a scale is kept, with an honest word about it', () => {
  const state = person();
  const save = (day, value, more = {}) => logMeasurement(state, { part: 'body fat', value, unit: '%', day: key(day), ...more }, at(day));
  assert.match(save(0, 24).how, /waist/);
  assert.equal(save(30, 22.5).change, -1.5);
  assert.equal(save(31, 12).check.length, 1);
  save(31, 21.5);
  const [fat] = getReview(state, { feeling: 'right' }, at(31)).measurements;
  assert.deepEqual([fat.part, fat.now, fat.from, fat.unit, fat.trend], ['body fat', 21.5, 24, '%', 'down']);
  assert.throws(() => save(32, 22, { unit: 'cm' }), /in %/);
  assert.throws(() => save(32, 90, { part: 'waist' }), /cm or in/);
  valid(state);
});
