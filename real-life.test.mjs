// Odd weigh-ins, holiday water, races nobody saved, years off, chores, full machines, swimming with rests, and weekends.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { saveExerciseNote } from './plugin/lib/exercise-notes.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { saveProgram } from './plugin/lib/program.mjs';
import { believable, dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps) => ({ name, sets: [reps, reps, reps].map(one => ({ weight, reps: one })) });
const swim = (...metres) => [{ name: 'Swimming', sets: metres.map(one => ({ distanceKm: one / 1000, seconds: Math.round(one * 1.8) })) }];
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const weightOf = (state, day, name) => getWeight(state, { exercises: [{ name }] }, at(day)).exercises[0];
const weigh = (state, day, kg, more = {}) => changeLog(state, 'log_weight', { weight: Math.round(kg * 10) / 10, unit: 'kg', day: key(day), ...more }, at(day));
const eat = (state, day, calories) => changeLog(state, 'log_meal', { label: 'Everything', calories, protein: 130, day: key(day) }, at(day));
const review = (state, day, feeling = 'right') => getReview(state, { feeling }, at(day));
const calories = state => coachingContext(state).targets.calories;
const foodChange = ({ suggested }) => suggested.filter(({ key: field }) => field === 'calories');
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get fitter', plan = {}, startedOn = 0) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  Object.assign(state.goals[0], { startedOn: key(startedOn), foodSince: key(startedOn), ...(state.goals[0].dietSince ? { dietSince: key(startedOn) } : {}) });
  return state;
}
const report = (state, kind, text) => changeCoaching(state, 'report_limit', { kind, text });

test('a wheelchair or missing leg said as a limit is kept for good, and leg exercises go', () => {
  for (const text of ['I use a wheelchair', 'I am a bilateral leg amputee', 'I’m paraplegic']) {
    const state = person();
    const answer = report(state, 'health', text);
    assert.equal(answer.savedAs, 'cannotUse', text);
    assert.deepEqual(state.limits, []);
    for (let day = 0; day < 7; day += 1) assert.ok(!(getToday(state, { anyway: true }, at(day)).exercises ?? []).some(({ exercise }) => /leg press|squat|lunge|calf|leg curl|deadlift/i.test(exercise)), text);
    valid(state);
  }
});

test('health news the coach doesn’t know is never called harmless', () => {
  for (const [text, words] of [['I take blood thinners', /bleed|bruis/i], ['I had a spinal fusion', /spin|back/i], ['I have a rare condition called Fabry disease', /never tell them it changes nothing/]]) {
    const state = person();
    report(state, 'condition', text);
    const said = JSON.stringify(coachingContext(state));
    assert.match(said, words, text);
    assert.doesNotMatch(said, /doesn’t change the training by itself/, text);
  }
});

test('a mistyped weigh-in changes nothing until it’s confirmed or another one agrees', () => {
  const state = person({}, 'Lose fat', { calories: -15 });
  for (let day = 0; day < 10; day += 2) weigh(state, day, 78);
  const before = calories(state);
  assert.match(weigh(state, 10, 177).check.join(), /changes no food target/);
  assert.equal(calories(state), before);
  weigh(state, 11, 78);
  assert.equal(believable(state.log.weights).length, 6);
  weigh(state, 12, 70, { sure: true });
  assert.notEqual(calories(state), before);
  valid(state);
  const moved = [{ day: key(0), kg: 177 }, { day: key(1), kg: 78 }, { day: key(2), kg: 78.2 }];
  assert.deepEqual(believable(moved).map(({ kg }) => kg), [78, 78.2]);
  // After weeks without the scale, a real change counts right away.
  assert.equal(believable([{ day: key(0), kg: 90 }, { day: key(60), kg: 80 }]).length, 2);
});

test('holiday water going away again isn’t losing too fast', () => {
  const holiday = drop => {
    const state = person({}, 'Lose fat', { calories: -15 }, -40);
    for (let day = -40; day < 37; day += 1) { eat(state, day, 2100); weigh(state, day, 80 - (day + 40) * 0.05 + (day >= 0 && day < 9 ? 2.5 : day >= 9 && day < 16 ? 2.5 - (day - 9) * 0.36 : 0) - (day > 8 ? drop * (day - 8) : 0)); }
    return [23, 27, 31, 35].map(day => review(state, day));
  };
  for (const water of holiday(0)) assert.deepEqual(foodChange(water), []);
  const said = weeks => weeks.map(({ facts }) => facts.join()).join();
  assert.match(said(holiday(0)), /mostly water going again/);
  assert.doesNotMatch(said(holiday(0.15)), /mostly water going again/);
});

