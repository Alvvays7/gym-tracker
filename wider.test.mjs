// More kinds of people and goals: lasting conditions, new mothers, meets, muscle-ups, Hyrox, home gyms, and food that changes with the date.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, followPhases, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { getProgress } from './plugin/lib/progress-report.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps, count = 3) => ({ name, sets: Array(count).fill({ weight, reps }) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const names = session => (session.exercises ?? []).map(({ exercise }) => exercise);
const weightOf = (state, name, day) => getWeight(state, { exercises: [{ name }] }, at(day)).exercises[0];
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get stronger', plan = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  return state;
}
// Trains as told, day by day.
function follow(state, from, to) {
  const seen = [];
  for (let day = from; day < to; day += 1) {
    const session = getToday(state, {}, at(day));
    if (session.type !== 'train') continue;
    seen.push(session);
    log(state, day, session.exercises.map(move => ({
      name: move.exercise,
      sets: move.distanceKm ? [{ distanceKm: move.distanceKm, seconds: Math.round(move.distanceKm * 340) }] : move.minutes ? [{ seconds: move.minutes * 60 }]
        : Array(move.sets ?? 2).fill(move.each ? { weight: 20, distanceKm: 0.05 } : { weight: move.weight ?? move.tryFirst?.weight ?? 0, reps: parseInt(move.aim ?? move.reps, 10) || 8 }),
    })), session.logWith ?? {});
  }
  return seen;
}

test('doing what the coach says makes the weights go up', () => {
  const state = person();
  const first = follow(state, 0, 7);
  const last = follow(state, 7, 56);
  assert.ok(new Set([...first, ...last].flatMap(names)).size <= 12, 'the same exercises come back');
  const press = last.flatMap(({ exercises }) => exercises).filter(({ exercise }) => exercise === 'Leg press').map(({ weight }) => weight);
  assert.ok(press.at(-1) > press[0], press.join());
});

test('conditions change the right things, and a cold or hay fever changes nothing', () => {
  const report = text => { const state = person(); const result = changeCoaching(state, 'report_limit', { kind: 'condition', text }); return { state, result, context: coachingContext(state) }; };
  assert.equal(report('hay fever').context.limits.careful, false);
  assert.equal(report('high blood pressure').context.limits.careful, true);
  assert.match(report('glaucoma').context.notices.join(), /glaucoma/i);
  assert.match(report('epilepsy').context.notices.join(), /epilepsy/i);
  const cold = report('I have a cold');
  assert.equal(cold.state.limits.length, 0);
  const flu = report('flu with a fever');
  assert.equal(flu.state.limits.length, 0);
  assert.equal(flu.state.log.breaks.length, 1);
  valid(flu.state);
});

test('someone who is breastfeeding gets more food and only a small deficit', () => {
  const food = feeding => { const state = person({ sex: 'female', weight: 65, height: 165, ...(feeding ? { breastfeeding: feeding } : {}) }, 'Lose 5 kg', { calories: -15 }); valid(state); return coachingContext(state).targets.calories; };
  assert.ok(food('fully') >= food(null) + 350);
  assert.ok(food('partly') >= 1800 && food('partly') < food('fully'));
  assert.equal(food('no'), food(null));
});

test('food that was never logged on weekends isn’t a reason to eat less', () => {
  const review = eats => {
    const state = person({}, 'Lose fat', { calories: -15, track: 'weight' });
    const { calories } = coachingContext(state).targets;
    Object.assign(state.goals[0], { startedOn: key(0), foodSince: key(0) });
    for (let day = 0; day < 28; day += 1) {
      if (eats(day)) changeLog(state, 'log_meal', { label: 'Food ' + day, calories, protein: 120, day: key(day) }, at(day));
      if (day % 2 === 0) changeLog(state, 'log_weight', { weight: 80, unit: 'kg', day: key(day) }, at(day));
    }
    return getReview(state, { feeling: 'right' }, at(28));
  };
  const cuts = ({ suggested }) => suggested.some(({ key: field }) => /calorie/i.test(field));
  const weekdays = review(day => ![5, 6].includes(day % 7));
  assert.equal(cuts(weekdays), false);
  assert.match(weekdays.missing.join(), /weekend/i);
  assert.equal(cuts(review(() => true)), true);
});

test('impossible numbers are questioned, and strong ones aren’t', () => {
  const check = exercise => log(person(), 0, [exercise]).check ?? [];
  assert.ok(check(set('Bench press', 1000, 10)).length);
  assert.ok(check(set('Squat', 60, 800)).length);
  assert.ok(check({ name: 'Running', sets: [{ distanceKm: 10, seconds: 600 }] }).length);
  assert.deepEqual(check(set('Bench press', 140, 5)), []);
  assert.deepEqual(check(set('Deadlift', 250, 3)), []);
});

