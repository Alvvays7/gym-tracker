import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, nutritionLookups, profileFromMessage, restrictionsFromMessage, workoutSets } from './coach-input.js';
import {
  createFood, foodTotals, foodValue, hasSavedMeal, plainFoods, scaleFoods, setFoodValue, withSavedMeal, withoutSavedMeal,
} from './plugin/lib/meal-foods.js';
import { mealFixPrompt, mealPhotoPrompt, mealTextPrompt, readMealEstimate } from './photo-handoff.js';
import { photoProviders, readApiKey, requestCoachReply, requestMealEstimate } from './photo-provider.js';
import { addNotes, coachContext, coachRequest, readCoachReply } from './coach-ai.js';
import { allowedMoves, calorieTarget, defaultProfile, exerciseKey, planToday, proteinTarget, withCoachSession } from './plugin/lib/planner.js';
import { continueIntake, emptyIntake, needsCare, proposeGoal, readPlan, shapePlan, updateGoal, wantsGoal } from './plugin/lib/goal.js';
import {
  applyChanges, asksCheckIn, daysUntilCheckIn, emptyCheckIns, finishCheckIn, mentionsPain, readChanges, reviewWeek, suggestChanges,
} from './plugin/lib/check-in.js';
import { readBarcode } from './barcode.js';
import { hasValidCheck, readCode } from './plugin/lib/barcode-number.js';
import { findProduct, readProduct } from './plugin/lib/product-lookup.js';
import {
  calorieAverage, calorieBars, calorieDays, chartDates, niceTicks, progressSummary, strengthHistory, weightTrend, withWeight,
} from './plugin/lib/progress.js';
import {
  carryWeight, completedSets, createExercise, createWorkout, improvements, lastSets, mergeSession, workoutNote,
} from './plugin/lib/workout-log.js';

const monday = new Date(2026, 11, 21, 12);
const tuesday = new Date(2026, 11, 22, 12);
const profile = updateGoal({ ...defaultProfile, goal: 'lean', workoutDays: 4 });

test('understands a goal and weekly frequency without sending the whole routine', () => {
  const request = 'I want a lean build and can train full body four times a week.';
  assert.equal(classify(request), 'goal');
  assert.deepEqual(profileFromMessage(request), { workoutDays: 4 });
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
    label: 'Rice bowl', calories: 510.3, protein: 27, carbs: null, fat: null, items: [], assumption: 'About one cup of rice.',
  });
  assert.throws(() => readMealEstimate('{"calories":null}'), /needs a calorie number/);
  assert.throws(() => readMealEstimate('just text'), /Paste the JSON estimate/);
});

test('reads estimates from messy chat replies without guessing at ranges', () => {
  const json = '{"label":"Rice bowl","calories":500,"protein":20,"carbs":50,"fat":10,"assumption":"One {small} bowl."}';
  const expected = { label: 'Rice bowl', calories: 500, protein: 20, carbs: 50, fat: 10, items: [], assumption: 'One {small} bowl.' };
  for (const reply of [
    json,
    '```json\n' + json + '\n```',
    'Here is the "estimate":\n' + json,
    'json\n' + json,
    json + '\nLet me know if the portion {size} is off!',
    json.replaceAll('"', '”'),
    json.replace('500', '"500"').replace('20', '"20 g"'),
    mealPhotoPrompt() + '\n\n' + json,
  ]) assert.deepEqual(readMealEstimate(reply), expected, reply);
  assert.equal(readMealEstimate('{"calories":"~1,200 kcal"}').calories, 1200);
  assert.equal(readMealEstimate('{"label":"Mom’s “big” bowl","calories":300}').label, 'Mom’s “big” bowl');
  assert.throws(() => readMealEstimate('{"calories":"450-550"}'), /needs a calorie number/);
  assert.throws(() => readMealEstimate(mealPhotoPrompt()), /needs a calorie number/);
  assert.throws(() => readMealEstimate('[1, 2]'), /Paste the JSON estimate/);
});

test('sends a photo to each provider and reads its reply', async (t) => {
  const estimate = '{"label":"Rice bowl","calories":500,"protein":20,"carbs":50,"fat":10,"assumption":"One bowl."}';
  const cases = {
    openrouter: ['openrouter.ai', 'Authorization', { choices: [{ message: { content: 'Sure!\n' + estimate } }] }],
    gemini: ['generativelanguage.googleapis.com', 'x-goog-api-key', { candidates: [{ content: { parts: [{ text: 'hmm {}', thought: true }, { text: estimate }] } }] }],
    anthropic: ['api.anthropic.com', 'x-api-key', { content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: estimate }] }],
    openai: ['api.openai.com', 'Authorization', { output: [{ type: 'reasoning' }, { content: [{ type: 'output_text', text: estimate }] }] }],
  };
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(photoProviders).sort());
  for (const [provider, [host, header, reply]] of Object.entries(cases)) {
    const fetching = t.mock.method(globalThis, 'fetch', async () => Response.json(reply));
    const result = await requestMealEstimate({
      provider, apiKey: 'test-key-123', image: 'data:image/jpeg;base64,QUJD', note: 'Half eaten',
    });
    const [url, options] = fetching.mock.calls[0].arguments;
    assert.equal(new URL(url).hostname, host);
    assert.ok(!url.includes('test-key-123'));
    assert.match(options.headers[header], /test-key-123$/);
    assert.match(options.body, /QUJD/);
    assert.match(options.body, /Half eaten/);
    assert.equal(result.calories, 500, provider);
    fetching.mock.restore();
  }
});

test('explains provider failures so the chat backup can take over', async (t) => {
  const attempt = async (provider, answer) => {
    const fetching = t.mock.method(globalThis, 'fetch', answer);
    try {
      await requestMealEstimate({ provider, apiKey: 'test-key-123', image: 'data:image/jpeg;base64,QUJD', note: '' });
    } finally {
      fetching.mock.restore();
    }
  };
  const status = (code) => async () => new Response('{}', { status: code });
  await assert.rejects(attempt('openai', status(401)), /OpenAI rejected the key/);
  await assert.rejects(attempt('gemini', async () => new Response('{"reason":"API_KEY_INVALID"}', { status: 400 })), /Google Gemini rejected the key/);
  await assert.rejects(attempt('openrouter', status(429)), /usage limit/);
  await assert.rejects(attempt('openrouter', status(404)), /privacy settings/);
  await assert.rejects(attempt('anthropic', status(529)), /having trouble/);
  await assert.rejects(attempt('gemini', async () => { throw new TypeError('Failed to fetch'); }), /couldn’t reach Google Gemini/);
  await assert.rejects(attempt('gemini', async () => { throw new DOMException('', 'TimeoutError'); }), /took too long/);
  await assert.rejects(attempt('gemini', async () => Response.json({})), /usable calorie estimate/);
  assert.equal(readApiKey('  test-key-123\n'), 'test-key-123');
  assert.throws(() => readApiKey('two words here'), /whole API key/);
});