test('after a race nobody saved, the running stays short and the coach asks', () => {
  const state = person({ workoutDays: 4 }, 'Run a half marathon', { by: key(0), event: true, cardio: { activity: 'Running', distanceKm: 21.1, days: 3 } }, -70);
  for (let day = -60; day < -7; day += 3) log(state, day, [{ name: 'Running', sets: [{ distanceKm: day % 2 ? 8 : 16, seconds: (day % 2 ? 8 : 16) * 350 }] }]);
  const next = weightOf(state, 8, 'Running');
  assert.ok(next.distanceKm < 9, String(next.distanceKm));
  assert.match(next.why, /isn’t saved. Ask how it went/);
  log(state, 0, [{ name: 'Running', sets: [{ distanceKm: 21.1, seconds: 7600 }] }]);
  assert.doesNotMatch(weightOf(state, 8, 'Running').why, /isn’t saved/);
});

test('years off mean far lighter weights and two sets for the first three sessions', () => {
  const state = person();
  for (let day = 0; day < 28; day += 2) log(state, day, [set('Squat', 120, 8), set('Bench press', 80, 8)]);
  const share = days => weightOf(state, 26 + days, 'Squat').weight / 120;
  assert.ok(share(90) > share(400));
  assert.ok(share(400) <= 0.5);
  for (const [day, sets] of [[800, 2], [803, 2], [805, 2], [807, 3]]) {
    const today = getToday(state, {}, at(day));
    assert.equal(today.exercises[0].sets, sets, String(day));
    assert.equal(Boolean(today.restart), sets === 2);
    log(state, day, today.exercises.map(({ exercise, weight }) => set(exercise, weight ?? 10, 10)));
  }
});

test('chores, a sauna, and golf aren’t gym sessions, but power cleans and boxing are', () => {
  const done = name => { const state = person(); log(state, 0, [{ name, sets: [{ seconds: 3600 }] }]); return getToday(state, {}, at(1)).week.done; };
  for (const name of ['Gardening', 'Housework', 'Sauna', 'Massage', 'Ice bath', 'Golf', 'Moving house', 'Cleaning the house']) assert.equal(done(name), 0, name);
  for (const name of ['Boxing', 'Badminton']) assert.equal(done(name), 1, name);
  const lifter = person(); log(lifter, 0, [set('Power clean', 60, 3)]);
  assert.equal(getToday(lifter, {}, at(1)).week.done, 1);
});

test('stuck lifts get an easy week or more sets, never both', () => {
  const state = person();
  let easy = 0;
  for (let day = 0; day < 60; day += 1) {
    if ([0, 2, 4].includes(day % 7)) log(state, day, [set('Bench press', 80, 8), set('Squat', 100, 8), set('Barbell row', 70, 8)]);
    if (day % 7 !== 6 || day < 20) continue;
    const { suggested, easyWeekDue } = review(state, day);
    if (easyWeekDue) { easy += 1; assert.ok(!suggested.some(({ key: field, from, to }) => field === 'sets' && to > from)); }
  }
  assert.ok(easy);
});

test('a weigh-in a month gives a rough answer and no date in the past', () => {
  const state = person({}, 'Lose fat', { calories: -15 });
  for (const [day, kg] of [[0, 80], [30, 78.5], [60, 77]]) weigh(state, day, kg);
  const { facts, missing } = review(state, 61);
  assert.match(facts.join(), /so this is rough: from 80 to 77 kg/);
  assert.match(missing.join(), /Two or three weigh-ins a week/);
  assert.doesNotMatch(facts.join(), /judge it from about/i);
});

test('without a food log, weeks of the wrong direction are said out loud', () => {
  const missing = (plan, daily) => { const state = person({}, 'Goal', { calories: plan }); for (let day = 0; day < 57; day += 1) weigh(state, day, 80 + day * daily); return review(state, 56).missing.join(); };
  assert.match(missing(-15, 0.02), /the plan is to lose.*Pick one/);
  assert.match(missing(10, -0.02), /the plan is to gain.*Pick one/);
  assert.doesNotMatch(missing(-15, -0.06), /Pick one/);
});

