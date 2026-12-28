// More kinds of people: health that stops training, teenagers, own food numbers, runners, splits, two gyms, photos, and tidying up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setBackup } from './plugin/lib/backup.mjs';
import { cardioBurn } from './plugin/lib/burn.mjs';
import { changeCoaching, coachingContext, emptyState, validState } from './plugin/lib/coaching.mjs';
import { saveEquipment } from './plugin/lib/equipment.mjs';
import { changeLog, emptyLog, validLog } from './plugin/lib/logging.mjs';
import { getPhotos, savePhoto, undonePhoto } from './plugin/lib/photos.mjs';
import { dayFromNumber, dayNumber } from './plugin/lib/progress.js';
import { deleteEverything, renameExercise } from './plugin/lib/tidy-up.mjs';
import { getToday, getWeek, getWeight } from './plugin/lib/training.mjs';
import { inMiles } from './plugin/lib/units.mjs';
import { getReview } from './plugin/lib/weekly.mjs';

// A Monday. Days count from here.
const start = dayNumber('2027-03-01');
const key = day => dayFromNumber(start + day);
const at = day => { const [year, month, date] = key(day).split('-').map(Number); return new Date(year, month - 1, date, 12); };
const adult = { age: 30, height: 178, weight: 80, sex: 'male', activity: 'light', workoutDays: 3 };

function person(details = {}, text = 'Get stronger', plan = {}) {
  const state = { ...emptyState(), log: emptyLog() };
  changeCoaching(state, 'save_details', { ...adult, ...details });
  changeCoaching(state, 'save_goal', { text, plan });
  return state;
}
const valid = state => { const { log, ...coaching } = JSON.parse(JSON.stringify(state)); assert.ok(validState(coaching)); assert.ok(validLog(log)); };
const sets = (name, weight, reps, more = {}) => ({ name, unit: 'kg', sets: reps.map(count => ({ weight, reps: count, ...more })) });
const log = (state, day, exercises, more = {}) => changeLog(state, 'log_workout', { day: key(day), exercises, ...more }, at(day));
const run = (km, minutes, kind) => ({ name: 'Running', ...(kind ? { run: kind } : {}), sets: [{ distanceKm: km, seconds: Math.round(minutes * 60) }] });
const next = (state, name, day = 0, args = {}) => getWeight(state, { exercises: [{ name }], ...args }, at(day)).exercises[0];
const titles = (state, days) => {
  const seen = [];
  for (let day = 0; day < days; day += 1) {
    const today = getToday(state, {}, at(day));
    if (today.type !== 'train') continue;
    seen.push(today.title);
    log(state, day, today.exercises.map(({ exercise, sets: count, reps }) => sets(exercise, 20, Array(count ?? 3).fill(parseInt(reps, 10) || 8))), { title: today.logWith?.title ?? today.title });
  }
  return seen;
};

test('a concussion, a clot, or cancer treatment waits for a doctor, and long Covid keeps sessions small', () => {
  for (const condition of ['concussion', 'blood clot', 'cancer treatment']) {
    const state = person();
    changeCoaching(state, 'report_limit', { kind: 'condition', text: 'My doctor told me', condition });
    assert.notEqual(getToday(state, {}, at(0)).type, 'train', condition);
    valid(state);
  }
  const tired = person();
  changeCoaching(tired, 'report_limit', { kind: 'condition', text: 'I have long Covid' });
  const today = getToday(tired, { anyway: true }, at(0));
  assert.ok(today.exercises.length <= 4 && today.exercises.every(({ sets: count }) => count <= 2));
  const eating = person({}, 'Lose fat', { calories: -15 });
  changeCoaching(eating, 'report_limit', { kind: 'health', text: 'I make myself throw up after meals' });
  assert.equal(coachingContext(eating).targets?.calories ?? null, null);
});

