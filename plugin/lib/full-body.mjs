// Full-body sessions: two that take turns, so every lift comes back within the week and can go up.
import { cardioKind, exerciseKey, sessionsFor } from './planner.js';

// More work for the part they care about, different on each of the two days. The first one counts most.
const extras = {
  gym: {
    chest: [['Machine chest fly', 'Incline dumbbell press'], ['Incline dumbbell press', 'Machine chest fly']],
    back: [['Wide-grip lat pulldown', 'Seated cable row'], ['Seated cable row', 'Face pull']],
    shoulders: [['Seated dumbbell shoulder press', 'Lateral raise'], ['Lateral raise', 'Face pull']],
    arms: [['Cable curl', 'Overhead cable triceps extension'], ['Rope triceps pushdown', 'Hammer curl']],
    legs: [['Leg extension', 'Hip thrust'], ['Dumbbell Romanian deadlift', 'Leg extension']],
    glutes: [['Hip thrust', 'Hip abduction machine'], ['Dumbbell Romanian deadlift', 'Cable glute kickback']],
    core: [['Cable crunch', 'Dead bug'], ['Hanging knee raise', 'Bird dog']],
    calves: [['Standing calf raise', 'Seated calf raise'], ['Seated calf raise', 'Standing calf raise']],
    forearms: [['Dumbbell wrist curl', 'Dumbbell reverse curl'], ['Dumbbell reverse wrist curl', 'Hammer curl']],
    neck: [['Neck curl', 'Neck extension'], ['Neck extension', 'Neck curl']],
  },
  dumbbells: {
    chest: [['Dumbbell fly', 'Push-ups'], ['Dumbbell bench press', 'Push-ups']],
    back: [['Chest-supported dumbbell row', 'Dumbbell reverse fly'], ['One-arm dumbbell row', 'Dumbbell pullover']],
    shoulders: [['Dumbbell lateral raise', 'Dumbbell reverse fly'], ['Dumbbell lateral raise', 'Dumbbell reverse fly']],
    arms: [['Dumbbell triceps extension', 'Hammer curl'], ['Hammer curl', 'Dumbbell triceps extension']],
    legs: [['Dumbbell Romanian deadlift', 'Dumbbell split squat'], ['Goblet squat', 'Dumbbell calf raise']],
    glutes: [['Dumbbell Romanian deadlift', 'Side-lying leg raise'], ['Dumbbell glute bridge', 'Dumbbell step-up']],
    core: [['Dead bug', 'Lying leg raise'], ['Bird dog', 'Crunch']],
    calves: [['Dumbbell calf raise', 'Single-leg calf raise'], ['Dumbbell calf raise', 'Single-leg calf raise']],
    forearms: [['Dumbbell wrist curl', 'Dumbbell reverse curl'], ['Dumbbell reverse wrist curl', 'Hammer curl']],
    neck: [['Neck curl', 'Neck extension'], ['Neck extension', 'Neck curl']],
  },
  bodyweight: {
    chest: [['Close-grip push-ups'], ['Push-ups']], shoulders: [['Pike push-ups'], ['Pike push-ups']], arms: [['Close-grip push-ups', 'Bench dips'], ['Close-grip push-ups', 'Bench dips']], back: [[], []],
    legs: [['Reverse lunge', 'Single-leg calf raise'], ['Bodyweight squat', 'Wall sit']],
    glutes: [['Single-leg glute bridge', 'Side-lying leg raise'], ['Glute bridge', 'Bulgarian split squat']],
    core: [['Lying leg raise', 'Side-lying leg raise'], ['Crunch', 'Dead bug']],
    calves: [['Single-leg calf raise', 'Standing calf raise'], ['Single-leg calf raise', 'Standing calf raise']],
    forearms: [['Towel biceps curl'], ['Towel biceps curl']], neck: [['Neck curl', 'Neck extension'], ['Neck extension', 'Neck curl']],
  },
};
const big = /\b(?:press|rows?|pull ?downs?|squats?|dead ?lift|hip thrust|lunges?)\b/i;
const kindOf = equipment => (extras[equipment] ? equipment : 'gym');

// What to add for their focus. One area gets two exercises. Beginners, and people with several areas, get one each. Two calf raises a day are plenty.
export function focusMoves(focus, equipment, turn, taken, isNew = false) {
  const lists = extras[kindOf(equipment)];
  const used = new Set(taken.map(exerciseKey));
  const each = focus.length === 1 && !isNew ? 2 : 1;
  return focus.slice(0, 3).flatMap(area => (lists[area]?.[turn % 2] ?? []).filter(name => !used.has(exerciseKey(name))).slice(0, area === 'calves' ? Math.min(each, Math.max(0, 2 - taken.filter(name => /\bcalf\b/i.test(name)).length)) : each).map(name => {
    used.add(exerciseKey(name));
    return { name, area: area[0].toUpperCase() + area.slice(1), light: !big.test(name) };
  }));
}

