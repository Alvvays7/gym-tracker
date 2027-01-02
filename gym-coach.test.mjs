import { coachNow } from './plugin/lib/clock.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { lstatSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { dayKey } from './plugin/lib/planner.js';

const pluginFolder = fileURLToPath(new URL('./plugin/', import.meta.url));
const serverUrl = new URL('./plugin/gym-coach.mjs', import.meta.url);
const serverScript = `import { serve } from ${JSON.stringify(serverUrl.href)}; await serve(process.argv[1]);`;
const initialize = { id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } };
const initialized = { method: 'notifications/initialized' };
const listTools = { method: 'tools/list' };
const getContext = { method: 'tools/call', params: { name: 'get_coach_context' } };
const call = (name, args = {}) => ({ method: 'tools/call', params: { name, arguments: args } });
const goal = (text, plan = {}, goalId) => call('save_goal', { text, plan, ...(goalId ? { goalId } : {}) });
const report = (text, kind, blockedGroups) => call('report_limit', { text, kind, blockedGroups });
const clear = (limitId, text) => call('clear_limit', { limitId, text });
const adult = { age: 32, height: 180, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 };
const save = fact => ({ method: 'tools/call', params: { name: 'remember_fact', arguments: { fact } } });
const forget = fact => ({ method: 'tools/call', params: { name: 'forget_fact', arguments: { fact } } });

function wire(message) {
  return JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n';
}

function testDirectory(t) {
  const folder = mkdtempSync(join(tmpdir(), 'gym-coach-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function runSession(dataDir, ...requests) {
  const messages = [
    initialize,
    initialized,
    ...requests.map((request, index) => ({ id: index + 2, ...request })),
  ];
  const { stdout, stderr, status, error } = spawnSync(process.execPath, [
    '--input-type=module', '--eval', serverScript, dataDir,
  ], {
    encoding: 'utf8',
    input: messages.map(wire).join(''),
    timeout: 5000,
  });
  assert.ifError(error);
  assert.equal(status, 0, stderr);
  assert.equal(stderr, '');
  const replies = stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(replies.map(reply => reply.id), [1, ...requests.map((_, index) => index + 2)]);
  assert.ok(replies.every(reply => reply.jsonrpc === '2.0' && reply.result));
  const [handshake, ...results] = replies.map(reply => reply.result);
  assert.equal(handshake.protocolVersion, '2025-11-25');
  assert.deepEqual(handshake.capabilities, { tools: {} });
  return results;
}

async function startSession(t, dataDir) {
  const child = spawn(process.execPath, ['--input-type=module', '--eval', serverScript, dataDir]);
  t.after(() => child.kill());
  const exit = once(child, 'close');
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  child.stdin.write(wire(initialize) + wire(initialized));
  const handshake = JSON.parse((await lines.next()).value);
  assert.equal(handshake.result.serverInfo.version, '0.24.0');

  return async request => {
    child.stdin.end(wire({ id: 2, ...request }));
    const reply = JSON.parse((await lines.next()).value);
    const [code] = await exit;
    assert.equal(code, 0, stderr);
    assert.equal(stderr, '');
    assert.equal(reply.id, 2);
    return reply.result;
  };
}

function content(result) {
  assert.equal(result.isError, false);
  assert.equal(result.content[0].type, 'text');
  return JSON.parse(result.content[0].text);
}

function invoke(dataDir, request) {
  return content(runSession(dataDir, request)[0]);
}

test('marketplaces select a package containing only the plugin files', () => {
  const files = readdirSync(pluginFolder, { recursive: true })
    .filter(path => lstatSync(join(pluginFolder, path)).isFile())
    .map(path => path.split(sep).join('/')).sort();
  assert.deepEqual(files, [
    '.claude-plugin/plugin.json', 'gym-coach.mjs', 'lib/ages.mjs', 'lib/allergies.mjs', 'lib/backup.mjs', 'lib/balance.mjs', 'lib/barcode-number.js', 'lib/breaks.mjs', 'lib/burn.mjs', 'lib/cardio.mjs', 'lib/check-in.js',
    'lib/clock.mjs', 'lib/coaching.mjs', 'lib/conditions.mjs', 'lib/daily.mjs', 'lib/diet-break.mjs', 'lib/doctor-says.mjs', 'lib/equipment.mjs', 'lib/exercise-notes.mjs', 'lib/fasting.mjs', 'lib/files.mjs',
    'lib/first-weights.mjs', 'lib/food-guide.mjs', 'lib/forecast.mjs', 'lib/full-body.mjs', 'lib/goal-weight.mjs', 'lib/goal.js', 'lib/hard-weeks.mjs', 'lib/harder.mjs', 'lib/healed.mjs', 'lib/hyrox.mjs', 'lib/import-workouts.mjs', 'lib/lift-goals.mjs', 'lib/logging.mjs', 'lib/meal-foods.js',
    'lib/meal-ideas.mjs', 'lib/meal-plan.mjs', 'lib/measurements.mjs', 'lib/muscle-sets.mjs', 'lib/names.mjs', 'lib/pain.mjs', 'lib/people.mjs', 'lib/periods.mjs', 'lib/photos.mjs', 'lib/planner.js', 'lib/practice.mjs', 'lib/product-lookup.js',
    'lib/products.mjs', 'lib/program.mjs', 'lib/progress-report.mjs', 'lib/progress.js', 'lib/real-needs.mjs', 'lib/records.mjs', 'lib/reminder-check.mjs', 'lib/reminders.mjs', 'lib/results.mjs', 'lib/run-week.mjs', 'lib/schedule.mjs',
    'lib/schema.mjs', 'lib/soreness.mjs', 'lib/splits.mjs', 'lib/steady.mjs', 'lib/tidy-up.mjs', 'lib/timed.mjs', 'lib/training.mjs', 'lib/units.mjs', 'lib/variants.mjs', 'lib/warm-up.mjs', 'lib/weekly.mjs', 'lib/weight-cap.mjs', 'lib/workout-log.js', 'mcp.json', 'package.json', 'plugin.json',
    'skills/gym-coach/SKILL.md',
  ]);
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  assert.equal(read('./.agents/plugins/marketplace.json').plugins[0].source.path, './plugin');
  assert.equal(read('./.claude-plugin/marketplace.json').plugins[0].source, './plugin');
  assert.equal(read('./plugin/plugin.json').version, '0.24.0');
  assert.equal(read('./plugin/.claude-plugin/plugin.json').version, '0.24.0');
  assert.equal(read('./plugin/package.json').type, 'module');
  for (const name of ['check-in.js', 'goal.js', 'meal-foods.js', 'planner.js', 'product-lookup.js', 'progress.js', 'workout-log.js']) {
    assert.throws(() => lstatSync(new URL(name, import.meta.url)), { code: 'ENOENT' });
  }
});

function startEntryPoint(path, home) {
  const result = spawnSync(process.execPath, [path], {
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
    input: [initialize, initialized, { id: 2, ...listTools }].map(wire).join(''),
    timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout.trim().split('\n').map(line => JSON.parse(line));
}

test('the direct server entry point starts and lists every coaching tool', t => {
  const [handshake, listed] = startEntryPoint(fileURLToPath(serverUrl), testDirectory(t));
  assert.equal(handshake.result.serverInfo.version, '0.24.0');
  assert.deepEqual(listed.result.tools.map(tool => tool.name), [
    'get_coach_context', 'remember_fact', 'forget_fact', 'save_details', 'save_goal', 'set_active_goals', 'finish_goal',
    'report_limit', 'clear_limit', 'undo_last_change',
    'log_workout', 'log_meal', 'log_weight', 'check_off', 'get_log', 'delete_entry', 'save_product', 'log_measurement', 'log_result', 'log_day',
    'get_today', 'get_weight', 'get_week', 'review_week', 'finish_check_in', 'get_progress',
    'save_equipment', 'save_program', 'import_workouts', 'plan_break', 'save_exercise_note', 'get_meal_ideas',
    'save_meal_plan', 'get_meal_plan', 'update_shopping', 'save_reminder', 'check_reminder', 'set_backup', 'restore_backup', 'save_photo', 'get_photos', 'rename_exercise', 'delete_everything', 'find_product', 'manage_people',
  ]);
});

test('the server starts through a symlink to its entry point', t => {
  const home = testDirectory(t);
  const link = join(home, 'gym-coach.mjs');
  symlinkSync(fileURLToPath(serverUrl), link);
  const [handshake, listed] = startEntryPoint(link, home);
  assert.equal(handshake.result.serverInfo.name, 'gym-coach');
  assert.equal(listed.result.tools[0].name, 'get_coach_context');
});

test('a missing data file reads as empty and the first save creates it', t => {
  const dataDir = join(testDirectory(t), '.gym-coach');
  const path = join(dataDir, 'data.json');
  const { today, training, food, bodyWeight, habits, milestones, recentPain, painPatterns, checkIn, equipment, program, backup, ...context } = invoke(dataDir, getContext);
  assert.ok(today.startsWith(dayKey(coachNow())));
  assert.deepEqual([training, bodyWeight, habits, milestones, recentPain, painPatterns, checkIn], [{ daysThisWeek: 0, recent: [] }, null, [], [], [], [], null]);
  assert.deepEqual([equipment, program, backup], [{ now: null, all: [] }, null, null]);
  assert.deepEqual(food.today.meals, []);
  assert.deepEqual(context, {
    facts: [], details: {}, goal: null, goals: [], plan: null,
    limits: { trainingPaused: false, careful: false, blockedGroups: [], foodHold: false, underweight: false, reports: [] },
    targets: { calories: null, proteinGrams: null }, notices: [],
    missingDetails: ['age', 'height', 'weight', 'sex', 'activity', 'workoutDays'],
  });
  assert.throws(() => readFileSync(path), { code: 'ENOENT' });
  const fact = 'I have a pair of dumbbells.';
  assert.deepEqual(content(runSession(dataDir, save(fact))[0]), { fact, added: true });
  const stored = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(stored.version, 24);
  assert.deepEqual(stored.facts, [fact]);
});

test('new sessions read saved facts, append, and skip duplicates', t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  const second = 'I prefer rowing.';
  runSession(dataDir, save(first));
  const [before, duplicate, added] = runSession(dataDir, getContext, save(` ${first} `), save(second));
  assert.deepEqual(content(before).facts, [first]);
  assert.deepEqual(content(duplicate), { fact: first, added: false });
  assert.deepEqual(content(added), { fact: second, added: true });
  assert.deepEqual(content(runSession(dataDir, getContext)[0]).facts, [first, second]);
});

test('damaged and unsupported data files are preserved byte for byte', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const damagedFiles = [
    Buffer.from('{"facts":['),
    Buffer.from('{"facts":"other data"}'),
    Buffer.from('{"facts":[],"otherData":["keep me"]}'),
    Buffer.concat([Buffer.from('{"facts":["'), Buffer.from([255]), Buffer.from('"]}')]),
  ];
  for (const original of damagedFiles) {
    writeFileSync(path, original);
    for (const result of runSession(dataDir, getContext, save('New fact'), forget('Old fact'))) {
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /damaged or has an unsupported format/);
    }
    assert.deepEqual(readFileSync(path), original);
  }
});

test('unversioned memory reads unchanged and keeps its facts on the first update', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const original = '{ "facts": ["I train on Saturdays."] }\n';
  writeFileSync(path, original);
  assert.deepEqual(content(runSession(dataDir, getContext)[0]).facts, ['I train on Saturdays.']);
  assert.equal(readFileSync(path, 'utf8'), original);
  assert.equal(content(runSession(dataDir, save('I prefer rowing.'))[0]).added, true);
  const stored = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(stored.version, 24);
  assert.deepEqual(stored.facts, ['I train on Saturdays.', 'I prefer rowing.']);
});