test('a program and runs share the days someone has', () => {
  const build = details => {
    const state = person(details, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 } });
    log(state, -2, [{ name: 'Running', sets: [{ distanceKm: 5, seconds: 1700 }] }]);
    saveProgram(state, { sessions: ['Bench press', 'Barbell row', 'Squat'].map(name => ({ name, exercises: [{ name, sets: 3, reps: [6, 8] }] })) }, at(0));
    return state;
  };
  const few = build({ trainingDays: ['Monday', 'Wednesday', 'Friday'] });
  assert.match(getToday(few, {}, at(0)).week.cardio, /2 program sessions and 1 day of running/);
  const week = getWeek(few, {}, at(0)).days.filter(({ title }) => title);
  assert.deepEqual([week.length, week.filter(({ title }) => title === 'Running').length], [3, 1]);
  const open = build({});
  assert.match(getToday(open, {}, at(0)).week.cardio, /so 6 days a week. Ask once/);
  assert.equal(getToday(open, {}, at(30)).week.cardio, undefined);
});

test('a machine at its last plate gets more reps and then a harder version', () => {
  const state = person();
  log(state, 0, [set('Leg extension', 100, 12)]);
  assert.ok(weightOf(state, 2, 'Leg extension').weight > 100);
  saveExerciseNote(state, { exercise: 'Leg extension', note: 'Seat 4', heaviest: 100 }, key(2));
  const next = weightOf(state, 3, 'Leg extension');
  assert.equal(next.weight, 100);
  assert.match(next.why, /as heavy as it goes there/);
  log(state, 3, [{ ...set('Leg extension', 100, 20), note: 'Seat 5' }]);
  assert.match(weightOf(state, 5, 'Leg extension').why, /One-leg leg extension/);
  assert.deepEqual([state.log.notes.length, state.log.notes[0].note, state.log.notes[0].heaviest], [1, 'Seat 5', 100]);
  valid(state);
  // Someone who lifts more than that later is right.
  log(state, 6, [set('Leg extension', 110, 12)]);
  assert.ok(weightOf(state, 8, 'Leg extension').weight > 110);
});

test('someone who swims 100 metres gets lengths with rests, and works up to one long swim', () => {
  const state = person({}, 'Swim 1.5 km', { cardio: { activity: 'Swimming', distanceKm: 1.5, days: 3 } });
  assert.deepEqual(getToday(state, {}, at(0)).exercises[0].intervals, { metres: 25, times: 6, restSeconds: 30 });
  log(state, 0, swim(100));
  const totals = [];
  let whole;
  for (let day = 2; day < 70 && !whole; day += 2) {
    const { intervals, distanceKm, metres } = weightOf(state, day, 'Swimming');
    if (!intervals) { whole = metres; break; }
    assert.ok(Math.abs(intervals.metres * intervals.times / 1000 - distanceKm) < 0.001);
    totals.push(metres);
    log(state, day, swim(...Array(intervals.times).fill(intervals.metres)));
  }
  assert.deepEqual([totals[0], whole], [300, 400]);
  assert.ok(totals.every((metres, index) => !index || metres <= totals[index - 1] * 1.55), totals.join());
  const swimmer = person({}, 'Swim 1.5 km', { cardio: { activity: 'Swimming', distanceKm: 1.5 } });
  log(swimmer, 0, swim(1000));
  assert.equal(weightOf(swimmer, 7, 'Swimming').intervals, undefined);
  const short = getToday(person({}, 'Swim 1.5 km', { cardio: { activity: 'Swimming', distanceKm: 1.5 } }), { minutes: 10 }, at(0)).exercises[0];
  assert.equal(short.intervals.metres * short.intervals.times, short.metres);
});

test('weekends that undo the week are pointed out, but one party isn’t', () => {
  const eats = (food, daily = 0) => { const state = person({}, 'Lose fat', { calories: -15 }); for (let day = 0; day < 29; day += 1) { weigh(state, day, 80 + day * daily); eat(state, day, food(day)); } return review(state, 28); };
  const weekend = eats(day => ([5, 6].includes(day % 7) ? 3300 : 1950));
  assert.match(weekend.facts.join(), /Saturdays and Sundays come to about 3300.*No blame/);
  assert.deepEqual(foodChange(weekend), []);
  assert.match(eats(day => ([4, 5].includes(day % 7) ? 3300 : 1950)).facts.join(), /Fridays and Saturdays/);
  for (const other of [eats(() => 2100), eats(day => (day === 12 ? 7000 : 2100)), eats(day => ([5, 6].includes(day % 7) ? 2900 : 1900), -0.06)]) assert.doesNotMatch(other.facts.join(), /Saturdays/);
});