test('yoga doesn’t count as a gym session', () => {
  const state = person();
  for (const day of [0, 1, 2]) log(state, day, [{ name: 'Yoga', sets: [{ seconds: 3600 }] }]);
  assert.equal(getToday(state, {}, at(3)).type, 'train');
});

test('the same heavy session isn’t planned two days in a row', () => {
  const state = person({ workoutDays: 5 }, 'Get stronger', { experience: 'experienced', reps: [3, 6] });
  for (const day of [-9, -7, -5, -1]) log(state, day, [set('Squat', 140, 5), set('Bench press', 100, 5), set('Deadlift', 170, 5)]);
  const today = getToday(state, {}, at(0));
  assert.equal(today.type, 'rest');
  assert.ok(today.recover || today.why);
  assert.equal(getToday(state, { anyway: true }, at(0)).type, 'train');
});

test('a runner who comes back after weeks off starts short', () => {
  const state = person({ workoutDays: 4 }, 'Marathon', { cardio: { activity: 'Running', distanceKm: 42, days: 4 } });
  for (let day = -70; day < -35; day += 2) log(state, day, [{ name: 'Running', sets: [{ distanceKm: 14, seconds: 14 * 340 }] }]);
  const runs = follow(state, 0, 14).flatMap(({ exercises }) => exercises).filter(({ exercise }) => exercise === 'Running');
  assert.ok(runs[0].distanceKm <= 8);
  assert.ok(runs.at(-1).distanceKm <= 12);
});

test('people get only weights they own, and a harder version when those get easy', () => {
  const bells = person({}, 'Get stronger', { equipment: 'dumbbells' });
  saveEquipment(bells, { place: 'Home', have: ['kettlebells'], kettlebells: [16, 24], unit: 'kg' }, at(0));
  for (const { exercises } of follow(bells, 0, 28)) for (const { exercise, weight } of exercises) if (/kettlebell/i.test(exercise) && weight) assert.ok([16, 24].includes(weight), exercise + ' ' + weight);
  const pair = person({}, 'Get stronger', { equipment: 'dumbbells' });
  saveEquipment(pair, { place: 'Home', have: ['dumbbells'], dumbbells: [10], unit: 'kg' }, at(0));
  for (const day of [0, 3]) log(pair, day, [set('Dumbbell floor press', 10, 20)]);
  assert.match(JSON.stringify(weightOf(pair, 'Dumbbell floor press', 6)), /One-arm dumbbell floor press/);
});

test('a focus brings its own exercises, also in a split', () => {
  const glutes = follow(person({}, 'Bigger glutes', { focus: ['glutes'], experience: 'some' }), 0, 7).flatMap(names);
  assert.ok(glutes.includes('Hip thrust') && glutes.some(name => /abduction|kickback/i.test(name)), glutes.join());
  const split = follow(person({ workoutDays: 6 }, 'Core', { focus: ['core'] }), 0, 6);
  assert.ok(split.every(session => names(session).some(name => /crunch|knee raise|dead bug|bird dog/i.test(name))));
});

test('a first muscle-up is built step by step', () => {
  const next = (pulls, dips) => {
    const state = person({}, 'First muscle-up', { targetLift: { exercise: 'Muscle-up', weight: 0, unit: 'kg', reps: 1 } });
    if (pulls) log(state, -3, [set('Pull-ups', 0, pulls), set('Dips', 0, dips)]);
    return getToday(state, {}, at(0)).exercises.filter(({ towards }) => towards).map(({ exercise }) => exercise);
  };
  assert.deepEqual(next(0, 0), ['Assisted pull-ups', 'Assisted dips']);
  assert.deepEqual(next(3, 4), ['Pull-ups', 'Dips']);
  assert.deepEqual(next(10, 12), ['Band-assisted muscle-ups', 'Straight-bar dips']);
});

test('sets get heavier before a meet, with openers they can count on', () => {
  const meet = days => {
    const state = person({ workoutDays: 4 }, 'Meet', { experience: 'experienced', reps: [3, 6], event: true, by: key(days), targetLift: { exercise: 'Squat', weight: 200, unit: 'kg', reps: 1 } });
    log(state, -4, [set('Squat', 150, 5)]);
    const session = follow(state, 0, 4).find(entry => names(entry).includes('Squat'));
    return { squat: session.exercises.find(({ exercise }) => exercise === 'Squat'), attempts: session.meetAttempts };
  };
  assert.equal(meet(40).squat.reps, '2–4');
  assert.match(meet(15).squat.reps, /^1–[23]$/);
  assert.equal(meet(40).attempts, undefined);
  const [{ opener, third }] = meet(15).attempts.lifts;
  assert.ok(opener < third && opener >= 145 && opener <= 160, String(opener));
});