test('children train with lighter weights and more reps', () => {
  const state = person({ age: 13, weight: 50, height: 160 });
  const today = getToday(state, { anyway: true }, at(0));
  assert.ok(today.exercises.every(({ sets: count, reps }) => count <= 3 && parseInt(reps, 10) >= 10));
  assert.ok(getToday(person(), { anyway: true }, at(0)).exercises.some(({ reps }) => parseInt(reps, 10) < 10));
});

test('numbers from a dietitian or themselves are used, unless they’re dangerous', () => {
  const state = person({ foodTargets: { from: 'dietitian', calories: 2300, proteinGrams: 130, carbsGrams: 250, fatGrams: 80 } });
  const { targets } = coachingContext(state);
  assert.deepEqual([targets.calories, targets.proteinGrams ?? targets.protein, targets.from, targets.carbsGrams, targets.fatGrams], [2300, 130, 'dietitian', 250, 80]);
  valid(state);
  assert.throws(() => person({ foodTargets: { from: 'own', calories: 1000 } }));
  assert.throws(() => person({ foodTargets: { calories: 2000 } }), /from/);
});

test('eating far under the target is said, and not praised as progress', () => {
  const state = person({}, 'Lose fat', { calories: -15 });
  for (let day = -20; day < 0; day += 1) {
    changeLog(state, 'log_meal', { day: key(day), label: 'All of it', calories: 1100, protein: 80 }, at(day));
    if (day % 2) changeLog(state, 'log_weight', { day: key(day), weight: 80 - (day + 20) * 0.12, unit: 'kg' }, at(day));
  }
  const review = getReview(state, { feeling: 'right' }, at(0));
  assert.match(JSON.stringify(review), /under/);
  assert.ok(!(review.suggested ?? []).some(({ change, calories }) => (change ?? calories) < 0));
});

test('a lot of running adds food, and a little doesn’t', () => {
  const extra = (km, every) => { const state = person(); for (let day = -13; day <= 0; day += every) log(state, day, [run(km, km * 5.5)]); return cardioBurn(state, key(0), 1.375); };
  assert.equal(extra(5, 5), 0);
  assert.ok(extra(14, 1) >= 400 && extra(14, 1) <= 800, extra(14, 1));
});

test('body weight counts in weighted pull-ups', () => {
  const state = person();
  for (const day of [-8, -4]) log(state, day, [sets('Pull-ups', 20, [8, 8, 8])]);
  const { weight } = next(state, 'Pull-ups');
  assert.ok(weight >= 20 && weight <= 25);
  const away = next(state, 'Pull-ups', 30);
  // 20% off 100 kg is more than the 20 kg plate.
  assert.ok(away.weight <= 5, JSON.stringify(away));
});

test('six days split into push, pull, and legs, five into upper and lower, and their own routine still wins', () => {
  const ppl = titles(person({ workoutDays: 6 }, 'Build muscle'), 7);
  assert.deepEqual(new Set(ppl), new Set(['Push session', 'Pull session', 'Leg session']));
  assert.deepEqual(ppl.slice(0, 3).sort(), ['Leg session', 'Pull session', 'Push session']);
  assert.deepEqual(new Set(titles(person({ workoutDays: 5 }, 'Build muscle'), 7)), new Set(['Upper-body session', 'Lower-body session']));
  assert.ok(titles(person({ workoutDays: 3 }), 7).every(title => /full/i.test(title)));
  assert.ok(titles(person({ workoutDays: 4, split: 'push pull legs' }), 7).includes('Push session'));
  const own = person({ workoutDays: 6 });
  for (const [day, title, name] of [[-6, 'A', 'Bench press'], [-5, 'B', 'Squat'], [-4, 'C', 'Barbell row'], [-3, 'A', 'Bench press'], [-2, 'B', 'Squat']]) log(own, day, [sets(name, 60, [8, 8]), sets(name === 'Squat' ? 'Leg curl' : 'Lateral raise', 10, [12, 12])], { title });
  assert.equal(getToday(own, {}, at(0)).title, 'C');
});