test('splits an estimate into foods and totals them instead of trusting a stated total', () => {
  const estimate = readMealEstimate(mealPhotoPrompt() + JSON.stringify({
    label: 'Chicken and rice', calories: 9999, items: [
      { name: 'Rice', amount: 150, unit: 'g', calories: 195, protein: 4, carbs: 42, fat: 0.5 },
      { name: 'Chicken', amount: '120 g', unit: 'g', calories: 198, protein: 37, carbs: 0, fat: 4.3 },
      { name: 'Sauce', amount: null, unit: 'g', calories: 60, protein: null, carbs: 5, fat: 4 },
      { name: '' }, null,
    ],
  }));
  assert.equal(estimate.items.length, 3);
  assert.deepEqual([estimate.calories, estimate.protein, estimate.carbs, estimate.fat], [453, 41, 47, 8.8]);
  assert.equal(createFood(estimate.items[1]).amount, 120);
  assert.deepEqual([createFood(estimate.items[2]).amount, createFood(estimate.items[2]).unit], [1, 'serving']);
});

test('food amounts, portions, and corrections keep totals consistent', () => {
  const rice = createFood({ name: 'Rice', amount: 150, unit: 'g', calories: 195, protein: 4, carbs: 42, fat: 0.5 });
  const oil = createFood({ name: 'Oil', amount: 1, unit: 'tbsp', calories: 119, fat: 13.5 });
  rice.amount = 300;
  assert.equal(foodValue(rice, 'calories'), 390);
  scaleFoods([rice, oil], 0.5);
  assert.deepEqual(foodTotals([rice, oil]), { calories: 255, protein: 4, carbs: 42, fat: 7.3 });
  scaleFoods([rice, oil], 2);
  setFoodValue(rice, 'calories', 400);
  rice.amount = 150;
  assert.equal(foodValue(rice, 'calories'), 200);
  const saved = plainFoods([rice, oil]);
  assert.deepEqual(foodTotals(saved.map(createFood)), foodTotals([rice, oil]));
  assert.equal(foodTotals([createFood({ name: 'Tea' })]).calories, null);
});

test('sends a typed fix with the current foods and needs a food list back', async (t) => {
  const fix = { label: 'Rice bowl', items: [{ name: 'White rice', amount: 150, unit: 'g', calories: 195 }], text: 'That was brown rice' };
  assert.match(mealFixPrompt(fix), /White rice[\s\S]*Correction: That was brown rice/);
  const fixed = '{"label":"Rice bowl","items":[{"name":"Brown rice","amount":150,"unit":"g","calories":168}],"assumption":"Swapped the rice."}';
  const wrap = {
    openrouter: (text) => ({ choices: [{ message: { content: text } }] }),
    gemini: (text) => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    anthropic: (text) => ({ content: [{ type: 'text', text }] }),
    openai: (text) => ({ output: [{ content: [{ type: 'output_text', text }] }] }),
  };
  for (const provider of Object.keys(photoProviders)) {
    let reply = fixed;
    const fetching = t.mock.method(globalThis, 'fetch', async () => Response.json(wrap[provider](reply)));
    const result = await requestMealEstimate({ provider, apiKey: 'test-key-123', fix });
    assert.equal(result.items[0].name, 'Brown rice');
    const { body } = fetching.mock.calls[0].arguments[1];
    assert.match(body, /That was brown rice/);
    assert.ok(!/image_url|inlineData|base64/.test(body), provider);
    reply = '{"calories":500}';
    await assert.rejects(requestMealEstimate({ provider, apiKey: 'test-key-123', fix }), /usable food list/);
    fetching.mock.restore();
  }
});

test('recognizes plain food descriptions without taking over other messages', () => {
  for (const meal of [
    '2 eggs and toast', '2 idlis and sambar', '3 vadas', 'chicken and rice', '150g paneer', '1.5 cups of poha',
    'Banana, 105 calories', 'I ate 2 eggs', '1 lb steak',
  ]) assert.equal(classify(meal), 'meal', meal);
  for (const [message, expected] of Object.entries({
    '100 push-ups': 'help', '30 minutes walking': 'help', '5 km run': 'help', '10,000 steps': 'help', hello: 'help',
    'Is chicken healthy?': 'help', '4 times a week': 'profile', '500 calories': 'ambiguous-calories',
    'Set my daily target to 2,300 calories': 'calorie-target', 'Leg press 100 kg x 10': 'workout',
    'What should I do today?': 'today', 'How many calories in rice?': 'nutrition', 'Avoid squats': 'restriction',
  })) assert.equal(classify(message), expected, message);
});

test('sends a typed meal without a photo', async (t) => {
  assert.match(mealTextPrompt(' 2 eggs and toast '), /Meal: 2 eggs and toast$/);
  const fetching = t.mock.method(globalThis, 'fetch', async () => Response.json({
    content: [{ type: 'text', text: '{"label":"Eggs and toast","items":[{"name":"Eggs","amount":2,"unit":"large","calories":144}]}' }],
  }));
  const estimate = await requestMealEstimate({ provider: 'anthropic', apiKey: 'test-key-123', text: '2 eggs and toast' });
  assert.equal(estimate.items[0].amount, 2);
  const { body } = fetching.mock.calls[0].arguments[1];
  assert.match(body, /2 eggs and toast/);
  assert.ok(!body.includes('base64'));
});

test('saved meals drop the old entry details and replace the same name', () => {
  const entry = {
    id: 7, day: '2026-12-21', loggedAt: 1, label: 'Oats', calories: 300, protein: 10, carbs: 50, fat: 6,
    items: [{ name: 'Oats', amount: 80, unit: 'g', calories: 300 }], estimated: true, assumption: 'Dry weight.',
  };
  const first = withSavedMeal([], entry);
  assert.ok(!('id' in first[0]) && !('day' in first[0]) && !('loggedAt' in first[0]));
  entry.items[0].amount = 1;
  assert.equal(first[0].items[0].amount, 80);
  const both = withSavedMeal(first, { label: 'Eggs', calories: null });
  assert.deepEqual(both.map((meal) => meal.label), ['Eggs', 'Oats']);
  const updated = withSavedMeal(both, { label: 'oats', calories: 350 });
  assert.deepEqual(updated.map((meal) => meal.calories), [null, 350]);
  assert.ok(hasSavedMeal(updated, 'OATS'));
  assert.deepEqual(withoutSavedMeal(updated, 'Oats').map((meal) => meal.label), ['Eggs']);
});

