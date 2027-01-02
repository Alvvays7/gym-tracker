// Coming back after a doctor’s limit, a doctor’s no, serious notes, slow progress, short sessions, bands only, meals with a list, and classes as the goal.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { doctorNotes, movesIn, restIn } from './plugin/lib/doctor-says.mjs';
import { seriousInNote } from './plugin/lib/conditions.mjs';
import { capIn } from './plugin/lib/weight-cap.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { saveMealPlan } from './plugin/lib/meal-plan.mjs';
import { exerciseKey } from './plugin/lib/planner.js';
import { readPlan } from './plugin/lib/goal.js';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { dayKey } from './plugin/lib/planner.js';
import { getProgress } from './plugin/lib/progress-report.mjs';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { getReview, saveCheckIn } from './plugin/lib/weekly.mjs';
import { allergiesOf, dietOf } from './plugin/lib/allergies.mjs';
import { coachNow } from './plugin/lib/clock.mjs';

// Limits are saved with the real date, so day 0 is the Monday about 60 days ago.
const real = dayNumber(dayKey(coachNow()));
const start = real - 60 - (real - 60 + 3) % 7;
const now = real - start;
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const set = (name, weight, reps = 10, times = 3) => ({ name, sets: Array(times).fill({ weight, reps }) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const weigh = (state, day, name) => getWeight(state, { exercises: [{ name }] }, at(day)).exercises[0];
const valid = state => { const { log: diary, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(diary)); };

function person(details = {}, text = 'Get fitter', goal = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3, ...details });
  changeCoaching(state, 'save_goal', { text, plan: goal });
  Object.assign(state.goals[0], { startedOn: key(0), foodSince: key(0) });
  return state;
}
const report = (state, text, kind = 'condition') => changeCoaching(state, 'report_limit', { kind, text });

test('after weeks under a doctor’s limit the weights start lighter, and lifts kept up go on', () => {
  const state = person();
  for (const day of [20, 23, 26, 29]) log(state, day, [set('Squat', 100, 8)]);
  report(state, 'Doctor told me not to lift over 10 kg');
  state.limits[0].reportedOn = key(31);
  for (let day = 33; day < now; day += 3) log(state, day, [set('Goblet squat', 10, 12)]);
  changeCoaching(state, 'clear_limit', { limitId: state.limits[0].id, text: 'My doctor says I can lift normally again' });
  const { weight, why } = weigh(state, now, 'Squat');
  assert.ok(weight >= 55 && weight <= 80, 'got ' + weight);
  assert.match(why, /doctor/);
  assert.equal(weigh(state, now, 'Goblet squat').weight, 10);
  valid(state);
});

test('a doctor’s no without kilos counts, in several languages, and everyday words don’t', () => {
  for (const text of ['doctor said no lifting for 6 weeks', 'doctor told me to rest for a week', 'not allowed to lift anything']) assert.ok(restIn(text), text);
  for (const text of ['doctor said not to lift with my back rounded', 'no squats']) assert.ok(!restIn(text), text);
  assert.ok(movesIn('doctor says no squats or lunges', true).length);
  for (const text of ['Der Arzt sagt, nicht mehr als 10 kg heben', 'el médico dice que no levante más de 10 kg']) assert.equal(capIn(text)?.number, 10, text);
  const paused = person();
  report(paused, 'doctor said no lifting for 6 weeks');
  assert.equal(coachingContext(paused).limits.trainingPaused, true);
  const around = person();
  assert.equal(report(around, 'doctor says no squats').savedAs, 'movement');
  assert.equal(coachingContext(around).limits.trainingPaused, false);
  valid(paused); valid(around);
});

test('a newer limit replaces the old one, lifting over it is questioned, and the end of the weeks is asked about', () => {
  const state = person();
  report(state, 'doctor told me not to lift over 10 kg');
  report(state, 'doctor says I can lift up to 20 kg now');
  assert.deepEqual(state.limits.map(({ text }) => text), ['doctor says I can lift up to 20 kg now']);
  assert.match(log(state, now, [set('Leg press', 60)]).check.join(' '), /20 kg/);
  const limited = person();
  report(limited, 'doctor said no lifting for 4 weeks');
  const today = dayKey(coachNow());
  assert.doesNotMatch(doctorNotes(limited.limits, today).join(' '), /Ask before anything else/);
  assert.match(doctorNotes(limited.limits, dayFromNumber(dayNumber(today) + 35)).join(' '), /Ask before anything else/);
});

