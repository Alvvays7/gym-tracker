// Doctor’s limits in kilos, casts, notes that mention pain, easy weeks, sixes and high reps, two gyms, classes, and foods they can’t eat.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, recordLimits, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { exerciseKey } from './plugin/lib/planner.js';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';
import { planBreak } from './plugin/lib/breaks.mjs';
import { importWorkouts } from './plugin/lib/import-workouts.mjs';
import { notForThem } from './plugin/lib/allergies.mjs';
import { saveProgram } from './plugin/lib/program.mjs';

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


test('a doctor’s limit in kilos holds for every exercise, until a doctor lifts it', () => {
  for (const [text, kind] of [['Doctor told me not to lift over 10 kg', 'condition'], ['my doctor says max 10 kg', 'movement'], ['I can’t lift anything heavier than 10 kg', 'condition'], ['no heavy lifting for 6 weeks', 'health']]) {
    const state = person();
    for (const day of [0, 2, 4]) log(state, day, [set('Squat', 100, 8), set('Dumbbell bench press', 30, 8), set('Seated cable row', 60), set('Pull-ups', 0, 8)]);
    const { limitIds: [id], next } = changeCoaching(state, 'report_limit', { kind, text });
    assert.match(next, /10 kg/, text);
    const today = getToday(state, {}, at(7));
    assert.ok(today.exercises.length >= 3, text);
    for (const { exercise, weight, tryFirst } of today.exercises) assert.ok((weight ?? tryFirst?.weight ?? 0) * (/dumbbell/i.test(exercise) ? 2 : 1) <= 10, text + ': ' + exercise);
    assert.ok(!names(today).some(name => /^(?:Squat|Pull-ups)$/.test(name)), text);
    assert.deepEqual([plan(state, 7, 'Squat').weight, plan(state, 7, 'Seated cable row').weight, plan(state, 7, 'Dumbbell bench press').weight], [null, 10, 5]);
    // Not the food, which has nothing to do with it.
    assert.equal(coachingContext(state).limits.foodHold, false, text);
    valid(state);
    changeCoaching(state, 'clear_limit', { limitId: id, text: 'My doctor said I can lift normally again' });
    assert.ok(plan(state, 7, 'Squat').weight >= 80, text);
  }
  const knee = person();
  for (const day of [0, 2, 4]) log(knee, day, [set('Squat', 100, 8), set('Bench press', 80, 8)]);
  changeCoaching(knee, 'report_limit', { kind: 'condition', text: 'physio says not over 60 kg on squats' });
  assert.deepEqual([plan(knee, 7, 'Squat').weight, plan(knee, 7, 'Bench press').weight], [60, 80]);
  const fact = person();
  recordLimits(fact, 'My doctor said no lifting over 15 kg');
  assert.match(coachingContext(fact).notices.join(' '), /no more than 15 kg/);
  // The scale isn't a dumbbell.
  assert.doesNotMatch(report('my doctor says I can’t gain more than 5 kg').notices, /They were told/);
});

test('a cast, a boot, or crutches pause training, and old ones don’t', () => {
  for (const [text, kind] of [['I have a cast on my wrist', 'condition'], ['boot on my foot', 'movement'], ['on crutches', 'health'], ['my arm is in a sling', 'condition']]) assert.equal(report(text, kind).stopped, true, text);
  for (const text of ['my cast came off last month', 'I love my cast iron pan', 'I was on crutches two years ago']) assert.equal(report(text).stopped, false, text);
});

test('operations under everyday names, heat, and fainting long ago', () => {
  for (const text of ['breast implants 3 weeks ago', 'boob job last week', 'tummy tuck 4 weeks ago', 'had liposuction last week', 'LASIK yesterday', 'nose job two weeks ago']) assert.equal(report(text).stopped, true, text);
  for (const text of ['abortion last week', 'I had an abortion last week']) assert.match(report(text).notices, /sorry/, text);
  for (const text of ['I fainted once as a teenager', 'I have breast implants']) assert.equal(report(text).stopped, false, text);
  for (const text of ['sunstroke yesterday', 'my pee is dark because I drank too little', 'dark urine after eating beets']) { const { result, stopped } = report(text); assert.ok(result.notSaved && !stopped, text); }
  for (const text of ['sudden weakness in one hand', 'I keep seeing double', 'I feel like I’m going to pass out', 'dark urine and very sore muscles after the workout']) assert.equal(report(text).result.savedAs, 'warning sign', text);
});

test('a doctor’s yes in the same sentence counts, and a maybe doesn’t', () => {
  for (const text of ['My doctor cleared me after my heart attack', 'had a heart attack in 2020, doctor says I can train', 'I had surgery 3 weeks ago, my surgeon said I can lift again']) assert.equal(report(text).stopped, false, text);
  for (const text of ['My doctor will clear me next week after my heart attack', 'heart attack last year, doctor says only light walking', 'my doctor hasn’t cleared me after my heart attack', 'heart attack last month', 'breast implants 3 weeks ago']) assert.equal(report(text).stopped, true, text);
});