test('gives the coach recent history and limits but not age or height', () => {
  const at = (day) => new Date(2026, 11, day, 9).getTime();
  const data = {
    profile: { ...profile, age: '34', height: '181', weight: '83', blockedGroups: ['knees'], restrictionNotes: 'Knee rehab', coachNotes: 'Trains at home' },
    sets: [
      { exercise: 'Bench press', weight: 60, unit: 'kg', reps: 8, loggedAt: at(21) },
      { exercise: 'Bench press', weight: 135, unit: 'lb', reps: 5, loggedAt: at(21) },
    ],
    sessions: [{ kind: 'workout', day: '2026-12-21', note: 'Felt good' }],
    meals: [{ day: '2026-12-22', label: 'Rice', calories: 200 }, { day: '2026-12-01', label: 'Old meal', calories: 999 }],
    chat: [{ role: 'coach', text: 'Saved.' }, { role: 'user', text: 'Hi' }, { role: 'coach', text: 'Hey' }, { role: 'coach', text: 'Again' }, { role: 'user', text: 'What today?' }],
    plan: null,
  };
  const context = coachContext(data, tuesday);
  assert.deepEqual(context.recentWorkouts, [{ day: '2026-12-21', exercises: { 'Bench press': ['60 kg x 8', '135 lb x 5'] }, notes: ['Felt good'] }]);
  assert.deepEqual(context.heaviestSets, { 'Bench press': '135 lb x 5' });
  assert.deepEqual(context.avoid, ['Knee-dominant movements']);
  assert.deepEqual(context.remembered, ['Trains at home']);
  assert.deepEqual(Object.keys(context.foodLast7Days), ['2026-12-22']);
  assert.equal(context.sessionsThisWeek, 1);
  const { system, messages } = coachRequest(data, tuesday);
  assert.ok(!/"?(?:181|34)"?[,}]/.test(system.split('Context:')[1]));
  assert.deepEqual(messages.map(({ role }) => role), ['user', 'assistant', 'user']);
  assert.match(messages[1].text, /Hey\n\nAgain/);
});

test('reads coach answers defensively', () => {
  const answer = readCoachReply('```json\n' + JSON.stringify({
    reply: '**Nice work.**', workout: { title: 'Push', exercises: [{ name: 'Bench press', sets: 99, reps: 8, weight: 62.5 }, { name: '' }, null] },
    log: { sets: [{ exercise: 'Bench press', weight: 60, unit: 'lbs', reps: 8 }, { exercise: 'Row', weight: -5, reps: 8 }, { exercise: 'Curl', reps: 'many' }] },
    remember: ['Has dumbbells', 7, ' '], goal: 'constructor', workoutDays: 12, rest: 'yes',
  }) + '\n```');
  assert.equal(answer.reply, 'Nice work.');
  assert.deepEqual(answer.workout.exercises, [{ name: 'Bench press', sets: 3, reps: '8', weight: '62.5', note: null }]);
  assert.deepEqual(answer.log, [{ exercise: 'Bench press', weight: 60, unit: 'lb', reps: 8 }]);
  assert.deepEqual([answer.remember, answer.goal, answer.workoutDays, answer.rest], [['Has dumbbells'], null, null, false]);
  assert.equal(readCoachReply('Just go for a walk today.').reply, 'Just go for a walk today.');
  assert.throws(() => readCoachReply('{"reply":"cut off'), /unreadable/);
  assert.throws(() => readCoachReply(''), /unreadable/);
  assert.deepEqual(addNotes('Has dumbbells', ['has Dumbbells', 'Hates lunges']), { added: ['Hates lunges'], notes: 'Has dumbbells\nHates lunges' });
});

test('blocked movements never reach a coached session', () => {
  const blockedBy = (group, names) => allowedMoves(names.map((name) => ({ name })), [group]).allowed.map(({ name }) => name);
  assert.deepEqual(blockedBy('shoulders', ['Overhead press', 'Incline DB Press', 'Push-ups', 'Lateral raise', 'Dips', 'Pull-ups', 'Leg press', 'Calf press', 'Standing calf raise', 'Leg curl']),
    ['Leg press', 'Calf press', 'Standing calf raise', 'Leg curl']);
  assert.deepEqual(blockedBy('knees', ['Back squat', 'Walking lunges', 'Bulgarian split squat', 'Step ups', 'Leg press', 'Box jumps', 'Hip thrust', 'Bench press']), ['Hip thrust', 'Bench press']);
  assert.deepEqual(blockedBy('back', ['Romanian deadlift', 'Bent-over row', 'Lat pulldown', 'Chin-ups', 'Kettlebell swing', 'Barbell squat', 'Leg press', 'Bicep curl']), ['Leg press', 'Bicep curl']);
  assert.deepEqual(blockedBy('impact', ['Treadmill run', 'Burpees', 'Jump rope', 'Skipping', 'Rowing machine', 'Incline walk']), ['Rowing machine', 'Incline walk']);

  const session = { day: '2026-12-22', title: 'Push', exercises: [{ name: 'Bench press', sets: 3, reps: '8' }, { name: 'Leg curl', sets: 3, reps: '10' }] };
  const show = (changes, extra = {}) => {
    const current = { ...profile, ...changes };
    return withCoachSession(planToday(current, [], [], extra.decision, tuesday), session, { profile: current, sets: [], today: '2026-12-22', ...extra });
  };
  assert.equal(show({}).title, 'Push');
  assert.deepEqual(show({ blockedGroups: ['shoulders'] }).exercises.map(({ name }) => name), ['Leg curl']);
  assert.equal(show({ paused: true }).type, 'hold');
  assert.equal(show({}, { decision: 'rest' }).type, 'rest');
  assert.notEqual(show({}, { today: '2026-12-23' }).title, 'Push');
});

