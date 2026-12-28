// Progress that holds up over months: short nights, rare sessions, heavy and light days, injuries, tapers, sore joints, real calorie needs, periods, and birthdays.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, followPhases, validState } from './plugin/lib/coaching.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { allowedMoves } from './plugin/lib/planner.js';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview, saveCheckIn } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps, count = 3) => ({ name, sets: Array.isArray(reps) ? reps.map(one => ({ weight, reps: one })) : Array(count).fill({ weight, reps }) });
const run = (name, distanceKm, kind) => ({ name, ...(kind ? { run: kind } : {}), sets: [{ distanceKm, seconds: Math.round(distanceKm * 340) }] });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const names = session => (session.exercises ?? []).map(({ exercise }) => exercise);
const weightOf = (state, day, move) => getWeight(state, { exercises: [move] }, at(day)).exercises[0];
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get stronger', plan = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  return state;
}
// Trains as told. reps says how many they manage.
function follow(state, from, to, { ask = {}, reps = move => parseInt(move.aim ?? move.reps, 10) || 8 } = {}) {
  const seen = [];
  for (let day = from; day < to; day += 1) {
    const session = getToday(state, ask, at(day));
    if (session.type !== 'train') continue;
    seen.push({ ...session, day });
    log(state, day, session.exercises.map(move => ({
      name: move.exercise, ...(move.run ? { run: move.run } : {}),
      sets: move.distanceKm ? [{ distanceKm: move.distanceKm, seconds: Math.round(move.distanceKm * 340) }] : move.minutes ? [{ seconds: move.minutes * 60 }]
        : Array(move.sets ?? 2).fill({ weight: move.weight ?? move.tryFirst?.weight ?? 0, reps: reps(move) }),
    })), session.logWith ?? {});
  }
  return seen;
}
const kilos = (sessions, name) => sessions.flatMap(({ exercises }) => exercises.filter(({ exercise }) => exercise === name)).map(({ weight, tryFirst }) => weight ?? tryFirst.weight);

test('always short on sleep, energy, or time still gets stronger, and one bad night still counts for little', () => {
  for (const ask of [{ sleepHours: 4.5 }, { energy: 'low' }, { minutes: 20 }]) {
    const press = kilos(follow(person(), 0, 56, { ask, reps: () => 12 }), 'Leg press');
    assert.ok(press.at(-1) > press[0] * 1.3, press.join());
    assert.ok(press.slice(2).every((weight, index) => weight >= press[index + 1]), press.join());
  }
  const once = person();
  log(once, 0, [set('Bench press', 80, 10)]);
  log(once, 3, [set('Bench press', 72.5, 8)], { sleepHours: 4 });
  assert.equal(weightOf(once, 6, { name: 'Bench press' }).weight, 80);
});

test('a lift that comes up every second week isn’t time off', () => {
  const curl = kilos(follow(person({ workoutDays: 1 }), 0, 120), 'Seated leg curl');
  assert.ok(curl.length >= 6 && curl.at(-1) > curl[0], curl.join());
  const away = person();
  log(away, 0, [set('Bench press', 80, 10)]);
  assert.equal(weightOf(away, 15, { name: 'Bench press' }).change, 'down');
});

test('one rep short twice is enough to go up', () => {
  const state = person();
  log(state, 0, [set('Bench press', 70, [12, 12, 11])]);
  assert.equal(weightOf(state, 3, { name: 'Bench press' }).change, 'same');
  log(state, 3, [set('Bench press', 70, [12, 11, 11])]);
  assert.deepEqual([weightOf(state, 6, { name: 'Bench press' }).change, weightOf(state, 6, { name: 'Bench press' }).weight], ['up', 72.5]);
});

test('a lift stuck even after stepping back is swapped for a similar one, and comes back later', () => {
  const state = person();
  // Can’t do more than eight reps with 9 kg or more, whatever the plan says.
  const seen = follow(state, 0, 200, { reps: ({ exercise, weight, tryFirst }) => (exercise === 'Dumbbell bench press' ? ((weight ?? tryFirst.weight) >= 9 ? 8 : 12) : 10) });
  const swapped = seen.flatMap(({ day, exercises }) => exercises.filter(({ insteadOf }) => insteadOf === 'Dumbbell bench press').map(({ exercise }) => ({ day, exercise })));
  assert.ok(swapped.length >= 3, 'swapped ' + swapped.length);
  assert.ok(swapped.every(({ exercise }) => exercise !== 'Dumbbell bench press'));
  assert.ok(seen.some(({ day, exercises }) => day > swapped[0].day + 28 && exercises.some(({ exercise }) => exercise === 'Dumbbell bench press')));
});

