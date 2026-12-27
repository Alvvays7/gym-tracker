// Whether the coach fits the person: after a birth, in their language, with their food, body, and weights.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allergensIn, dietOf, offDiet } from './plugin/lib/allergies.mjs';
import { changeCoaching, coachingContext, emptyState, recordLimits, validState } from './plugin/lib/coaching.mjs';
import { bodyOf } from './plugin/lib/conditions.mjs';
import { needs, saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, logContext, validLog } from './plugin/lib/logging.mjs';
import { getMealIdeas } from './plugin/lib/meal-ideas.mjs';
import { saveMealPlan } from './plugin/lib/meal-plan.mjs';
import { inEnglish, namesInEnglish } from './plugin/lib/names.mjs';
import { exerciseKey, plannedMoves } from './plugin/lib/planner.js';
import { saveProgram } from './plugin/lib/program.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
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
const sets = (name, weight, reps, unit = 'kg') => ({ name, unit, sets: reps.map(count => ({ weight, reps: count })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const next = (state, name, day = 0, args = {}) => getWeight(state, { exercises: [{ name }], ...args }, at(day)).exercises[0];
const tell = (state, fact) => { state.facts.push(fact); recordLimits(state, fact); };
const names = session => session.exercises.map(({ exercise }) => exercise);

test('after a birth there is only gentle movement until the check', () => {
  const state = person({ sex: 'female' });
  tell(state, 'I am 38 weeks pregnant');
  tell(state, 'I gave birth 10 days ago');
  assert.deepEqual(coachingContext(state).limits.reports.map(({ condition }) => condition), ['after birth']);
  assert.deepEqual(names(getToday(state, {}, at(0))), ['Walking', 'Pelvic floor squeezes', 'Pelvic tilts', 'Deep belly breathing']);
  assert.ok(getWeek(state, {}, at(0)).days.every(({ title }) => title === 'Gentle start'));
  assert.deepEqual(getToday(state, { exercises: [{ name: 'Squat' }] }, at(0)).leftOut, ['Squat']);
  assert.equal(getWeight(state, { exercises: [{ name: 'Leg press' }] }, at(0)).type, 'hold');
  const [{ id }] = coachingContext(state).limits.reports;
  changeCoaching(state, 'clear_limit', { limitId: id, text: 'My midwife cleared me to train at the six week check' });
  assert.equal(getToday(state, {}, at(0)).title, 'Full-body session');
  const later = person({ sex: 'female' });
  tell(later, 'I gave birth 8 months ago');
  assert.equal(coachingContext(later).limits.reports.length, 0);
  valid(state);
});

test('exercise names in other languages follow the same rules as English ones', () => {
  for (const [said, english] of [['Kniebeugen', 'Squat'], ['Kurzhantelbankdrücken', 'Dumbbell bench press'], ['Rumänisches Kreuzheben mit Langhantel', 'Romanian deadlift'], ['Press de banca con mancuernas', 'Dumbbell bench press'], ['Développé couché', 'Bench press'],
    ['Uthak baithak', 'Squat'], ['दौड़', 'Running'], ['Laufen', 'Running'], ['Sentadilla búlgara', 'Bulgarian split squat'], ['Schrägbankdrücken', 'Incline bench press'], ['Klimmzüge', 'Pull-ups'], ['डंबल कर्ल', 'Dumbbell curl']]) assert.equal(exerciseKey(inEnglish(said)), exerciseKey(english), said);
  // English names, and food, stay exactly as they are.
  for (const name of [...plannedMoves, 'Leg press', 'Rowing', 'Pilates', 'Barre class', 'Zottman curl', 'T-bar row']) assert.equal(inEnglish(name), name);
  const meal = { label: 'Pain complet', items: [{ name: 'Remo', amount: 1, unit: 'g' }] };
  assert.deepEqual(namesInEnglish(meal), meal);
  assert.deepEqual(namesInEnglish({ exercises: [{ name: 'Bankdrücken', sets: [{ reps: 5 }] }], avoid: ['Ausfallschritte'] }), { exercises: [{ name: 'Bench press', sets: [{ reps: 5 }] }], avoid: ['Lunge'] });
});

test('allergens are found in other languages, and their free versions aren’t', () => {
  const state = person({ allergies: ['milk', 'gluten', 'eggs', 'peanuts', 'fish'] });
  const missed = ['Vollmilch', 'Käsebrot', 'Queso', 'Fromage', 'दूध', 'पनीर', 'रोटी', 'अंडा', 'Rührei', 'Huevos', 'Brot', 'Pain complet', 'Erdnussbutter', 'Mungfali', 'Lachs', 'Macchli', 'Rice and paneer'].filter(food => !allergensIn(state, [food]).length);
  assert.deepEqual(missed, []);
  const wrong = ['Oat milk', 'Hafermilch', 'Leche de avena', 'Rice noodles', 'Jowar roti', 'Kartoffeln', 'Chicken and rice', 'Coconut milk curry', 'Eis', 'Pan-fried chicken'].filter(food => allergensIn(state, [food]).length);
  assert.deepEqual(wrong, []);
});

test('meals keep to how they eat', () => {
  const state = person({ diet: ['vegetarian'] });
  const eat = (label, more = {}) => changeLog(state, 'log_meal', { label, calories: 500, protein: 30, day: key(0), ...more }, at(0));
  eat('Chicken curry'); eat('Paneer tikka');
  const ideas = getMealIdeas(state, {}, at(1));
  assert.doesNotMatch(JSON.stringify(ideas.usual ?? ideas.meals ?? ''), /Chicken curry/);
  assert.match(ideas.notices.join(' '), /vegetarian.*Chicken curry/);
  const plan = (label, more = {}) => saveMealPlan(state, { add: true, meals: [{ days: [key(2)], label, calories: 600, protein: 25, items: [{ name: label, amount: 300, unit: 'g' }], ...more }] }, at(1));
  assert.throws(() => plan('Chicken biryani'), /doesn’t fit how they eat \(vegetarian\)/);
  assert.doesNotThrow(() => plan('Dal and rice'));
  const off = (diet, food) => offDiet({ details: { diet: [diet] }, facts: [] }, [food]).length > 0;
  for (const [diet, food] of [['halal', 'Bacon'], ['halal', 'Beer'], ['no beef', 'Cheeseburger'], ['vegan', 'Paneer'], ['jain', 'Aloo gobi'], ['vegetarian', 'चिकन करी'], ['pescatarian', 'Hähnchen']]) assert.ok(off(diet, food), food);
  for (const [diet, food] of [['halal', 'Turkey bacon'], ['no beef', 'Butter chicken'], ['vegan', 'Vegan cheese pizza'], ['vegetarian', 'Veggie burger'], ['vegetarian', 'Kidney bean chili'], ['pescatarian', 'Tuna salad']]) assert.ok(!off(diet, food), food);
  const said = fact => dietOf({ details: {}, facts: [fact] });
  assert.deepEqual(['I’m a strict vegan', 'I don’t eat beef or pork', 'My wife is vegan', 'I used to be vegan', 'I am not vegetarian'].map(said), [['vegan'], ['no beef', 'no pork'], [], [], []]);
  valid(state);
});

test('sessions use what their body can do', () => {
  const state = person();
  tell(state, 'I use a wheelchair');
  assert.deepEqual(bodyOf(state), ['legs']);
  const all = getWeek(state, {}, at(0)).days.flatMap(({ exercises = [] }) => exercises.map(({ exercise }) => exercise));
  assert.ok(all.length >= 12);
  assert.doesNotMatch(all.join(', '), /leg|squat|lunge|calf|glute|deadlift|step/i);
  const today = getToday(state, {}, at(0));
  assert.equal(today.exercises.length, 5);
  assert.equal(today.leftOut, undefined);
  // What they choose themselves is theirs to choose.
  assert.deepEqual(names(getToday(state, { exercises: [{ name: 'Leg press' }] }, at(0))), ['Leg press']);
  const arm = person({ cannotUse: ['one arm'] });
  assert.doesNotMatch(names(getToday(arm, {}, at(0))).join(', '), /bench press|barbell|push-ups/i);
  assert.deepEqual(bodyOf({ details: { cannotUse: [] }, facts: ['I use a wheelchair'] }), []);
  const leg = person({ cannotUse: ['one leg'] });
  saveEquipment(leg, { place: 'Home', have: ['dumbbells'] }, at(0));
  assert.doesNotMatch(names(getToday(leg, {}, at(0))).join(', '), /squat|lunge|romanian/i);
  valid(arm);
});

test('weights are ones they really have', () => {
  const state = person();
  const { equipment } = saveEquipment(state, { place: 'Home', have: ['bench'], dumbbells: [15, 5, 10], unit: 'kg' }, at(0));
  assert.deepEqual([equipment.dumbbells, equipment.have], [[5, 10, 15], ['bench', 'dumbbells']]);
  const curl = reps => { log(state, 0, [sets('Dumbbell curl', 10, reps)], { again: true }); const load = next(state, 'Dumbbell curl', 3); state.log.workouts = []; return load; };
  const wait = curl([12, 12, 12]);
  assert.deepEqual([wait.weight, wait.change, wait.aim, wait.reps], [10, 'same', 14, '8–25']);
  assert.equal(curl([25, 25, 25]).weight, 15);
  log(state, 0, [sets('Dumbbell fly', 12.5, [9, 9]), sets('Dumbbell shrug', 15, [12, 12])]);
  assert.equal(next(state, 'Dumbbell fly', 3).weight, 10);
  assert.match(next(state, 'Dumbbell shrug', 3).why, /heaviest they have.*up to 20/);
  assert.ok([5, 10, 15].includes(next(state, 'Dumbbell bench press', 3).tryFirst.weight));
  const bells = person();
  saveEquipment(bells, { place: 'Home', have: ['kettlebells'] }, at(0));
  log(bells, 0, [sets('Goblet squat', 16, [16, 16, 16])]);
  const goblet = next(bells, 'Goblet squat', 3);
  assert.deepEqual([goblet.weight, goblet.warmUp[0].weight], [20, 12]);
  valid(state);
});

test('a gym in kilos gives kilos to someone who logs pounds', () => {
  const state = person();
  log(state, 0, [sets('Bench press', 185, [12, 12, 12], 'lb')]);
  assert.equal(saveEquipment(state, { place: 'Home', have: ['dumbbells'], heaviestDumbbell: 50 }, at(1)).equipment.unit, 'lb');
  saveEquipment(state, { place: 'Paris', have: ['barbell', 'bench'], unit: 'kg', until: key(9) }, at(1));
  const load = next(state, 'Bench press', 3);
  assert.deepEqual([load.weight, load.unit, load.change], [85, 'kg', 'up']);
  assert.match(load.why, /about 82\.5 kg/);
});

test('bodyweight exercises get harder instead of longer', () => {
  const state = person({}, 'Stronger at home', { equipment: 'bodyweight' });
  log(state, 0, [sets('Push-ups', 0, [30, 30, 30])]);
  const load = next(state, 'Push-ups', 3);
  assert.deepEqual([load.change, load.harder], ['harder', 'Decline push-ups']);
  assert.ok(names(getToday(state, {}, at(1))).includes('Push-ups'));
  log(state, 1, [sets('Decline push-ups', 0, [9, 8])]);
  const later = names(getToday(state, { anyway: true }, at(3)));
  assert.ok(later.includes('Decline push-ups') && !later.includes('Push-ups'), later.join());
  const many = person({}, 'Do 100 push-ups in a row');
  log(many, 0, [sets('Push-ups', 0, [30, 30, 30])]);
  assert.deepEqual([next(many, 'Push-ups', 3).change, next(many, 'Push-ups', 3).aim], ['up', 31]);
});

test('bands and pins go up without a weight', () => {
  const state = person();
  const used = (name, setting, reps) => ({ name, sets: reps.map(count => ({ reps: count, ...(setting ? { setting } : {}) })) });
  const { check } = log(state, 0, [used('Band row', 'red band', [15, 15]), used('Leg extension', 'pin 7', [15, 15]), used('Band curl', null, [10, 10])]);
  assert.deepEqual(check, []);
  assert.match(next(state, 'Band row', 3).why, /thicker band/);
  assert.deepEqual([next(state, 'Leg extension', 3).setting, next(state, 'Leg extension', 3).change], ['pin 8', 'up']);
  assert.deepEqual([next(state, 'Band curl', 3).change, next(state, 'Band curl', 3).aim], ['same', 11]);
  assert.equal(next(state, 'Leg extension', 3, { energy: 'low' }).setting, 'pin 6');
  assert.match(JSON.stringify(logContext(state, at(3))), /red band x 15/);
  valid(state);
});

test('new runners get walking breaks that shrink over the weeks', () => {
  const state = person({}, 'Run 5 km', { cardio: { activity: 'Running', distanceKm: 5 } });
  const run = (day, count, seconds) => log(state, day, [{ name: 'Running', sets: Array.from({ length: count }, () => ({ seconds })) }]);
  assert.deepEqual(next(state, 'Running').intervals, { runMinutes: 1, walkMinutes: 2, rounds: 7 });
  for (const day of [0, 2, 4]) run(day, 8, 60);
  assert.deepEqual(next(state, 'Running', 7).intervals, { runMinutes: 1.5, walkMinutes: 2, rounds: 7 });
  run(7, 7, 90);
  assert.equal(next(state, 'Running', 9).change, 'same');
  assert.equal(next(state, 'Running', 9, { energy: 'low' }).intervals.runMinutes, 1);
  // A steady run saved kilometre by kilometre has no breaks in it.
  const steady = person({}, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 } });
  log(steady, 0, [{ name: 'Running', sets: [1, 1, 1, 1, 0.4].map(distanceKm => ({ distanceKm, seconds: distanceKm * 360 })) }]);
  assert.deepEqual([next(steady, 'Running', 7).intervals, next(steady, 'Running', 7).distanceKm], [undefined, 4.8]);
});

test('a sudden jump on the scale is water, and a slow one isn’t', () => {
  const cutting = kilos => {
    const state = person({ weight: 68 }, 'Lose fat', { calories: -15 });
    for (let day = 0; day <= 28; day += 1) {
      changeLog(state, 'log_weight', { weight: kilos(day), unit: 'kg', day: key(day) }, at(day));
      changeLog(state, 'log_meal', { label: 'Day', calories: coachingContext(state).targets.calories, protein: 110, day: key(day) }, at(day));
    }
    return getReview(state, { feeling: 'right' }, at(28));
  };
  const jump = cutting(day => 68 - 0.05 * day + (day > 21 ? 1.5 : 0));
  assert.match(jump.facts.join(' '), /almost surely water/);
  assert.ok(!jump.suggested.some(({ key: what }) => what === 'calories'));
  const flat = cutting(() => 68);
  assert.doesNotMatch(flat.facts.join(' '), /water/);
  assert.ok(flat.suggested.some(({ key: what, to }) => what === 'calories' && to === -20));
});

test('a finished cut goes back to maintenance', () => {
  const state = person({ weight: 85 }, 'Lose 5 kg', { calories: -15, targetWeight: 80, by: key(90) });
  const { lastPlan, next: then } = changeCoaching(state, 'finish_goal', { result: 'reached' });
  assert.deepEqual([lastPlan.calories, lastPlan.targetWeight, lastPlan.by], [0, undefined, undefined]);
  assert.match(then, /maintenance/);
  assert.doesNotThrow(() => changeCoaching(state, 'save_goal', { text: 'Stay in shape', plan: lastPlan }));
  assert.equal(coachingContext(state).plan.calories, 0);
});

test('ten minutes is a short circuit for the whole body', () => {
  const state = person({ workoutDays: 7 }, 'Move more', { equipment: 'bodyweight' });
  const seen = new Set();
  for (let day = 0; day < 7; day += 1) {
    const session = getToday(state, { minutes: 10 }, at(day));
    assert.deepEqual([session.exercises.length, session.circuit.rounds], [3, 2]);
    assert.ok(session.minutes <= 10);
    assert.ok(session.exercises.every(({ exercise }) => !needs(exercise)?.length));
    for (const name of names(session)) seen.add(name);
    log(state, day, session.exercises.map(({ exercise, sets: count }) => sets(exercise, 0, Array(count).fill(10))), session.logWith);
  }
  assert.ok(seen.size >= 7);
});

test('a run in their program counts once, also when running is their sport', () => {
  const state = person({ sports: [{ name: 'Running', weekdays: ['Sunday'], hard: false, legs: true }] });
  saveProgram(state, { sessions: [{ name: 'Legs', exercises: [{ name: 'Running' }, { name: 'Squat' }] }] }, at(0));
  const { exercises: [run], logWith } = getToday(state, {}, at(0));
  assert.equal(run.exercise, 'Running');
  log(state, 0, [{ name: 'Running', sets: [{ seconds: 1200 }] }], logWith);
  assert.deepEqual(names(getToday(state, {}, at(0))), ['Squat']);
});
