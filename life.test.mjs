import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { serve } from './plugin/gym-coach.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { changeLog, emptyLog, logContext, validLog } from './plugin/lib/logging.mjs';
import { getMealIdeas } from './plugin/lib/meal-ideas.mjs';
import { getMealPlan, saveMealPlan, updateShopping } from './plugin/lib/meal-plan.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { getProgress } from './plugin/lib/progress-report.mjs';
import { checkReminder } from './plugin/lib/reminder-check.mjs';
import { calendarFile, saveReminder } from './plugin/lib/reminders.mjs';
import { planBreak } from './plugin/lib/breaks.mjs';
import { getToday } from './plugin/lib/training.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

// A Monday. Days count from here.
const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const adult = { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 };

function person(details = {}, text = 'Get stronger') {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { ...adult, ...details });
  changeCoaching(state, 'save_goal', { text, plan: {} });
  return state;
}
const valid = state => { const { log, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(log)); };
const eating = state => changeCoaching(state, 'report_limit', { text: 'I had anorexia', kind: 'health' });
const day = (state, args, on = 0) => changeLog(state, 'log_day', args, at(on));
const folder = t => { const path = mkdtempSync(join(tmpdir(), 'gym-coach-life-')); t.after(() => rmSync(path, { recursive: true, force: true })); return path; };

test('steps, water, and sleep are kept per day and shape today', () => {
  const state = person({ dailyTargets: { steps: 8000, waterMl: 2500, sleepHours: 8 } });
  assert.deepEqual(day(state, { water: 2, waterUnit: 'cups' }).now, { water: 2, waterUnit: 'cups' });
  assert.equal(day(state, { water: 1, waterUnit: 'cups', more: true }).now.water, 3);
  assert.deepEqual(day(state, { steps: 4000, sleepHours: 4 }).now, { steps: 4000, water: 3, waterUnit: 'cups', sleepHours: 4 });
  assert.equal(state.log.days.length, 1);
  valid(state);
  // A short night counts today without being said again, and saying otherwise wins.
  assert.equal(getToday(state, {}, at(0)).logWith.sleepHours, 4);
  assert.equal(getToday(state, { sleepHours: 8 }, at(0)).logWith?.shortened, undefined);
  assert.equal(getToday(state, { anyway: true }, at(1)).logWith?.sleepHours, undefined);

  day(state, { steps: 9000, sleepHours: 8, day: key(-1) });
  day(state, { steps: 7000, sleepHours: 7, day: key(-2) });
  const { daily } = logContext(state, at(0));
  // Today's steps aren't finished, so they stay out of the average.
  assert.deepEqual([daily.last7Days.steps, daily.last7Days.sleepHours.average, daily.targets.steps], [{ average: 8000, days: 2 }, 6.3, 8000]);
  assert.deepEqual(getReview(state, {}, at(0)).daily.steps, { average: 8000, days: 2 });
  assert.equal(getProgress(state, {}, at(0)).daily.lastTwoWeeks.sleepHours.days, 3);
  assert.equal(logContext(person(), at(0)).daily, undefined);
  assert.match(day(state, { water: 9, waterUnit: 'l' }, 3).check[0], /dangerous/);
  for (const wrong of [{}, { water: 3 }, { steps: 10, more: true }, { steps: 5, day: key(9) }, { sleepHours: 30 }, { water: 90, waterUnit: 'l' }]) assert.throws(() => day(state, wrong));

  // How much to drink is the doctor's call with a condition, and steps stay out of sight with an eating disorder.
  eating(state);
  assert.deepEqual(logContext(state, at(0)).daily.targets, { sleepHours: 8 });
  assert.equal(JSON.stringify([logContext(state, at(0)).daily, getReview(state, {}, at(0)).daily, day(state, { steps: 9999 })]).includes('steps'), false);
  const { dayId } = day(state, { sleepHours: 7 }, 5);
  assert.equal(changeLog(state, 'delete_entry', { id: dayId }, at(5)).kind, 'days');
  changeCoaching(state, 'save_details', { dailyTargets: {} });
  assert.equal(state.details.dailyTargets, undefined);
});