test('a heavy and a light day of one lift go up on their own', () => {
  const state = person({ workoutDays: 2 });
  changeCoaching(state, 'save_details', { trainingDays: ['Monday', 'Thursday'] });
  changeLog(state, 'log_workout', { day: key(0), title: 'Heavy', exercises: [set('Squat', 102.5, 5)] }, at(0));
  changeLog(state, 'log_workout', { day: key(3), title: 'Light', exercises: [set('Squat', 82.5, 10)] }, at(3));
  state.log.program = [{ savedOn: key(0), sessions: [{ name: 'Heavy', exercises: [{ name: 'Squat', sets: 3, reps: [5, 5] }] }, { name: 'Light', exercises: [{ name: 'Squat', sets: 3, reps: [8, 10] }] }] }];
  assert.equal(weightOf(state, 7, { name: 'Squat', reps: [5, 5] }).weight, 107.5);
  assert.equal(weightOf(state, 7, { name: 'Squat', reps: [8, 10] }).weight, 87.5);
  // Without a program, the pattern in the log says the same.
  const loose = person();
  for (const [day, weight, reps] of [[0, 100, 5], [3, 80, 10], [7, 100, 5], [10, 80, 10]]) log(loose, day, [set('Squat', weight, reps)]);
  assert.ok(weightOf(loose, 14, { name: 'Squat', reps: [5, 5] }).weight >= 102.5);
  assert.ok(weightOf(loose, 14, { name: 'Squat', reps: [8, 10] }).weight <= 87.5);
});

test('fewer reps than last time are clearly heavier, and far too heavy goes clearly down', () => {
  const state = person();
  log(state, 0, [set('Bench press', 80, 12)]);
  const five = weightOf(state, 3, { name: 'Bench press', reps: [3, 5] });
  assert.ok(five.weight >= 87.5 && five.weight <= 90, String(five.weight));
  log(state, 3, [set('Bench press', 100, 4)]);
  const back = weightOf(state, 6, { name: 'Bench press' });
  assert.equal(back.change, 'down');
  assert.ok(back.weight >= 80 && back.weight <= 92.5, String(back.weight));
});

test('after an injury is cleared, what it stopped starts lighter once and then builds up', () => {
  const state = person();
  const today = dayNumber(dayFromNumber(start));
  for (const day of [0, 3, 6]) log(state, day, [set('Leg press', 100, 12), set('Machine chest press', 50, 12)]);
  state.log.healed = [{ day: dayFromNumber(today + 16), since: dayFromNumber(today + 7), groups: ['knees'] }];
  valid(state);
  const first = weightOf(state, 17, { name: 'Leg press' });
  assert.deepEqual([first.weight, first.afterInjury], [80, true]);
  assert.equal(weightOf(state, 12, { name: 'Machine chest press' }).afterInjury, undefined);
  log(state, 17, [set('Leg press', 80, 12)]);
  const second = weightOf(state, 20, { name: 'Leg press' });
  assert.deepEqual([second.weight, second.afterInjury], [85, undefined]);
  // Clearing the limit is what saves it.
  const [id] = changeCoaching(state, 'report_limit', { kind: 'movement', text: 'Sore elbow', area: 'elbow' }).limitIds;
  changeCoaching(state, 'clear_limit', { limitId: id, text: 'My elbow is fine, please clear it' });
  assert.deepEqual(state.log.healed.at(-1).groups, ['elbows']);
  valid(state);
});

test('the last weeks before a race get easier, not harder', () => {
  const race = (km, days, long, easy) => {
    const state = person({ workoutDays: days + 1 }, 'Race', { by: key(21), event: true, experience: 'experienced', cardio: { activity: 'Running', distanceKm: km, days } });
    for (let day = -42; day < 0; day += 1) {
      const weekday = ((day % 7) + 7) % 7;
      if (weekday === 6) log(state, day, [run('Running', long, 'long')]);
      else if ([1, 3, 4].slice(0, days - 1).includes(weekday)) log(state, day, [run('Running', easy, 'easy')]);
    }
    const weeks = [0, 0, 0];
    const runs = follow(state, 0, 21).flatMap(({ day, exercises }) => exercises.filter(({ distanceKm }) => distanceKm).map(({ distanceKm }) => ({ day, distanceKm })));
    for (const { day, distanceKm } of runs) weeks[Math.floor(day / 7)] += distanceKm;
    return { weeks, runs, usual: long + easy * (days - 1) };
  };
  const marathon = race(42.2, 4, 32, 12);
  assert.ok(marathon.weeks[1] < marathon.usual * 0.8 && marathon.weeks[2] < marathon.usual * 0.5, marathon.weeks.join());
  assert.equal(marathon.runs.filter(({ day, distanceKm }) => day >= 7 && distanceKm > 15).length, 1);
  const ten = race(10, 3, 10, 6);
  assert.ok(ten.weeks[2] <= ten.usual * 0.6, ten.weeks.join());
  assert.ok(ten.runs.filter(({ day, distanceKm }) => day >= 7 && day < 14 && distanceKm >= 9.5).length <= 1);
});

