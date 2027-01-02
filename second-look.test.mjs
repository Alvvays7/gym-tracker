// Training around a sore knee, water on a diet, easy days, hard weeks, signs in notes, operations, typed inches, short sessions, failed lifts, and rest-pause.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { exerciseKey } from './plugin/lib/planner.js';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeight } from './plugin/lib/training.mjs';
import { getReview, saveCheckIn } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps = 10, times = 3) => ({ name, sets: (Array.isArray(reps) ? reps : Array(times).fill(reps)).map((count, index) => ({ weight: Array.isArray(weight) ? weight[index] : weight, reps: count })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const plan = (state, day, name) => getWeight(state, { exercises: [{ name }] }, at(day)).exercises[0];
const names = today => today.exercises.map(({ exercise }) => exercise);
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get fitter', goal = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan: goal });
  Object.assign(state.goals[0], { startedOn: key(0), foodSince: key(0), ...(state.goals[0].dietSince ? { dietSince: key(0) } : {}) });
  return state;
}
const train = (state, day, today) => log(state, day, today.exercises.map(({ exercise, weight, reps, sets = 3 }) => set(exercise, weight ?? 20, Number(/\d+/.exec(reps ?? '10')[0]), sets)), { title: today.title });
const report = (text, kind = 'condition', more = {}) => {
  const state = person({ sex: 'female' }, 'Lose weight', { calories: -15 });
  const result = changeCoaching(state, 'report_limit', { kind, text, ...more });
  const { limits, notices } = coachingContext(state);
  return { state, result, stopped: limits.trainingPaused, food: limits.foodHold, groups: limits.blockedGroups, notices: notices.join(' ') };
};

test('a knee that hurts with squats is something to train around, and a swollen one still pauses', () => {
  for (const [text, area, group] of [['my knee hurts when I squat', 'knee', 'knees'], ['my elbow hurts when I curl', 'elbow', 'elbows']]) {
    const { stopped, groups } = report(text, 'movement', { area });
    assert.equal(stopped, false, text);
    assert.ok(groups.includes(group), text);
  }
  for (const text of ['I tore my calf', 'my knee hurts and is swollen']) assert.equal(report(text, 'movement', { area: 'knee' }).stopped, true, text);
  assert.equal(report('my knee hurts when I squat', 'injury').stopped, true);
  const goal = person({}, 'Get strong, my knee hurts when I squat');
  assert.equal(coachingContext(goal).limits.trainingPaused, false);
  assert.ok(coachingContext(goal).limits.blockedGroups.includes('knees'));
});

test('signs that need a doctor stop training, and things that only sound like them don’t', () => {
  for (const text of ['severe back pain and can’t control my bladder', 'dehydrated and confused after the run', 'pressure on my chest when I walk fast', 'my chest hurts when I climb stairs',
    'left arm pain and sweating', 'vision goes blurry when squatting', 'I lost my vision for a second when deadlifting', 'I had a seizure last week', 'I have a headache since the boxing match',
    'night sweats and fever for weeks', 'my eyes are yellow', 'pain in my calf after a long flight', 'I have a family history of heart disease and I have chest pain']) assert.equal(report(text).stopped, true, text);
  for (const text of ['pressure on my chest when I bench', 'lost weight without changing my diet, just from walking', 'I faint when I see blood', 'confused about my running plan', 'I see stars after heavy squats',
    'hot flashes and night sweats from menopause', 'I have epilepsy', 'calf pain after a flight of stairs', 'no night sweats']) assert.equal(report(text).stopped, false, text);
});

test('an operation counts under any name, and a father’s heart attack isn’t theirs', () => {
  for (const text of ['gallbladder removed last week', 'got my tonsils out on monday', 'keyhole on my shoulder 3 weeks ago', 'stent put in last month', 'hernia op last month']) assert.equal(report(text).stopped, true, text);
  for (const text of ['appendix removed in 2010', 'I’m having surgery next week', 'vasectomy 3 years ago', 'my knee operation is next month']) assert.equal(report(text).stopped, false, text);
  assert.ok(report('vasectomy 3 days ago').result.notSaved);
  for (const text of ['dad died of a heart attack at 50', 'heart disease runs in my family', 'my girlfriend is pregnant']) {
    const { state, result, stopped, food } = report(text);
    assert.ok(result.notSaved && result.next, text);
    assert.deepEqual([stopped, food, state.limits.length], [false, false, 0], text);
  }
  assert.equal(report('I had a heart attack at 50').stopped, true);
});

test('weight from a pregnancy isn’t a pregnancy, and being pregnant ends the trying', () => {
  for (const text of ['Lose weight after pregnancy', 'Flat belly after two pregnancies', 'Lose the pregnancy weight', 'Get fit before getting pregnant next year', 'Lose weight so I can get pregnant']) {
    const state = person({ sex: 'female' }, text, { calories: -15 });
    assert.equal(state.goals[0].plan.calories, -15, text);
    assert.equal(coachingContext(state).limits.foodHold, false, text);
  }
  assert.equal(person({ sex: 'female' }, 'Stay fit, I’m 20 weeks pregnant', { calories: -15 }).goals[0].plan.calories, 0);
  const { state } = report('we are trying for a baby');
  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I’m pregnant!' });
  assert.deepEqual(state.limits.map(({ condition }) => condition), ['pregnancy']);
  assert.doesNotMatch(coachingContext(state).notices.join(' '), /small calorie deficit/);
});

test('nearly passing out in a workout note is answered first', () => {
  for (const note of ['nearly passed out after the last set', 'chest felt tight during the run', 'heart was skipping beats']) assert.match(log(person(), 0, [set('Squat', 100, 5)], { note }).first, /doctor/, note);
  for (const note of ['great session', 'no chest pain today', 'chest hurt from the bench yesterday']) assert.equal(log(person(), 0, [set('Squat', 100, 5)], { note }).first, undefined, note);
});

const food = (state, day, calories) => changeLog(state, 'log_meal', { day: key(day), label: 'Food', calories, protein: 130 }, at(day));
const weigh = (state, day, kilos) => changeLog(state, 'log_weight', { weight: kilos, unit: 'kg', day: key(day), sure: true }, at(day));
const noise = day => Math.sin(day * 12.9898) * 0.4;

test('water on a diet doesn’t lower the target, and a real standstill still does', () => {
  for (const [line, lower] of [[day => 80 - day * 0.06 + (day > 20 ? 1.5 : 0), false], [() => 80, true]]) {
    const state = person({}, 'Lose fat', { calories: -15 });
    const { calories } = coachingContext(state).targets;
    for (let day = 0; day < 42; day += 1) { food(state, day, calories); weigh(state, day, Math.round((line(day) + noise(day)) * 10) / 10); }
    const { realNeeds } = getReview(state, { feeling: 'right' }, at(42));
    assert.equal(Boolean(realNeeds?.targetThen < calories), lower);
  }
});

test('hardly eating all week isn’t called fine because of the weekend', () => {
  const week = (weekday, weekend) => {
    const state = person({ sex: 'female', weight: 65, height: 165 }, 'Lose fat', { calories: -15 });
    for (let day = 0; day < 28; day += 1) { food(state, day, day % 7 > 4 ? weekend : weekday); weigh(state, day, Math.round((65 + noise(day)) * 10) / 10); }
    return getReview(state, { feeling: 'right' }, at(28)).facts.join(' ');
  };
  assert.match(week(1000, 3800), /far under the target.*eating more on the other days/);
  assert.doesNotMatch(week(1000, 3800), /Most days fit/);
  assert.match(week(1500, 3000), /Most days fit the food target/);
});

test('an easy day or easy week of their own doesn’t become the new weight, and staying lighter does', () => {
  for (const [kilos, more] of [[60, { felt: 'easy' }], [90, {}]]) {
    const state = person();
    for (const day of [0, 3, 7]) log(state, day, [set('Squat', 120, 8)]);
    log(state, 10, [set('Squat', kilos, 8)], more);
    assert.equal(plan(state, 14, 'Squat').weight, 120);
    log(state, 14, [set('Squat', kilos, 8)], more);
    log(state, 18, [set('Squat', kilos, 8)], more);
    assert.ok(plan(state, 21, 'Squat').weight <= kilos + 5);
  }
  const heavy = person();
  log(heavy, 0, [set('Squat', 80, [8, 5, 3])]);
  log(heavy, 3, [set('Squat', 60, 10)]);
  assert.equal(plan(heavy, 6, 'Squat').weight, 60);
});

test('too hard twice brings the weights down once, and breaks stop growing', () => {
  const state = person();
  const applied = [];
  let lighter = null;
  for (let day = 0; day < 42; day += 1) {
    const today = getToday(state, {}, at(day));
    if (today.type === 'train') train(state, day, today);
    if (day % 7 !== 6) continue;
    const { suggested, missing, lighterWeights } = getReview(state, { feeling: 'hard' }, at(day));
    if (day === 13) { assert.match(lighterWeights, /10% lighter/); lighter = plan(state, day, 'Leg press').weight; }
    if (day === 20) assert.match(missing.join(' '), /3 check-ins in a row were too hard/);
    applied.push(saveCheckIn(state, { feeling: 'hard', changes: suggested.map(({ key: field, to }) => ({ key: field, to })) }, at(day)).applied.join());
    if (day === 13) assert.ok(plan(state, 14, 'Leg press').weight < lighter);
  }
  assert.match(applied[0], /3 → 2/);
  assert.match(applied[1], /^Weights: about 10% lighter/);
  assert.ok(state.goals[0].plan.rest <= 180);
  valid(state);
});

test('two short sessions aren’t cut to one after weeks without training', () => {
  const state = person({ workoutDays: 4 });
  train(state, 0, getToday(state, {}, at(0)));
  saveCheckIn(state, { feeling: 'right', changes: [{ key: 'workoutDays', to: 2 }] }, at(14));
  assert.deepEqual(getReview(state, { feeling: 'right' }, at(21)).suggested.filter(({ key: field }) => field === 'workoutDays'), []);
});

test('inches and a missing digit are asked about, and heavy people aren’t turned away', () => {
  const state = person();
  for (const details of [{ height: 59 }, { height: 71 }, { weight: 8 }, { age: 3 }]) assert.throws(() => changeCoaching(state, 'save_details', details), /Nothing was saved/);
  assert.equal(state.details.height, 178);
  assert.equal(changeCoaching(state, 'save_details', { height: 125, sure: true }).saved, true);
  assert.equal(state.details.sure, undefined);
  const heavy = person();
  assert.match(changeCoaching(heavy, 'save_details', { height: 170, weight: 180 }).check[0], /180 lb is 82 kg/);
  assert.equal(heavy.details.weight, 180);
  assert.equal(changeCoaching(person(), 'save_details', { weight: 150 }).check, undefined);
  valid(state);
});

test('the area they care about gets its exercise in short sessions too', () => {
  const about = { arms: /curl|triceps/i, glutes: /hip|glute|romanian/i, calves: /calf/i, forearms: /wrist/i, core: /crunch|knee raise|dead bug/i };
  for (const [area, pattern] of Object.entries(about)) for (const sessionMinutes of [10, 15, 20, 30]) {
    const state = person({ sessionMinutes }, 'Get fitter', { focus: [area] });
    const today = getToday(state, {}, at(0));
    assert.ok(names(today).some(name => pattern.test(name)), area + ' in ' + sessionMinutes + ': ' + names(today));
    assert.ok(names(today).some(name => !pattern.test(name)), area);
    assert.ok(today.minutes <= sessionMinutes + 1);
  }
  const three = person({ sessionMinutes: 30 }, 'Get fitter', { focus: ['arms', 'glutes', 'calves'] });
  const all = names(getToday(three, {}, at(0))).join();
  for (const area of ['arms', 'glutes', 'calves']) assert.match(all, about[area]);
});

test('snatches stay at their few reps, and bands and barbells get first tries that exist', () => {
  const state = person();
  for (const day of [0, 2, 4]) log(state, day, [set('Snatch', 60, 2, 5), set('Clean and jerk', 80, 1, 5)]);
  for (const [name, kilos, reps] of [['Snatch', 60, '2–3'], ['Clean and jerk', 80, '1–2']]) assert.deepEqual([plan(state, 7, name).weight, plan(state, 7, name).reps, plan(state, 7, name).change], [kilos, reps, 'same']);
  const bands = person();
  saveEquipment(bands, { place: 'Home', have: ['bands'], unit: 'kg' }, at(0));
  assert.equal(plan(bands, 0, 'Band row').tryFirst, undefined);
  assert.match(plan(bands, 0, 'Band row').why, /light band/);
  const bar = person();
  saveEquipment(bar, { place: 'Home', have: ['barbell'], unit: 'kg' }, at(0));
  for (const { exercise, tryFirst } of getToday(bar, {}, at(0)).exercises) if (!/barbell/i.test(exercise)) assert.equal(tryFirst, undefined, exercise);
});

test('pull-ups start with the question whether one works, and lowering comes first', () => {
  assert.match(plan(person(), 0, 'Pull-ups').why, /Ask first if they can do one/);
  const state = person({ sex: 'female', weight: 65, height: 168 });
  saveEquipment(state, { place: 'Park', have: ['pull-up bar'], unit: 'kg' }, at(0));
  for (const day of [0, 2, 4]) {
    const today = getToday(state, {}, at(day));
    assert.ok(names(today).includes('Negative pull-ups') && !names(today).includes('Pull-ups'));
    assert.equal(today.exercises.find(({ exercise }) => exercise === 'Negative pull-ups').reps, '3–6');
    train(state, day, today);
  }
  log(state, 7, [set('Negative pull-ups', 0, 6), set('Push-ups', 0, 10)]);
  const later = [9, 11].map(day => { const today = getToday(state, {}, at(day)); train(state, day, today); return names(today); }).flat();
  assert.ok(later.includes('Pull-ups'));
});

test('everyday names share one history', () => {
  for (const [one, other] of [['Press-ups', 'Push-ups'], ['KB swing', 'Kettlebell swings'], ['Face pulls', 'Cable face pull'], ['Single arm DB row', 'One-arm dumbbell row'], ['Smith squat', 'Smith machine squat'], ['Hammer curls', 'Dumbbell hammer curl'], ['Glute drive', 'Hip thrust machine'], ['DB chest press', 'Dumbbell bench press']]) assert.equal(exerciseKey(one), exerciseKey(other), one);
  for (const [one, other] of [['Bench dips', 'Dips'], ['Hip thrust', 'Hip thrust machine'], ['Chest-supported row', 'Dumbbell row'], ['Overhead press', 'Push press']]) assert.notEqual(exerciseKey(one), exerciseKey(other), one);
  const state = person();
  assert.deepEqual(changeLog(state, 'log_workout', { day: key(0), exercises: [{ name: 'Press-ups', sets: [{ reps: 12 }] }] }, at(0)).check, []);
});

test('a lift that failed can be saved and is taken into account', () => {
  const state = person();
  for (const day of [0, 3]) log(state, day, [set('Bench press', 80, 12)]);
  assert.deepEqual(log(state, 7, [set('Bench press', 80, [12, 12, 0])]).workout.exercises['Bench press'].at(-1), '80 kg, failed');
  assert.deepEqual([plan(state, 10, 'Bench press').change, plan(state, 10, 'Bench press').weight], ['same', 80]);
  log(state, 10, [set('Bench press', 80, [12, 11, 0])]);
  assert.equal(plan(state, 13, 'Bench press').change, 'down');
  valid(state);
  const brave = person();
  for (const day of [0, 3]) log(brave, day, [set('Bench press', 80, 12)]);
  log(brave, 7, [set('Bench press', [80, 80, 100], [12, 12, 0])]);
  assert.equal(plan(brave, 10, 'Bench press').weight, 82.5);
  const first = person();
  log(first, 0, [set('Squat', 100, 0, 1)]);
  assert.equal(plan(first, 3, 'Squat').weight, 65);
});

test('with rest-pause sets the long first set counts', () => {
  const state = person();
  log(state, 0, [set('Leg extension', 50, [15, 4, 4, 4])]);
  assert.deepEqual([plan(state, 3, 'Leg extension').change, plan(state, 3, 'Leg extension').weight], ['up', 52.5]);
  const less = person();
  log(less, 0, [set('Leg extension', 50, [10, 4, 4, 3])]);
  assert.deepEqual([plan(less, 3, 'Leg extension').weight, plan(less, 3, 'Leg extension').aim], [50, 12]);
});