// The middle gets a little direct work too: every session when there are only one or two a week, and otherwise every second one.
const middle = { gym: ['Cable crunch', 'Dead bug'], dumbbells: ['Lying leg raise', 'Dead bug'], bodyweight: ['Dead bug', 'Bird dog'] };
export function withCore(moves, { equipment, turn, perWeek, allowed, gentle: calm = false, sets = 2 }) {
  if (moves.length < 3 || moves.some(({ name, area }) => area === 'Core' || coreWork.test(name)) || (perWeek > 2 && turn % 2)) return moves;
  // Nothing that bends the back or presses on the belly while something is wrong.
  const names = calm ? middle.bodyweight : middle[equipment] ?? middle.gym;
  const name = [names[(perWeek > 2 ? turn >> 1 : turn) % 2], 'Dead bug', 'Bird dog'].find(option => allowed({ name: option }));
  return name ? [...moves, { name, area: 'Core', sets, range: [10, 15] }] : moves;
}
const coreWork = /\b(?:planks?|crunch(?:es)?|sit[- ]?ups?|dead bugs?|bird dogs?|leg raises?|knee raises?|ab wheel|hollow|pallof|v[- ]?ups?)\b/i;

const part = area => ({ hamstrings: 'legs', calves: 'legs' })[area.toLowerCase()] ?? area.toLowerCase();
export const inFocus = (focus, area) => focus.includes(part(area)) || focus.includes(area.toLowerCase());
const gentle = /\b(?:yoga|pilates|stretch\w*)\b/i;
// Tired forearms can't hold a row, and a tired neck has no business under a bar. These come after the big lifts.
const later = ['Calves', 'Forearms', 'Neck'];
export function inOrder(moves, focus, isBig) {
  const small = move => later.includes(move.area) && inFocus(focus, move.area);
  const some = moves.some(small);
  const place = move => (small(move) ? 2 : inFocus(focus, move.area) ? 0 : some && !isBig(move) ? 3 : 1);
  return [...moves].sort((first, second) => place(first) - place(second));
}
export const smallRange = { Calves: [12, 15], Forearms: [12, 15], Neck: [15, 20] };
export const liftingDays = workouts => new Set(workouts.filter(({ exercises }) => exercises.some(({ name }) => !cardioKind(name) && !gentle.test(name))).map(({ day }) => day)).size;

// before is what was trained earlier, and allowed says whether an exercise suits their limits.
export function fullBody(plan, before, perWeek, allowed, gear = name => name) {
  const { equipment = 'gym', focus = [], sets = 3, reps = [8, 12] } = plan ?? {};
  // Nothing in a floor workout trains the back, so there's always something to pull on.
  const sessions = equipment === 'bodyweight' ? sessionsFor(equipment).map(([first, ...rest]) => [first, { name: 'Doorway towel row', area: 'Back' }, ...rest].map(move => ({ ...move, name: gear(move.name) }))) : sessionsFor(equipment);
  const turn = liftingDays(before) % 2;
  const main = ({ area }) => ['Chest', 'Back', 'Legs', 'Shoulders'].includes(area);
  const [first, second] = sessions;
  // Once a week, the same big lifts come every time, or they'd wait two weeks for each.
  const base = perWeek > 1 ? sessions[turn] : [...first.filter(main), ...sessions[turn].filter(move => !main(move))];
  const moves = base.filter(allowed);
  const added = focusMoves(focus, equipment, turn, moves.map(({ name }) => name), plan?.experience === 'new').filter(allowed);
  // Two exercises for the same small muscle are enough, so the focus takes the place of something else when it gets long.
  const kept = moves.length + added.length > 7 ? moves.slice(0, 7 - added.length) : moves;
  const range = ({ area, light }) => (main({ area }) && !light && equipment !== 'bodyweight' ? reps : smallRange[area] ?? [Math.max(8, reps[0]), Math.max(12, reps[1])]);
  const shape = move => ({
    name: move.name, area: move.area, range: range(move),
    sets: Math.min(5, (main(move) && !move.light ? sets : Math.min(sets, 3)) + (inFocus(focus, move.area) && move.area !== 'Neck' ? 1 : 0)),
  });
  const all = inOrder([...added, ...kept], focus, move => main(move) && !move.light).map(shape);
  // For a longer session: what goes well with this day first, then the rest, always in the same order so it comes back.
  const more = [...sessions[turn + 2] ?? [], ...sessions[3 - turn] ?? [], ...perWeek > 1 ? turn ? first : second : []].filter(allowed).map(shape).map(move => ({ ...move, sets: Math.min(3, sets) }));
  return { exercises: all.length < 2 ? [] : all, pool: more };
}