test('sends the coach conversation to every provider', async (t) => {
  const wrap = {
    openrouter: (text) => ({ choices: [{ message: { content: text } }] }),
    gemini: (text) => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    anthropic: (text) => ({ content: [{ type: 'text', text }] }),
    openai: (text) => ({ output: [{ content: [{ type: 'output_text', text }] }] }),
  };
  const messages = [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hey' }, { role: 'user', text: 'Plan JSON' }];
  for (const provider of Object.keys(photoProviders)) {
    const fetching = t.mock.method(globalThis, 'fetch', async () => Response.json(wrap[provider]('{"reply":"Go"}')));
    const answer = await requestCoachReply({ provider, apiKey: 'test-key-123', system: 'Be a coach', messages });
    assert.equal(answer.reply, 'Go');
    const body = JSON.parse(fetching.mock.calls[0].arguments[1].body);
    assert.match(JSON.stringify(body), /Be a coach/);
    const sent = body.contents ?? body.input ?? body.messages.filter(({ role }) => role !== 'system');
    assert.deepEqual(sent.map(({ role }) => role), ['user', provider === 'gemini' ? 'model' : 'assistant', 'user']);
    fetching.mock.restore();
  }
});

const logged = (exercise, weight, reps, date, unit = 'kg') => ({ exercise, weight, unit, reps, loggedAt: new Date(2026, 11, date, 9, reps).getTime() });

test('fills a workout with the last numbers for each exercise', () => {
  assert.equal(exerciseKey('DB Bench-Press'), exerciseKey('bench press, dumbbells'));
  assert.notEqual(exerciseKey('Leg press'), exerciseKey('Leg curl'));
  assert.equal(exerciseKey('Bench Presses'), exerciseKey('bench press'));
  assert.equal(exerciseKey('Pushups'), exerciseKey('push-up'));
  assert.equal(exerciseKey('Dead lifts'), exerciseKey('deadlift'));
  const sets = [logged('Bench press', 50, 5, 14), logged('Bench Press', 60, 8, 18), logged('bench press', 62.5, 9, 18)];
  assert.deepEqual(lastSets(sets, 'Bench press').map((set) => set.weight), [60, 62.5]);
  const bench = createExercise({ name: 'Bench press', sets: 3, reps: '8–12', weight: '65 kg' }, sets);
  assert.deepEqual(bench.sets.map(({ weight, reps }) => [weight, reps]), [[60, 8], [62.5, 9], [62.5, 9]]);
  assert.equal(bench.target, '3 × 8–12 · 65 kg');
  const fresh = (move) => { const { unit, sets: [first] } = createExercise(move, []); return [first.weight, unit, first.reps]; };
  assert.deepEqual(fresh({ name: 'Curl', sets: 2, reps: '10-12', weight: '2 x 12.5 kg' }), [12.5, 'kg', 10]);
  assert.deepEqual(fresh({ name: 'Row', sets: 2, reps: 'AMRAP', weight: '45 lbs' }), [45, 'lb', '']);
  assert.deepEqual(fresh({ name: 'Push-ups', sets: 2, reps: '10', weight: null }), [0, 'kg', 10]);
  assert.deepEqual(fresh({ name: 'Leg curl', sets: 2, reps: '10', weight: null }), ['', 'kg', 10]);
});

test('ticked sets survive changes and save to the day the workout started', () => {
  const workout = createWorkout('Push', [{ name: 'Bench press', sets: 3, reps: '8', weight: '60 kg' }, { name: 'Dips', sets: 2, reps: '10' }], [], tuesday);
  const [bench] = workout.exercises;
  bench.sets[0].done = new Date(2026, 11, 22, 23, 50).getTime();
  bench.sets[1].weight = 62.5;
  carryWeight(bench, 1, 60);
  assert.deepEqual(bench.sets.map((set) => set.weight), [60, 62.5, 62.5]);
  bench.sets[1].done = new Date(2026, 11, 23, 0, 10).getTime();
  bench.sets[2].done = 1;
  bench.sets[2].reps = '';
  const merged = mergeSession(workout, 'Push light', [{ name: 'Bench Press', sets: 5, reps: '5' }, { name: 'Leg curl', sets: 2, reps: '12' }], []);
  assert.deepEqual(merged.exercises.map(({ name }) => name), ['Bench press', 'Leg curl']);
  const completed = completedSets(merged);
  assert.deepEqual(completed.map(({ weight }) => weight), [60, 62.5]);
  assert.ok(completed.every((set) => new Date(set.loggedAt).getDate() === 22));
  assert.equal(workoutNote(merged, completed), 'Push light: Bench press × 2');
  assert.deepEqual(improvements(completed, [logged('Bench press', 60, 8, 18)]), ['Bench press (60 → 62.5 kg)']);
  assert.deepEqual(improvements([logged('Dips', 0, 12, 22)], [logged('Dips', 0, 10, 18)]), ['Dips (10 → 12 reps)']);
  assert.deepEqual(improvements([logged('Row', 100, 8, 22, 'lb')], [logged('Row', 50, 8, 18)]), []);
  const context = coachContext({ profile, sets: [], sessions: [], meals: [], plan: null, workout: merged }, tuesday);
  assert.deepEqual(context.workoutInProgress[1], { name: 'Leg curl', done: [], setsLeft: 2 });
});

test('charts strength by estimated max, or by reps for bodyweight moves', () => {
  const history = strengthHistory([
    logged('Bench press', 60, 10, 1), logged('Bench press', 50, 5, 1), logged('BB Bench Press', 65, 6, 8),
    logged('barbell bench press', 65, 9, 15), logged('Pull-ups', 0, 6, 8), logged('Pull-ups', 0, 9, 15), logged('Pull ups', 5, 3, 15),
    logged('Row', 100, 10, 8), logged('Row', 225, 10, 15, 'lb'),
  ]);
  const byName = (name) => history.find((entry) => entry.name === name);
  assert.deepEqual(byName('Bench press').points.map(({ value }) => value), [80]);
  assert.deepEqual(byName('barbell bench press').points.map(({ value }) => Math.round(value * 10) / 10), [78, 84.5]);
  assert.deepEqual([byName('Pull-ups').unit, byName('Pull-ups').points.map(({ value }) => value)], ['reps', [6, 9]]);
  const row = byName('Row');
  assert.equal(row.unit, 'lb');
  assert.ok(Math.abs(row.points[0].value - 293.9) < 0.1 && Math.round(row.points[1].value) === 300);
});

test('keeps one weigh-in per day and smooths over seven days', () => {
  let entries = [];
  for (const [day, kg] of [['2026-12-10', 81], ['2026-12-01', 83], ['2026-12-08', 82], ['2026-12-08', 82.6]]) entries = withWeight(entries, day, kg);
  assert.deepEqual(entries.map(({ day, kg }) => [day, kg]), [['2026-12-01', 83], ['2026-12-08', 82.6], ['2026-12-10', 81]]);
  assert.deepEqual(weightTrend(entries).map(({ value }) => Number(value.toFixed(2))), [83, 82.6, 81.8]);
  assert.equal(weightTrend(entries, 'lb')[0].weight.toFixed(1), '183.0');
});

test('calorie averages leave out today and days with missing calories', () => {
  const meal = (day, calories) => ({ day, calories, label: 'Meal' });
  const days = calorieDays([
    meal('2026-12-20', 1000), meal('2026-12-20', 1000), meal('2026-12-21', 2400), meal('2026-12-19', 500), meal('2026-12-19', null),
    meal('2026-12-22', 300), meal('2026-12-25', 900),
  ], '2026-12-22');
  assert.equal(days.length, 4);
  assert.deepEqual(calorieAverage(days), { average: 2200, days: 2 });
  assert.deepEqual(calorieBars(days, '2026-12-09', '2026-12-22').bars.map(({ value }) => value), [500, 2000, 2400, 300]);
  const weekly = calorieBars(days, '2026-10-01', '2026-12-22');
  assert.deepEqual([weekly.period, weekly.bars], ['week', [
    { start: '2026-12-14', end: '2026-12-20', value: 2000, days: 1 }, { start: '2026-12-21', end: '2026-12-22', value: 2400, days: 1 },
  ]]);
  assert.equal(calorieBars(days, '2024-01-01', '2026-12-22').period, 'month');
});

test('charts share sensible dates and round axis values', () => {
  assert.deepEqual(chartDates('quarter', ['2026-12-01', undefined], '2026-12-22'), { start: '2026-12-01', end: '2026-12-22' });
  assert.deepEqual(chartDates('month', ['2025-01-01'], '2026-12-22'), { start: '2026-11-25', end: '2026-12-22' });
  assert.deepEqual(chartDates('all', ['2025-01-01'], '2026-12-22'), { start: '2025-01-01', end: '2026-12-22' });
  assert.deepEqual(chartDates('all', [], '2026-12-22'), { start: '2026-12-09', end: '2026-12-22' });
  assert.deepEqual(niceTicks(0, 2400), [0, 1000, 2000, 3000]);
  assert.deepEqual(niceTicks(80.2, 82.9), [80, 81, 82, 83]);
  for (const [low, high] of [[0, 1], [5, 5], [0, 7], [99.5, 100.5]]) {
    const ticks = niceTicks(low, high);
    assert.ok(ticks.length >= 2 && ticks.length <= 7 && ticks[0] <= low && ticks.at(-1) >= high, String(ticks));
  }
});

test('summarizes trends for the coach only when there is enough to say', () => {
  const empty = { sets: [], meals: [], weights: { unit: 'kg', entries: [] }, profile };
  assert.deepEqual(progressSummary(empty, tuesday), { strengthLast12Weeks: [], bodyWeightLast4Weeks: null, caloriesLast4Weeks: null });
  const summary = progressSummary({
    ...empty,
    sets: [logged('Bench press', 60, 10, 1), logged('Bench press', 65, 9, 15), logged('Curl', 10, 10, 15)],
    weights: { unit: 'kg', entries: withWeight(withWeight([], '2026-12-05', 83), '2026-12-20', 82) },
    meals: [{ day: '2026-12-21', calories: 2100 }, { day: '2026-12-22', calories: 400 }],
  }, tuesday);
  assert.deepEqual(summary.strengthLast12Weeks, [{
    exercise: 'Bench press', daysLogged: 2, from: '60 kg x 10 on 2026-12-01', to: '65 kg x 9 on 2026-12-15', change: '+4.5 kg estimated one-rep max',
  }]);
  assert.deepEqual(summary.bodyWeightLast4Weeks, { latest: '82 kg on 2026-12-20', sevenDayAverage: '82 kg', change: '-1 kg over 15 days' });
  assert.deepEqual([summary.caloriesLast4Weeks.averagePerLoggedDay, summary.caloriesLast4Weeks.daysLogged], [2100, 1]);
});

test('recognizes weigh-ins and progress questions', () => {
  for (const text of ['I weigh 82.4 kg', 'weighed in at 82.4kg today', 'My weight is 82.4 kg', 'weight today: 82.4 kg']) {
    assert.deepEqual([classify(text), profileFromMessage(text).weight], ['profile', 82.4], text);
  }
  assert.equal(profileFromMessage('I weigh 180 lbs').weight, 81.6);
  for (const text of ['My goal weight is 75 kg', 'I want to weigh 75 kg', 'My squat weight is 100 kg', 'I used to weigh 95 kg']) {
    assert.equal(profileFromMessage(text).weight, undefined, text);
  }
  for (const text of ['How is my progress?', 'am I getting stronger', 'Show my progress', 'my weight trend']) assert.equal(classify(text), 'progress', text);
});

const digitBars = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const flip = (bars) => bars.replace(/./g, (bar) => (bar === '1' ? '0' : '1'));
const bars = { L: (d) => digitBars[d], R: (d) => flip(digitBars[d]), G: (d) => [...flip(digitBars[d])].reverse().join('') };
const encode = (digits, sets) => [...digits].map((digit, index) => bars[sets[index]](digit)).join('');
const patterns = {
  '3017620422003': '101' + encode('017620', 'LLGGGL') + '01010' + encode('422003', 'RRRRRR') + '101',
  '0036000291452': '101' + encode('036000', 'LLLLLL') + '01010' + encode('291452', 'RRRRRR') + '101',
  '96385074': '101' + encode('9638', 'LLLL') + '01010' + encode('5074', 'RRRR') + '101',
  // UPC-E 0 425261 4 stands for 0 42100 00526 4.
  '0042100005264': '101' + encode('425261', 'GLGGLL') + '010101',
};

// Draws a barcode as a camera would see it, with repeatable noise.
function picture(modules, { scale = 3, blur = 0, noise = 0, tilt = 0, shade = 0, contrast = 1, turn = 0 } = {}) {
  const width = Math.round((modules.length + 40) * scale);
  const height = 120;
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const ink = (x) => (modules[Math.floor(x / scale) - 20] === '1' ? 1 : 0);
  const data = new Uint8ClampedArray(width * height * 4);
  const [outWidth, outHeight] = turn === 90 ? [height, width] : [width, height];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let dark = 0;
      for (let step = -4; step <= 4; step += 1) dark += ink(x + 0.5 + (y - 60) * tilt + (step / 4) * blur * scale) / 9;
      const value = 215 - shade * (x / width) * 120 - dark * 170 * contrast + random() * noise;
      const target = turn === 90 ? x * outWidth + y : turn === 180 ? (height - 1 - y) * width + width - 1 - x : y * width + x;
      data.fill(value, target * 4, target * 4 + 3);
    }
  }
  return { data, width: outWidth, height: outHeight };
}