test('one long ride a week, and the others are clearly shorter', () => {
  const state = person({}, 'Ride 160 km', { cardio: { activity: 'Cycling', distanceKm: 160, days: 3 } });
  for (const day of [-7, -5, -3]) log(state, day, [{ name: 'Cycling', sets: [{ distanceKm: day === -7 ? 100 : 45, seconds: (day === -7 ? 100 : 45) * 150 }] }]);
  const rides = follow(state, 0, 7).flatMap(({ exercises }) => exercises.map(({ distanceKm }) => distanceKm)).filter(Boolean).sort((first, second) => second - first);
  assert.ok(rides[0] >= 100 && rides.slice(1).every(ride => ride <= rides[0] * 0.65), rides.join());
});

test('hard leg sport three times a week still leaves some leg training', () => {
  const sports = [{ name: 'Football', weekdays: ['Saturday'], hard: true, legs: true }, { name: 'Team training', weekdays: ['Tuesday', 'Thursday'], hard: true, legs: true }];
  const seen = follow(person({ workoutDays: 2, sports }, 'Stronger legs', { focus: ['legs'] }), 0, 56);
  const legs = seen.filter(session => names(session).some(name => /leg|hip|squat/i.test(name)));
  assert.ok(legs.length >= 3, String(legs.length));
  assert.ok(legs.every(({ exercises }) => exercises.filter(({ exercise }) => /leg|hip|squat/i.test(exercise)).every(({ sets }) => sets <= 2)));
});

test('a sore joint takes away what loads it, and nothing else', () => {
  const left = (area, moves) => { const state = person(); changeCoaching(state, 'report_limit', { kind: 'movement', text: 'Sore ' + area, area }); valid(state); return allowedMoves(moves.map(name => ({ name })), coachingContext(state).limits.blockedGroups).allowed.map(({ name }) => name); };
  assert.deepEqual(left('elbow', ['Dumbbell curl', 'Cable triceps pushdown', 'Pull-ups', 'Machine chest press', 'Seated cable row', 'Seated leg curl']), ['Machine chest press', 'Seated cable row', 'Seated leg curl']);
  assert.deepEqual(left('wrist', ['Push-ups', 'Bench press', 'Dumbbell bench press', 'Leg press']), ['Dumbbell bench press', 'Leg press']);
  assert.deepEqual(left('hip', ['Hip thrust', 'Leg press', 'Leg extension', 'Seated leg curl', 'Bench press']), ['Leg extension', 'Seated leg curl', 'Bench press']);
  assert.deepEqual(left('foot', ['Standing calf raise', 'Running', 'Leg extension', 'Lateral raise']), ['Leg extension', 'Lateral raise']);
  assert.throws(() => changeCoaching(person(), 'report_limit', { kind: 'movement', text: 'Something is off' }), /body area/);
});

test('staying the same means the food moves when the weight goes up', () => {
  const state = person({}, 'Stay the same', { calories: 0 });
  state.goals[0].startedOn = key(0);
  const { calories } = coachingContext(state).targets;
  for (let day = 0; day < 21; day += 1) {
    changeLog(state, 'log_meal', { label: 'Food', calories, protein: 120, day: key(day) }, at(day));
    if (day % 2 === 0) changeLog(state, 'log_weight', { weight: Math.round((80 + day * 0.08) * 10) / 10, unit: 'kg', day: key(day) }, at(day));
  }
  const change = getReview(state, { feeling: 'right' }, at(21)).suggested.find(({ key: field }) => field === 'calories');
  assert.deepEqual([change.from, change.to], [0, -5]);
});