test('a week in a row without rest is said once training is due', () => {
  const state = person({ workoutDays: 7 });
  for (let day = -8; day < 0; day += 1) log(state, day, [sets('Bench press', 60, [8, 8, 8])]);
  assert.ok(getToday(state, {}, at(0)).restDue.daysInARow >= 7);
  assert.equal(getToday(person(), {}, at(0)).restDue, undefined);
});

test('a race goal gives one long run, one fast one, and easy runs', () => {
  const state = person({ workoutDays: 5 }, 'Marathon in 3:30', { experience: 'experienced', by: key(150), cardio: { activity: 'Running', distanceKm: 42.2, minutes: 210, days: 4 } });
  for (let day = -28; day < 0; day += 1) if ([0, 2, 4, 6].includes(((day % 7) + 7) % 7)) log(state, day, [run(((day % 7) + 7) % 7 === 6 ? 16 : 9, (((day % 7) + 7) % 7 === 6 ? 16 : 9) * 5.4)]);
  const kinds = [];
  // They keep skipping the gym day, and the runs come all the same.
  for (let day = 0; day < 7; day += 1) {
    const today = getToday(state, {}, at(day));
    const running = today.type === 'train' && today.exercises.find(({ exercise }) => exercise === 'Running');
    if (!running) continue;
    kinds.push(running.run);
    log(state, day, [run(running.distanceKm, running.distanceKm * 5.5, running.run)]);
  }
  assert.equal(kinds.filter(kind => kind === 'long').length, 1);
  assert.ok(kinds.includes('easy') && kinds.some(kind => ['goal pace', 'tempo', 'intervals'].includes(kind)), kinds.join());
  assert.equal(state.log.workouts.at(-1).exercises[0].run, kinds.at(-1));
  valid(state);
  assert.throws(() => log(state, 7, [run(5, 30, 'jogging about')]));
});

test('the same machine at another gym starts lighter and keeps its own history', () => {
  const state = person();
  saveEquipment(state, { place: 'City gym', have: ['machines', 'cables', 'dumbbells', 'barbell', 'bench'] }, at(-30));
  for (const day of [-8, -4]) log(state, day, [sets('Leg press', 150, [10, 10, 10])]);
  saveEquipment(state, { place: 'Work gym', have: ['machines', 'cables', 'dumbbells'], weekdays: ['Saturday'] }, at(-2));
  const first = next(state, 'Leg press', 0, { place: 'Work gym' });
  assert.ok(first.weight <= 125, JSON.stringify(first));
  log(state, 0, [sets('Leg press', 110, [10, 10, 10])], { place: 'Work gym' });
  assert.ok(next(state, 'Leg press', 3, { place: 'Work gym' }).weight < 125);
  assert.ok(next(state, 'Leg press', 3, { place: 'City gym' }).weight >= 150);
  valid(state);
});

test('a session starts with a short warm-up and ends with an optional cool-down', () => {
  const today = getToday(person(), {}, at(0));
  assert.match(today.startWith[0], /^3 to 5 minutes/);
  assert.ok(today.endWith.do.length > 1 && today.endWith.optional);
  assert.match(getToday(person({ age: 66 }), {}, at(0)).startWith[0], /^8 to 10/);
  const wheels = getToday(person({ cannotUse: ['legs'] }), {}, at(0));
  assert.doesNotMatch(wheels.startWith.join() + JSON.stringify(wheels.endWith), /squat|leg swing|walk|thigh/i);
  const running = getToday(person({}, 'Run 10 km', { cardio: { activity: 'Running', distanceKm: 10 } }), {}, at(0));
  if (running.title === 'Running') assert.match(running.startWith[0], /very easy/);
});