const oats = { slot: 'breakfast', label: 'Oats and eggs', items: [{ name: 'Oats', amount: 80, unit: 'g', calories: 300, protein: 10 }, { name: 'Eggs', amount: 3, unit: 'pieces', calories: 230, protein: 19 }, { name: 'Olive oil', amount: 10, unit: 'ml', calories: 90, protein: 0 }] };
const chicken = { slot: 'dinner', label: 'Chicken and rice', cooksFor: 2, items: [{ name: 'Chicken breast', amount: 250, unit: 'g', calories: 300, protein: 58 }, { name: 'Rice', amount: 0.1, unit: 'kg', calories: 350, protein: 7 }] };
const buying = (state, on = 0) => Object.fromEntries(getMealPlan(state, { shopping: true }, at(on)).shopping.buy.map(({ item, amount }) => [item, amount]));

test('planned meals add up to one shopping list, and buying and eating change it', () => {
  const state = person();
  const saved = saveMealPlan(state, { meals: [{ ...oats, days: [key(0), key(1), key(2)] }, { ...chicken, days: [key(0), key(1)] }, { days: [key(2)], slot: 'dinner', label: 'Omelette', items: [{ name: 'egg', amount: 4, unit: 'piece', calories: 300, protein: 25 }, { name: 'Milk', amount: 1, unit: 'l', calories: 100, protein: 6 }] }] }, at(0));
  assert.equal(saved.plannedMeals, 6);
  valid(state);
  assert.deepEqual(buying(state), { Oats: '240 g', Eggs: '13 piece', 'Olive oil': '30 ml', 'Chicken breast': '1 kg', Rice: '400 g', Milk: '1 l' });
  updateShopping(state, { staples: ['olive oil'], add: ['Coffee'], got: ['chicken', 'Rice', 'unicorn'] }, at(0));
  const list = getMealPlan(state, { shopping: true }, at(0)).shopping;
  assert.deepEqual([list.buy.map(({ item }) => item), list.alsoBuy, list.got, list.atHome], [['Oats', 'Eggs', 'Milk'], ['Coffee'], ['Chicken breast', 'Rice'], ['Olive oil']]);
  assert.deepEqual(updateShopping(state, { got: ['coffee', 'unicorn'] }, at(0)).notOnTheList, ['unicorn']);
  assert.deepEqual(state.log.extras, []);

  // Eating it logs the planned food once, for one person.
  const breakfast = getMealPlan(state, {}, at(0)).days[0].meals[0];
  const eaten = changeLog(state, 'log_meal', { planned: breakfast.plannedId }, at(0));
  assert.deepEqual([eaten.meal.label, eaten.meal.calories, eaten.meal.items.length], ['Oats and eggs', 620, 3]);
  assert.equal(changeLog(state, 'log_meal', { planned: breakfast.plannedId }, at(0)).saved, false);
  assert.equal(getMealPlan(state, {}, at(0)).days[0].meals[0].eaten, true);
  assert.equal(buying(state).Oats, '160 g');
  assert.deepEqual(getMealIdeas(state, {}, at(0)).planned.map(({ label }) => label), ['Chicken and rice']);
  assert.deepEqual(logContext(state, at(0)).mealPlan.today.map(({ slot }) => slot), ['dinner']);
  // Changing a logged meal keeps its link, and what they really had wins over the plan.
  changeLog(state, 'log_meal', { mealId: eaten.mealId, label: 'Oats' }, at(0));
  assert.equal(getMealPlan(state, {}, at(0)).days[0].meals[0].eaten, true);
  const dinner = getMealPlan(state, {}, at(0)).days[0].meals[1].plannedId;
  assert.deepEqual([changeLog(state, 'log_meal', { planned: dinner, portion: 0.5 }, at(0)).meal.calories, changeLog(state, 'log_meal', { planned: dinner, calories: 900, again: true }, at(0)).meal.calories], [325, 900]);
  valid(state);

  // Replacing Tuesday's dinner keeps the chicken they already have. Next week's chicken is new.
  saveMealPlan(state, { meals: [{ ...chicken, label: 'Chicken curry', days: [key(1)] }, { ...chicken, days: [key(8)] }] }, at(0));
  assert.deepEqual([buying(state)['Chicken breast'], getMealPlan(state, { from: key(1), to: key(1) }, at(0)).days[0].meals.length], ['500 g', 1]);
  updateShopping(state, { notGot: ['rice'] }, at(0));
  assert.equal(buying(state).Rice, '400 g');
  const curry = getMealPlan(state, { from: key(1), to: key(1) }, at(0)).days[0].meals[0].plannedId;
  saveMealPlan(state, { remove: [curry], add: true, meals: [{ days: [key(1)], label: 'Pizza out', calories: 900 }] }, at(0));
  assert.deepEqual(getMealPlan(state, { shopping: true }, at(0)).shopping.noIngredients, ['Pizza out']);
  assert.deepEqual(getMealPlan(state, {}, at(20)).days, []);
});