test('periods that stay away and far too little food stop the diet and say why', () => {
  for (const text of ['Haven’t had my period for 5 months', 'I lost my period']) { const { food, stopped, result } = report(text, 'condition'); assert.deepEqual([food, stopped], [true, false], text); assert.match(result.next, /No diet until/, text); }
  assert.match(report('I only eat 600 calories a day', 'health').result.next, /less than any adult/);
  for (const text of ['no period for 5 months because of my IUD', 'my period is late this month']) assert.doesNotMatch(report(text).notices, /No diet until/, text);
});

test('notes about pops, dizziness, and pain get an answer, and ordinary ones don’t', () => {
  const noted = note => { const { first, askAbout } = log(person(), 0, [set('Squat', 60)], { note }); return [Boolean(first), Boolean(askAbout)]; };
  for (const note of ['heard a pop in my knee', 'tore something in my biceps', 'dizzy between sets']) assert.deepEqual(noted(note), [true, false], note);
  for (const note of ['my shoulder hurt the whole time', 'knee pain on squats, 4/10']) assert.deepEqual(noted(note), [false, true], note);
  for (const note of ['felt great, popped a PR', 'no knee pain today!', 'quads sore, DOMS', 'my shoulder clicks, no pain', 'shoulder feels better than last week', 'snapped a photo of my back', 'not dizzy today']) assert.deepEqual(noted(note), [false, false], note);
});

test('a goal that names pain leaves out what loads it, and a partner’s pregnancy is theirs', () => {
  for (const [text, group] of [['Get rid of my knee pain', 'knees'], ['Lose weight for my back pain', 'back']]) {
    const state = person();
    assert.ok(changeCoaching(state, 'save_goal', { text, plan: {} }).leftOut.limitId, text);
    assert.ok(coachingContext(state).limits.blockedGroups.includes(group), text);
  }
  for (const text of ['Run a 10k without knee pain', 'Strong back', 'Build muscle, had back pain years ago']) assert.equal(changeCoaching(person(), 'save_goal', { text, plan: {} }).leftOut, undefined, text);
  const holds = (text, details = {}) => coachingContext(person(details, text, { calories: -15 })).limits.foodHold;
  assert.deepEqual([holds('Lose 5 kg before my C-section', { sex: 'female' }), holds('My wife and I are pregnant, lose 5 kg')], [true, false]);
  const partner = person();
  assert.match(changeCoaching(partner, 'report_limit', { kind: 'health', text: 'my wife and I are pregnant' }).notSaved, /partner/);
  assert.equal(coachingContext(partner).limits.foodHold, false);
});

test('a stomach bug doesn’t change the diet, and truly losing too fast still does', () => {
  const food = (pace, drop, sick) => {
    const state = person({}, 'Lose fat', { calories: -15 });
    const seen = [];
    for (let day = 0; day < 41; day += 1) {
      changeLog(state, 'log_meal', { day: key(day), label: 'All', calories: 2050, protein: 130 }, at(day));
      changeLog(state, 'log_weight', { day: key(day), weight: Math.round((80 - day * pace - (day > 27 && day < 33 ? drop : 0) + Math.sin(day * 7) * 0.3) * 10) / 10, unit: 'kg' }, at(day));
      if (day === 28 && sick) planBreak(state, { kind: 'sick', until: key(30) }, at(day));
      if (day >= 30) seen.push(...getReview(state, { feeling: 'right' }, at(day)).suggested.filter(({ key: name }) => name === 'calories'));
    }
    return seen.length;
  };
  assert.deepEqual([food(0.06, 2.5, false), food(0.06, 2.5, true)], [0, 0]);
  assert.ok(food(0.145, 0, false) > 0);
});

test('a 5/3/1 that misses week after week lowers the max', () => {
  for (const [off, lower] of [[-1, true], [0, false], [3, false]]) {
    const state = person();
    const week = (name, sets) => ({ name, exercises: [{ name: 'Squat', max: 100, maxUnit: 'kg', setPlan: sets.map(([reps, percent, more]) => ({ reps, percent, ...(more ? { more } : {}) })) }] });
    saveProgram(state, { sessions: [week('W1', [[5, 65], [5, 75], [5, 85, true]]), week('W2', [[3, 70], [3, 80], [3, 90, true]]), week('W3', [[5, 75], [3, 85], [1, 95, true]])] }, at(0));
    for (const day of [0, 7]) {
      const { title, exercises: [{ setPlan }] } = getToday(state, {}, at(day));
      log(state, day, [{ name: 'Squat', sets: setPlan.map(({ weight, reps, more }) => ({ weight, reps: reps + (more ? off : 0) })) }], { title });
    }
    assert.equal(Boolean(getToday(state, {}, at(14)).exercises[0].lowerMax), lower, String(off));
  }
});