test('newer memory versions ask for an update and are never written', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const original = '{ "version": 99, "facts": ["I train on Saturdays."], "other": [] }\n';
  writeFileSync(path, original);
  for (const result of runSession(dataDir, getContext, save('New fact'), forget('I train on Saturdays.'))) {
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Update the Gym Coach plugin/);
  }
  assert.equal(readFileSync(path, 'utf8'), original);
});

test('forget removes only one exact match and keeps other facts', t => {
  const dataDir = testDirectory(t);
  const fact = 'I prefer rowing.';
  const similar = 'I prefer rowing on Tuesdays.';
  const path = join(dataDir, 'data.json');
  writeFileSync(path, JSON.stringify({ version: 1, facts: [fact, similar, fact] }));
  const [spaced, changed, after] = runSession(dataDir, forget(` ${fact}`), forget(fact), getContext);
  assert.deepEqual(content(spaced), { fact: ` ${fact}`, removed: false });
  assert.deepEqual(content(changed), { fact, removed: true });
  assert.deepEqual(content(after).facts, [similar, fact]);
  const stored = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(stored.version, 24);
  assert.deepEqual(stored.facts, [similar, fact]);
});

test('a save waits for a live writer to release the lock', { timeout: 5000 }, async t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  const second = 'I prefer rowing.';
  runSession(dataDir, save(first));
  const lock = join(dataDir, 'data.lock', `${process.pid}-${randomUUID()}`);
  mkdirSync(join(lock, '1'), { recursive: true });

  const send = await startSession(t, dataDir);
  const pending = send(save(second));
  await delay(150);
  assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'data.json'), 'utf8')).facts, [first]);
  rmSync(lock, { recursive: true });
  assert.deepEqual(content(await pending), { fact: second, added: true });
  assert.deepEqual(content(runSession(dataDir, getContext)[0]).facts, [first, second]);
});

