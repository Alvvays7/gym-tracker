// Which day is a training day, small exercises beside it, odd first sets, planks, programs with details, and what's an injury and what isn't.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planBreak } from './plugin/lib/breaks.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { programSummary, saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps = 10, times = 3) => ({ name, sets: Array.from({ length: times }, () => ({ weight, reps })) });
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
// Logs what the coach gave, the way it was given.
const train = (state, day, { exercises }) => log(state, day, exercises.map(({ exercise, distanceKm, minutes, weight, reps, sets = 3 }) => (distanceKm || minutes
  ? { name: exercise, sets: [{ ...(distanceKm ? { distanceKm } : {}), seconds: Math.round(distanceKm ? distanceKm * 400 : minutes * 60) }] } : set(exercise, weight ?? 20, Number(/\d+/.exec(reps ?? '10')[0]), sets))));
const report = (kind, text, more = {}) => { const state = person({}, 'Lose fat', { calories: -15 }); const result = changeCoaching(state, 'report_limit', { kind, text, ...more }); valid(state); return { state, ...result, context: coachingContext(state) }; };

test('asking every day still spreads the week, just as the week plan does', () => {
  for (const [workoutDays, week] of [[2, 'T-T----'], [3, 'T-T-T--'], [4, 'TT-TT--'], [5, 'TTT-TT-'], [6, 'TTTTTT-']]) {
    const state = person({ workoutDays });
    const seen = [];
    for (let day = 0; day < 7; day += 1) {
      const today = getToday(state, {}, at(day));
      assert.equal(Boolean(getWeek(state, {}, at(day)).days[0].exercises), today.type === 'train', workoutDays + ' ' + day);
      seen.push(today.type === 'train' ? 'T' : '-');
      if (today.type === 'train') train(state, day, today);
    }
    assert.equal(seen.join(''), week);
  }
  const runner = person({}, 'Run 5 km', { cardio: { activity: 'Running', distanceKm: 5, days: 3 }, experience: 'new' });
  train(runner, 0, getToday(runner, {}, at(0)));
  const after = getToday(runner, {}, at(1));
  assert.deepEqual([after.type, after.restDay], ['rest', true]);
  assert.match(after.why, /ran yesterday.*tomorrow.*anyway/);
});

test('whoever wants to train anyway, trains', () => {
  const state = person();
  train(state, 0, getToday(state, {}, at(0)));
  assert.equal(getToday(state, {}, at(1)).type, 'rest');
  for (const args of [{ anyway: true }, { minutes: 40 }]) {
    const today = getToday(state, args, at(1));
    assert.equal(today.type, 'train');
    assert.match(today.sameMuscles, /Say once/);
  }
  // With only Saturday and Sunday left, two days in a row it is.
  const late = person();
  train(late, 4, getToday(late, {}, at(4)));
  assert.equal(getToday(late, {}, at(5)).type, 'train');
});

test('physio, a plank, and a class come beside the session', () => {
  const extras = [[set('Glute bridge', 0, 15), set('Clamshell', 0, 15)], [{ name: 'Plank', sets: [{ seconds: 60 }] }, set('Crunch', 0, 20)], [set('Push-ups', 0, 20)], [{ name: 'HIIT', sets: [{ seconds: 1800 }] }], [{ name: 'Dance class', sets: [{ seconds: 3600 }] }], [set('Hand gripper', 30)]];
  for (const extra of extras) {
    const state = person();
    const seen = [];
    for (let day = 0; day < 7; day += 1) {
      log(state, day, extra);
      const today = getToday(state, {}, at(day));
      seen.push(today.type === 'train' ? 'T' : '-');
      if (today.type === 'train') { assert.ok(today.exercises.length >= 4, extra[0].name); train(state, day, today); }
    }
    assert.equal(seen.join(''), 'T-T-T--', extra[0].name);
  }
  // Only classes and no weights: then the class is the training.
  const dancer = person();
  for (const day of [0, 2, 4]) log(dancer, day, [{ name: 'Dance class', sets: [{ seconds: 3600 }] }]);
  assert.match(getReview(dancer, { feeling: 'right' }, at(5)).facts.join(' '), /3 days out of 3/);
  // An exercise from today's session is a start on it, however small.
  const early = person();
  const last = getToday(early, {}, at(0)).exercises.at(-1).exercise;
  log(early, 0, [set(last, 0, 12)]);
  const rest = getToday(early, {}, at(0));
  assert.deepEqual([rest.type, rest.soFar.done], ['train', [last]]);
  assert.ok(!rest.exercises.some(({ exercise }) => exercise === last));
});