test('a meal plan is checked against the targets and respects limits and languages', () => {
  const state = person();
  const { targets } = coachingContext(state);
  const third = share => ({ label: 'Meal', calories: Math.round(targets.calories / 3 * share), protein: Math.round(targets.proteinGrams / 3 * share) });
  const plan = share => saveMealPlan(state, { meals: [1, 2, 3].map(index => ({ ...third(share), label: 'Meal ' + index, days: [key(0)] })) }, at(0)).check;
  assert.deepEqual(plan(1), []);
  assert.match(plan(0.75).join(), /target is/);
  assert.match(plan(0.3).join(), /too little for anyone/);
  // Two meals are only part of a day.
  assert.deepEqual(saveMealPlan(state, { meals: [{ label: 'Lunch', calories: 300, days: [key(3)] }] }, at(0)).check, []);

  saveMealPlan(state, { meals: [{ days: [key(1)], label: 'थाली', items: [{ name: 'दाल', amount: 60, unit: 'g' }, { name: 'दिल', amount: 5, unit: 'g' }, { name: '鸡胸肉', amount: 200, unit: 'g' }] }] }, at(0));
  assert.deepEqual([buying(state)['दाल'], buying(state)['दिल'], buying(state)['鸡胸肉']], ['60 g', '5 g', '200 g']);
  for (const wrong of [{}, { meals: [{ days: [key(-1)], label: 'x' }] }, { meals: [{ days: [key(40)], label: 'x' }] }, { meals: [{ days: [key(1)] }] }, { remove: ['nope'] },
    { meals: [{ days: [key(1)], label: 'x', items: [{ name: 'Rice' }] }] }, { meals: [{ days: [key(1)], copyOf: 'nope' }] }]) assert.throws(() => saveMealPlan(state, wrong, at(0)));

  const { mealId } = changeLog(state, 'log_meal', { label: 'Usual lunch', estimated: true, items: [{ name: 'Bread', amount: 2, unit: 'slices', calories: 200, protein: 8 }] }, at(0));
  saveMealPlan(state, { add: true, meals: [{ days: [key(2)], copyOf: mealId, portion: 2 }] }, at(0));
  assert.deepEqual([buying(state).Bread, getMealPlan(state, {}, at(0)).days.find(entry => entry.day === key(2)).calories], ['4 slice', 400]);
  valid(state);
  eating(state);
  assert.ok(!/calories|protein|kcal/.test(JSON.stringify([getMealPlan(state, { shopping: true }, at(0)).days, plan(0.3), logContext(state, at(0)).mealPlan, getMealIdeas(state, {}, at(0)).planned])));
});