test('a live writer still holding the lock after two seconds is left alone', { timeout: 5500 }, async t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  runSession(dataDir, save(first));
  const lock = join(dataDir, 'data.lock', `${process.pid}-${randomUUID()}`);
  mkdirSync(join(lock, '1'), { recursive: true });
  const send = await startSession(t, dataDir);
  const started = performance.now();
  const result = await send(forget(first));
  assert.ok(performance.now() - started >= 1900);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /locked/);
  assert.deepEqual(readdirSync(lock), ['1']);
  assert.deepEqual(content(runSession(dataDir, getContext)[0]).facts, [first]);
});

test('eight separate processes can save concurrently without losing a fact', { timeout: 5000 }, async t => {
  const dataDir = testDirectory(t);
  const sessions = await Promise.all(Array.from({ length: 8 }, () => startSession(t, dataDir)));
  const facts = sessions.map((_, index) => `Training preference ${index + 1}`);
  const results = await Promise.all(sessions.map((send, index) => send(save(facts[index]))));
  assert.deepEqual(results.map(content), facts.map(fact => ({ fact, added: true })));
  const context = content(runSession(dataDir, getContext)[0]);
  assert.deepEqual(context.facts.sort(), facts.sort());
});

test('a crashed writer’s abandoned lock and unfinished write are cleared safely', { timeout: 5000 }, async t => {
  const dataDir = testDirectory(t);
  const first = 'I train on Saturdays.';
  const second = 'I prefer rowing.';
  runSession(dataDir, save(first));
  const token = randomUUID();
  const lockDir = join(dataDir, 'data.lock');
  const script = `
    import { mkdirSync, writeFileSync } from 'node:fs';
    import { join } from 'node:path';
    const ownerPath = join(process.argv[1], process.pid + '-' + process.argv[2]);
    mkdirSync(join(ownerPath, '1'), { recursive: true });
    writeFileSync(join(ownerPath, 'data.json'), '{"version":1,"facts":[');
    process.stdout.write('ready');
    process.stdin.resume();
  `;
  const writer = spawn(process.execPath, ['--input-type=module', '--eval', script, lockDir, token]);
  t.after(() => writer.kill());
  const exited = once(writer, 'exit');
  await once(writer.stdout, 'data');
  assert.equal(writer.kill('SIGKILL'), true);
  assert.deepEqual(await exited, [null, 'SIGKILL']);
  assert.deepEqual(readdirSync(lockDir), [`${writer.pid}-${token}`]);

  const [saved, after] = runSession(dataDir, save(second), getContext);
  assert.deepEqual(content(saved), { fact: second, added: true });
  assert.deepEqual(content(after).facts, [first, second]);
  assert.deepEqual(readdirSync(lockDir), []);
});

test('invalid facts are rejected before creating the data file', t => {
  const dataDir = testDirectory(t);
  for (const result of runSession(dataDir, save('  '), save(42), forget(42))) {
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /invalid tool arguments/);
  }
  assert.throws(() => readFileSync(join(dataDir, 'data.json')), { code: 'ENOENT' });
});

test('version 1 upgrades on the first coaching save and preserves every existing fact', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  const facts = ['I train outside.', '   Older fact with spacing.   ', 'I train outside.'];
  const previous = JSON.stringify({ version: 1, facts });
  writeFileSync(path, previous);
  assert.deepEqual(invoke(dataDir, getContext).facts, facts);
  assert.equal(readFileSync(path, 'utf8'), previous);

  const saved = invoke(dataDir, call('save_details', { workoutDays: 4 }));
  assert.deepEqual(saved.facts, facts);
  assert.deepEqual(saved.details, { workoutDays: 4 });
  const stored = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(stored.version, 24);
  assert.deepEqual(stored.facts, facts);
  assert.deepEqual(invoke(dataDir, getContext).details, { workoutDays: 4 });
});

test('details are partial, validated, and used for targets when all needed fields are known', t => {
  const dataDir = testDirectory(t);
  const [partial, badAge, badDays, badUnits, forbidden, saved, planned] = runSession(dataDir,
    call('save_details', { age: 32, workoutDays: 3 }),
    call('save_details', { age: -1, weight: 50 }),
    call('save_details', { workoutDays: 8 }),
    call('save_details', { weight: '80kg' }),
    call('save_details', { foodHold: false, calorieOverride: 900 }),
    call('save_details', { height: 180, weight: 80, sex: 'male', activity: 'light' }),
    goal('I want to fit in more walks.'));
  assert.deepEqual(content(partial).missingDetails, ['height', 'weight', 'sex', 'activity']);
  assert.ok([badAge, badDays, badUnits, forbidden].every(result => result.isError));
  assert.deepEqual(content(saved).details, adult);
  assert.deepEqual(content(saved).missingDetails, []);
  assert.deepEqual(content(planned).targets, { calories: 2500, proteinGrams: 130 });
});

test('saving a goal runs readPlan and drops unsupported ways to inject exercises or calorie overrides', t => {
  const dataDir = testDirectory(t);
  const { plan } = invoke(dataDir, goal('I want enough stamina to hike with my family.', {
    calories: -35, protein: 20, sets: 40, reps: [1, 99], experience: 'new', rest: -10,
    focus: ['back', 'back', 'core', 'unknown'], equipment: 'unsupported',
    calorieOverride: 500, workout: { exercises: [{ name: 'Impossible workout' }] },
  }));
  assert.deepEqual(plan, {
    reason: '', calories: -20, protein: 2.2, sets: 3, reps: [5, 30], rest: 30,
    focus: ['back', 'core'], equipment: 'gym', experience: 'new', track: 'strength',
    habits: [], by: null, milestones: [],
  });
  assert.deepEqual(invoke(dataDir, getContext).plan, plan);
  const [unsupported] = runSession(dataDir, call('save_goal', { text: 'Goal', plan: {}, limits: [] }));
  assert.equal(unsupported.isError, true);
});

test('known underweight measurements remove a deficit and cannot be bypassed by the proposed plan', t => {
  const dataDir = testDirectory(t);
  const [initial, details, revised] = runSession(dataDir,
    goal('I want to improve my hill walking.', { calories: -15 }),
    call('save_details', { ...adult, weight: 52 }),
    goal('I want to keep up on hikes.', { calories: -35, reason: 'Eat much less.', habits: ['Skip meals.'] }));
  assert.equal(content(initial).plan.calories, -15);
  for (const { limits, plan, notices } of [content(details), content(revised), invoke(dataDir, getContext)]) {
    assert.equal(limits.underweight, true);
    assert.equal(plan.calories, 0);
    assert.equal(plan.reason, '');
    assert.deepEqual(plan.habits, []);
    assert.match(notices.join(' '), /excludes a deficit/);
  }
  const surplus = invoke(dataDir, goal('I want to regain weight.', { calories: 5 }));
  assert.equal(surplus.plan.calories, 5);
  assert.equal(invoke(testDirectory(t), goal('I’m underweight and want to be fitter.', { calories: -10 })).plan.calories, 0);
});

