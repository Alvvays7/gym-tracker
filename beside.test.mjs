// Runs next to a program, weeks after a race, sprints, and advice that fits what the scale and the log really say.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { logDay } from './plugin/lib/daily.mjs';
import { getForecast } from './plugin/lib/forecast.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { allowedMoves } from './plugin/lib/planner.js';
import { saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps, extra = {}) => ({ name, sets: (Array.isArray(reps) ? reps : [reps, reps, reps]).map(one => ({ weight, reps: one, ...extra })) });
const run = (km, pace = 340) => ({ name: 'Running', sets: [{ distanceKm: km, seconds: Math.round(km * pace) }] });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const weightOf = (state, day, name, more = {}) => getWeight(state, { exercises: [{ name, ...more }] }, at(day)).exercises[0];
const weigh = (state, day, kg) => changeLog(state, 'log_weight', { weight: Math.round(kg * 10) / 10, unit: 'kg', day: key(day) }, at(day));
const eat = (state, day, calories, protein = 130) => changeLog(state, 'log_meal', { label: 'Everything', calories: Math.round(calories), protein, day: key(day) }, at(day));
const review = (state, day, feeling = 'right') => getReview(state, { feeling }, at(day));
const food = ({ suggested }) => suggested.filter(({ key: field }) => field === 'calories').map(({ from, to }) => [from, to]);
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get fitter', plan = {}, startedOn = -60) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  Object.assign(state.goals[0], { startedOn: key(startedOn), foodSince: key(startedOn), ...(state.goals[0].dietSince ? { dietSince: key(startedOn) } : {}) });
  return state;
}
// Does what the coach says every day, and returns the runs.
function follow(state, from, to) {
  const runs = [];
  for (let day = from; day < to; day += 1) {
    const today = getToday(state, {}, at(day));
    if (today.type !== 'train') continue;
    for (const { exercise, distanceKm } of today.exercises) if (distanceKm) runs.push({ day, exercise, km: distanceKm });
    log(state, day, today.exercises.map(({ exercise, distanceKm, minutes, run: kind }) => (distanceKm ? { ...run(distanceKm), ...(kind ? { run: kind } : {}) } : minutes ? { name: exercise, sets: [{ seconds: minutes * 60 }] } : set(exercise, 20, 9))), today.title ? { title: today.title } : {});
  }
  return runs;
}

test('after a marathon the runs stay short for four weeks, and the whole distance never becomes weekly', () => {
  const state = person({ workoutDays: 4 }, 'Marathon', { by: key(0), event: true, cardio: { activity: 'Running', distanceKm: 42.2, days: 4 } });
  for (let day = -28; day < -1; day += 2) log(state, day, [run(day % 7 === 0 ? 30 : 10)]);
  log(state, 0, [run(42.2)]);
  const runs = follow(state, 1, 60);
  assert.ok(runs.length > 15);
  for (const { day, km } of runs) assert.ok(km <= (day <= 7 ? 7 : day <= 14 ? 10 : day <= 28 ? 14.5 : 18), day + ': ' + km);
  const next = getWeek(state, {}, at(60)).days.flatMap(({ exercises = [] }) => exercises).map(({ distanceKm = 0 }) => distanceKm);
  assert.ok(Math.max(...next) <= 18);
});

test('a 100 m goal gets sprint days, tenths of a second, and an honest forecast', () => {
  const state = person({}, '100 m in 12 seconds', { cardio: { activity: 'Running', distanceKm: 0.1, minutes: 0.2, days: 2 } });
  assert.deepEqual([state.goals[0].plan.cardio.distanceKm, state.goals[0].plan.cardio.minutes], [0.1, 0.2]);
  const [first] = getToday(state, {}, at(0)).exercises;
  assert.equal(first.run, 'sprint');
  assert.match(first.parts.work, /85 to 90%/);
  assert.match(getForecast(state, at(0))[0].why, /no time for 100 m yet/);
  log(state, 0, [{ name: 'Running', run: 'sprint', sets: [{ distanceKm: 0.1, seconds: 13.4 }] }]);
  valid(state);
  const [forecast] = getForecast(state, at(1));
  assert.equal(forecast.now, '13.4 seconds');
  assert.match(forecast.why, /step in between/);
});

test('runs for a goal come on the free days of their own program', () => {
  const plan = { cardio: { activity: 'Running', distanceKm: 10, days: 3 } };
  const sessions = weekdays => ['Bench press', 'Barbell row', 'Squat'].map((name, index) => ({ name: 'Day ' + (index + 1), ...(weekdays ? { weekday: weekdays[index] } : {}), exercises: [{ name, sets: 3, reps: [6, 8] }] }));
  const week = (weekdays, details = {}, cardio = plan) => { const state = person({ workoutDays: 3, ...details }, 'Run 10 km', cardio); log(state, -3, [run(5)]); saveProgram(state, { sessions: sessions(weekdays) }, at(0)); return { state, days: getWeek(state, {}, at(0)).days.map(({ title }) => title ?? 'rest') }; };
  const { state, days } = week(['Monday', 'Wednesday', 'Friday']);
  assert.deepEqual(days, ['Day 1', 'Running', 'Day 2', 'Running', 'Day 3', 'Running', 'rest']);
  assert.ok(getToday(state, {}, at(1)).exercises[0].distanceKm);
  // A run in the morning doesn't cancel the program's session.
  log(state, 0, [run(3)]);
  assert.equal(getToday(state, {}, at(0)).title, 'Day 1');
  assert.deepEqual(week(null, { workoutDays: 6 }).days.filter(title => title === 'Running').length, 3);
  // Without a cardio goal, the program is all there is.
  assert.ok(!week(['Monday', 'Wednesday', 'Friday'], {}, {}).days.includes('Running'));
});