test('what they really use is learned, kept after the diet, and can be turned off', () => {
  const state = person({}, 'Lose fat', { calories: -15, track: 'weight' });
  state.goals[0].startedOn = key(0);
  const before = coachingContext(state).targets.calories;
  for (let day = 0; day < 36; day += 1) {
    changeLog(state, 'log_meal', { label: 'Food', calories: 2050, protein: 120, day: key(day) }, at(day));
    changeLog(state, 'log_weight', { weight: 80 + (day % 2) / 10, unit: 'kg', day: key(day) }, at(day));
  }
  assert.throws(() => saveCheckIn(person(), { feeling: 'right', useRealNeeds: true }, at(35)), /four weeks/);
  const { realNeeds, suggested } = getReview(state, { feeling: 'right' }, at(35));
  assert.ok(Math.abs(realNeeds.theyUse - 2050) <= 50 && realNeeds.targetThen < before, JSON.stringify(realNeeds));
  assert.ok(!suggested.some(({ key: field }) => field === 'calories'));
  assert.match(saveCheckIn(state, { feeling: 'right', useRealNeeds: true }, at(35)).applied.join(), /Real needs/);
  valid(state);
  assert.equal(coachingContext(state).targets.calories, realNeeds.targetThen);
  changeCoaching(state, 'finish_goal', { result: 'reached' });
  changeCoaching(state, 'save_goal', { text: 'Stay in shape', plan: { calories: 0 } });
  assert.ok(Math.abs(coachingContext(state).targets.calories - 2050) <= 50);
  saveCheckIn(state, { feeling: 'right', useRealNeeds: false }, at(36));
  assert.ok(coachingContext(state).targets.calories > 2350);
  // Meals missing on too many days say nothing.
  state.log.meals = state.log.meals.filter((meal, index) => index % 2);
  assert.equal(getReview(state, { feeling: 'right' }, at(35)).realNeeds, undefined);
});

test('period dates keep water from being read as fat', () => {
  const weeks = known => {
    const state = person({ sex: 'female', weight: 70, height: 168 }, 'Lose fat', { calories: -10, track: 'weight' });
    state.goals[0].startedOn = key(0);
    const { calories } = coachingContext(state).targets;
    const reviews = [];
    for (let day = 0; day < 60; day += 1) {
      const turn = day % 28;
      if (known && !turn) changeLog(state, 'log_day', { periodStarted: true, day: key(day) }, at(day));
      const water = turn < 3 ? 1.6 - turn * 0.5 : turn >= 22 ? (turn - 21) * 0.25 : 0;
      changeLog(state, 'log_meal', { label: 'Food', calories, protein: 100, day: key(day) }, at(day));
      changeLog(state, 'log_weight', { weight: Math.round((70 - day * 0.04 + water) * 10) / 10, unit: 'kg', day: key(day) }, at(day));
      if ([17, 26, 45].includes(day)) reviews.push(getReview(state, { feeling: 'right' }, at(day)));
    }
    return { state, reviews };
  };
  const food = ({ suggested }) => suggested.some(({ key: field }) => field === 'calories');
  const { state, reviews } = weeks(true);
  assert.ok(!reviews.some(food));
  assert.match(reviews[0].facts.join(), /water comes on before a period/);
  assert.match(reviews[2].facts.join(), /same time last cycle/);
  valid(state);
  assert.deepEqual(state.log.periods, [key(0), key(28), key(56)]);
  assert.match(weeks(false).reviews.map(({ missing }) => missing.join()).join(), /Ask once, kindly/);
  assert.equal(changeLog(state, 'log_day', { periodStarted: true, day: key(58) }, at(59)).period.insteadOf, key(56));
  changeLog(state, 'log_day', { periodStarted: false, day: key(58) }, at(59));
  assert.deepEqual(state.log.periods, [key(0), key(28)]);
});

test('four gym days are upper and lower, and three stay full body', () => {
  const titles = days => getWeek(person({ workoutDays: days }), {}, at(0)).days.map(({ title }) => title).filter(Boolean);
  assert.deepEqual(titles(4), ['Upper-body session', 'Lower-body session', 'Upper-body session', 'Lower-body session']);
  assert.ok(titles(3).every(title => title === 'Full-body session'));
});

test('two easy exercises never turn into the same harder one', () => {
  const state = person({ workoutDays: 3 }, 'Get stronger', { equipment: 'bodyweight' });
  for (const { exercises } of follow(state, 0, 70, { reps: () => 25 })) {
    const all = exercises.map(({ exercise }) => exercise.toLowerCase());
    assert.equal(new Set(all).size, all.length, all.join());
  }
});

test('age goes up by itself, never early', () => {
  const state = person({ age: 17 });
  state.details.ageOn = key(0);
  followPhases(state, key(364));
  assert.equal(state.details.age, 17);
  followPhases(state, key(366));
  assert.equal(state.details.age, 18);
  valid(state);
  changeCoaching(state, 'save_details', { birthday: '1990-06-15' });
  followPhases(state, '2027-06-14');
  assert.equal(state.details.age, 36);
  followPhases(state, '2027-06-15');
  assert.equal(state.details.age, 37);
  valid(state);
  assert.equal(coachingContext(state).details.ageOn, undefined);
  assert.throws(() => changeCoaching(state, 'save_details', { birthday: '2099-01-01' }), /date of birth/);
});