test('reads food barcodes through blur, noise, tilt, and shade', () => {
  for (const [code, modules] of Object.entries(patterns)) {
    assert.ok(hasValidCheck(code), code);
    for (const view of [
      {}, { scale: 2 }, { scale: 6, blur: 0.5 }, { blur: 0.5, noise: 25 }, { tilt: 0.15 }, { shade: 1 },
      { contrast: 0.4, noise: 10 }, { turn: 180 }, { turn: 90, noise: 15 }, { scale: 2.4, blur: 0.4, noise: 20, tilt: 0.08, shade: 0.6 },
    ]) assert.equal(readBarcode(picture(modules, view)), code, code + ' ' + JSON.stringify(view));
  }
});

test('reads barcodes from every country prefix', () => {
  const leads = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  // India (890), then the EU: Germany, France, Italy, Spain, Poland, Netherlands, Ireland, and more.
  for (const prefix of ['890', '400', '300', '800', '840', '590', '870', '539', '730', '560', '520', '599', '640', '000', '100', '200', '690', '750', '930']) {
    const body = prefix + '171910103';
    const code = body + [...'0123456789'].find((check) => hasValidCheck(body + check));
    const modules = '101' + encode(code.slice(1, 7), leads[code[0]]) + '01010' + encode(code.slice(7), 'RRRRRR') + '101';
    assert.equal(readBarcode(picture(modules, { blur: 0.4, noise: 20 })), code);
    assert.equal(readCode(code), code);
  }
});