test('a first weight that was far too heavy comes down, and someone’s own heavy style stays', () => {
  const press = 'Machine chest press';
  const state = person();
  const { weight } = getWeight(state, { exercises: [{ name: press }] }, at(0)).exercises[0].tryFirst;
  log(state, 0, [set(press, weight, 1)]);
  const next = weightOf(state, 3, press);
  assert.equal(next.reps, '8–12');
  assert.ok(next.weight <= weight * 0.82, String(next.weight));
  const heavy = person();
  for (const day of [0, 3, 6, 9]) log(heavy, day, [set('Bench press', 100 + day, 3)]);
  assert.equal(weightOf(heavy, 12, 'Bench press').reps, '3–5');
});

test('one heavy single is a test and not the next working weight', () => {
  const state = person({}, 'Bench 120 kg', { targetLift: { exercise: 'Bench press', weight: 120, unit: 'kg' } });
  for (const day of [-9, -6, -3]) log(state, day, [set('Bench press', 90, 5)]);
  log(state, 0, [set('Bench press', 110, [1])]);
  const next = weightOf(state, 3, 'Bench press');
  assert.ok(next.weight <= 95, String(next.weight));
  assert.match(next.why, /a test and not a weight to train with/);
});

test('a lift that falls a lot on a diet isn’t called steady', () => {
  const fall = to => { const state = person({}, 'Lose fat', { calories: -15 }); for (let day = 0; day < 42; day += 3) log(state, day, [set('Bench press', Math.round((100 - (100 - to) * day / 39) / 2.5) * 2.5, 6)]); return weightOf(state, 42, 'Bench press'); };
  const lost = fall(85);
  assert.match(lost.why, /about 1\d% weaker/);
  assert.doesNotMatch(lost.why, /good result/);
  assert.match(fall(100).why, /good result/);
});

test('a max that is too high comes down, and saving it settles it', () => {
  const state = person();
  saveProgram(state, { sessions: [{ name: 'Squat day', exercises: [{ name: 'Squat', max: 140, maxUnit: 'kg', setPlan: [{ reps: 5, percent: 65 }, { reps: 5, percent: 75 }, { reps: 5, percent: 85 }] }] }] }, at(0));
  for (const day of [1, 8]) log(state, day, [{ name: 'Squat', sets: [{ weight: 90, reps: 5 }, { weight: 105, reps: 3 }, { weight: 118, reps: 1 }] }], { title: 'Squat day' });
  const [squat] = getToday(state, {}, at(15)).exercises;
  assert.ok(squat.lowerMax.to < 130 && !squat.raiseMax, JSON.stringify(squat.lowerMax));
  assert.ok(squat.setPlan.at(-1).weight < 115);
  saveProgram(state, { maxes: [{ exercise: 'Squat', max: squat.lowerMax.to, unit: 'kg' }] }, at(15));
  assert.ok(!getToday(state, {}, at(15)).exercises[0].lowerMax);
});

test('push-ups with a lot left don’t crawl up one by one', () => {
  const next = (reps, repsLeft) => { const state = person({}, 'Get fitter', { equipment: 'bodyweight' }); log(state, 0, [set('Push-ups', 0, reps, { repsLeft })]); return weightOf(state, 3, 'Push-ups'); };
  assert.equal(next(10, 20).change, 'harder');
  assert.equal(next(10, 6).aim, 14);
  assert.equal(next(10, 1).aim, 11);
});

test('the first water of a diet and a jump from creatine change no food', () => {
  const diet = (kilos, days) => { const state = person({ weight: kilos(0) }, 'Lose fat', { calories: -15 }, 0); const { calories } = coachingContext(state).targets; const found = {}; for (let day = 0; day <= days; day += 1) { eat(state, day, calories); weigh(state, day, kilos(day)); if (day && day % 7 === 0) found[day] = review(state, day); } return found; };
  const early = diet(day => 100 - 0.09 * day - 2 * Math.min(1, day / 7), 28);
  assert.deepEqual(Object.values(early).flatMap(food), []);
  assert.match(early[14].facts.join(), /too early to judge the scale/);
  const jump = diet(day => 82 - 0.07 * day + (day > 20 ? Math.min(1.2, (day - 20) * 0.25) : 0), 56);
  assert.deepEqual(Object.values(jump).flatMap(food), []);
  assert.match(jump[35].facts.join(), /water/);
  // A real stall still gets an answer.
  assert.deepEqual(food(diet(day => 82 - 0.07 * Math.min(day, 28), 63)[56]), [[-15, -20]]);
});

