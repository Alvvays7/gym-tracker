import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allergensIn, allergiesOf } from './plugin/lib/allergies.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { readCondition } from './plugin/lib/conditions.mjs';
import { currentKit, saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { getMealIdeas } from './plugin/lib/meal-ideas.mjs';
import { getMealPlan, saveMealPlan } from './plugin/lib/meal-plan.mjs';
import { saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';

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
const report = (state, text, kind = 'condition', more = {}) => changeCoaching(state, 'report_limit', { text, kind, ...more }).limitIds;
const clear = (state, limitId, text) => changeCoaching(state, 'clear_limit', { limitId, text });
const sets = (name, weight, reps, extra = {}) => ({ name, unit: 'kg', sets: reps.map(count => ({ weight, reps: count, ...extra })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const names = ({ exercises }) => exercises.map(({ exercise }) => exercise);
const bench = (state, day) => getWeight(state, { exercises: [{ name: 'Bench press' }] }, at(day)).exercises[0];

test('conditions are read from plain words, and not from other people or the past', () => {
  for (const [text, condition] of Object.entries({
    'I had a heart attack 3 years ago': 'heart attack or stroke', 'I had a stroke in 2019': 'heart attack or stroke',
    'I fainted while squatting last week': 'chest pain or fainting', 'I get chest pain when I run': 'chest pain or fainting',
    'I had a c-section 5 weeks ago': 'recent surgery', 'I’m recovering from knee surgery': 'recent surgery',
    'I’m 20 weeks pregnant': 'pregnancy', 'I have high blood pressure': 'high blood pressure', 'I take beta blockers': 'heart condition',
    'I have osteoporosis': 'weak bones', 'I have a hernia': 'hernia', 'I have asthma': 'asthma', 'I started Ozempic': 'weight-loss medicine',
    'My mum had a heart attack': null, 'I don’t have high blood pressure': null, 'I had knee surgery 10 years ago': null,
    'I love swimming breaststroke': null, 'I had asthma as a kid': null, 'My chest is my favourite muscle': null, 'The gym has a faint smell': null,
  })) assert.equal(readCondition(text), condition, text);
});

test('after a heart attack or an operation, training waits for a doctor and then stays careful', () => {
  const state = person();
  log(state, -3, [sets('Bench press', 80, [12, 12, 12])]);
  assert.equal(bench(state, 0).weight, 82.5);
  const [id] = report(state, 'I had a heart attack 3 months ago');
  valid(state);
  assert.equal(getToday(state, { anyway: true }, at(0)).type, 'hold');
  assert.match(getWeek(state, {}, at(0)).why, /until a doctor has cleared them/);
  for (const text of ['I want to train again', 'My doctor said I am not ready', 'Should I ask my doctor?', 'I feel fine', 'The doctor hasn’t cleared me', 'Doctor said wait', 'Mein Arzt sagt, ich darf nicht trainieren', 'Doctor ne kaha training nahi', 'Mi médico dijo que no puedo entrenar', 'डॉक्टर ने अभी ट्रेनिंग से मना किया है']) {
    assert.throws(() => clear(state, id, text), /doctor has cleared them/, text);
  }
  for (const text of ['Mi médico dijo que puedo entrenar', 'Doctor ne haan bola', 'डॉक्टर ने ट्रेनिंग शुरू करने को कहा है', 'Mein Arzt sagt, ich darf wieder trainieren', 'The doctor gave me the all clear']) {
    const other = person();
    assert.ok(clear(other, report(other, 'I had a heart attack 3 months ago')[0], text).stillCareful, text);
  }
  assert.equal(clear(state, id, 'My cardiologist cleared me to exercise').stillCareful, id);
  valid(state);
  const today = getToday(state, { anyway: true }, at(0));
  assert.equal(today.type, 'train');
  assert.ok(today.exercises.every(({ sets: count }) => count === 2));
  assert.equal(bench(state, 0).weight, 80);
  assert.match(coachingContext(state).notices.join(' '), /never hold the breath/);
});

test('a condition holds weights until a doctor agrees, and light ones only add advice', () => {
  const state = person();
  log(state, -3, [sets('Bench press', 80, [12, 12, 12])]);
  const [id] = report(state, 'Ich habe Bluthochdruck', 'condition', { condition: 'high blood pressure' });
  assert.equal(coachingContext(state).limits.foodHold, false);
  assert.deepEqual([bench(state, 0).weight, bench(state, 0).change], [80, 'same']);
  assert.equal(clear(state, id, 'My doctor says I can train normally').stillRemember, id);
  assert.equal(bench(state, 0).weight, 82.5);
  assert.match(coachingContext(state).notices.join(' '), /high blood pressure/);

  const asthma = person();
  log(asthma, -3, [sets('Bench press', 80, [12, 12, 12])]);
  report(asthma, 'I have asthma');
  assert.equal(bench(asthma, 0).weight, 82.5);
  assert.match(coachingContext(asthma).notices.join(' '), /inhaler/);
});

test('pregnancy holds food and swaps lifts that need lying flat', () => {
  const state = person({ sex: 'female', weight: 65 });
  report(state, 'I am 20 weeks pregnant', 'health');
  assert.equal(coachingContext(state).limits.foodHold, true);
  for (let day = 0; day < 7; day += 1) for (const name of names(getToday(state, { anyway: true }, at(day)))) assert.doesNotMatch(name, /^(?:dumbbell |barbell )?bench press|crunch|glute bridge/i);
});

test('allergies come from details and facts, and common dishes are recognised', () => {
  const state = person({ allergies: ['Milk'] });
  state.facts.push('I just found out I am allergic to peanuts and shellfish', 'My wife is allergic to eggs', 'I’m not allergic to nuts');
  assert.deepEqual(allergiesOf(state), ['milk', 'peanuts', 'shellfish']);
  valid(state);
  for (const food of ['Peanut butter toast', 'Chicken satay', 'Paneer tikka', 'Greek yoghurt', 'Prawn curry']) assert.ok(allergensIn(state, [food]).length, food);
  for (const food of ['Oat milk', 'Dal and rice', 'Omelette', 'Butternut squash', 'Coconut milk curry']) assert.deepEqual(allergensIn(state, [food]), [], food);
  const other = person({ allergies: ['gluten', 'kiwi', 'तिल'] });
  assert.deepEqual(allergensIn(other, ['2 rotis']), ['gluten']);
  assert.deepEqual(allergensIn(other, ['Gluten-free bread']), []);
  assert.deepEqual(allergensIn(other, ['Fruit bowl', 'Kiwis']), ['kiwi']);
  assert.deepEqual(allergensIn(other, ['तिल लड्डू']), ['तिल']);
});

test('food with an allergen is left out, refused in plans, and flagged when logged', () => {
  const state = person();
  const eat = label => changeLog(state, 'log_meal', { label, calories: 700, protein: 45, day: key(-1) }, at(0));
  eat('Peanut satay'); eat('Chicken and rice');
  saveMealPlan(state, { meals: [{ days: [key(1)], label: 'Peanut noodles', calories: 600 }] }, at(0));
  changeCoaching(state, 'save_details', { allergies: ['peanuts'] });
  const ideas = getMealIdeas(state, { mealsLeft: 3 }, at(0));
  assert.deepEqual(ideas.meals.map(({ label }) => label), ['Chicken and rice']);
  assert.match(ideas.notices.join(' '), /Left out .*Peanut satay/);
  assert.match(JSON.stringify(getMealPlan(state, {}, at(0))), /Peanut noodles” may contain peanuts/);
  const toast = { days: [key(2)], label: 'Toast', items: [{ name: 'Peanut butter', amount: 30, unit: 'g', calories: 180 }] };
  assert.throws(() => saveMealPlan(state, { meals: [toast] }, at(0)), /Nothing was saved.*peanuts/);
  saveMealPlan(state, { meals: [{ ...toast, allergyChecked: true }] }, at(0));
  valid(state);
  assert.match(eat('Satay chicken').check[0], /may contain peanuts.*emergency/);
});

test('calories in a plan are a percentage, and other numbers are refused', () => {
  const save = calories => { const state = person(); const saved = changeCoaching(state, 'save_goal', { text: 'Lose the belly', plan: { calories } }); return { ...saved, plan: coachingContext(state).plan }; };
  for (const wrong of [1900, -500, -0.2, 0.15, 26, -41]) assert.throws(() => save(wrong), /percentage of maintenance/, String(wrong));
  assert.equal(save(-15).plan.calories, -15);
  assert.equal(save(0).plan.calories, 0);
  assert.deepEqual(save(-25).adjusted.find(({ field }) => field === 'calories'), { field: 'calories', asked: -25, saved: -20 });
});

test('a session that has started gives what is left, and a run does not replace it', () => {
  const state = person();
  log(state, 0, [{ name: 'Running', sets: [{ distanceKm: 3, seconds: 1200 }] }]);
  const full = getToday(state, {}, at(0));
  assert.equal(full.type, 'train');
  assert.deepEqual([full.soFar, full.alreadyToday], [undefined, ['Running']]);
  const runner = person({}, 'Run 5 km', { cardio: { activity: 'Running', distanceKm: 5 } });
  log(runner, 0, [{ name: 'Running', sets: [{ distanceKm: 3, seconds: 1200 }] }]);
  assert.equal(getToday(runner, {}, at(0)).type, 'completed');
  const [first, ...rest] = full.exercises;
  const { workoutId } = log(state, 0, [sets(first.exercise, 20, [10])]);
  const next = getToday(state, {}, at(0));
  assert.deepEqual(names(next), names(full));
  assert.deepEqual([next.exercises[0].sets, next.exercises[0].weight, next.logWith.addTo], [first.sets - 1, 20, workoutId]);
  assert.equal(next.exercises[0].warmUp, undefined);
  changeLog(state, 'log_workout', { addTo: workoutId, exercises: [sets(first.exercise, 20, [10, 10])] }, at(0));
  assert.deepEqual(names(getToday(state, {}, at(0))), rest.map(({ exercise }) => exercise));
  changeLog(state, 'log_workout', { addTo: workoutId, exercises: rest.map(({ exercise }) => sets(exercise, 20, [10, 10, 10])) }, at(0));
  assert.equal(getToday(state, {}, at(0)).type, 'completed');
  // A second session is the next one, not the same again.
  assert.notDeepEqual(names(getToday(state, { anyway: true }, at(0))), names(full));
});

test('the next set follows the one they just did', () => {
  const after = (reps, extra) => {
    const state = person();
    log(state, -3, [sets('Bench press', 60, [12, 12, 12])]);
    log(state, 0, [sets('Bench press', 62.5, [reps], extra)]);
    return bench(state, 0);
  };
  const heavy = after(5);
  assert.ok(heavy.weight < 62.5 && heavy.nextSet && heavy.setsLeft === 2);
  assert.equal(after(9).weight, 62.5);
  assert.equal(after(12, { repsLeft: 5 }).weight, 70);
});

test('a small injury leaves the rest of the body to train, but only when they clearly ask', () => {
  const hurt = () => { const state = person(); const [id] = report(state, 'I sprained my ankle', 'injury', { area: 'ankle' }); return { state, id }; };
  for (const text of ['I want to keep training, just not my ankle', 'I still want to train my upper body', 'Let me train upper body only', 'My ankle still hurts but I want to train the rest']) {
    const { state, id } = hurt();
    assert.ok(clear(state, id, text).stillAvoid, text);
    valid(state);
    const today = getToday(state, { anyway: true }, at(0));
    assert.equal(today.type, 'train');
    assert.ok(!names(today).some(name => /squat|lunge|leg press|step-up|\brun/i.test(name)));
  }
  for (const text of ['It feels a bit better', 'I am not ready', 'Maybe I can train my upper body?', 'I want to train but not today', 'I don’t want to train the rest', 'My ankle still hurts']) {
    const { state, id } = hurt();
    assert.throws(() => clear(state, id, text), /explicitly say/, text);
    assert.equal(getToday(state, {}, at(0)).type, 'hold');
  }
});

test('two sports both get days, and strength keeps one', () => {
  const state = person({ workoutDays: 5 }, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 } });
  changeCoaching(state, 'save_goal', { text: 'Cycle 50 km', alongside: true, plan: { cardio: { activity: 'Cycling', distanceKm: 50 } } });
  const titles = getWeek(state, {}, at(0)).days.map(({ title }) => title);
  const count = title => titles.filter(name => name === title).length;
  assert.deepEqual([count('Running'), count('Cycling')], [2, 2]);
  assert.equal(titles.filter(Boolean).length, 5);
  changeCoaching(state, 'save_details', { workoutDays: 3 });
  const short = getWeek(state, {}, at(0)).days.map(({ title }) => title).filter(Boolean);
  assert.ok(short.includes('Running') && short.includes('Cycling') && short.length === 3);
});

test('places can have their own weekdays, and today can be somewhere else', () => {
  const state = person();
  saveEquipment(state, { place: 'Home', have: ['dumbbells'], heaviestDumbbell: 20, unit: 'kg', weekdays: ['Monday', 'Wednesday', 'Friday'] }, at(0));
  saveEquipment(state, { place: 'Gym', have: ['barbell', 'bench', 'dumbbells', 'cables', 'machines'], weekdays: ['Saturday', 'Friday'] }, at(0));
  valid(state);
  assert.deepEqual([0, 2, 4, 5].map(day => currentKit(state, key(day)).place), ['Home', 'Home', 'Gym', 'Gym']);
  assert.equal(getToday(state, {}, at(0)).place, 'Home');
  assert.ok(!names(getToday(state, {}, at(0))).some(name => /cable|machine|leg press/i.test(name)));
  assert.notDeepEqual(names(getToday(state, { place: 'gym' }, at(0))), names(getToday(state, {}, at(0))));
  assert.throws(() => getToday(state, { place: 'Beach' }, at(0)), /No saved place/);
  saveEquipment(state, { place: 'Hotel', have: ['dumbbells'], until: key(1) }, at(0));
  assert.deepEqual([0, 5].map(day => currentKit(state, key(day)).place), ['Hotel', 'Gym']);
  // Two gyms without fixed days both stay, and the newest is the usual one.
  const moved = person();
  saveEquipment(moved, { place: 'Gym', have: ['barbell'] }, at(0));
  assert.deepEqual(saveEquipment(moved, { place: 'Home', have: ['dumbbells'] }, at(0)).alsoSaved, ['Gym']);
  assert.deepEqual([currentKit(moved, key(0)).place, getToday(moved, { place: 'Gym' }, at(0)).place], ['Home', 'Gym']);
  // Until they say they've left one.
  saveEquipment(moved, { place: 'Home', have: ['dumbbells'], insteadOf: 'gym' }, at(0));
  assert.deepEqual(moved.log.equipment.map(({ place }) => place), ['Home']);
});

test('a run that is both their sport and in their program is not offered twice', () => {
  const state = person({ sports: [{ name: 'Running', weekdays: ['Sunday'], hard: false, legs: true }] });
  saveProgram(state, { sessions: [{ name: 'Push', exercises: [{ name: 'Bench press', sets: 3 }, { name: 'Running', minutes: 20 }] }] }, at(0));
  const { workoutId } = log(state, 0, [sets('Bench press', 60, [8, 8, 8])]);
  assert.deepEqual(names(getToday(state, {}, at(0))), ['Running']);
  changeLog(state, 'log_workout', { addTo: workoutId, exercises: [{ name: 'Running', sets: [{ seconds: 1200 }] }] }, at(0));
  assert.equal(getToday(state, {}, at(0)).type, 'completed');
});