test('does not see barcodes that are not there', () => {
  let seed = 11;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let round = 0; round < 60; round += 1) {
    const stripes = Array.from({ length: 95 }, () => (random() > 0.5 ? '1' : '0')).join('');
    assert.equal(readBarcode(picture('1' + stripes + '1', { scale: 2 + random() * 3, noise: 20 })), null);
  }
  const wrong = patterns['3017620422003'].slice(0, 85) + bars.R(9) + '101';
  assert.equal(readBarcode(picture(wrong)), null);
  assert.equal(readBarcode(picture(patterns['3017620422003'].slice(0, 80))), null);
  assert.equal(readBarcode({ data: new Uint8ClampedArray(400 * 100 * 4), width: 400, height: 100 }), null);
});

test('checks typed barcode numbers', () => {
  assert.equal(readCode('3 017620 422003'), '3017620422003');
  assert.equal(readCode('036000291452'), '0036000291452');
  assert.equal(readCode('04252614'), '0042100005264');
  for (const wrong of ['3017620422004', '12345', 'abc', '', '30176204220030']) assert.equal(readCode(wrong), null, wrong);
});

test('turns a product into one adjustable serving', () => {
  const read = (product, status = 1) => readProduct({ status, product: { code: '1', ...product } });
  const cola = read({
    product_name: 'Cola Original', brands: 'Cola Company', serving_quantity: '330', serving_quantity_unit: 'ml',
    nutriments: { 'energy-kcal_100g': 44, carbohydrates_100g: 10.9, proteins_100g: 0, fat_100g: 0 },
  });
  assert.deepEqual([cola.name, cola.complete, cola.mismatch], ['Cola Original', true, false]);
  assert.deepEqual(plainFoods([cola.food]), [{ name: 'Cola Original', amount: 330, unit: 'ml', calories: 145, protein: 0, carbs: 36, fat: 0 }]);
  const spread = read({ product_name: 'Spread', brands: 'Maker', nutriments: { energy_100g: 2252, fat_100g: 30.9 } });
  assert.deepEqual([spread.name, spread.food.amount, foodValue(spread.food, 'calories')], ['Spread, Maker', 100, 538]);
  const bar = read({ product_name: 'Bar', serving_quantity: 40, nutriments: { 'energy-kcal_serving': 180, proteins_serving: 10 } });
  assert.deepEqual([bar.food.amount, bar.food.unit, foodValue(bar.food, 'calories')], [40, 'g', 180]);
  assert.equal(read({ product_name: 'Oats', nutriments: { 'energy-kcal_100g': 1550 } }).complete, false);
  assert.equal(read({ product_name: 'Oats', nutriments: { 'energy-kcal_100g': 90, proteins_100g: 13, carbohydrates_100g: 60, fat_100g: 7 } }).mismatch, true);
  const blank = read({ serving_quantity: 70 });
  assert.deepEqual([blank.name, blank.complete, blank.food.amount], ['Product 1', false, 100]);
  assert.equal(readProduct({ status: 0 }), null);
});

test('looks up only the barcode and explains failures', async (t) => {
  let response = () => Response.json({ status: 1, product: { code: '3017620422003', product_name: 'Nutella' } });
  const fetching = t.mock.method(globalThis, 'fetch', async () => response());
  assert.equal((await findProduct('3017620422003')).name, 'Nutella');
  const [url, options] = fetching.mock.calls[0].arguments;
  assert.match(url, /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/3017620422003\.json\?fields=/);
  assert.deepEqual([options.credentials, options.referrerPolicy, options.body, options.headers], ['omit', 'no-referrer', undefined, undefined]);
  for (const [answer, expected] of [
    [() => new Response('', { status: 429 }), /minute/], [() => new Response('', { status: 503 }), /isn’t working/],
    [() => new Response('<html>'), /couldn’t read/], [() => { throw new TypeError('offline'); }, /connection/],
  ]) {
    response = answer;
    await assert.rejects(findProduct('3017620422003'), expected);
  }
  response = () => Response.json({ status: 0 }, { status: 404 });
  assert.equal(await findProduct('3017620422003'), null);
});

function talk(...answers) {
  let intake = { ...emptyIntake, asked: 'goal' };
  const asked = [];
  for (const answer of answers) {
    const next = continueIntake(intake, answer, { days: profileFromMessage(answer).workoutDays });
    intake = next.intake;
    asked.push(intake.asked);
    if (!next.question) return { asked, ...proposeGoal(intake) };
  }
  return { asked };
}

test('works out very different goals from a conversation', () => {
  const parent = talk('I get out of breath playing with my kids', '3', 'never', 'at home, no equipment', 'no');
  assert.deepEqual(parent.asked, ['days', 'experience', 'equipment', 'limits', null]);
  assert.equal(parent.goal, 'I get out of breath playing with my kids');
  assert.deepEqual([parent.plan.calories, parent.plan.equipment, parent.plan.experience, parent.workoutDays], [0, 'bodyweight', 'new', 3]);
  const lifter = talk('I want a 140 kg bench, been lifting 6 years at my gym, 5 days a week', 'nope');
  assert.deepEqual(lifter.asked, ['limits', null]);
  assert.deepEqual([lifter.plan.reps, lifter.plan.rest, lifter.plan.equipment, lifter.workoutDays], [[4, 6], 180, 'gym', 5]);
  const mixed = shapePlan('Lose belly fat but build muscle, mostly shoulders');
  assert.deepEqual([mixed.calories, mixed.focus, mixed.protein], [-5, ['shoulders'], 2]);
  const unsure = talk('not sure', 'I don’t know', 'whatever', 'you decide', 'idk', 'gym', 'no');
  assert.deepEqual(unsure.asked, ['goal', 'goal', 'days', 'experience', 'equipment', 'limits', null]);
  assert.deepEqual([unsure.goal, unsure.plan.calories, unsure.workoutDays], ['Build a balanced base', 0, 3]);
  assert.equal(shapePlan('I am 92 kg and want to be 80 kg').calories, -10);
  assert.equal(shapePlan('I want to get toned but not bulky').calories, 0);
});

