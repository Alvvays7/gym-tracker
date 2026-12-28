import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, coachProfile, emptyState, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { getForecast, goalsToClose } from './plugin/lib/forecast.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { saveProgram } from './plugin/lib/program.mjs';
import { getProgress } from './plugin/lib/progress-report.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { eventPhase, mentions } from './plugin/lib/schedule.mjs';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

// A Monday. Days count from here.
const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const adult = { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 };

function person(plan = {}, details = {}, text = 'Get stronger') {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { ...adult, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  return state;
}
const lift = (name, weight = 50, reps = [10, 10, 10]) => ({ name, unit: 'kg', sets: reps.map(count => ({ weight, reps: count })) });
const hold = (name, seconds, sets = 2) => ({ name, sets: Array.from({ length: sets }, () => ({ seconds })) });
const run = km => ({ name: 'Running', sets: [{ distanceKm: km, seconds: Math.round(km * 360) }] });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const valid = state => { const { log: entries, ...coaching } = state; assert.ok(validState(coaching)); assert.ok(validLog(entries)); };
const names = ({ exercises }) => exercises.map(({ exercise }) => exercise);
const toes = { days: 5, moves: [{ name: 'Standing hamstring stretch', sets: 2, seconds: 40, perSide: true }, { name: 'Jefferson curl', sets: 2, reps: [8, 10] }] };

test('any goal can have its own practice, next to the gym or instead of it', () => {
  const state = person({ practice: toes, measure: { name: 'Fingertips to floor', unit: 'cm', target: 0, lessIsBetter: true }, by: key(84) }, {}, 'Touch my toes');
  valid(state);
  const today = getToday(state, {}, at(0));
  assert.equal(today.exercises.length, 6);
  assert.deepEqual([today.practice[0].when, today.practice[0].moves.map(({ exercise }) => exercise)], ['after the session', ['Standing hamstring stretch', 'Jefferson curl']]);
  // Stretching on a day off doesn't use up a gym day, and doesn't become part of their routine.
  log(state, 0, [hold('Standing hamstring stretch', 40), lift('Jefferson curl', 5, [10, 10])]);
  assert.equal(getToday(state, {}, at(0)).week.done, 0);
  const week = getWeek(state, {}, at(0)).days;
  assert.deepEqual([week.filter(({ exercises }) => exercises).length, week.filter(({ practice }) => practice).length], [3, 4]);
  log(state, 1, [hold('Standing hamstring stretch', 40), lift('Jefferson curl', 5, [10, 10])]);
  assert.match(getToday(state, {}, at(2)).practice[0].moves[0].ready, /harder version/);
  assert.deepEqual(getReview(state, {}, at(2)).practice, [{ goal: 'Touch my toes', done: 2, planned: 5 }]);

  // Its own number, with an honest forecast.
  for (const [day, value] of [[0, 20], [7, 18], [14, 16.5], [21, 15]]) changeLog(state, 'log_result', { value, day: key(day) }, at(day));
  valid(state);
  assert.equal(getForecast(state, at(21))[0].verdict, 'too soon');
  assert.deepEqual(getProgress(state, {}, at(21)).results.map(({ from, now, best }) => [from, now, best]), [[20, 15, 15]]);
  const last = changeLog(state, 'log_result', { value: 0, day: key(30) }, at(30));
  assert.deepEqual([last.better, goalsToClose(state, at(30))[0].why], [true, 'reached']);

  // A move that's also in the session doesn't make the practice disappear from the week.
  const shared = person({ practice: { days: 3, moves: [{ name: 'Squat', sets: 2, reps: [5, 8] }, { name: 'Splits', sets: 2, seconds: 40 }] } });
  saveProgram(shared, { sessions: [{ name: 'A', exercises: [{ name: 'Squat' }] }] }, at(0));
  assert.deepEqual([Boolean(getToday(shared, {}, at(0)).practice), Boolean(getWeek(shared, {}, at(0)).days[0].practice)], [true, true]);
  // With their own program next to it, a class still isn't one of its sessions.
  const both = person({ practice: { days: 2, only: true, moves: [{ name: 'Splits', sets: 2, seconds: 40 }] } }, { workoutDays: 2, sports: [{ name: 'Yoga', weekdays: ['Monday', 'Tuesday'], hard: false, legs: true }] });
  saveProgram(both, { sessions: [{ name: 'A', exercises: [{ name: 'Squat' }] }, { name: 'B', exercises: [{ name: 'Bench press' }] }] }, at(0));
  for (const day of [0, 1]) log(both, day, [hold('Yoga', 3600, 1)]);
  assert.deepEqual([getToday(both, {}, at(2)).week.done, getToday(both, {}, at(2)).title], [0, 'A']);

  const only = person({ practice: { days: 4, only: true, moves: [{ name: 'Wall handstand', sets: 4, seconds: 30 }] } }, {}, 'Learn a handstand');
  const session = getToday(only, {}, at(0));
  assert.deepEqual([session.type, session.title, session.exercises, session.practice[0].minutes, session.week.planned], ['train', 'Practice', [], 4, 4]);
  assert.equal(getWeek(only, {}, at(0)).days.filter(({ practice }) => practice).length, 4);
  log(only, 0, [hold('Wall handstand', 30, 4)]);
  assert.equal(getToday(only, {}, at(0)).type, 'completed');
  assert.ok(!getReview(only, { feeling: 'right' }, at(6)).suggested.some(({ key: name }) => name === 'workoutDays'));
});

test('practice respects limits, short days, and dropped focus words', () => {
  const jumps = { days: 3, first: true, moves: [{ name: 'Box jump', sets: 4, reps: [3, 5] }, { name: 'Calf raise', sets: 2, reps: [12, 15] }] };
  const state = person({ practice: jumps }, {}, 'Jump higher');
  assert.equal(getToday(state, {}, at(0)).practice[0].when, 'before lifting, while fresh');
  const short = getToday(state, { minutes: 20 }, at(0));
  assert.ok(short.practice[0].minutes <= 10 && short.minutes <= 20 && short.exercises.length);
  changeCoaching(state, 'report_limit', { text: 'No jumping please', kind: 'movement', blockedGroups: ['impact'] });
  assert.deepEqual([getToday(state, {}, at(0)).practice[0].moves.length, getToday(state, {}, at(0)).practice[0].leftOut], [1, ['Box jump']]);
  changeCoaching(state, 'report_limit', { text: 'My knee is injured', kind: 'injury' });
  assert.deepEqual([getToday(state, {}, at(0)).practice, coachingContext(state).plan.practice], [undefined, null]);
  assert.match(changeCoaching(person(), 'save_goal', { text: 'Fix my posture', plan: { focus: ['posture'] } }).hint, /plan\.practice/);
  // Food limits also cover a waist number saved under another name.
  const quiet = person({ measure: { name: 'Belly size', unit: 'cm', target: 70, lessIsBetter: true } });
  changeCoaching(quiet, 'report_limit', { text: 'I had anorexia', kind: 'health' });
  assert.equal(coachingContext(quiet).plan.measure, undefined);
});

test('the week keeps to their days and never plans what they hate', () => {
  const state = person({}, { trainingDays: ['Monday', 'Wednesday', 'Saturday'], avoid: ['Leg press', 'lunges'] });
  valid(state);
  const days = getWeek(state, {}, at(0)).days;
  assert.deepEqual(days.filter(({ exercises }) => exercises).map(({ weekday }) => weekday), ['Monday', 'Wednesday', 'Saturday']);
  assert.ok(!/leg press|lunge/i.test(JSON.stringify(days.map(({ exercises }) => exercises))));
  assert.match(getToday(state, {}, at(1)).why, /Tuesday isn’t one of their training days. Next is Wednesday/);
  assert.equal(getToday(state, { anyway: true }, at(1)).type, 'train');
  assert.deepEqual(getToday(state, { exercises: [{ name: 'Leg press' }] }, at(1)).exercises.length, 1);
  // Only two training days are left from Wednesday.
  assert.match(getToday(state, {}, at(2)).week.note, /room for 2 more/);
  changeCoaching(state, 'save_details', { trainingDays: [], avoid: [] });
  assert.deepEqual([state.details.trainingDays, getToday(state, {}, at(1)).type], [undefined, 'train']);
  assert.deepEqual([mentions('Goblet squat', 'squats'), mentions('Bench press', 'leg press'), mentions('Football match', 'Football')], [true, false, true]);
  assert.throws(() => changeCoaching(state, 'save_details', { trainingDays: ['Funday'] }));
});

test('matches and classes are part of the week, and legs stay fresh for them', () => {
  const sports = [{ name: 'Football', weekdays: ['Saturday'], minutes: 90, hard: true, legs: true }, { name: 'Yoga', weekdays: ['Monday'], hard: false, legs: false }];
  const state = person({}, { sports, workoutDays: 4, split: 'full body' });
  const days = getWeek(state, {}, at(0)).days;
  assert.deepEqual([days[5].sport, days[0].also, days.filter(({ exercises }) => exercises).length], ['Football', ['Yoga'], 4]);
  assert.match(getToday(state, {}, at(5)).why, /Football is today/);
  const friday = getToday(state, {}, at(4));
  assert.match(friday.legs, /fresh for Football tomorrow/);
  assert.ok(!/squat|leg|calf|deadlift/i.test(names(friday).join()));
  log(state, 5, [{ name: 'Football match', sets: [{ seconds: 5400 }] }]);
  const sunday = getToday(state, {}, at(6));
  assert.equal(sunday.week.done, 0);
  assert.match(sunday.legs, /light after Football/);
  assert.ok(sunday.exercises.filter(({ exercise }) => /leg|squat/i.test(exercise)).every(({ sets }) => sets <= 2));
  // Someone whose goal is running doesn't lose those runs to a running club.
  const club = person({ cardio: { activity: 'Running', distanceKm: 10 } }, { sports: [{ name: 'Running', weekdays: ['Sunday'], hard: false, legs: true }] });
  log(club, 0, [run(4)]);
  assert.equal(getToday(club, {}, at(1)).week.done, 1);
});

test('training eases off before a race, stops on the day, and comes back gently', () => {
  const race = (km, by) => { const state = person({ by: key(by), event: true, cardio: { activity: 'Running', distanceKm: km } }, { workoutDays: 5 }, 'City race'); for (const day of [-16, -13, -9, -6, -2]) log(state, day, [run(km * 0.7)]); return state; };
  const state = race(10, 5);
  const days = getWeek(state, {}, at(0)).days;
  assert.deepEqual([days[5].event, days[4].rest, days[6].rest], ['City race', true, true]);
  assert.ok(days.slice(1, 4).some(({ title }) => title === 'Running'));
  assert.ok(!/squat|leg|deadlift/i.test(JSON.stringify(days.slice(1).flatMap(({ exercises = [] }) => exercises.map(({ exercise }) => exercise)))));
  assert.equal(getToday(state, {}, at(5)).type, 'event');
  assert.match(getWeight(state, { exercises: [{ name: 'Running' }] }, at(1)).exercises[0].why, /^The event is close/);
  assert.deepEqual([-4, 4, 6, 7, 9].map(day => eventPhase(state, key(day))?.kind), [undefined, 'taper', 'after', 'after', undefined]);
  assert.equal(goalsToClose(state, at(6))[0].why, 'the event was on ' + key(5));
  assert.ok(eventPhase(race(42, 20), key(8)) && !eventPhase(race(42, 20), key(5)));
  // Practice rests too, in today's plan and in the week, even on a day off from their own program.
  const skill = person({ by: key(2), event: true, practice: { days: 6, moves: [{ name: 'Splits', sets: 2, seconds: 40 }] } });
  saveProgram(skill, { sessions: [{ name: 'A', weekday: 'Sunday', exercises: [{ name: 'Squat' }] }] }, at(0));
  assert.deepEqual([getToday(skill, {}, at(0)).practice, getWeek(skill, {}, at(0)).days[0].practice], [undefined, undefined]);
  // A plain target date changes nothing, and their own program is only stopped by the event itself.
  assert.equal(eventPhase(person({ by: key(3) }), key(1)), null);
  saveProgram(state, { sessions: [{ name: 'Coach plan', exercises: [{ name: 'Squat' }] }] }, at(0));
  assert.deepEqual([getToday(state, {}, at(4)).type, getToday(state, {}, at(5)).type], ['train', 'event']);
});

test('a finished goal is kept, and records are noticed', () => {
  const state = person({ targetLift: { exercise: 'Bench press', weight: 100, unit: 'kg' } }, {}, 'Bench 100');
  for (const [day, weight] of [[-20, 90], [-15, 92.5], [-10, 95]]) assert.equal(log(state, day, [lift('Bench press', weight, [3])]).records, undefined);
  assert.deepEqual(goalsToClose(state, at(0)), []);
  assert.match(log(state, 0, [lift('Bench press', 100, [1])]).records[0], /100 kg x 1, the best ever \(was 95 kg x 3\)/);
  assert.equal(log(state, 2, [lift('Bench press', 90, [5])]).records, undefined);
  assert.deepEqual(goalsToClose(state, at(2)).map(({ why }) => why), ['reached']);
  assert.deepEqual(getProgress(state, {}, at(2)).records[0], { exercise: 'Bench press', record: '100 kg x 1', day: key(0) });

  const second = changeCoaching(state, 'save_goal', { text: 'Sleep better', alongside: true, plan: {} }).goalId;
  const done = changeCoaching(state, 'finish_goal', { result: 'reached', note: 'Clean rep' });
  assert.deepEqual([done.finished.text, done.next, state.activeGoalId], ['Bench 100', undefined, second]);
  assert.match(changeCoaching(state, 'finish_goal', { result: 'stopped' }).next, /what they want next/);
  valid(state);
  assert.equal(getToday(state, {}, at(4)).type, 'setup');
  assert.equal(getProgress(state, {}, at(4)).finishedGoals.length, 2);
  assert.throws(() => changeCoaching(state, 'finish_goal', { result: 'reached' }), /isn’t one of the current/);
  // Picking it up again reopens it.
  changeCoaching(state, 'set_active_goals', { goalIds: [second] });
  assert.equal(state.goals.find(({ id }) => id === second).finished, undefined);
});

test('a first weight is a careful try that fits the person', () => {
  const first = (name, details = {}, change = () => {}) => { const state = person({ experience: 'new' }, details); change(state); const [load] = getWeight(state, { exercises: [{ name }] }, at(0)).exercises; assert.equal(load.weight, null); return load.tryFirst; };
  const squat = first('Barbell squat');
  assert.deepEqual([squat.weight, squat.unit, squat.addEachSet], [27.5, 'kg', 2.5]);
  assert.match(first('Overhead press', { sex: 'female', weight: 55 }).how, /empty bar/);
  assert.ok(first('Leg press', { age: 70 }).weight < first('Leg press').weight);
  assert.equal(first('Leg press', { weight: 200 }).weight, first('Leg press', { weight: 90 }).weight);
  assert.equal(first('Dumbbell bench press').perHand, true);
  // What they already lift says more than their size.
  const strong = first('Dumbbell bench press', {}, state => log(state, -2, [lift('Bench press', 100, [8, 8])]));
  assert.ok(strong.weight >= 14 && strong.weight <= 30, String(strong.weight));
  assert.deepEqual(['Push-ups', 'Zottman thing', 'Assisted pull-up'].map(name => first(name)), [undefined, undefined, undefined]);
  assert.equal(coachProfile(person()).workoutDays, 3);
  // In a gym with kilos, a program in pounds comes out in kilos.
  const rack = person();
  saveEquipment(rack, { place: 'Home', have: ['dumbbells'], heaviestDumbbell: 20, unit: 'kg' }, at(0));
  log(rack, -2, [{ name: 'Dumbbell curl', unit: 'lb', sets: [{ weight: 40, reps: 8 }] }]);
  const [curl] = (saveProgram(rack, { sessions: [{ name: 'A', exercises: [{ name: 'Dumbbell curl', max: 90, maxUnit: 'lb', setPlan: [{ reps: 3, percent: 90 }] }] }] }, at(0)), getToday(rack, {}, at(0)).exercises);
  assert.deepEqual([curl.setPlan[0].weight, curl.unit], [20, 'kg']);
});
