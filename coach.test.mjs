import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, nutritionLookups, profileFromMessage, restrictionsFromMessage, workoutSets } from './coach-input.js';
import { mealPhotoPrompt, readMealEstimate } from './photo-handoff.js';
import { calorieTarget, defaultProfile, planToday } from './planner.js';

const monday = new Date(2026, 11, 21, 12);
const tuesday = new Date(2026, 11, 22, 12);
const profile = { ...defaultProfile, goal: 'lean', workoutDays: 4 };

test('understands a goal and weekly frequency without sending the whole routine', () => {
  const request = 'I want a lean build and can train full body four times a week.';
  assert.equal(classify(request), 'profile');
  assert.deepEqual(profileFromMessage(request), { goal: 'lean', workoutDays: 4 });
  const first = planToday(profile, [], [], null, monday);
  assert.equal(first.type, 'train');
  assert.equal(first.weeklyGoal, 4);
  assert.equal(first.exercises.length, 5);
});

test('today progresses from actual workouts and respects a rest day', () => {
  const first = planToday(profile, [], [], null, monday);
  const session = [{ kind: 'workout', day: '2026-12-21' }];
  assert.equal(planToday(profile, [], session, null, monday).type, 'completed');
  const next = planToday(profile, [], session, null, tuesday);
  assert.notEqual(first.exercises[0].name, next.exercises[0].name);
  assert.equal(next.completed, 1);
  assert.equal(planToday(profile, [], session, 'rest', tuesday).type, 'rest');
  assert.equal(classify('I want to go to the gym today. What should I do?'), 'today');
});

test('a training restriction pauses suggestions and confirmed limits filter the next plan', () => {
  const saved = restrictionsFromMessage('Avoid overhead exercises for now.', profile);
  assert.deepEqual(saved.blockedGroups, ['shoulders']);
  assert.equal(planToday({ ...profile, ...saved }, [], [], null, tuesday).type, 'hold');
  const allowed = planToday({ ...profile, ...saved, paused: false }, [], [], null, tuesday);
  assert.equal(allowed.type, 'train');
  assert.ok(allowed.exercises.every((move) => !move.groups.includes('shoulders')));
});

test('converts workout notes into sets while respecting units', () => {
  const sets = workoutSets('I did Bench press: 2x8 at 20 kg; Leg press 80 kg x 10; Pull-up bodyweight x 6');
  assert.deepEqual(sets, [
    { exercise: 'Bench press', weight: 20, unit: 'kg', reps: 8 },
    { exercise: 'Bench press', weight: 20, unit: 'kg', reps: 8 },
    { exercise: 'Leg press', weight: 80, unit: 'kg', reps: 10 },
    { exercise: 'Pull-up', weight: 0, unit: 'kg', reps: 6 },
  ]);
  assert.equal(workoutSets('Dumbbell row 45 lb x 8')[0].unit, 'lb');
});

test('separates meal numbers from a calorie target and requires estimate inputs', () => {
  assert.equal(classify('I ate rice and chicken, 500 calories and 30 g protein'), 'meal');
  assert.equal(classify('What did I eat today?'), 'nutrition');
  assert.equal(classify('What did I do in my last workout?'), 'workout-summary');
  assert.deepEqual(nutritionLookups('500 calories and 30 g protein'), {
    calories: 500, protein: 30, carbs: null, fat: null,
  });
  assert.equal(calorieTarget(profile), null);
  assert.equal(calorieTarget({ ...profile, calorieOverride: 2300 }).calories, 2300);
  assert.equal(calorieTarget({ ...profile, age: 30, height: 175, weight: 75, equation: 'male', activity: '1.4' }).calories, 2150);
});

test('imports a personal chat estimate into an editable meal draft', () => {
  const reply = 'Here is the estimate.\n```json\n{"label":"Rice bowl","calories":510.27,"protein":27,"carbs":null,"assumption":"About one cup of rice."}\n```';
  assert.match(mealPhotoPrompt('The bowl is half full.'), /Meal note: The bowl is half full/);
  assert.deepEqual(readMealEstimate(reply), {
    label: 'Rice bowl', calories: 510.3, protein: 27, carbs: null, fat: null, assumption: 'About one cup of rice.',
  });
  assert.throws(() => readMealEstimate('{"calories":null}'), /needs a calorie number/);
  assert.throws(() => readMealEstimate('just text'), /Paste the JSON estimate/);
});