test('a log with only breakfast in it is asked about, not answered with 1,650 kcal more', () => {
  const state = person({}, 'Lose fat', { calories: -15 });
  for (let day = 0; day < 28; day += 1) { eat(state, day, 450, 25); weigh(state, day, 80 - day * 0.05); }
  const lines = review(state, 28).missing.join(' ');
  assert.match(lines, /meals are missing from it/);
  assert.doesNotMatch(lines, /less than your target|Protein is about/);
});

test('more names of shoulder and back exercises are known, and harmless ones stay', () => {
  const blocked = (group, name) => allowedMoves([{ name }], [group]).removed.length > 0;
  for (const name of ['Pec deck', 'Butterfly machine', 'Cable crossover', 'Turkish get-up', 'Battle ropes', 'Swimming']) assert.ok(blocked('shoulders', name), name);
  for (const name of ['Lateral lunge', 'Upright bike', 'Biceps curl', 'Leg press', 'Dead bug', 'Crossover step-up']) assert.ok(!blocked('shoulders', name), name);
  for (const name of ['Block pull', 'Reverse hyper', 'Cable pull-through', 'Jefferson curl', 'Sandbag carry', 'Atlas stone']) assert.ok(blocked('back', name), name);
  for (const name of ['Bodyweight squat', 'Split squat', 'Glute bridge', 'Side-lying leg raise', 'Leg press', 'Plank']) assert.ok(!blocked('back', name), name);
});

test('low protein, short nights, and no weigh-ins come with one small step', () => {
  const state = person({}, 'Lose fat', { calories: -15 });
  weigh(state, -5, 80);
  for (let day = 0; day < 28; day += 1) { eat(state, day, 2000, 55); logDay(state, { sleepHours: 5, day: key(day) }, at(day)); }
  const { missing, suggested } = review(state, 28, 'easy');
  assert.match(missing.join(' '), /Protein is about 55 g.*about 5 hours a night.*No weigh-in or waist measurement for 4 weeks/);
  assert.ok(!suggested.some(({ key: field }) => field === 'sets'));
});

test('someone of 80 hears why there’s no calorie number', () => {
  assert.match(coachingContext(person({ age: 80 })).notices.join(), /only works for adults from 19 to 78/);
  assert.deepEqual(coachingContext(person()).notices, []);
});

test('planned sessions train the middle too, without crunches in pregnancy', () => {
  const core = details => getWeek(person(details), {}, at(0)).days.flatMap(({ exercises = [] }) => exercises).filter(({ exercise }) => /crunch|dead bug|bird dog/i.test(exercise));
  for (const workoutDays of [2, 3, 4, 6]) assert.ok(core({ workoutDays }).length, String(workoutDays));
  assert.ok(core({ workoutDays: 3 }).every(({ sets }) => sets === 2));
  for (const text of ['I have an inguinal hernia', 'I am 20 weeks pregnant', 'I have diastasis recti']) {
    const state = person({ sex: 'female' });
    changeCoaching(state, 'report_limit', { kind: 'health', text });
    for (let day = 0; day < 7; day += 1) assert.ok(!getToday(state, { anyway: true }, at(day)).exercises.some(({ exercise }) => /crunch|leg raise/i.test(exercise)), text);
  }
});

test('a runner with a sore shin gets the bike, and with a sore knee something else', () => {
  const instead = groups => { const state = person({ workoutDays: 4 }, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10, days: 3 } }); for (let day = -14; day < 0; day += 2) log(state, day, [run(6, 350)]); changeCoaching(state, 'report_limit', { kind: 'movement', text: 'It hurts when running', blockedGroups: groups }); return getToday(state, {}, at(0)); };
  const shin = instead(['impact']);
  assert.deepEqual([shin.exercises[0].exercise, shin.exercises[0].minutes, shin.standIn.for], ['Cycling', 35, 'Running']);
  assert.equal(instead(['impact', 'knees']).exercises[0].exercise, 'Elliptical');
});

test('a very long bulk and a diet near the lowest healthy weight get a kind word', () => {
  const bulk = person({ weight: 75 }, 'Build muscle', { calories: 10 }, 0);
  const asked = [];
  for (let day = 0; day < 200; day += 1) { if (day % 2 === 0) weigh(bulk, day, 75 + day * 0.045); if (day && day % 7 === 0 && review(bulk, day).bulkCheck) asked.push(day / 7); }
  assert.deepEqual([asked[0] >= 16, asked.length], [true, 3]);
  const lean = weight => { const state = person({ sex: 'female', height: 165, weight }, 'Lose more', { calories: -20 }); const same = person({ sex: 'female', height: 165, weight }); return { share: 1 - coachingContext(state).targets.calories / coachingContext(same).targets.calories, notices: coachingContext(state).notices.join() }; };
  assert.ok(lean(53).share < 0.12);
  assert.match(lean(53).notices, /lowest healthy weight/);
  assert.ok(Math.abs(lean(51.2).share) < 0.02);
  assert.ok(lean(60).share > 0.15);
});