test('carries, sleds, and weighted holds get heavier after the same work twice', () => {
  const state = person();
  const work = (day, weight, metres, more) => log(state, day, [{ name: 'Farmer’s carry', unit: 'kg', sets: Array(3).fill({ weight, distanceKm: metres / 1000 }) }, { name: 'Weighted plank', unit: 'kg', sets: [{ weight: 10, seconds: 45 }] }], more);
  work(-9, 24, 30);
  assert.deepEqual([next(state, 'Farmer’s carry').weight, next(state, 'Farmer’s carry').change], [24, 'same']);
  work(-5, 24, 30);
  assert.deepEqual([next(state, 'Farmer’s carry').weight, next(state, 'Farmer’s carry').each], [26, '30 m']);
  assert.ok(next(state, 'Weighted plank').weight > 10);
  assert.ok(next(state, 'Farmer’s carry', 20).weight < 24);
  assert.ok(next(state, 'Farmer’s carry', 0, { energy: 'low' }).weight < 24);
  work(-1, 24, 30, { pain: { text: 'My back hurt', exercise: 'Farmer’s carry' } });
  while (state.limits.length) changeCoaching(state, 'clear_limit', { limitId: state.limits[0].id, text: 'I want to resume training' });
  assert.ok(next(state, 'Farmer’s carry').weight < 24);
});