test('a lift they told the coach about sets the first weight', () => {
  const state = person({}, 'Get stronger', { experience: 'experienced', reps: [5, 8] });
  const before = weightOf(state, 'Bench press', 0).tryFirst.weight;
  changeCoaching(state, 'save_details', { knownLifts: [{ exercise: 'Bench press', weight: 100, unit: 'kg' }] });
  changeCoaching(state, 'save_details', { knownLifts: [{ exercise: 'Squat', weight: 140, unit: 'kg', monthsAgo: 14 }] });
  assert.equal(state.details.knownLifts.length, 2);
  const now = weightOf(state, 'Bench press', 0).tryFirst;
  assert.ok(now.weight > before && now.weight >= 65 && now.weight <= 80, String(now.weight));
  assert.match(weightOf(state, 'Squat', 0).tryFirst.how, /14 months ago/);
  valid(state);
  changeCoaching(state, 'save_details', { knownLifts: [{ exercise: 'Bench press', weight: 0, unit: 'kg' }] });
  assert.deepEqual(state.details.knownLifts.map(({ exercise }) => exercise), ['Squat']);
});

test('progress and the check-in count hard sets per muscle', () => {
  const state = person();
  for (const day of [0, 7, 14, 21]) log(state, day, [{ name: 'Bench press', sets: [{ weight: 20, reps: 10 }, ...Array(4).fill({ weight: 80, reps: 8 })] }, set('Barbell row', 60, 8)]);
  const { perWeek } = getProgress(state, {}, at(21)).setsPerMuscle;
  assert.deepEqual([perWeek.chest, perWeek.back, perWeek.triceps, perWeek.quads], [4, 3, 2, 0]);
  assert.equal(getReview(state, { feeling: 'right' }, at(21)).setsPerMuscle.perWeek.chest, 4);
});

test('food changes on its date, and can be higher on training days', () => {
  const now = new Date();
  const today = dayNumber([now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-'));
  const until = dayFromNumber(today + 5);
  const state = person({}, 'Build, then lose fat', { phases: [{ until, calories: 10 }, { calories: -15 }] });
  followPhases(state);
  const building = coachingContext(state);
  assert.equal(state.goals[0].plan.calories, 10);
  assert.match(building.notices.join(), new RegExp(until));
  followPhases(state, dayFromNumber(today + 6));
  assert.equal(state.goals[0].plan.calories, -15);
  assert.ok(coachingContext(state).targets.calories < building.targets.calories);
  valid(state);

  const cycle = coachingContext(person({ cycleCalories: 400 })).targets;
  assert.ok(cycle.onTrainingDays - cycle.onRestDays >= 350);
  assert.ok(Math.abs((cycle.onTrainingDays * 3 + cycle.onRestDays * 4) / 7 - cycle.weekAverage) <= 50);
  assert.throws(() => person({ foodTargets: { calories: 2400, restDayCalories: 700, from: 'own' } }), /less than anyone/);
});

test('Hyrox days practise the stations, and without a sled something close', () => {
  const plan = { hyrox: true, cardio: { activity: 'Running', distanceKm: 8 } };
  const stations = follow(person({ workoutDays: 5 }, 'Hyrox', plan), 0, 28).filter(({ title }) => title === 'Hyrox session');
  assert.ok(stations.some(session => names(session).includes('Sled push')) && stations.some(session => names(session).includes('Sled pull')));
  assert.equal(stations[0].exercises[0].each, '12–25 m');
  assert.equal(stations[0].exercises[0].reps, undefined);
  const ahead = getWeek(person({ workoutDays: 5 }, 'Hyrox', plan), {}, at(0)).days.flatMap(({ exercises }) => exercises ?? []);
  assert.equal(ahead.find(({ exercise }) => exercise === 'Sled push').each, '12–25 m');
  const home = person({ workoutDays: 5 }, 'Hyrox', plan);
  saveEquipment(home, { place: 'Home', have: ['dumbbells', 'bench'] }, at(0));
  const [session] = follow(home, 0, 14).filter(({ title }) => title === 'Hyrox session');
  assert.ok(!names(session).some(name => /sled|sandbag/i.test(name)));
  assert.equal(session.exercises[0].each, undefined);
});

test('home gear is used, and a split works with none', () => {
  const at0 = have => { const state = person({}, 'Fit', { equipment: 'bodyweight' }); saveEquipment(state, { place: 'Home', have }, at(0)); valid(state); return names(getToday(state, {}, at(0))); };
  assert.ok(at0(['suspension trainer']).includes('TRX row'));
  assert.ok(at0(['sandbag']).includes('Sandbag squat'));
  assert.ok(at0([]).includes('Doorway towel row'));
  const smith = person();
  saveEquipment(smith, { place: 'Garage', have: ['smith machine', 'bench'] }, at(0));
  assert.ok(names(getToday(smith, {}, at(0))).includes('Smith machine squat'));
  const titles = follow(person({ split: 'body parts', workoutDays: 5 }, 'Fit', { equipment: 'bodyweight' }), 0, 7).map(({ title }) => title);
  assert.deepEqual(titles, ['Chest session', 'Back session', 'Leg session', 'Shoulder session', 'Arm session']);
});
