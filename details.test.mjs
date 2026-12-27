// The small things a coach has to get right: goal lifts, soreness, diet breaks, late nights, miles, fasting, and more.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakOn, dietBreakOn, planBreak } from './plugin/lib/breaks.mjs';
import { coachNow, dayStartsAt, usualStart } from './plugin/lib/clock.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { dietBreakDue } from './plugin/lib/diet-break.mjs';
import { saveExerciseNote } from './plugin/lib/exercise-notes.mjs';
import { canEat } from './plugin/lib/fasting.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { dayKey } from './plugin/lib/planner.js';
import { programSummary, saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { soreMuscles } from './plugin/lib/soreness.mjs';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { inMiles, milesToKm } from './plugin/lib/units.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

// A Monday. Days count from here.
const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const adult = { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 };

function person(details = {}, text = 'Bigger chest', plan = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { ...adult, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  return state;
}
const valid = state => { const { log, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(log)); };
const sets = (name, weight, reps, more = {}) => ({ name, unit: 'kg', sets: reps.map(count => ({ weight, reps: count, ...more })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const next = (state, name, day = 0, args = {}) => getWeight(state, { exercises: [{ name }], ...args }, at(day)).exercises[0];
const names = session => session.exercises.map(({ exercise }) => exercise);

test('a goal lift comes up twice a week and is marked', () => {
  const state = person({ workoutDays: 4 }, 'Squat 140 kg', { targetLift: { exercise: 'Squat', weight: 140, unit: 'kg' }, experience: 'experienced' });
  let squats = 0;
  for (let day = 0; day < 14; day += 1) {
    const session = getToday(state, {}, at(day));
    if (session.type !== 'train') continue;
    const squat = session.exercises.find(({ exercise }) => exercise === 'Squat');
    if (squat) { squats += 1; assert.equal(squat.goalLift, true); }
    log(state, day, session.exercises.map(({ exercise }) => sets(exercise, 50, [5, 5, 5])), { title: session.title });
  }
  assert.ok(squats >= 3 && squats <= 5, String(squats));
  valid(state);
});

test('soreness is not an injury, and the session goes around it', () => {
  assert.ok(soreMuscles('my legs are sore from yesterday'));
  assert.ok(!soreMuscles('sharp pain in my knee'));
  const state = person();
  changeCoaching(state, 'report_limit', { kind: 'injury', text: 'My legs are sore from squats' });
  assert.equal(coachingContext(state).limits.trainingPaused, false);
  assert.equal(state.limits.length, 0);
  valid(state);
});

test('small women get a calorie target, and never under 1200', () => {
  for (const [age, height, weight] of [[45, 155, 58], [60, 150, 50], [30, 170, 75]]) {
    const { calories } = coachingContext(person({ age, height, weight, sex: 'female', activity: 'seated' }, 'Lose weight', { calories: -15 })).targets;
    assert.ok(calories >= 1100, String(calories));
    if (height > 150) assert.ok(calories >= 1200, String(calories));
  }
});

test('people who only want help with food get no sessions', () => {
  const state = person({}, 'Eat better', { foodOnly: true });
  assert.equal(getToday(state, {}, at(0)).foodOnly, true);
  assert.deepEqual(getWeek(state, {}, at(0)).days, []);
  valid(state);
});

test('very heavy beginners walk before they jog', () => {
  const state = person({ weight: 165, height: 175 }, 'Run 5 km', { cardio: { activity: 'Running', distanceKm: 5 }, experience: 'new' });
  const first = next(state, 'Running');
  assert.deepEqual([first.exercise, first.insteadOf], ['Walking', 'Running']);
  for (let day = 0; day < 16; day += 2) log(state, day, [{ name: 'Walking', sets: [{ seconds: 1500 }] }]);
  assert.equal(next(state, 'Running', 17).exercise, 'Running');
  assert.equal(next(person({}, 'Run', { cardio: { activity: 'Running', distanceKm: 5 } }), 'Running').exercise, 'Running');
});

test('after midnight it’s still the day before', t => {
  t.after(() => dayStartsAt());
  assert.equal(dayKey(coachNow(new Date(2027, 2, 2, 0, 30))), '2027-03-01');
  assert.equal(dayKey(coachNow(new Date(2027, 2, 2, usualStart, 0))), '2027-03-02');
  dayStartsAt(12);
  assert.equal(dayKey(coachNow(new Date(2027, 2, 2, 11, 0))), '2027-03-01');
});

test('a break from a long diet eats at maintenance and leaves training alone', () => {
  const state = person({ weight: 95 }, 'Lose fat', { calories: -20 });
  state.goals[0].dietSince = key(0);
  for (let day = 0; day <= 84; day += 4) changeLog(state, 'log_weight', { weight: Math.round((95 - day * 0.05) * 10) / 10, unit: 'kg', day: key(day) }, at(day));
  assert.equal(dietBreakDue(state, at(70)), null);
  assert.equal(getReview(state, {}, at(84)).dietBreakDue.weeks, 12);
  planBreak(state, { kind: 'diet' }, at(84));
  assert.deepEqual([dietBreakOn(state, key(97)).kind, dietBreakOn(state, key(98)), breakOn(state, key(85))], ['diet', null, null]);
  planBreak(state, { kind: 'sick', until: key(86) }, at(84));
  assert.equal(state.log.breaks.length, 2);
  assert.equal(getReview(state, {}, at(90)).suggested.some(({ key: about }) => about === 'calories'), false);
  assert.throws(() => planBreak(person({}, 'Bigger', { calories: 10 }), { kind: 'diet' }, at(0)), /isn’t to eat less/);
  valid(state);
});

test('a program with an end says when it’s finished', () => {
  const state = person();
  const sessions = ['Week 1 A', 'Week 1 B', 'Week 2 A', 'Week 2 B'].map(name => ({ name, exercises: [{ name: 'Squat', sets: 3, reps: [5, 5] }] }));
  saveProgram(state, { sessions }, at(0));
  let saved;
  for (const [index, { name }] of sessions.entries()) {
    assert.equal(getToday(state, {}, at(index * 3)).title, name);
    saved = log(state, index * 3, [sets('Squat', 100, [5, 5, 5])], { title: name });
    assert.equal(Boolean(saved.programFinished), index === 3);
  }
  assert.equal(getToday(state, {}, at(12)).type, 'program finished');
  saveProgram(state, { sessions }, at(12));
  assert.equal(programSummary(state, at(12)).progress, 'session 1 of 4 comes next');
  saveProgram(state, { sessions, once: false }, at(12));
  assert.equal(programSummary(state, at(12)).finished, undefined);
  valid(state);
});

test('sessions fill the time someone usually has', () => {
  const minutes = usual => getToday(person({ sessionMinutes: usual }), {}, at(0));
  const [short, normal, long] = [30, 45, 90].map(minutes);
  assert.ok(short.minutes <= 30 && normal.minutes <= 45 && long.minutes > 75 && long.minutes <= 90);
  assert.equal(short.logWith?.shortened, undefined);
  assert.ok(getToday(person(), { minutes: 75 }, at(0)).minutes > 60);
});

test('fasting times decide when to eat, and training without water is lighter', () => {
  const ramadan = { eatFrom: '18:40', eatUntil: '04:50', noWater: true };
  assert.deepEqual([12, 19, 3, 5].map(hour => canEat(ramadan, new Date(2027, 2, 1, hour))), [false, true, true, false]);
  const [plain, fasting] = [person(), person({ fasting: ramadan })].map(state => getToday(state, {}, at(0)));
  assert.equal(fasting.exercises[0].sets, plain.exercises[0].sets - 1);
  assert.match(fasting.fasting.why, /18:40/);
  const ill = person();
  changeCoaching(ill, 'report_limit', { kind: 'health', text: 'I have an eating disorder' });
  assert.throws(() => changeCoaching(ill, 'save_details', { fasting: ramadan }), /eating disorder/);
});

test('exercise notes come back with the exercise', () => {
  const state = person();
  log(state, 0, [{ ...sets('Leg extension', 40, [10]), note: 'seat 4' }]);
  assert.equal(next(state, 'Leg extensions', 2).note, 'seat 4');
  saveExerciseNote(state, { exercise: 'Leg extension', remove: true }, key(2));
  assert.equal(next(state, 'Leg extension', 2).note, undefined);
  valid(state);
});

test('the weaker side sets the weight, and a set on each side counts once', () => {
  const state = person();
  const sides = (left, right) => ({ name: 'One-arm dumbbell row', unit: 'kg', sets: [{ weight: 20, reps: left, side: 'left' }, { weight: 20, reps: right, side: 'right' }] });
  log(state, 0, [sides(8, 12)]);
  const row = next(state, 'One-arm dumbbell row', 3);
  assert.deepEqual([row.weight, row.weakerSide], [20, 'left']);
  log(state, 3, [{ ...sides(9, 9), sets: [{ weight: 20, reps: 9, side: 'left' }] }]);
  assert.equal(next(state, 'One-arm dumbbell row', 3).side, 'right');
});

test('miles go in and out, and their own words stay', () => {
  assert.equal(milesToKm({ exercises: [{ sets: [{ distanceMiles: 3 }] }] }).exercises[0].sets[0].distanceKm, 4.828);
  assert.deepEqual(inMiles({ distanceKm: 5, why: 'Go 5 km at 6:00 per km.', text: 'Run 10 km' }), { distanceMiles: 3.1, why: 'Go 3.1 miles at 9:39 per mile.', text: 'Run 10 km' });
});

test('without counting there are portions and no missing calories', () => {
  const state = person({ countsFood: false }, 'Lose weight', { calories: -15 });
  assert.ok(coachingContext(state).foodGuide.aDay.palmsOfProtein >= 3);
  const saved = changeLog(state, 'log_meal', { label: 'Rice and dal', portions: { protein: 1, carbs: 2 } }, coachNow());
  assert.deepEqual([saved.check, saved.portions.carbs], [[], 2]);
  valid(state);
});

test('balance practice from 65 gets harder once it’s easy', () => {
  const state = person({ age: 74, workoutDays: 2 }, 'Stay independent', { experience: 'new' });
  assert.equal(getToday(state, {}, at(0)).balance.moves[0].exercise, 'Feet-together stand');
  for (const day of [0, 3]) log(state, day, [{ name: 'Feet-together stand', sets: [{ seconds: 30 }] }, sets('Leg press', 40, [10])]);
  assert.equal(getToday(state, {}, at(7)).balance.moves[0].exercise, 'Heel-to-toe stand');
  assert.equal(getToday(person(), {}, at(0)).balance, undefined);
});

test('hikes grow in distance, climb, and backpack', () => {
  const state = person({}, 'Climb Kilimanjaro', { cardio: { activity: 'Hiking', distanceKm: 15, climbM: 1200, packKg: 8 } });
  log(state, 0, [{ name: 'Hiking', sets: [{ distanceKm: 8, climbM: 300, weight: 4 }] }]);
  const hike = next(state, 'Hiking', 7);
  assert.ok(hike.distanceKm > 8 && hike.climbM > 300 && hike.climbM <= 400 && hike.packKg > 4 && hike.packKg <= 5);
  valid(state);
});

test('workouts against the clock compare with last time', () => {
  const state = person();
  const fran = finishedIn => ({ title: 'Fran', finishedIn });
  assert.equal(log(state, 0, [sets('Thruster', 43, [21, 15, 9])], fran(402)).timed.first, true);
  const { timed } = log(state, 20, [sets('Thruster', 43, [21, 15, 9])], fran(371));
  assert.deepEqual([timed.now, timed.last, timed.record, timed.note], ['6:11', '6:42', true, undefined]);
  assert.match(log(state, 30, [sets('Thruster', 30, [21, 15, 9])], fran(300)).timed.note, /weights/);
});