test('the ride to work leaves the days for the long ride alone', () => {
  const goal = { cardio: { activity: 'Cycling', distanceKm: 60 } };
  const ride = { name: 'Cycling', sets: [{ seconds: 1200, distanceKm: 6 }] };
  const plain = person({ workoutDays: 4 }, 'Ride 60 km', goal);
  for (const day of [0, 1, 2]) log(plain, day, [ride]);
  const named = person({ workoutDays: 4 }, 'Ride 60 km', goal);
  for (const day of [0, 1, 2]) log(named, day, [ride], { title: 'To work' });
  assert.equal(getToday(named, {}, at(3)).exercises[0].exercise, 'Cycling');
  assert.equal(getToday(named, {}, at(3)).week.done, 0);
  assert.equal(getToday(plain, {}, at(3)).week.done, 3);
  // There and back on two days says it without a name.
  const twice = person({ workoutDays: 4 }, 'Ride 60 km', goal);
  for (const day of [0, 0, 1, 1, 2, 2]) log(twice, day, [{ ...ride, sets: [{ seconds: 1200 + twice.log.workouts.length }] }]);
  assert.equal(getToday(twice, {}, at(3)).week.done, 0);
});

test('a missed training day is offered on another day', () => {
  const state = person({ trainingDays: ['Monday', 'Wednesday', 'Friday'] });
  train(state, 0, getToday(state, {}, at(0)));
  assert.equal(getToday(state, {}, at(1)).missedDay, undefined);
  const thursday = getToday(state, {}, at(3));
  assert.deepEqual([thursday.type, thursday.missedDay.weekday], ['rest', 'Wednesday']);
  train(state, 3, getToday(state, { anyway: true }, at(3)));
  train(state, 4, getToday(state, { anyway: true }, at(4)));
  assert.equal(getToday(state, {}, at(5)).missedDay, undefined);
  const ill = person({ trainingDays: ['Monday', 'Wednesday', 'Friday'] });
  train(ill, 0, getToday(ill, {}, at(0)));
  planBreak(ill, { kind: 'sick', from: key(1), until: key(2) }, at(1));
  assert.equal(getToday(ill, {}, at(3)).missedDay, undefined);
});

test('one odd set in the very first session waits for an answer', () => {
  const sets = pairs => pairs.map(([weight, reps]) => ({ weight, reps }));
  for (const [name, typo, usual] of [['Bench press', [[60, 10], [160, 10], [60, 9]], 60], ['Bench press', [[60, 10], [60, 10], [160, 10]], 60], ['Lateral raise', [[8, 12], [18, 12], [8, 12]], 8]]) {
    const state = person();
    const saved = log(state, 0, [{ name, sets: sets(typo) }]);
    assert.match(saved.check.join(' '), /far heavier than the others.*just sure/);
    assert.ok(!saved.records);
    assert.ok(plan(state, 2, name).weight <= usual * 1.15, name);
    const sure = person();
    log(sure, 0, [{ name, sets: sets(typo) }], { sure: true });
    assert.ok(plan(sure, 2, name).weight > usual * 1.5, name);
  }
  // Warming up to one heavy set is how many people train.
  for (const [name, fine] of [['Bench press', [[60, 8], [100, 5], [140, 2]]], ['Deadlift', [[60, 5], [60, 5], [160, 3]]], ['Lateral raise', [[5, 12], [10, 12], [5, 15]]], ['Barbell squat', [[20, 10], [60, 5], [100, 5], [140, 5]]]]) {
    assert.deepEqual(log(person(), 0, [{ name, sets: sets(fine) }]).check ?? [], [], name);
  }
});

