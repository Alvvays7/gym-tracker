// Weights that catch up, food advice that waits for proof, and weeks that fit how people really train.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { planBreak } from './plugin/lib/breaks.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { namesInEnglish } from './plugin/lib/names.mjs';
import { exerciseKey } from './plugin/lib/planner.js';
import { saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps, extra = {}) => ({ name, sets: (Array.isArray(reps) ? reps : [reps, reps, reps]).map(one => ({ weight, reps: one, ...extra })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const weightOf = (state, day, name, more = {}) => getWeight(state, { exercises: [{ name, ...more }] }, at(day)).exercises[0];
const names = session => session.exercises.map(({ exercise }) => exercise);
const weigh = (state, day, kg) => changeLog(state, 'log_weight', { weight: Math.round(kg * 10) / 10, unit: 'kg', day: key(day) }, at(day));
const eat = (state, day, calories) => changeLog(state, 'log_meal', { label: 'Everything', calories: Math.round(calories), protein: 130, day: key(day) }, at(day));

function person(details = {}, text = 'Get fitter', plan = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  state.goals[0].startedOn = key(-60);
  return state;
}

test('a weight that was far too light jumps, and nobody waits months', () => {
  const press = 'Machine chest press';
  const jump = (extra, more, details) => { const state = person(details); log(state, 0, [set(press, 40, 10, extra)], more); return weightOf(state, 3, press); };
  const far = jump({ repsLeft: 10 });
  assert.ok(far.weight >= 47.5 && far.weight <= 52, String(far.weight));
  assert.match(far.why, /far too light, with 10 reps left/);
  assert.equal(jump({ repsLeft: 3 }).weight, 42.5);
  assert.ok(jump({ repsLeft: 10 }, {}, { age: 70 }).weight <= 46);
  assert.ok(jump({ repsLeft: 10 }, {}, { age: 14 }).weight <= 42.5);
  // Someone who can press 120 kg once and says so gets close within a few weeks.
  const state = person();
  let weight = 20;
  for (let day = 0; day < 45; day += 4) {
    const reps = 10;
    log(state, day, [set(press, weight, reps, { repsLeft: Math.max(0, Math.min(10, Math.floor(30 * (120 / weight - 1)) - reps)) })]);
    weight = weightOf(state, day + 4, press).weight;
  }
  assert.ok(weight >= 75 && weight <= 95, String(weight));
  // Easy again and again counts too, one session of it doesn't.
  const easy = person();
  log(easy, 0, [set(press, 40, 10)], { felt: 'easy' });
  assert.equal(weightOf(easy, 3, press).weight, 42.5);
});

test('three workouts without a word on how hard they were bring one question', () => {
  const state = person();
  const save = (day, extra, more) => log(state, day, [set('Bench press', 60, 10, extra)], more);
  save(0); save(3);
  assert.match(save(6).ask, /how many more reps/);
  assert.equal(save(9, { repsLeft: 2 }).ask, undefined);
  assert.equal(save(12).ask, undefined);
});

test('hard but complete goes up, and so do sets to failure', () => {
  const state = person();
  log(state, 0, [set('Squat', 100, [5, 5, 5, 5, 5], { repsLeft: 0 })]);
  assert.equal(weightOf(state, 3, 'Squat', { reps: [5, 5] }).change, 'same');
  log(state, 3, [set('Squat', 100, [5, 5, 5, 5, 5], { repsLeft: 0 })]);
  const next = weightOf(state, 6, 'Squat', { reps: [5, 5] });
  assert.deepEqual([next.weight, next.change], [105, 'up']);
  const failure = person();
  for (let day = 0; day < 40; day += 4) log(failure, day, [set('Bench press', 60, [14, 10, 8])]);
  assert.deepEqual([weightOf(failure, 41, 'Bench press').weight, weightOf(failure, 41, 'Bench press').change], [62.5, 'up']);
});

test('a typing mistake never becomes the next weight', () => {
  const state = person();
  for (const day of [0, 3]) log(state, day, [set('Bench press', 80, 8)]);
  log(state, 6, [{ name: 'Bench press', sets: [{ weight: 80, reps: 8 }, { weight: 800, reps: 8 }] }]);
  const next = weightOf(state, 9, 'Bench press');
  assert.equal(next.weight, 80);
  assert.match(next.check, /800 kg/);
  const alone = person();
  log(alone, 0, [set('Bench press', 800, 8)]);
  const first = weightOf(alone, 3, 'Bench press');
  assert.ok(first.weight === null && first.check && first.tryFirst.weight < 60);
  // A real jump after a first try that was too light is no mistake.
  const real = person();
  log(real, 0, [set('Leg press', 40, 10)]);
  log(real, 3, [set('Leg press', 150, 10)]);
  assert.equal(weightOf(real, 6, 'Leg press').check, undefined);
  assert.ok(weightOf(real, 6, 'Leg press').weight >= 150);
});

test('a saved max rises with them, without sending the program again', () => {
  const state = person();
  const squat = { name: 'Squat', max: 100, maxUnit: 'kg', setPlan: [{ reps: 5, percent: 65 }, { reps: 5, percent: 85, more: true }] };
  saveProgram(state, { sessions: [{ name: 'A', exercises: [squat] }, { name: 'B', exercises: [{ name: 'Bench press', sets: 3, reps: [8, 8] }] }] }, at(0));
  const today = day => getToday(state, {}, at(day)).exercises[0];
  assert.deepEqual([today(0).tryFirst, today(0).setPlan.map(({ weight }) => weight)], [undefined, [65, 85]]);
  const lift = (day, reps) => { log(state, day, [{ name: 'Squat', sets: [{ weight: 65, reps: 5 }, { weight: 85, reps }] }], { title: 'A' }); log(state, day + 1, [set('Bench press', 60, 8)], { title: 'B' }); };
  for (const day of [0, 7, 14]) lift(day, 7);
  assert.equal(today(16).raiseMax, undefined);
  lift(21, 7);
  assert.deepEqual(today(24).raiseMax, { from: 100, to: 105, unit: 'kg' });
  const saved = saveProgram(state, { maxes: [{ exercise: 'Squat', max: 105, unit: 'kg' }] }, at(24));
  assert.equal(saved.program.sessions.length, 2);
  assert.deepEqual([today(24).raiseMax, today(24).setPlan.map(({ weight }) => weight)], [undefined, [67.5, 87.5]]);
  assert.throws(() => saveProgram(state, { maxes: [{ exercise: 'Bench press', max: 90, unit: 'kg' }] }, at(24)), /no sets that go by a max/);
  assert.throws(() => saveProgram(state, {}, at(24)), /either sessions/);
  assert.ok(validLog(JSON.parse(JSON.stringify(state.log))));
});

test('an easy week doesn’t become the new normal, however it was logged', () => {
  for (const light of [90, 60]) {
    const state = person();
    for (const day of [-7, -5, 0, 2, 4]) log(state, day, [set('Squat', 100, 10)]);
    planBreak(state, { kind: 'easy', from: key(7), until: key(13) }, at(7));
    for (const day of [7, 9, 11]) log(state, day, [set('Squat', light, [8, 8])]);
    assert.equal(weightOf(state, 14, 'Squat').weight, 100);
  }
});

test('food changes wait until the scale clearly says so', () => {
  let seed = 3;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const water = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(6.283 * random()) * 0.5;
  // real is what they use compared with the formula. 1 means the plan works exactly.
  const weeks = (calories, real) => {
    const state = person({}, 'x', { calories });
    let kg = 80;
    for (let day = 0; day < 70; day += 1) {
      const uses = (10 * kg + 6.25 * 178 - 145) * 1.4 * real;
      const eaten = coachingContext(state).targets.calories;
      eat(state, day, eaten);
      kg += (eaten - uses) / 7700;
      if ([1, 3, 5].includes(day % 7)) weigh(state, day, kg + water());
      if (day % 7 !== 6) continue;
      const review = getReview(state, { feeling: 'right' }, at(day));
      if (review.realNeeds || review.suggested.some(({ key: what }) => what === 'calories')) return (day + 1) / 7;
    }
    return null;
  };
  const many = (calories, real) => Array.from({ length: 12 }, () => weeks(calories, real));
  for (const calories of [-15, 0, 10]) assert.ok(many(calories, 1).filter(Boolean).length <= 5, String(calories));
  assert.ok(many(-15, 0.8).every(week => week && week <= 8));
});

test('weighing in once a week is enough for a trend', () => {
  const state = person({}, 'Lose fat', { calories: -15, track: 'weight' });
  for (let day = 0; day <= 42; day += 7) weigh(state, day, 80 - day * 0.15);
  const review = getReview(state, { feeling: 'right' }, at(42));
  assert.ok(review.facts.some(fact => /went down 1\.\d kg a week/.test(fact)), review.facts.join());
  assert.ok(!review.missing.some(line => /Weigh in a few times/.test(line)));
  assert.ok(review.suggested.some(({ key: what, to }) => what === 'calories' && to === -10));
});

test('eating past the target is the reason, not the target', () => {
  const state = person({}, 'Lose fat', { calories: -15 });
  const { calories } = coachingContext(state).targets;
  for (let day = 0; day < 42; day += 1) { eat(state, day, calories + 400); if (day % 2) weigh(state, day, 80); }
  const review = getReview(state, { feeling: 'right' }, at(42));
  assert.match(review.missing.join(), /isn’t going down because you eat about 400 kcal/);
  assert.deepEqual(review.suggested.filter(({ key }) => key !== 'workoutDays'), []);
});

test('exercises that never get done come sooner', () => {
  const state = person();
  const done = {};
  let moved = 0;
  for (let day = 0; day < 42; day += 2) {
    const session = getToday(state, {}, at(day));
    if (session.type !== 'train') continue;
    if (session.sooner) moved += 1;
    const some = session.exercises.slice(0, 3);
    for (const { exercise } of some) done[exercise] = (done[exercise] ?? 0) + 1;
    log(state, day, some.map(move => set(move.exercise, move.weight ?? move.tryFirst?.weight ?? 0, 10)), { title: session.title });
  }
  assert.ok(moved > 0 && done['Seated leg curl'] >= 2 && done['Standing calf raise'] >= 2 && done['Dumbbell bench press'] >= 5, JSON.stringify(done));
  // Whoever finishes everything keeps the usual order.
  const whole = person();
  for (let day = 0; day < 28; day += 2) {
    const session = getToday(whole, {}, at(day));
    if (session.type !== 'train') continue;
    assert.equal(session.sooner, undefined);
    log(whole, day, session.exercises.map(move => set(move.exercise, move.weight ?? move.tryFirst?.weight ?? 0, 10)), { title: session.title });
  }
});

test('injuries people know by name take out what loads them', () => {
  for (const [text, group] of [['tennis elbow', 'elbows'], ['runner’s knee', 'knees'], ['plantar fasciitis', 'feet'], ['rotator cuff tear', 'shoulders'], ['torn meniscus', 'knees'], ['carpal tunnel', 'wrists'], ['Achilles tendonitis', 'feet']]) {
    const state = person();
    assert.equal(changeCoaching(state, 'report_limit', { kind: 'condition', text }).savedAs, 'movement');
    assert.ok(state.limits.length === 1 && state.limits[0].blockedGroups.includes(group), text);
    assert.equal(getToday(state, {}, at(0)).type, 'train');
    const { log: _, ...coaching } = JSON.parse(JSON.stringify(state));
    assert.ok(validState(coaching));
  }
  for (const text of ['I tore my ACL ten years ago', 'asthma', 'a hernia', 'scoliosis']) {
    const state = person();
    changeCoaching(state, 'report_limit', { kind: 'condition', text });
    assert.ok(state.limits.every(({ kind }) => kind === 'condition'), text);
  }
});

test('weeks with hotel dumbbells aren’t weeks off', () => {
  const back = trained => {
    const state = person();
    for (const day of [0, 3, 6]) log(state, day, [set('Leg press', 80, 9), set('Machine chest press', 40, 9)]);
    if (trained) for (let day = 9; day < 40; day += 3) log(state, day, [set('Dumbbell split squat', 16, 10), set('Dumbbell bench press', 20, 10)]);
    return [weightOf(state, 41, 'Leg press').weight, weightOf(state, 41, 'Machine chest press').weight];
  };
  const [legs, chest] = back(true);
  const [coldLegs, coldChest] = back(false);
  assert.ok(legs >= 70 && legs < 80 && legs > coldLegs && chest > coldChest, [legs, chest, coldLegs, coldChest].join());
  // Equipment that is only there for a while changes nothing about that.
  const state = person();
  saveEquipment(state, { place: 'Hotel', have: ['dumbbells', 'bench'], until: key(30) }, at(0));
  assert.ok(names(getToday(state, {}, at(1))).every(name => !/machine|cable|press$/i.test(name) || /dumbbell/i.test(name)));
});

const running = (goal, runs, details = {}) => {
  const state = person({ workoutDays: 3, ...details }, 'Run', { cardio: { activity: 'Running', days: 3, ...goal } });
  state.goals[0].startedOn = key(0);
  for (const [day, km, pace] of runs) log(state, day, [{ name: 'Running', sets: [{ distanceKm: km, seconds: Math.round(km * pace) }] }]);
  return state;
};
const follow = (state, from, to, pace) => {
  const seen = [];
  for (let day = from; day < to; day += 1) {
    const session = getToday(state, {}, at(day));
    if (session.type !== 'train') continue;
    const [move] = session.exercises;
    seen.push({ day, ...move });
    log(state, day, session.exercises.map(({ exercise, run, distanceKm, weight, tryFirst }) => (distanceKm ? { name: exercise, ...(run ? { run } : {}), sets: [{ distanceKm, seconds: Math.round(distanceKm * pace) }] } : set(exercise, weight ?? tryFirst?.weight ?? 0, 8))));
  }
  return seen;
};

test('after the goal distance, one full run a week is enough', () => {
  const seen = follow(running({ distanceKm: 10 }, [[-6, 9, 340], [-4, 7, 340], [-1, 9.8, 340]]), 7, 28, 340);
  assert.equal(seen.filter(({ distanceKm }) => distanceKm === 10).length, 3);
  assert.ok(seen.filter(({ distanceKm }) => distanceKm < 7).length >= 5, seen.map(({ distanceKm }) => distanceKm).join());
});

test('long runs stop at about three hours, and nobody runs a marathon in training', () => {
  for (const experience of ['new', 'some']) {
    const state = running({ distanceKm: 42.2, days: 4 }, [[-6, 16, 540], [-4, 9, 540], [-2, 9, 540]], { workoutDays: 4 });
    Object.assign(state.goals[0].plan, { by: key(120), event: true, experience });
    const longest = Math.max(...follow(state, 0, 90, 540).map(({ distanceKm = 0 }) => distanceKm));
    assert.ok(longest >= 18 && longest <= 20.5, experience + ' ' + longest);
  }
});

test('short races get a long, a fast, and an easy day', () => {
  for (const [activity, distanceKm, minutes, pace] of [['Running', 3, 12, 300], ['Rowing machine', 2, 7.5, 250], ['Swimming', 0.4, 8, 1500]]) {
    const state = person({}, 'Get faster', { cardio: { activity, distanceKm, minutes, days: 3 } });
    state.goals[0].startedOn = key(0);
    for (const day of [-6, -4, -2]) log(state, day, [{ name: activity, sets: [{ distanceKm, seconds: distanceKm * pace }] }]);
    const seen = follow(state, 0, 7, pace);
    assert.deepEqual(seen.map(({ run }) => run), ['long', 'intervals', 'easy'], activity);
    assert.ok(seen[0].distanceKm > distanceKm && seen[1].parts.work && seen[1].distanceKm < distanceKm * 2);
  }
  const test3 = person({}, 'Get faster', { cardio: { activity: 'Rowing machine', distanceKm: 2, minutes: 7.5, days: 3 } });
  test3.goals[0].startedOn = key(-21);
  for (const day of [-6, -4, 0]) log(test3, day, [{ name: 'Rowing machine', sets: [{ distanceKm: 2, seconds: 500 }] }]);
  // The day after a row is a day off, and the test comes when they're fresh.
  assert.equal(getToday(test3, {}, at(1)).type, 'rest');
  assert.match(getToday(test3, {}, at(2)).exercises[0].why, /Test day/);
});

test('short names belong to the full ones', () => {
  for (const [full, ...short] of [['Bench press', 'bench', 'BB bench', 'flat barbell bench'], ['Overhead press', 'OHP', 'military press'], ['Romanian deadlift', 'RDL'], ['Dumbbell Romanian deadlift', 'DB RDLs'], ['Squat', 'back squat'], ['Deadlift', 'conventional deadlift'], ['Incline dumbbell press', 'incline db bench'], ['Lateral raise', 'lat raises']]) {
    for (const name of short) assert.equal(exerciseKey(name), exerciseKey(full), name);
  }
  for (const [one, other] of [['Front squat', 'Squat'], ['Bulgarian split squat', 'Squat'], ['Bench dips', 'Bench press'], ['Dumbbell bench press', 'Bench press'], ['Push press', 'Overhead press']]) assert.notEqual(exerciseKey(one), exerciseKey(other));
  assert.equal(namesInEnglish({ exercises: [{ name: 'OHP' }] }).exercises[0].name, 'Overhead press');
  const state = person();
  log(state, 0, [set('Bench press', 80, 12)]);
  assert.equal(weightOf(state, 3, 'bench').weight, 82.5);
});