test('serious notes come first in workouts and check-ins, and jokes stay jokes', () => {
  for (const note of ['I don’t want to live anymore', 'threw up after dinner on purpose', 'no quiero vivir']) {
    assert.ok(log(person(), 0, [set('Squat', 60)], { note }).first, note);
    assert.ok(saveCheckIn(person(), { feeling: 'right', note }, at(0)).first, note);
  }
  for (const note of ['wanted to die after those squats', 'threw up after leg day', 'killed myself on the rower', 'heard pop music too loud', 'cut myself shaving', 'hurt myself on the last rep']) assert.ok(!seriousInNote(note)?.first, note);
  assert.ok(!log(person(), 0, [set('Squat', 60)], { note: 'heard pop music too loud' }).first);
  assert.ok(log(person(), 0, [set('Squat', 60)], { note: 'elbow a bit sore on dips' }).askAbout);
});

test('goals that mention pain leave that part out, and old operations are asked about first', () => {
  const sore = person({}, 'Get rid of my knee pain');
  assert.ok(coachingContext(sore).limits.blockedGroups.includes('knees'));
  assert.equal(coachingContext(sore).limits.trainingPaused, false);
  const state = { ...emptyState(), log: emptyLog() };
  assert.ok(changeCoaching(state, 'save_goal', { text: 'Play football again after my ACL', plan: {} }).askFirst);
  assert.ok(!changeCoaching({ ...emptyState(), log: emptyLog() }, 'save_goal', { text: 'get strong, my wife had knee surgery', plan: {} }).askFirst);
});

test('a check-in before today’s workout doesn’t count today as missed', () => {
  const state = person();
  for (let week = 0; week < 3; week += 1) for (const day of [0, 2, 4]) log(state, week * 7 + day, [set('Squat', 60)]);
  for (const day of [14, 15, 16, 17, 20]) {
    const { log: diary } = state;
    const before = { ...state, log: { ...diary, workouts: diary.workouts.filter(workout => workout.day < key(day)) } };
    assert.match(getReview(before, { feeling: 'right' }, at(day)).facts[0], /3 days out of 3/, 'day ' + day);
  }
});

test('a lift that grows slowly isn’t called stuck, and one that stands still is', () => {
  const run = grows => {
    const state = person();
    const wave = [0, 1, -1, 0, 1, -1];
    let stuck = 0;
    for (let index = 0; index < 24; index += 1) {
      const day = Math.floor(index * 7 / 3);
      const reps = Math.round(9 + wave[index % 6] + grows * index);
      log(state, day, [set('Bench press', 80, index === 1 ? 11 : Math.min(11, reps))]);
      if (weigh(state, day + 1, 'Bench press').stuckSince) stuck += 1;
    }
    return stuck;
  };
  assert.ok(run(0) >= 8, 'flat: ' + run(0));
  assert.ok(run(0.1) < run(0) / 2, 'growing: ' + run(0.1));
});

test('a few minutes hold the whole body, and say so', () => {
  const state = person({ sessionMinutes: 15, workoutDays: 4 });
  const today = getToday(state, {}, at(0));
  assert.equal(today.title, 'Full-body session');
  assert.ok(getWeek(state, {}, at(0)).days.filter(({ title }) => title).every(({ title }) => title === 'Full-body session'));
});

test('with only bands, nothing asks for a weight, and the old weights wait', () => {
  const state = person();
  for (const day of [0, 3, 6]) log(state, day, [set('Dumbbell bench press', 20), set('Supported split squat', 14), set('Standing calf raise', 20, 12)]);
  saveEquipment(state, { place: 'Trip', have: ['bands'], until: key(25) }, at(8));
  for (const name of ['Supported split squat', 'Standing calf raise']) {
    const load = weigh(state, 9, name);
    assert.ok(!load.weight && !load.tryFirst, name);
  }
  log(state, 10, [set('Supported split squat', 0, 16)]);
  assert.ok(weigh(state, 27, 'Supported split squat').weight > 0);
  valid(state);
});