test('swimming is per 100 m and cycling in km/h, also in miles', () => {
  const state = person();
  log(state, -3, [{ name: 'Swimming', sets: [{ distanceKm: 1, seconds: 1500 }] }, { name: 'Cycling', sets: [{ distanceKm: 30, seconds: 3600 }] }]);
  assert.deepEqual([next(state, 'Swimming').lastTime.pacePer100m, next(state, 'Swimming').lastTime.metres], ['2:30', 1000]);
  assert.equal(next(state, 'Cycling').lastTime.speedKmh, 30);
  assert.equal(next(state, 'Cycling').lastTime.pacePerKm, undefined);
  assert.equal(inMiles({ speedKmh: 30 }).speedMph, 18.6);
  assert.match(inMiles({ why: 'Cycling: 30 km/h' }).why, /18\.6 mph/);
});

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
function folder(t) {
  const dataDir = mkdtempSync(join(tmpdir(), 'gym-extras-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  writeFileSync(join(dataDir, 'me.jpg'), jpeg);
  return dataDir;
}

test('progress photos are copied, compared, and deleted only after a yes', t => {
  const dataDir = folder(t);
  const state = person();
  const from = join(dataDir, 'me.jpg');
  writeFileSync(join(dataDir, 'fake.jpg'), 'just some words, not a photo');
  assert.throws(() => savePhoto(state, { from: join(dataDir, 'fake.jpg'), view: 'front' }, at(0), { dataDir }), /isn’t a photo/);
  assert.throws(() => savePhoto(state, { from: join(dataDir, 'none.jpg'), view: 'front' }, at(0), { dataDir }), /no photo/);
  assert.throws(() => savePhoto(state, { from }, at(0), { dataDir }), /view/);
  savePhoto(state, { from, view: 'front', day: key(-28) }, at(0), { dataDir });
  const before = structuredClone(state);
  const { photoId } = savePhoto(state, { from, view: 'front' }, at(0), { dataDir });
  const shown = getPhotos(state, {}, dataDir);
  assert.deepEqual([shown.total, shown.compare[0].weeksBetween], [2, 4]);
  valid(state);
  assert.equal(savePhoto(state, { remove: photoId }, at(0), { dataDir }).deleted, false);
  assert.equal(readdirSync(join(dataDir, 'photos')).length, 2);
  // Undoing a save takes the copy away. Undoing a delete can't bring it back.
  assert.deepEqual(undonePhoto(state, before, dataDir), {});
  assert.equal(readdirSync(join(dataDir, 'photos')).length, 1);
  assert.equal(undonePhoto(before, state, dataDir).undone, false);
  assert.equal(state.log.photos.length, 1);
  assert.ok(existsSync(from));
  changeCoaching(state, 'report_limit', { kind: 'health', text: 'I have bulimia' });
  assert.deepEqual([getPhotos(state, {}, dataDir).photos, getPhotos(state, {}, dataDir).onlyForDeleting.length], [[], 1]);
  assert.throws(() => savePhoto(state, { from, view: 'side' }, at(0), { dataDir }), /eating disorder/);
  assert.equal(savePhoto(state, { remove: state.log.photos[0].id, confirm: true }, at(0), { dataDir }).deleted, true);
  assert.throws(() => savePhoto(person({ age: 16 }), { from, view: 'side' }, at(0), { dataDir }), /under 18/);
  // A name from a changed data file can't reach outside the folder.
  const odd = person();
  odd.log.photos = [{ id: 'x', day: key(0), view: 'front', file: '../me.jpg' }];
  savePhoto(odd, { remove: 'x', confirm: true }, at(0), { dataDir });
  assert.ok(existsSync(from));
});

test('renaming changes an exercise everywhere, and joining asks first', () => {
  const state = person({}, 'Leg press 200', { targetLift: { exercise: '45 degree leg press', weight: 200, unit: 'kg' } });
  log(state, -9, [sets('Leg press', 120, [10])]);
  log(state, -3, [sets('45 degree leg press', 130, [10]), sets('Leg press', 100, [12])]);
  const untouched = structuredClone(state);
  assert.equal(renameExercise(state, { from: '45 degree leg press', to: 'Leg press' }).renamed, false);
  assert.deepEqual(state, untouched);
  assert.equal(renameExercise(state, { from: '45 degree leg press', to: 'Leg press', confirm: true }).joined, true);
  assert.deepEqual(state.log.workouts.at(-1).exercises.map(({ name, sets: all }) => [name, all.length]), [['Leg press', 2]]);
  assert.equal(state.goals[0].plan.targetLift.exercise, 'Leg press');
  valid(state);
  assert.throws(() => renameExercise(state, { from: 'Zercher', to: 'Leg press' }), /Nothing is saved/);
});

test('deleting everything asks first, and never touches anyone else’s files', t => {
  const dataDir = folder(t);
  const copies = join(dataDir, 'somewhere');
  const home = join(dataDir, 'home');
  for (const path of [copies, home, join(home, 'people')]) mkdirSync(path);
  const state = person();
  savePhoto(state, { from: join(dataDir, 'me.jpg'), view: 'front' }, at(0), { dataDir: home });
  setBackup(home, state, { folder: copies }, 13, at(0));
  for (const path of [join(home, 'data.json'), join(home, 'people.json'), join(home, 'before-restore-2027-01-01-5.json'), join(copies, 'gym-coach-backup-2027-03-01-0123abcd.json'), join(copies, 'taxes.json')]) writeFileSync(path, '{}');
  assert.equal(deleteEverything(home, state, {}).deleted, false);
  assert.ok(existsSync(join(home, 'data.json')));
  assert.equal(deleteEverything(home, state, { confirm: true, backupsToo: true }).backupsDeleted, 1);
  assert.deepEqual(readdirSync(home).sort(), ['people', 'people.json']);
  assert.deepEqual(readdirSync(copies).sort(), ['gym-coach-backup-2027-03-01-0123abcd.json', 'taxes.json']);
});

test('someone using steroids is warned and never coached on doses', () => {
  const state = person();
  changeCoaching(state, 'report_limit', { kind: 'condition', text: 'I started a steroid cycle' });
  assert.match(JSON.stringify(coachingContext(state).notices), /Never help with doses/);
  assert.equal(getToday(state, { anyway: true }, at(0)).type, 'train');
});

test('the week ahead shows splits and runs', () => {
  const week = getWeek(person({ workoutDays: 6 }, 'Build muscle'), {}, at(0));
  assert.ok(week.days.some(({ title }) => title === 'Push session'));
});