test('reminders give the app an exact schedule and stay quiet when they should', t => {
  const state = person({ trainingDays: ['Monday', 'Wednesday', 'Sunday'] });
  state.goals[0].startedOn = key(0);
  const saved = saveReminder(state, { about: 'workout', time: '07:30', place: 'claude' }, at(0), { person: 'Zoë "Z"' });
  assert.deepEqual([saved.cron, saved.weekdays], ['30 7 * * 0,1,3', ['Monday', 'Wednesday', 'Sunday']]);
  assert.match(saved.prompt, /check_reminder .*and person "Zoë \\"Z\\""/);
  assert.equal(saveReminder(state, { about: 'workout', time: '07:30', place: 'claude', weekdays: saved.weekdays }, at(0)).saved, false);
  saveReminder(state, { id: saved.id, taskId: 'gym-training' }, at(0));
  assert.match(saveReminder(state, { id: saved.id, time: '18:05' }, at(0)).next, /Update the scheduled task gym-training/);
  valid(state);

  const check = (id, on = 0) => checkReminder(state, { id }, at(on));
  assert.deepEqual([check(saved.id).remind, check(saved.id).exercises.length > 2, check(saved.id, 1).remind], [true, true, false]);
  changeLog(state, 'log_workout', { exercises: [{ name: 'Squat', sets: [{ weight: 60, reps: 8 }] }, { name: 'Bench press', sets: [{ weight: 60, reps: 8 }] }] }, at(0));
  assert.equal(check(saved.id).remind, false);
  planBreak(state, { kind: 'sick', until: key(3) }, at(1));
  assert.equal(check(saved.id, 2).remind, false);

  const add = (about, more = {}) => saveReminder(state, { about, time: '20:00', place: 'codex', ...more }, at(0)).id;
  const [food, weigh, checkIn, water, measure, shopping, other] = [add('food'), add('weigh-in'), add('check-in'), add('water'), add('measure'), add('shopping'), add('other', { text: 'Creatine' })];
  assert.deepEqual([food, weigh, checkIn, water, measure, shopping, other].map(id => check(id).remind), [true, true, false, true, true, false, true]);
  changeLog(state, 'log_weight', { weight: 80, unit: 'kg' }, at(0));
  changeCoaching(state, 'save_details', { dailyTargets: { waterMl: 2000 } });
  day(state, { water: 2, waterUnit: 'l' });
  changeLog(state, 'log_measurement', { part: 'waist', value: 85, unit: 'cm' }, at(0));
  saveMealPlan(state, { meals: [{ ...chicken, days: [key(2)] }] }, at(0));
  assert.deepEqual([weigh, water, measure, shopping].map(id => check(id).remind), [false, false, false, true]);
  assert.match(checkReminder(state, { id: 'gone' }, at(0)).why, /stopped/);
  assert.match(saveReminder(state, { id: food, stop: true }, at(0)).next, /Delete the scheduled task/);
  for (const wrong of [{ about: 'food', time: '7:30', place: 'claude' }, { about: 'food', time: '24:00', place: 'claude' }, { about: 'other', time: '07:00', place: 'claude' }, { about: 'food', place: 'claude' }, { about: 'food', time: '07:00', place: 'calendar' }, { id: 'x', stop: true }]) assert.throws(() => saveReminder(state, wrong, at(0)));
  // A calendar can't skip rest days, so it needs to know them.
  assert.throws(() => saveReminder(person(), { about: 'workout', time: '07:00', place: 'calendar', folder: '/' }, at(0)), /which days they train/);
  eating(state);
  assert.equal(check(weigh, 5).remind, false);
  assert.throws(() => saveReminder(state, { about: 'weigh-in', time: '08:00', place: 'claude' }, at(0)), /limits/);

  // A calendar file that a phone can ring from.
  const path = folder(t);
  const { file } = saveReminder(state, { about: 'other', text: 'Stretch; hips, back\nand ' + 'ä'.repeat(60), time: '21:00', place: 'calendar', folder: path, weekdays: ['Friday', 'Tuesday'] }, at(0), { person: 'Sam' });
  const words = readFileSync(file, 'utf8');
  assert.ok(words.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  const lines = words.replace(/\r\n /g, '').split('\r\n');
  assert.ok(lines.includes('DTSTART:20270302T210000') && lines.includes('RRULE:FREQ=WEEKLY;BYDAY=TU,FR') && lines.includes('SUMMARY:Stretch\\; hips\\, back\\nand ' + 'ä'.repeat(60) + ' (Sam)'));
  assert.match(calendarFile({ id: 'a', about: 'food', time: '09:00' }, null, at(0)), /BYDAY=MO,TU,WE,TH,FR,SA,SU/);
});

// Talks to the real server, like the apps do.
async function talk(home, ...calls) {
  const [input, output] = [new PassThrough(), new PassThrough()];
  let words = '';
  output.on('data', chunk => { words += chunk; });
  const running = serve(home, input, output);
  for (const [index, [name, args = {}]] of calls.entries()) input.write(JSON.stringify({ jsonrpc: '2.0', id: index, method: 'tools/call', params: { name, arguments: args } }) + '\n');
  input.end();
  await running;
  await new Promise(resolve => setImmediate(resolve));
  return words.trim().split('\n').map(line => { const { result: { isError, content: [{ text }] } } = JSON.parse(line); return isError ? { error: text } : JSON.parse(text); });
}

test('people on one computer never see or change each other’s data', async t => {
  const home = join(folder(t), 'coach');
  const [, alone] = await talk(home, ['remember_fact', { fact: 'Likes dal' }], ['remember_fact', { fact: 'x', person: 'Sam' }]);
  assert.match(alone.error, /Only one person/);
  const [refused, added, unnamed, , mine, theirs, wrong, saved] = await talk(home, ['manage_people', { add: 'Sam' }], ['manage_people', { add: 'Sam', yourName: 'Asha' }], ['get_coach_context'],
    ['remember_fact', { fact: 'Vegan', person: ' sam ' }], ['get_coach_context', { person: 'Asha' }], ['get_coach_context', { person: 'SAM' }], ['log_weight', { weight: 70, unit: 'kg', person: 'Same' }],
    ['save_reminder', { about: 'food', time: '20:00', place: 'claude', person: 'sam' }]);
  assert.match(refused.error, /yourName/);
  assert.deepEqual(added.people, ['Asha', 'Sam']);
  assert.match(unnamed.error, /Ask who you’re talking to.*Asha, Sam/);
  assert.deepEqual([mine.person, mine.facts, theirs.person, theirs.facts], ['Asha', ['Likes dal'], 'Sam', ['Vegan']]);
  assert.match(wrong.error, /Nobody called Same/);
  assert.match(saved.prompt, /person "Sam"/);

  // Undo and backups belong to one person.
  const shared = folder(t);
  const [undone, , , , preview] = await talk(home, ['undo_last_change', { person: 'Asha' }], ['remember_fact', { fact: 'Back again', person: 'Asha' }], ['set_backup', { folder: shared, person: 'Asha' }], ['set_backup', { folder: shared, person: 'Sam' }], ['restore_backup', { from: shared, person: 'Sam' }]);
  assert.deepEqual(undone.facts, []);
  assert.equal(readdirSync(shared).length, 2);
  assert.equal(preview.otherBackupsHere.length, 1);
  assert.match((await talk(home, ['set_backup', { folder: home, person: 'Sam' }]))[0].error, /already keeps its data/);

  const [duplicate, renamed, ask, removed, after] = await talk(home, ['manage_people', { add: 'ASHA' }], ['manage_people', { rename: 'Sam', newName: 'Samir' }], ['manage_people', { remove: 'Samir' }], ['manage_people', { remove: 'Samir', confirm: true }], ['get_coach_context']);
  assert.match(duplicate.error, /already someone/);
  assert.deepEqual([renamed.people, ask.removed, removed.people, after.facts, after.person], [['Asha', 'Samir'], false, ['Asha'], ['Back again'], undefined]);
  assert.ok(existsSync(removed.copyStaysIn));
  assert.match((await talk(home, ['manage_people', { remove: 'Asha', confirm: true }]))[0].error, /only person/);
  // A broken list must not send one person's data to another.
  writeFileSync(join(home, 'people.json'), '{');
  const [broken] = await talk(home, ['get_coach_context']);
  assert.match(broken.error, /damaged/);
});