test('the coach’s own advice isn’t a step on their machine', () => {
  for (const [unit, step, from, to] of [['kg', 2.5, 20, 60], ['lb', 5, 40, 120]]) for (let weight = from; weight <= to; weight += 3) for (const reps of [12, 14, 20]) {
    const state = person();
    const save = (day, load, done) => log(state, day, [{ ...set('Leg extension', load, done), unit }]);
    save(0, weight, reps);
    const advised = plan(state, 2, 'Leg extension').weight;
    save(3, advised, 12);
    const next = plan(state, 5, 'Leg extension').weight - advised;
    assert.ok(next === 0 || Math.abs(next - step) < 0.01, [unit, weight, reps, advised, next].join());
  }
  // Two weights nobody here would suggest do say it.
  const state = person();
  for (const [day, weight] of [[0, 29], [3, 36]]) log(state, day, [set('Leg extension', weight, 16)]);
  assert.equal(plan(state, 5, 'Leg extension').weight, 43);
});

test('a program keeps seconds, rest, notes, and short carries', () => {
  const state = person();
  saveProgram(state, { sessions: [{ name: 'A', exercises: [
    { name: 'Squat', sets: 3, reps: [5, 5], restSeconds: 240, note: 'Three seconds down' }, { name: 'Plank', sets: 3 }, { name: 'Side plank', sets: 2, seconds: 45 },
    { name: 'Dead hang', sets: 3, reps: [20, 30] }, { name: 'Farmer carry', sets: 3, distanceKm: 0.03 }, { name: 'Glute bridge', sets: 2, reps: [12, 15] },
  ] }] }, at(0));
  valid(state);
  const first = Object.fromEntries(getToday(state, {}, at(0)).exercises.map(move => [move.exercise, move]));
  assert.deepEqual([first.Squat.restSeconds, first.Squat.programNote], [240, 'Three seconds down']);
  assert.deepEqual([first.Plank.seconds, first.Plank.reps, first['Side plank'].seconds, first['Dead hang'].seconds], [30, undefined, 45, 30]);
  assert.deepEqual([first['Farmer carry'].each, first['Farmer carry'].sets, first['Glute bridge'].reps], ['30 m', 3, '12–15']);
  assert.match(programSummary(state, at(0)).sessions[0].exercises.map(String).join('; '), /rest 240 s.*Three seconds down.*45 seconds.*30 m/);
  log(state, 0, [set('Squat', 100, 5), { name: 'Plank', sets: [{ seconds: 40 }, { seconds: 35 }] }, { name: 'Side plank', sets: [{ seconds: 45 }, { seconds: 45 }] }, { name: 'Farmer carry', sets: [1, 2, 3].map(() => ({ weight: 24, distanceKm: 0.03 })) }], { title: 'A' });
  const later = Object.fromEntries(getToday(state, {}, at(2)).exercises.map(move => [move.exercise, move]));
  assert.deepEqual([later.Plank.seconds, later['Side plank'].change, later['Farmer carry'].weight, later['Farmer carry'].each], [45, 'up', 24, '30 m']);
});

test('broken, torn, numb, and sight come before training, whatever they were saved as', () => {
  for (const text of ['I broke a rib', 'fractured my wrist last week', 'dislocated shoulder', 'stress fracture in my foot', 'torn ACL', 'ruptured achilles', 'my shoulder popped out']) for (const kind of ['health', 'condition']) {
    const { savedAs, context, state } = report(kind, text);
    assert.deepEqual([savedAs, context.limits.trainingPaused, state.limits[0].kind], ['injury', true, 'injury'], text);
  }
  for (const [text, name] of [['detached retina', 'detached retina'], ['brain aneurysm', 'aneurysm'], ['my left arm is numb', 'numbness or weakness']]) for (const kind of ['health', 'condition']) {
    const { state, context, next } = report(kind, text);
    assert.deepEqual([state.limits[0].condition, context.limits.trainingPaused], [name, true], text);
    assert.match(next, /doctor/);
  }
  for (const text of ['I broke my wrist 5 years ago', 'broken heart', 'my son broke his arm', 'my wrist is out of plaster', 'my hands go numb when cycling', 'glaucoma', 'torn meniscus']) {
    assert.equal(report('condition', text).context.limits.trainingPaused, false, text);
  }
});