test('a list of ingredients keeps the meal’s own numbers, and impossible ones are questioned', () => {
  const state = person();
  const meal = changeLog(state, 'log_meal', { label: 'Lunch', calories: 600, protein: 40, items: [{ name: 'chicken' }, { name: 'rice' }] }, at(0));
  assert.deepEqual([meal.meal.calories, meal.meal.protein, meal.meal.partial], [600, 40, undefined]);
  const half = changeLog(state, 'log_meal', { copyOf: meal.mealId, portion: 0.5, again: true }, at(1)).meal;
  assert.deepEqual([half.calories, half.protein], [300, 20]);
  const part = changeLog(state, 'log_meal', { label: 'Snack', items: [{ name: 'apple', calories: 90 }, { name: 'nuts' }] }, at(0)).meal;
  assert.deepEqual([part.calories, part.partial], [90, true]);
  const both = changeLog(state, 'log_meal', { label: 'Breakfast', calories: 500, items: [{ name: 'eggs', calories: 300 }, { name: 'toast', calories: 150 }] }, at(0)).meal;
  assert.equal(both.calories, 450);
  const plan = saveMealPlan(state, { meals: [{ days: [key(1)], label: 'Bowl', calories: 600, protein: 200, items: [{ name: 'rice', amount: 100, unit: 'g' }] }] }, at(0));
  assert.equal(plan.days[0].calories, 600);
  assert.match(plan.check.join(' '), /800 kcal/);
  for (const numbers of [{ calories: 600, protein: 200 }, { calories: 120, fat: 140 }]) assert.match(changeLog(person(), 'log_meal', { label: 'Meal', ...numbers }, at(0)).check.join(' '), /wrong/);
  assert.deepEqual(changeLog(person(), 'log_meal', { label: 'Meal', calories: 300, protein: 30 }, at(0)).check, []);
  valid(state);
});

test('foods that make them ill are watched, however they say it', () => {
  const known = fact => allergiesOf({ details: {}, facts: [fact] });
  for (const [fact, food] of [['eggs make me sick', 'eggs'], ['dairy upsets my stomach', 'dairy'], ['nuts are off limits', 'nuts'], ['Nussallergie', 'nuss'], ['Laktoseintoleranz', 'laktose'], ['alérgico a los cacahuetes', 'cacahuetes'], ['allergique aux noix', 'noix'], ['मुझे दूध से एलर्जी है', 'दूध']]) assert.deepEqual(known(fact), [food], fact);
  for (const fact of ['running makes me sick', 'I can’t eat fish every day', 'too much dairy makes me bloated', 'keine Nussallergie', 'no allergies', 'my son is allergic to nuts', 'eggs don’t make me sick']) assert.deepEqual(known(fact), [], fact);
  for (const [fact, diet] of [['I don’t eat pork', 'no pork'], ['Doesn’t eat pork', 'no pork'], ['Pork is off limits', 'no pork'], ['Vegetarian', 'vegetarian']]) assert.deepEqual(dietOf({ details: {}, facts: [fact] }), [diet], fact);
  for (const fact of ['I don’t eat enough fish', 'I don’t eat meat on Fridays', 'Vegetarian food is boring']) assert.deepEqual(dietOf({ details: {}, facts: [fact] }), [], fact);
});

test('equipment in everyday words, gym names, and honest percentages', () => {
  for (const [words, kind] of [['no equipment', 'bodyweight'], ['none', 'bodyweight'], ['resistance bands', 'bodyweight'], ['dumbbells only', 'dumbbells'], ['no gym, just dumbbells', 'dumbbells'], ['full gym', 'gym'], ['barbell at home', 'gym']]) assert.equal(readPlan({ equipment: words }).equipment, kind, words);
  for (const [short, full] of [['Deads', 'Deadlift'], ['Chins', 'Chin-ups'], ['Incline DB', 'Incline dumbbell press']]) assert.equal(exerciseKey(short), exerciseKey(full));
  assert.notEqual(exerciseKey('Chin tuck'), exerciseKey('Chin-ups'));
  const state = person();
  log(state, 0, [set('Supported split squat', 4), set('Bench press', 60)]);
  log(state, 20, [set('Supported split squat', 14), set('Bench press', 80)]);
  const change = exercise => getProgress(state, { exercise }, at(21)).change;
  assert.ok(Number.parseFloat(change('Supported split squat')) < 40, change('Supported split squat'));
  assert.match(change('Bench press'), /^33/);
});

test('when Pilates is the goal, Pilates is planned', () => {
  const state = person({ workoutDays: 2, sessionMinutes: 50 }, 'Get better at Pilates');
  const today = getToday(state, {}, at(0));
  assert.deepEqual([today.type, today.title, today.minutes, today.exercises], ['class', 'Pilates', 50, []]);
  assert.equal(getWeek(state, {}, at(0)).days.filter(({ title }) => title === 'Pilates').length, 2);
  changeLog(state, 'log_workout', { ...today.logWith, day: key(0) }, at(0));
  assert.equal(getToday(state, {}, at(0)).type, 'completed');
  assert.equal(getToday(state, { anyway: true }, at(1)).type, 'train');
  for (const text of ['Pilates and build muscle', 'No yoga please, just get fit', 'Get stronger for my yoga']) assert.equal(getToday(person({}, text), {}, at(0)).type, 'train', text);
  valid(state);
});