test('sixes and high reps stay what they are', () => {
  for (const [reps, low, high] of [[6, 6, 8], [7, 7, 9]]) {
    const state = person();
    for (const day of [0, 3, 7, 10]) log(state, day, [set('Bench press', 80, reps)]);
    assert.deepEqual([plan(state, 14, 'Bench press').change === 'down', plan(state, 14, 'Bench press').reps], [false, low + '–' + high]);
  }
  const light = person();
  for (const day of [0, 3, 7, 10]) log(light, day, [set('Lateral raise', 8, 20)]);
  assert.match(plan(light, 14, 'Lateral raise').reps, /^1\d–2\d$/);
});

test('their own weight typed for pull-ups isn’t an extra 80 kg', () => {
  const state = person();
  const { check } = log(state, 0, [set('Pull-ups', 80, 8), set('Dips', 80, 10), set('Weighted pull-ups', 20, 5)]);
  assert.match(check.join(' '), /Pull-ups/);
  assert.deepEqual(state.log.workouts[0].exercises.map(({ sets }) => sets[0].weight), [0, 0, 20]);
});

test('failed sets come along in an import, and a run outside isn’t a treadmill', () => {
  const state = person();
  const csv = 'Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Distance,Seconds\n' + [['1', 80, 8], ['2', 90, 0]].map(([order, weight, reps]) => '"2026-12-01 10:00:00","Push","Bench Press (Barbell)",' + order + ',' + weight + ',' + reps + ',0,0').join('\n');
  assert.equal(importWorkouts(state, { csv, unit: 'kg', dateOrder: 'day first', confirm: true }, at(0)).skipped.unreadable, 0);
  assert.deepEqual(state.log.workouts[0].exercises[0].sets, [{ weight: 80, reps: 8 }, { weight: 90, reps: 0 }]);
  valid(state);
  const runner = person();
  for (const [day, name] of [[0, 'Treadmill'], [2, 'Running']]) log(runner, day, [{ name, sets: [{ distanceKm: 4, seconds: 1400 }] }]);
  assert.deepEqual(runner.log.workouts.map(({ exercises }) => exercises[0].name), ['Treadmill', 'Running']);
});

test('more everyday names find their history', () => {
  for (const [one, other] of [['ham curl', 'Leg curl'], ['rev fly', 'Rear delt fly'], ['tbar row', 'T-bar row'], ['Hex bar deadlift', 'Trap bar deadlift'], ['DB shoulder press', 'Dumbbell overhead press'], ['TRX row', 'Suspension row'], ['Kickbacks', 'Triceps kickback'], ['Air squats', 'Bodyweight squat']]) assert.equal(exerciseKey(one), exerciseKey(other), one);
  for (const [one, other] of [['Glute kickback', 'Kickback'], ['Reverse machine fly', 'Reverse fly'], ['Squat', 'Air squat'], ['Seated leg curl', 'Leg curl']]) assert.notEqual(exerciseKey(one), exerciseKey(other), one);
});

test('two gyms stay side by side, each with its own weights', () => {
  const state = person();
  const have = ['barbell', 'bench', 'dumbbells', 'cables', 'machines'];
  saveEquipment(state, { place: 'Gym A', have }, at(0));
  log(state, 1, [set('Leg press', 100)]);
  assert.deepEqual(saveEquipment(state, { place: 'Gym B', have }, at(2)).alsoSaved, ['Gym A']);
  log(state, 2, [set('Leg press', 70)], { place: 'Gym B' });
  log(state, 5, [set('Leg press', 105)], { place: 'Gym A' });
  assert.deepEqual(['Gym A', 'Gym B'].map(place => getWeight(state, { exercises: [{ name: 'Leg press' }], place }, at(8)).exercises[0].weight), [105, 70]);
  valid(state);
});

test('classes count for someone who does nothing else', () => {
  const pilates = (details, text, days, more = []) => { const state = person(details, text); for (const day of days) log(state, day, [{ name: 'Pilates', sets: [{ seconds: 3000 }] }]); for (const day of more) log(state, day, [set('Squat', 60)]); return getToday(state, {}, at(9)).week.done; };
  assert.equal(pilates({ workoutDays: 2 }, 'Get fitter', [0, 3, 7, 9]), 2);
  assert.equal(pilates({ workoutDays: 2 }, 'Two pilates classes a week', [7]), 1);
  assert.equal(pilates({ workoutDays: 2 }, 'Get fitter', [1, 8], [0, 7]), 1);
});

test('a food they said they can’t eat is flagged like an allergy', () => {
  const flagged = (fact, food) => { const state = person(); state.facts.push(fact); return notForThem(state, [food]).length > 0; };
  for (const [fact, food] of [['I can’t eat nuts', 'Peanut butter toast'], ['I cannot have dairy', 'Cheese omelette'], ['We can’t have eggs or soy', 'Tofu bowl']]) assert.equal(flagged(fact, food), true, fact);
  for (const fact of ['I can’t eat before a run', 'I can’t eat breakfast', 'My wife can’t eat nuts', 'I can’t eat more than 3 meals']) assert.equal(flagged(fact, 'Peanut butter toast'), false, fact);
});