test('small bumps and bad days don’t stop training or stay for good', () => {
  for (const text of ['stubbed my toe', 'I have a bruise on my shin', 'cut my finger', 'woke up with a stiff neck', 'tight lower back', 'my knees click but no pain', 'paper cut']) {
    const { notSaved, next, context, state } = report('injury', text);
    assert.ok(notSaved && next && !context.limits.trainingPaused && !state.limits.length, text);
  }
  for (const text of ['stubbed toe, can’t walk', 'clicking knee and it hurts', 'tight back with pain', 'stiff neck after a car crash', 'bruised ribs', 'cut my finger deep', 'tight chest', 'my lower back hurts']) {
    assert.equal(report('injury', text).context.limits.trainingPaused, true, text);
  }
  assert.match(report('health', 'stiff neck and fever').next, /medical help now/);
  for (const text of ['nosebleed', 'I am constipated', 'slept 3 hours', 'exam stress', 'dentist appointment tomorrow', 'got stitches in my knee', 'new contact lenses', 'just got braces', 'I have a migraine today', 'bad headache']) {
    const { notSaved, next, state } = report('condition', text);
    assert.ok(notSaved && next && !state.limits.length, text);
  }
  assert.ok(report('condition', 'I have a migraine today').rest);
  for (const text of ['I get migraines', 'nosebleeds often when lifting', 'stressed and depressed', 'insomnia']) assert.equal(report('condition', text).state.limits.length, 1, text);
});

test('after a miscarriage or during IVF, the diet stops and the first words are kind', () => {
  for (const [text, name] of [['I had a miscarriage last week', 'pregnancy loss'], ['we lost the baby', 'pregnancy loss'], ['ectopic pregnancy', 'pregnancy loss'], ['doing IVF', 'fertility treatment'], ['pregnant after IVF', 'pregnancy']]) {
    const { state, context } = report('condition', text);
    assert.deepEqual([state.limits[0].condition, context.limits.foodHold, context.limits.careful], [name, true, true], text);
  }
  assert.match(report('health', 'miscarriage').next, /^Say you’re sorry first/);
  const state = person();
  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I am pregnant' });
  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I had a miscarriage' });
  assert.deepEqual(state.limits.map(({ condition }) => condition), ['pregnancy loss']);
});

test('a race soon after being ill is talked about before and on the day', () => {
  const racer = () => person({ workoutDays: 4 }, '10k race', { cardio: { activity: 'Running', distanceKm: 10 }, event: true, by: key(20) });
  const state = racer();
  assert.match(planBreak(state, { kind: 'sick', from: key(14), until: key(17) }, at(14)).race.why, /3 days after/);
  const day = getToday(state, {}, at(20));
  assert.deepEqual([day.type, day.afterSick], ['event', key(17)]);
  assert.match(day.why, /shouldn’t start/);
  const still = racer();
  planBreak(still, { kind: 'sick', from: key(18), until: key(22) }, at(18));
  assert.match(getToday(still, {}, at(20)).race.why, /Racing ill/);
  const well = racer();
  assert.equal(planBreak(well, { kind: 'sick', from: key(1), until: key(5) }, at(1)).race, undefined);
  assert.equal(getToday(well, {}, at(20)).afterSick, undefined);
});

test('a bulk that stands still gets something to change, with little food logged too', () => {
  for (const meals of [0, 5]) {
    const state = person({ weight: 65 }, 'Gain', { calories: 10 });
    for (let day = 0; day < 58; day += 1) {
      changeLog(state, 'log_weight', { weight: 65 + [0.3, -0.3, 0.1, -0.2, 0.2][day % 5], unit: 'kg', day: key(day) }, at(day));
      if (day % 14 < meals) changeLog(state, 'log_meal', { label: 'Everything', calories: 2500, protein: 120, day: key(day) }, at(day));
    }
    assert.match(getReview(state, { feeling: 'right' }, at(57)).missing.join(' '), /hardly moved.*plan is to gain.*extra snack/);
  }
  const fine = person({ weight: 65 }, 'Gain', { calories: 10 });
  for (let day = 0; day < 58; day += 1) changeLog(fine, 'log_weight', { weight: Math.round((65 + day * 0.03 + [0.3, -0.3, 0.1, -0.2, 0.2][day % 5]) * 10) / 10, unit: 'kg', day: key(day) }, at(day));
  assert.doesNotMatch(getReview(fine, { feeling: 'right' }, at(57)).missing.join(' '), /hardly moved/);
});