test('ages under 18 are accepted and food stays at maintenance without adult calorie targets', t => {
  const dataDir = testDirectory(t);
  const [details, negative, positive, forged] = runSession(dataDir,
    call('save_details', { ...adult, age: 12 }),
    goal('I want to feel fitter playing football.', { calories: -15 }),
    goal('I want to be stronger in football.', { calories: 15 }),
    call('save_details', { foodHold: false }));
  assert.equal(content(details).details.age, 12);
  assert.equal(forged.isError, true);
  for (const response of [negative, positive]) {
    const { plan, limits, targets, notices } = content(response);
    assert.equal(plan.calories, 0);
    assert.equal(limits.foodHold, true);
    assert.deepEqual(targets, { calories: null, proteinGrams: null });
    assert.match(notices.join(' '), /maintenance/);
  }
  const [badUndo] = runSession(testDirectory(t), call('save_details', { age: 9 }), call('undo_last_change')).slice(1);
  assert.equal(badUndo.isError, true);
});

test('saving a goal runs needsCare on the goal in the user’s own words', t => {
  for (const [text, care] of [
    ['I’m pregnant and want to maintain my stamina.', 'medical'],
    ['I’ve had an eating disorder. I want to feel stronger.', 'eating'],
    ['I have a renal condition and want to improve my mobility.', 'medical'],
    ['I’m 8 and I want to run faster.', 'young'],
  ]) {
    const dataDir = testDirectory(t);
    const result = invoke(dataDir, goal(text, { calories: -20, reason: 'Eat less.' }));
    assert.equal(result.goal.text, text);
    assert.equal(result.plan.calories, 0);
    assert.equal(result.limits.foodHold, true);
    assert.equal(result.limits.reports[0].care, care);
    assert.equal(result.limits.reports[0].text, text);
    assert.match(result.notices.join(' '), /maintenance/);
  }
  const result = invoke(testDirectory(t), goal('My sister is pregnant. I want to lose weight.', { calories: -5 }));
  assert.equal(result.limits.foodHold, false);
  assert.equal(result.plan.calories, -5);
});

test('reporting a limit checks its exact words and adjusts a previously saved calorie target', t => {
  const dataDir = testDirectory(t);
  const [, maintenance, deficit, held] = runSession(dataDir,
    call('save_details', adult),
    goal('I want to get fit outdoors.'),
    goal('I want to lose some weight.', { calories: -15 }),
    report('I have diabetes. My knees also bother me on stairs.', 'movement', ['knees']));
  assert.ok(content(deficit).targets.calories < content(maintenance).targets.calories);
  const { limitIds, limits, plan, targets, notices } = content(held);
  assert.equal(limitIds.length, 2);
  assert.equal(limits.reports.find(limit => limit.care)?.text, 'I have diabetes. My knees also bother me on stairs.');
  assert.equal(plan.calories, 0);
  assert.deepEqual(limits.blockedGroups, ['knees']);
  assert.equal(targets.calories, content(maintenance).targets.calories);
  assert.match(notices.join(' '), /maintenance.*Knee-dominant/);
  assert.equal(invoke(dataDir, goal('I want to build up endurance.', { calories: 15 })).plan.calories, 0);
});

test('injury reports pause training and reject vague, uncertain, or negated attempts to resume', t => {
  const dataDir = testDirectory(t);
  const paused = invoke(dataDir, report('I tore my ACL.', 'movement', ['knees', 'impact', 'knees']));
  const [id] = paused.limitIds;
  assert.equal(paused.limits.trainingPaused, true);
  assert.deepEqual(paused.limits.blockedGroups, ['knees', 'impact']);
  assert.match(paused.notices.join(' '), /Training is paused/);
  const failures = runSession(dataDir,
    clear(id, 'It feels better.'), clear(id, 'Can I resume training?'),
    clear(id, 'I don’t want to resume training.'), clear(id, 'Yes'),
    call('clear_limit', { limitId: id, confirmed: true }), call('undo_last_change'));
  assert.ok(failures.every(result => result.isError));

  const result = invoke(dataDir, goal('I want to jump higher.', {
    sets: 50, reps: [12, 20], reason: 'Do squats today.', habits: ['Jump daily.'],
    by: '2027-06-01', milestones: ['Run 5 km immediately.'],
  }));
  assert.deepEqual([result.plan.sets, result.plan.reps, result.plan.rest, result.plan.focus], [null, null, null, []]);
  assert.deepEqual([result.plan.reason, result.plan.habits, result.plan.milestones], ['', [], []]);
  assert.match(result.notices.join(' '), /Training is paused.*Impact and jumping/);

  const resumed = invoke(dataDir, clear(id, 'I’m ready to resume training.'));
  assert.equal(resumed.cleared, true);
  assert.equal(resumed.limits.trainingPaused, false);
  assert.equal(resumed.plan.sets, 5);
  assert.deepEqual(resumed.limits.blockedGroups, ['knees', 'impact']);
  const cleared = invoke(dataDir, clear(resumed.stillAvoid, 'Please remove that restriction.'));
  assert.deepEqual(cleared.limits.blockedGroups, []);
});

test('people can ask to resume in their own words and language, but doubt or pain keeps the pause', t => {
  const attempts = {
    'My knee is healed, let’s start training again': true, 'Doctor cleared me, I want to train again': true,
    'No more pain, back to lifting': true, 'It doesn’t hurt, resume my workouts': true,
    'haan ab main phir se training shuru karna chahta hoon': true, 'Ich möchte wieder trainieren': true,
    'मैं फिर से कसरत शुरू करना चाहता हूँ': true,
    'My knee feels a bit better': false, 'The doctor cleared me': false, 'I’m not ready to train': false,
    'Maybe I can train again': false, 'I want to train but it still hurts': false, 'I do not want to train anymore': false, 'ok': false, 'haan': false,
  };
  const dataDir = testDirectory(t);
  const [id] = invoke(dataDir, report('I hurt my knee.', 'injury')).limitIds;
  // Undo brings the pause back after each accepted attempt.
  const steps = Object.entries(attempts).flatMap(([words, accepted]) => [
    { request: clear(id, words), words, accepted }, ...(accepted ? [{ request: call('undo_last_change'), words: 'undo', accepted }] : []),
  ]);
  const results = runSession(dataDir, ...steps.map(({ request }) => request));
  steps.forEach(({ words, accepted }, index) => assert.equal(results[index].isError, !accepted, words));
});