test('keeps food at maintenance when a diet could do harm', () => {
  for (const [text, care] of [
    ['I’m 15 and want to lose weight', 'young'], ['16 years old, I want to bulk', 'young'], ['I had bulimia and want to lose fat', 'eating'],
    ['I am pregnant and want to get lean', 'medical'], ['I’m 35 and want to lose weight', null], ['I am 82 kg and want to lose weight', null],
  ]) {
    assert.equal(needsCare(text), care, text);
    assert.equal(shapePlan(text).calories !== 0, care === null, text);
  }
  const late = talk('I want to lose weight', '4', 'some', 'gym', 'I have diabetes');
  assert.equal(late.plan.calories, 0);
});

test('keeps every plan inside safe limits', () => {
  const wild = readPlan({ calories: -60, protein: 9, sets: 40, reps: [1, 500], rest: 5, focus: ['arms', 'ego', 'Arms'], equipment: 'jet', experience: 'new', by: 'soon', habits: ['Walk', 4] });
  assert.deepEqual(wild, {
    reason: '', calories: -20, protein: 2.2, sets: 3, reps: [5, 30], rest: 30, focus: ['arms'], equipment: 'gym',
    experience: 'new', track: 'strength', habits: ['Walk'], by: null, milestones: [],
  });
  assert.deepEqual(readPlan({ reps: [12, 6] }).reps, [6, 12]);
  const older = updateGoal({ ...defaultProfile, goal: 'strength' });
  assert.deepEqual([older.goal, older.plan.calories], ['Build strength', 5]);
  assert.equal(updateGoal({ ...defaultProfile }).plan, null);
});

test('the plan changes the session, equipment, and targets', () => {
  const as = (plan, extra) => planToday({ ...defaultProfile, goal: 'Mine', plan: readPlan(plan), ...extra }, [], [], null, tuesday);
  const heavy = as({ reps: [4, 6], sets: 4 });
  assert.deepEqual([heavy.exercises[0].sets, heavy.exercises[0].reps], [4, '4–6']);
  assert.ok(as({ equipment: 'bodyweight' }).exercises.every(({ name }) => !/dumbbell|cable|machine|press\b/i.test(name)));
  const focused = as({ focus: ['shoulders'] });
  assert.deepEqual([focused.exercises[0].name, focused.exercises[0].sets], ['Lateral raise', 4]);
  assert.ok(!as({ focus: ['shoulders'] }, { blockedGroups: ['shoulders'] }).exercises.some(({ groups }) => groups.includes('shoulders')));
  const body = { age: 30, height: 175, weight: 75, equation: 'male' };
  const eat = (plan, extra) => calorieTarget({ ...defaultProfile, goal: 'Mine', plan: readPlan(plan), ...body, ...extra });
  assert.ok(eat({ calories: -10 }).calories < eat({ calories: 0 }).calories && eat({ calories: 10 }).calories > eat({ calories: 0 }).calories);
  assert.equal(eat({ calories: -10 }, { weight: 55 }), null);
  assert.equal(proteinTarget({ ...body, plan: readPlan({ protein: 2 }) }), 150);
  assert.equal(proteinTarget({ ...body, weight: 160, plan: readPlan({ protein: 2 }) }), 165);
  assert.equal(proteinTarget({ ...body, plan: readPlan({}), restrictionNotes: 'Kidney disease' }), null);
});

test('goal talk is not confused with logging or everyday questions', () => {
  for (const text of ['I want to look good for my wedding', 'Help me work out my goal.', 'lose belly fat', 'I want to change my goal.']) assert.equal(classify(text), 'goal', text);
  for (const text of ['Bench press 60 kg × 8', 'I ate rice and chicken', 'What should I do today?', 'Set my daily target to 2300 calories', 'Build me a strength workout', 'I weigh 80 kg']) assert.notEqual(classify(text), 'goal', text);
  const answer = readCoachReply(JSON.stringify({
    reply: 'Got it', goal: { summary: 'Play football again', calories: -80, reps: [6, 10] }, details: { age: 30, height: 1.8, weight: 80, sex: 'male', activity: 'constructor' },
  }));
  assert.deepEqual([answer.goal.goal, answer.goal.plan.calories, answer.goal.plan.reps], ['Play football again', -20, [6, 10]]);
  assert.deepEqual(answer.details, { age: 30, weight: 80, equation: 'male' });
});

// Builds weeks of believable data ending on 2026-12-28.
function history({ plan, kg = () => 80, eat, trainEvery = 2, load = () => 60, from = 28, ...extra } = {}) {
  const now = new Date(2026, 11, 28, 20);
  const at = (ago) => new Date(2026, 11, 28 - ago, 9);
  const key = (ago) => '2026-' + String(at(ago).getMonth() + 1).padStart(2, '0') + '-' + String(at(ago).getDate()).padStart(2, '0');
  const days = Array.from({ length: from }, (_, index) => from - 1 - index);
  const profile = {
    ...defaultProfile, goal: 'Mine', plan: readPlan(plan), workoutDays: 3, age: 30, height: 178, weight: 80, equation: 'male', ...extra,
  };
  const target = calorieTarget(profile)?.calories ?? 2400;
  return {
    now, profile, checkIns: emptyCheckIns, sessions: [],
    sets: trainEvery ? days.filter((ago) => ago % trainEvery === 0).flatMap((ago) => ['Bench press', 'Row'].map((exercise) => ({
      exercise, weight: load(ago), reps: 8, unit: 'kg', loggedAt: at(ago).getTime(),
    }))) : [],
    meals: eat === null ? [] : days.map((ago) => ({ day: key(ago), calories: eat ? eat(target) : target, protein: 150 })),
    weights: { unit: 'kg', entries: days.filter((ago) => ago % 2 === 0).map((ago) => ({ day: key(ago), kg: kg(ago) })) },
  };
}
const suggest = (data, feeling) => suggestChanges(data.profile, reviewWeek(data, data.now), feeling).map(({ key, from, to }) => [key, from, to]);