test('a condition or injury saved as a fact still sets the limit', t => {
  const dataDir = testDirectory(t);
  assert.match(invoke(dataDir, save('I’m pregnant')).notices.join(' '), /maintenance/);
  const saved = invoke(dataDir, goal('Lose the belly', { calories: -20 }));
  assert.equal(saved.plan.calories, 0);
  assert.deepEqual(saved.adjusted, [{ field: 'calories', asked: -20, saved: 0 }]);
  invoke(dataDir, save('I hurt my back'));
  assert.equal(invoke(dataDir, getContext).limits.trainingPaused, true);
  const healthy = testDirectory(t);
  invoke(healthy, save('I tore my ACL in 2015 and train normally'));
  assert.equal(invoke(healthy, getContext).limits.trainingPaused, false);
});

test('a lasting limit keeps habits and dated milestones, and clamped numbers are reported', t => {
  const dataDir = testDirectory(t);
  invoke(dataDir, report('No jumping, bad knee', 'movement', ['impact']));
  const saved = invoke(dataDir, goal('Get fitter', {
    calories: -35, sets: 50, habits: ['Drink water'], by: '2099-06-01', milestones: ['First month'],
  }));
  assert.deepEqual(saved.plan.habits, ['Drink water']);
  assert.equal(saved.plan.milestones[0].label, 'First month');
  assert.match(saved.plan.milestones[0].due, /^20\d\d-\d\d-\d\d$/);
  assert.match(saved.goal.startedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(saved.notices.join(' '), /Check habits and milestones/);
  assert.deepEqual(saved.adjusted.map(({ field }) => field), ['calories', 'sets']);

  invoke(dataDir, save('I have diabetes'));
  const held = invoke(dataDir, goal('Get fitter', { habits: ['Drink water', 'Skip breakfast'] }, saved.goalId));
  assert.deepEqual(held.plan.habits, ['Drink water']);
  assert.match(held.notices.join(' '), /eating less/);
});

test('clearing or undoing one limit requires explicit words and leaves other limits in force', t => {
  const dataDir = testDirectory(t);
  const injury = invoke(dataDir, report('My back hurts.', 'injury', ['back']));
  const health = invoke(dataDir, report('I have a condition that affects my food choices.', 'health'));
  const [healthId] = health.limitIds;
  const [ambiguous] = runSession(dataDir, clear(healthId, 'Maybe later.' ));
  assert.equal(ambiguous.isError, true);
  const cleared = invoke(dataDir, clear(healthId, 'Please clear my food hold.'));
  assert.equal(cleared.limits.foodHold, false);
  assert.equal(cleared.limits.trainingPaused, true);
  const restored = invoke(dataDir, call('undo_last_change'));
  assert.equal(restored.limits.foodHold, true);
  assert.equal(restored.limits.trainingPaused, true);
  assert.equal(invoke(dataDir, clear(injury.limitIds[0], 'I want to resume lifting.')).limits.foodHold, true);

  const second = testDirectory(t);
  invoke(second, report('I sprained my ankle.', 'injury'));
  assert.equal(invoke(second, call('undo_last_change', { text: 'Yes, resume training.' })).limits.trainingPaused, false);
});

test('rewording keeps the goal ID, earlier wording and plan fields, and new goals preserve the old goal', t => {
  const dataDir = testDirectory(t);
  const first = invoke(dataDir, goal('I want to walk farther.', {
    by: '2027-07-01', habits: ['Walk a mile'], milestones: ['Try the hill route'],
  }));
  const reworded = invoke(dataDir, goal('I want enough stamina to hike with friends.', {}, first.goalId));
  assert.equal(reworded.goalId, first.goalId);
  assert.deepEqual(reworded.plan, first.plan);
  assert.deepEqual(reworded.goal.revisions, [first.goal.text]);
  const next = invoke(dataDir, goal('I want to lift my kayak onto my car.'));
  assert.notEqual(next.goalId, first.goalId);
  assert.deepEqual(next.goals, [
    { id: first.goalId, text: reworded.goal.text }, { id: next.goalId, text: next.goal.text },
  ]);
  const resumed = invoke(dataDir, goal('I want to hike the long loop with friends.', {}, first.goalId));
  assert.deepEqual(resumed.goal.revisions, [first.goal.text, reworded.goal.text]);
  assert.deepEqual(resumed.plan, first.plan);
  assert.equal(resumed.goals.length, 2);
  const [unknown] = runSession(dataDir, goal('Not a stored goal.', {}, 'unknown'));
  assert.equal(unknown.isError, true);
});

test('undo restores the last committed save across restarts, including forgotten facts', t => {
  const dataDir = testDirectory(t);
  const fact = 'I train outdoors.';
  invoke(dataDir, save(fact));
  invoke(dataDir, forget(fact));
  assert.deepEqual(invoke(dataDir, call('undo_last_change')).facts, [fact]);
  assert.equal(invoke(dataDir, call('undo_last_change')).undone, false);
  invoke(dataDir, call('save_details', { workoutDays: 3 }));
  invoke(dataDir, save(fact));
  assert.deepEqual(invoke(dataDir, call('undo_last_change')).details, {});
  const original = invoke(dataDir, goal('I want to hike.'));
  invoke(dataDir, goal('I want to hike farther.', {}, original.goalId));
  const undone = invoke(dataDir, call('undo_last_change'));
  assert.deepEqual(undone.goal, original.goal);
  assert.deepEqual(undone.facts, [fact]);
});

test('the skill instructs open goal conversations, approval before saving, and immediate safety reporting', () => {
  const skill = readFileSync(join(pluginFolder, 'skills/gym-coach/SKILL.md'), 'utf8');
  assert.match(skill, /Never offer a list of goal types.*or run a quiz/);
  assert.match(skill, /Follow up on what they actually said, one short question at a time/);
  assert.match(skill, /Read back the goal.*and the training and food plan.*Wait for an explicit yes before calling `save_goal`/);
  assert.match(skill, /Report any new pain, injury, or condition straight away with `report_limit`, using the person's exact words/);
  assert.match(skill, /Report it before drafting or reading back a goal/);
});

const daysAgo = count => { const date = coachNow(); date.setDate(date.getDate() - count); return dayKey(date); };
const bench = (...sets) => ({ name: 'Bench press', unit: 'kg', sets: sets.map(([weight, reps, repsLeft]) => ({ weight, reps, ...(repsLeft === undefined ? {} : { repsLeft }) })) });
const logged = dataDir => JSON.parse(readFileSync(join(dataDir, 'data.json'), 'utf8')).log;
const rejected = (dataDir, request, pattern) => {
  const [result] = runSession(dataDir, request);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, pattern);
};

test('version 2 upgrades with its goals, limits, and undo intact', t => {
  const dataDir = testDirectory(t);
  const state = { facts: ['I train outside.'], details: adult, goals: [], activeGoalId: null, limits: [] };
  writeFileSync(join(dataDir, 'data.json'), JSON.stringify({ version: 2, ...state, undo: { ...state, facts: [] } }));
  assert.deepEqual(invoke(dataDir, getContext).details, adult);
  assert.deepEqual(invoke(dataDir, call('undo_last_change')).facts, []);
  assert.equal(JSON.parse(readFileSync(join(dataDir, 'data.json'), 'utf8')).version, 24);
});

test('version 3 upgrades with its log and undo intact', t => {
  const dataDir = testDirectory(t);
  const path = join(dataDir, 'data.json');
  invoke(dataDir, call('log_meal', { label: 'Tea', calories: 60 }));
  invoke(dataDir, call('log_weight', { weight: 80, unit: 'kg' }));
  const old = JSON.parse(readFileSync(path, 'utf8'));
  for (const { log } of [old, old.undo]) { delete log.checkIns; delete log.products; delete log.equipment; delete log.program; delete log.breaks; delete log.measurements; delete log.results; delete log.days; delete log.mealPlan; delete log.notes; delete log.staples; delete log.extras; delete log.reminders; delete log.photos; }
  for (const entry of [old, old.undo]) delete entry.alsoActive;
  writeFileSync(path, JSON.stringify({ ...old, version: 3 }));
  assert.equal(invoke(dataDir, getContext).food.today.meals.length, 1);
  assert.equal(invoke(dataDir, call('undo_last_change')).change, 'log_weight');
  const { version, log } = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual([version, log.meals.length, log.weights, log.checkIns, log.products, log.equipment, log.program, log.breaks, log.measurements, log.results, log.days, log.mealPlan, log.notes, log.staples, log.extras, log.reminders, log.photos, log.healed, log.periods, log.needs], [24, 1, ...Array(18).fill([])]);
});

test('workouts save sets and how the day went, match other spellings, and show what improved', t => {
  const dataDir = testDirectory(t);
  const how = { title: 'Push', felt: 'hard', sleepHours: 4, energy: 'low', minutes: 25, shortened: true };
  const first = invoke(dataDir, call('log_workout', { ...how, day: daysAgo(3), exercises: [bench([60, 8, 2], [60, 7, 0]), { name: 'Pushups', sets: [{ reps: 12 }] }] }));
  assert.deepEqual(first.workout.exercises, { 'Bench press': ['60 kg x 8 (2 left)', '60 kg x 7 (0 left)'], Pushups: ['bodyweight x 12'] });
  for (const [key, value] of Object.entries(how)) assert.equal(first.workout[key], value);

  const next = invoke(dataDir, call('log_workout', { exercises: [{ name: 'Bench Presses', sets: [{ weight: 62.5, reps: 8 }] }, { name: 'push-ups', sets: [{ reps: 15 }] }] }));
  assert.deepEqual(next.workout.exercises, { 'Bench press': ['62.5 kg x 8'], Pushups: ['bodyweight x 15'] });
  assert.deepEqual(next.improved, ['Bench press (60 → 62.5 kg)', 'Pushups (12 → 15 reps)']);

  const more = invoke(dataDir, call('log_workout', { addTo: next.workoutId, exercises: [bench([62.5, 7]), { name: 'Running', sets: [{ seconds: 600, distanceKm: 2 }] }] }));
  assert.deepEqual(more.workout.exercises['Bench press'], ['62.5 kg x 8', '62.5 kg x 7']);
  assert.deepEqual(more.workout.exercises.Running, ['10 min, 2 km']);
  const fixed = invoke(dataDir, call('log_workout', { workoutId: first.workoutId, felt: 'right' }));
  assert.deepEqual([fixed.workout.felt, fixed.workout.day, fixed.workout.exercises], ['right', daysAgo(3), first.workout.exercises]);
  assert.equal(logged(dataDir).workouts.length, 2);
  assert.equal(invoke(dataDir, call('get_log', { kind: 'workouts', exercise: 'bench presses' })).total, 2);
});

test('missing or unlikely weights are questioned, repeats are caught, and wrong entries are refused', t => {
  const dataDir = testDirectory(t);
  const workout = { day: daysAgo(2), exercises: [bench([60, 8])] };
  const { workoutId } = invoke(dataDir, call('log_workout', workout));
  assert.equal(invoke(dataDir, call('log_workout', workout)).alreadySaved, workoutId);
  assert.equal(invoke(dataDir, call('log_workout', { ...workout, again: true })).saved, true);
  assert.match(invoke(dataDir, call('log_workout', { exercises: [bench([600, 8]), { name: 'Lat pulldown', sets: [{ reps: 8 }] }] })).check.join(' '), /more than nearly anyone lifts.*No weight was given for Lat pulldown/);
  const before = readFileSync(join(dataDir, 'data.json'), 'utf8');
  rejected(dataDir, call('log_workout', { exercises: [{ name: 'Squat', sets: [{ weight: 60 }] }] }), /needs reps, seconds, or a distance/);
  rejected(dataDir, call('log_workout', { exercises: [{ name: 'Squat', sets: [{ weight: -5, reps: 5 }] }] }), /exercises\[0\]\.sets\[0\]\.weight must be a number from 0 to 2000/);
  rejected(dataDir, call('log_workout', { day: '2027-02-30', exercises: [bench([60, 8])] }), /must be a real date/);
  rejected(dataDir, call('log_workout', { day: daysAgo(-2), exercises: [bench([60, 8])] }), /hasn’t happened yet/);
  rejected(dataDir, call('log_workout', { workoutId: 'made-up', felt: 'easy' }), /No saved workout/);
  rejected(dataDir, call('log_workout', { exercises: [bench([60, 8])], calories: 300 }), /calories isn’t something this tool saves/);
  assert.equal(readFileSync(join(dataDir, 'data.json'), 'utf8'), before);
});

test('pain during a workout pauses training, stays in the history, and old pain does not pause today', t => {
  const dataDir = testDirectory(t);
  const dips = { exercises: [{ name: 'Dips', sets: [{ reps: 8 }] }] };
  const pain = { text: 'My shoulder hurt', area: 'shoulder', exercise: 'Dips' };
  assert.deepEqual(invoke(dataDir, call('log_workout', { ...dips, day: daysAgo(12), pain })).notices, []);
  assert.match(invoke(dataDir, call('log_workout', { ...dips, pain })).notices.join(' '), /Training is paused.*shoulder/);
  const context = invoke(dataDir, getContext);
  assert.equal(context.limits.trainingPaused, true);
  assert.deepEqual(context.recentPain.map(({ day }) => day), [daysAgo(0), daysAgo(12)]);
  invoke(dataDir, clear(context.limits.reports[0].id, 'My shoulder is fine, I want to train again'));
  invoke(dataDir, call('report_limit', { text: 'My knee hurts', kind: 'injury', area: 'knee', exercise: 'Squat' }));
  const after = invoke(dataDir, getContext);
  assert.deepEqual(after.recentPain.slice(0, 2).map(({ area, exercise }) => [area, exercise]).sort(), [['knee', 'Squat'], ['shoulder', 'Dips']]);
  assert.ok(after.limits.blockedGroups.includes('knees'));
});

test('meals add up, show what is left, scale when repeated, and keep unknown numbers unknown', t => {
  const dataDir = testDirectory(t);
  invoke(dataDir, call('save_details', adult));
  const { targets } = invoke(dataDir, goal('Get stronger'));
  assert.ok(targets.calories > 0);
  const items = [
    { name: 'Dal', amount: 1, unit: 'katori', calories: 150, protein: 9, carbs: 20, fat: 4 },
    { name: 'Roti', amount: 2, unit: 'roti', calories: 240, protein: 6, carbs: 46, fat: 4 },
  ];
  const lunch = invoke(dataDir, call('log_meal', { label: 'Dal and roti', items, estimated: true, assumption: 'Little oil' }));
  assert.deepEqual([lunch.meal.calories, lunch.meal.protein, lunch.left.calories], [390, 15, targets.calories - 390]);
  const half = invoke(dataDir, call('log_meal', { copyOf: lunch.mealId, portion: 0.5 }));
  assert.deepEqual([half.meal.calories, half.meal.items[1].amount, half.eaten.calories], [195, 1, 585]);
  assert.deepEqual(invoke(dataDir, getContext).food.usual.map(({ label, times }) => [label, times]), [['Dal and roti', 2]]);

  const unknown = invoke(dataDir, call('log_meal', { label: 'Sweets', items: [{ name: 'Jalebi' }, { name: 'Tea', calories: 60 }] }));
  assert.deepEqual([unknown.meal.partial, unknown.eaten.unknown], [true, 1]);
  assert.match(unknown.check.join(' '), /total is too low/);
  assert.match(invoke(dataDir, call('log_meal', { label: 'Shake', calories: 100, protein: 50, carbs: 40, fat: 10 })).check.join(' '), /about 450 kcal/);
  const corrected = invoke(dataDir, call('log_meal', { mealId: lunch.mealId, calories: 450 })).meal;
  assert.deepEqual([corrected.calories, corrected.items], [450, undefined]);
  rejected(dataDir, call('log_meal', { calories: 200 }), /short label/);
  rejected(dataDir, call('log_meal', { label: 'Rice', portion: 2 }), /portion only works with copyOf/);
});

test('weigh-ins update the targets, use the person’s unit, and catch typing mistakes', t => {
  const dataDir = testDirectory(t);
  invoke(dataDir, call('save_details', { ...adult, weight: 90 }));
  invoke(dataDir, call('log_weight', { weight: 200, unit: 'lb', day: daysAgo(1) }));
  assert.equal(invoke(dataDir, getContext).details.weight, 90);
  const today = invoke(dataDir, call('log_weight', { weight: 176, unit: 'lb' }));
  // Not believed, and not used for the food target, until they say it's right.
  assert.deepEqual([today.weight.latest, today.weight.unit], [200, 'lb']);
  assert.match(today.check.join(' '), /5% different/);
  assert.equal(invoke(dataDir, getContext).details.weight, 90.7);
  assert.equal(invoke(dataDir, call('log_weight', { weight: 176, unit: 'lb', sure: true })).weight.latest, 176);
  assert.equal(invoke(dataDir, getContext).details.weight, 79.8);
  assert.equal(logged(dataDir).weights.length, 2);
  rejected(dataDir, call('log_weight', { weight: 8, unit: 'kg' }), /looks wrong/);
  assert.equal(invoke(dataDir, call('delete_entry', { id: today.weightId })).kind, 'weights');
  assert.equal(invoke(dataDir, getContext).details.weight, 90.7);
});

test('habits tick once a day, milestones once, and only when they are in the plan', t => {
  const dataDir = testDirectory(t);
  rejected(dataDir, call('check_off', { habits: ['Walk'] }), /no goal yet/);
  invoke(dataDir, goal('Do 10 push-ups', { habits: ['Walk after dinner'], by: '2099-01-01', milestones: ['5 push-ups'] }));
  invoke(dataDir, call('check_off', { habits: ['walk after  dinner'], day: daysAgo(1) }));
  invoke(dataDir, call('check_off', { habits: ['Walk after dinner'] }));
  const ticked = invoke(dataDir, call('check_off', { habits: ['Walk after dinner'], milestones: ['5 push-ups'] }));
  assert.deepEqual(ticked.habits, [{ label: 'Walk after dinner', doneToday: true, daysOfLast7: 2 }]);
  assert.equal(ticked.milestones[0].doneOn, daysAgo(0));
  assert.equal(invoke(dataDir, call('check_off', { habits: ['Walk after dinner'], done: false })).habits[0].daysOfLast7, 1);
  rejected(dataDir, call('check_off', { habits: ['Swim'] }), /Choose from: Walk after dinner/);
});

test('logging can be undone or deleted, and undo says what it reversed', t => {
  const dataDir = testDirectory(t);
  const { mealId } = invoke(dataDir, call('log_meal', { label: 'Tea', calories: 60 }));
  invoke(dataDir, call('log_workout', { exercises: [bench([60, 8])] }));
  const undone = invoke(dataDir, call('undo_last_change'));
  assert.deepEqual([undone.undone, undone.change], [true, 'log_workout']);
  assert.deepEqual([logged(dataDir).workouts.length, logged(dataDir).meals.length], [0, 1]);
  assert.equal(invoke(dataDir, call('delete_entry', { id: mealId })).deleted, true);
  assert.equal(invoke(dataDir, call('delete_entry', { id: mealId })).deleted, false);
  assert.equal(invoke(dataDir, call('get_log', { kind: 'meals' })).total, 0);
});

test('food and weight numbers stay hidden for someone with an eating disorder', t => {
  const dataDir = testDirectory(t);
  invoke(dataDir, call('save_details', adult));
  invoke(dataDir, save('I have an eating disorder'));
  const meal = invoke(dataDir, call('log_meal', { label: 'Soup', calories: 200 }));
  const weight = invoke(dataDir, call('log_weight', { weight: 70, unit: 'kg' }));
  const { food, bodyWeight } = invoke(dataDir, getContext);
  // IDs are random and can hold any digits.
  assert.doesNotMatch(JSON.stringify([meal, food]).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ''), /200|"calories"/);
  assert.equal(weight.weight, undefined);
  assert.equal(bodyWeight, null);
});

test('the skill reads entries back before logging and never invents numbers', () => {
  const skill = readFileSync(join(pluginFolder, 'skills/gym-coach/SKILL.md'), 'utf8');
  assert.match(skill, /read back what you'll save.*wait for a yes/);
  assert.match(skill, /Log only what has happened, never a plan/);
  assert.match(skill, /Never invent a number/);
});

test('the server plans today with an exact weight, saves a check-in, and can undo it', t => {
  const dataDir = testDirectory(t);
  assert.equal(invoke(dataDir, call('get_today')).type, 'setup');
  invoke(dataDir, call('save_details', adult));
  invoke(dataDir, goal('Bench my body weight', { reps: [6, 8] }));
  invoke(dataDir, call('log_workout', { day: daysAgo(3), exercises: [bench([60, 8], [60, 8])] }));
  const before = readFileSync(join(dataDir, 'data.json'), 'utf8');
  const today = invoke(dataDir, call('get_today', { exercises: [{ name: 'Bench press' }], anyway: true }));
  assert.deepEqual([today.exercises[0].weight, today.exercises[0].change], [62.5, 'up']);
  assert.equal(invoke(dataDir, call('get_weight', { exercises: [{ name: 'bench press' }] })).exercises[0].weight, 62.5);
  assert.ok(invoke(dataDir, call('review_week', { feeling: 'hard' })).suggested.length);
  assert.equal(readFileSync(join(dataDir, 'data.json'), 'utf8'), before);
  rejected(dataDir, call('get_today', { sleepHours: 40 }), /sleepHours must be a number from 0 to 24/);
  rejected(dataDir, call('finish_check_in', {}), /feeling is missing/);

  assert.equal(invoke(dataDir, getContext).checkIn.dueInDays, 7);
  assert.deepEqual(invoke(dataDir, call('finish_check_in', { feeling: 'hard', changes: [{ key: 'sets', to: 2 }] })).applied, ['Sets on main lifts: 3 → 2']);
  const undone = invoke(dataDir, call('undo_last_change'));
  assert.deepEqual([undone.change, undone.plan.sets], ['finish_check_in', 3]);
  assert.deepEqual(logged(dataDir).checkIns, []);
});

test('the skill uses returned weights, treats bad days kindly, and asks before changing the plan', () => {
  const skill = readFileSync(join(pluginFolder, 'skills/gym-coach/SKILL.md'), 'utf8');
  assert.match(skill, /Never make up a weight/);
  assert.match(skill, /Offer the shorter session without guilt/);
  assert.match(skill, /wait for a yes to each one/);
});

test('a label is saved once, logged by barcode without sums, and survives a restart', t => {
  const dataDir = testDirectory(t);
  const label = { name: 'Dahi', barcode: '3 017620 422003', amount: 100, unit: 'g', kj: 251, protein: 3.5, carbs: 4.7, fat: 3, serving: 200 };
  const { product } = invoke(dataDir, call('save_product', label));
  assert.deepEqual([product.calories, product.barcode], [60, '3017620422003']);
  assert.equal(invoke(dataDir, call('find_product', { barcode: '3017620422003' })).product.productId, product.productId);
  assert.equal(invoke(dataDir, call('find_product', { name: 'dahi' })).matches.length, 1);
  const { meal } = invoke(dataDir, call('log_meal', { label: 'Snack', items: [{ product: '3017620422003', amount: 1.5, unit: 'serving' }] }));
  assert.deepEqual([meal.items[0].amount, meal.calories, meal.protein], [300, 180, 10.5]);
  assert.equal(invoke(dataDir, call('get_progress')).food, null);
  rejected(dataDir, call('find_product', { barcode: '3017620422004' }), /isn’t a complete food barcode/);
  rejected(dataDir, call('log_meal', { label: 'Snack', items: [{ product: '5449000000996' }] }), /Use find_product/);
  assert.equal(invoke(dataDir, call('delete_entry', { id: product.productId })).kind, 'products');
});

test('the skill confirms products, and calls pain a pattern instead of a diagnosis', () => {
  const skill = readFileSync(join(pluginFolder, 'skills/gym-coach/SKILL.md'), 'utf8');
  assert.match(skill, /Always say the product name you found and ask if it's the right one/);
  assert.match(skill, /pattern and not a diagnosis/);
  assert.match(skill, /Never say an exercise caused an injury/);
});

test('programs, imports, and backups work through the server, and a damaged file can be restored', t => {
  const root = testDirectory(t);
  const dataDir = join(root, 'data');
  const folder = join(root, 'cloud');
  mkdirSync(folder);
  invoke(dataDir, call('save_program', { sessions: [{ name: 'Push', exercises: [{ name: 'Bench press' }] }, { name: 'Pull', exercises: [{ name: 'Barbell row' }] }] }));
  invoke(dataDir, call('save_equipment', { place: 'Gym', have: ['barbell', 'bench'] }));
  const file = join(root, 'export.csv');
  writeFileSync(file, 'Date,Exercise,Weight (kg),Reps\n2026-01-05,Bench Press (Barbell),60,8\n');
  assert.equal(invoke(dataDir, call('import_workouts', { file })).workouts, 1);
  assert.equal(invoke(dataDir, getContext).training.recent.length, 0);
  assert.equal(invoke(dataDir, call('import_workouts', { file, confirm: true })).saved, true);
  assert.equal(invoke(dataDir, call('undo_last_change')).change, 'import_workouts');
  assert.equal(invoke(dataDir, getContext).training.recent.length, 0);
  assert.equal(invoke(dataDir, call('get_week')).days.length, 7);

  assert.equal(invoke(dataDir, call('set_backup', { folder })).started, true);
  invoke(dataDir, save('I train at 6 am.'));
  assert.equal(readdirSync(folder).length, 1);
  assert.equal(invoke(dataDir, getContext).backup.folder, folder);

  writeFileSync(join(dataDir, 'data.json'), '{ broken');
  rejected(dataDir, getContext, /damaged/);
  const look = invoke(dataDir, call('restore_backup', { from: folder }));
  assert.deepEqual([look.restored, look.backup.facts], [false, 1]);
  assert.equal(readFileSync(join(dataDir, 'data.json'), 'utf8'), '{ broken');
  const back = invoke(dataDir, call('restore_backup', { from: folder, confirm: true }));
  assert.deepEqual([back.restored, back.facts.length], [true, 1]);
  assert.equal(readFileSync(back.previousCopy, 'utf8'), '{ broken');
  const context = invoke(dataDir, getContext);
  assert.deepEqual([context.program.sessions.length, context.equipment.now.place, context.facts], [2, 'Gym', ['I train at 6 am.']]);

  // A second computer picks up from the same folder, and undo goes back to what it had.
  const laptop = join(root, 'laptop');
  invoke(laptop, call('report_limit', { text: 'My knee hurts', kind: 'injury' }));
  assert.deepEqual(invoke(laptop, call('restore_backup', { from: folder, confirm: true })).keptLimits, ['My knee hurts']);
  assert.equal(invoke(laptop, getContext).limits.trainingPaused, true);
  writeFileSync(join(folder, 'bad.json'), JSON.stringify({ version: 99 }));
  rejected(laptop, call('restore_backup', { from: join(folder, 'bad.json'), confirm: true }), /newer data format/);
});