test('check-ins only change food when weeks of data support it', () => {
  const cut = { calories: -10 };
  assert.deepEqual(suggest(history({ plan: cut })), [['calories', -10, -15]], 'steady weight on target');
  assert.deepEqual(suggest(history({ plan: cut }), 'hard'), [['sets', 3, 2]], 'no cut in a hard week');
  assert.deepEqual(suggest(history({ plan: cut }), 'pain'), []);
  assert.deepEqual(suggest(history({ plan: cut, kg: (ago) => 78 + ago * 0.06 })), [], 'losing as planned');
  assert.deepEqual(suggest(history({ plan: cut, kg: (ago) => 76 + ago * 0.2 })), [['calories', -10, -5]], 'losing too fast');
  assert.deepEqual(suggest(history({ plan: cut, eat: (target) => target + 500 })), [], 'not eating to the target');
  assert.deepEqual(suggest(history({ plan: cut, eat: null })), [], 'no meals logged');
  assert.deepEqual(suggest(history({ plan: cut, from: 9 })), [], 'too few days');
  assert.deepEqual(suggest(history({ plan: cut, foodSince: '2026-12-20' })), [], 'target changed last week');
  assert.deepEqual(suggest(history({ plan: { calories: 10 }, load: (ago) => 80 - ago })), [['calories', 10, 15]], 'not gaining');
  assert.deepEqual(suggest(history({ plan: { calories: 10 }, load: (ago) => 80 - ago, kg: (ago) => 82 - ago * 0.1 })), [['calories', 10, 5]], 'gaining too fast');
  assert.deepEqual(suggest(history({ plan: cut, calorieOverride: '2100' })), [['calorieOverride', 2100, 2000]]);
  assert.deepEqual(suggest(history({ plan: cut, calorieOverride: '1300' })), [], 'never lowers a very low target');
  assert.deepEqual(suggest(history({ plan: {}, foodHold: true, kg: (ago) => 76 + ago * 0.2, load: (ago) => 80 - ago })), []);
  const losing = history({ plan: {}, foodHold: true, kg: (ago) => 76 + ago * 0.2 });
  assert.match(reviewWeek(losing, losing.now).missing[0], /talk to a doctor/);
});

test('check-ins fit training to how the week really went', () => {
  const rising = { plan: { sets: 3 }, load: (ago) => 80 - ago };
  assert.deepEqual(suggest(history(rising)), []);
  assert.deepEqual(suggest(history(rising), 'easy'), [['sets', 3, 4]]);
  assert.deepEqual(suggest(history(rising), 'hard'), [['sets', 3, 2]]);
  assert.deepEqual(suggest(history({ ...rising, plan: { sets: 2, rest: 90 } }), 'hard'), [['rest', 90, 120]]);
  assert.deepEqual(suggest(history(rising), 'pain'), []);
  assert.deepEqual(suggest(history({ plan: { sets: 3, experience: 'new' }, load: rising.load }), 'easy'), [], 'beginners stay at three sets');
  assert.deepEqual(suggest(history({ plan: {} })), [['sets', 3, 4]], 'stalled lifts');
  assert.deepEqual(suggest(history({ ...rising, trainEvery: 7, workoutDays: 5 })), [['workoutDays', 5, 3]]);
  assert.deepEqual(suggest({ ...history(rising), checkIns: { last: '2026-12-27', log: [{ day: '2026-12-27', keys: ['sets'], labels: [] }] } }, 'hard'), [], 'eases off once a week');
  assert.deepEqual(suggest(history({ ...rising, paused: true }), 'easy'), []);
});

test('the AI cannot push a check-in past the app’s limits', () => {
  const data = history({ plan: { calories: -10, sets: 3 } });
  const review = reviewWeek(data, data.now);
  const read = (raw, feeling = 'right', base = data) => {
    const own = suggestChanges(base.profile, reviewWeek(base, base.now), feeling);
    return readChanges(raw, base.profile, { review: reviewWeek(base, base.now), suggested: own, feeling }).map(({ key, to }) => [key, to]);
  };
  assert.deepEqual(read([{ key: 'calories', to: -90, why: '' }, { key: 'sets', to: 50, why: '' }]), [['calories', -15], ['sets', 4]]);
  assert.deepEqual(read([{ key: 'plan', to: 1 }, { key: 'constructor', to: 1 }, { key: 'sets', to: null }, { key: 'foodHold', to: 0 }]), []);
  assert.deepEqual(read(null), [['calories', -15]]);
  assert.deepEqual(read([{ key: 'sets', to: 5 }, { key: 'rest', to: 30 }], 'hard'), []);
  assert.deepEqual(read([{ key: 'sets', to: 4 }], 'pain'), []);
  const steady = history({ plan: { calories: -10 }, kg: (ago) => 78 + ago * 0.06 });
  assert.deepEqual(read([{ key: 'calories', to: -20 }], 'right', steady), []);
  const fast = history({ plan: { calories: -10 }, kg: (ago) => 76 + ago * 0.2 });
  assert.deepEqual(read([], 'right', fast), [['calories', -5]]);
  const [change] = suggestChanges(data.profile, review);
  assert.equal(change.label, 'Calories: 10% below maintenance → 15% below maintenance');
  assert.equal(applyChanges(data.profile, [change]).plan.calories, -15);
  assert.equal(data.profile.plan.calories, -10);
  const edited = { ...data.profile, plan: { ...data.profile.plan, calories: 0 } };
  assert.equal(applyChanges(edited, [change]).plan.calories, 0, 'a newer edit wins');
  const reply = readCoachReply('{"reply":"Good week","changes":[{"key":"sets","to":"4"},null]}');
  assert.deepEqual(reply.changes, [{ key: 'sets', to: null, why: '' }, { key: '', to: null, why: '' }]);
});

test('check-ins come due weekly and food safety is remembered', () => {
  const now = new Date(2026, 11, 28, 9);
  const due = (goal, last) => daysUntilCheckIn({ profile: { goal }, checkIns: { last, log: [] } }, now);
  assert.deepEqual([due('', null), due('Mine', null), due('Mine', '2026-12-28'), due('Mine', '2026-12-22'), due('Mine', '2026-12-01')], [null, 0, 7, 1, 0]);
  assert.deepEqual(finishCheckIn(emptyCheckIns, '2026-12-28', []), { last: '2026-12-28', log: [{ day: '2026-12-28', keys: [], labels: [] }] });
  for (const text of ['Weekly check-in', 'can we check in?', 'How was my week']) assert.ok(asksCheckIn(text), text);
  for (const text of ['my knee hurts', 'some pain in my shoulder']) assert.ok(mentionsPain(text), text);
  for (const text of ['no pain', 'nothing hurts', 'slept badly']) assert.ok(!mentionsPain(text), text);
  for (const text of ['My mom has diabetes', 'I’m not pregnant', 'I’m 15 minutes late', 'I am 12 weeks in', 'I binge-watched a show', 'no diabetes']) assert.equal(needsCare(text), null, text);
  for (const text of ['I just found out I’m pregnant', 'my mom is fine but I have diabetes', 'I am 16']) assert.ok(needsCare(text), text);
  const body = { ...defaultProfile, goal: 'Mine', plan: readPlan({ calories: -20 }), age: 30, height: 178, weight: 80, equation: 'male' };
  assert.equal(calorieTarget({ ...body, foodHold: true }).calories, calorieTarget({ ...body, plan: readPlan({}) }).calories);
});
