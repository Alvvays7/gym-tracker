// Someone whose goal is a squat number has to squat, so their goal lifts go into the sessions planned here.
import { isChild, liveGoals } from './coaching.mjs';
import { currentKit } from './equipment.mjs';
import { exerciseKey } from './planner.js';
import { dayNumber } from './progress.js';
import { bodyweightMoves } from './workout-log.js';

export const liftsOf = plan => [plan?.targetLift ?? [], plan?.moreLifts ?? []].flat();
export const goalLifts = state => liveGoals(state).flatMap(({ plan }) => liftsOf(plan))
  .filter(({ exercise }, index, all) => all.findIndex(other => exerciseKey(other.exercise) === exerciseKey(exercise)) === index);
export const isGoalLift = (state, name) => goalLifts(state).some(({ exercise }) => exerciseKey(exercise) === exerciseKey(name));

const move = (name, reps, area) => ({ name, area, reps, range: reps });
// For someone training for strength in a gym: the big lifts first, then what supports them.
const strong = (heavy, light = [8, 12]) => [
  [move('Squat', heavy, 'Legs'), move('Bench press', heavy, 'Chest'), move('Barbell row', heavy, 'Back'), move('Lying leg curl', light, 'Hamstrings'), move('Cable curl', light, 'Arms')],
  [move('Deadlift', heavy, 'Back'), move('Overhead press', heavy, 'Shoulders'), move('Neutral-grip lat pulldown', light, 'Back'), move('Leg extension', light, 'Legs'), move('Cable triceps pushdown', light, 'Arms')],
  [move('Squat', heavy, 'Legs'), move('Incline dumbbell press', light, 'Chest'), move('Seated cable row', light, 'Back'), move('Standing calf raise', [12, 15], 'Calves'), move('Dumbbell curl', light, 'Arms')],
];

// Null unless the plan asks for heavy sets and the place has a barbell. New lifters learn on machines and dumbbells first.
export function strongSession(state, plan, day, count) {
  const kit = currentKit(state, day);
  if (!plan || plan.reps[0] > 6 || plan.experience === 'new' || plan.equipment !== 'gym' || plan.focus.length || (kit && !kit.have.includes('barbell'))) return null;
  return strong(plan.reps)[count % 3].map(entry => ({ ...entry, sets: entry.reps === plan.reps ? plan.sets : Math.min(3, plan.sets), ...(entry.reps === plan.reps ? { heavy: true } : {}) }));
}

const kinds = {
  squat: /\bsquats?\b|\bleg press\b|\blunges?\b|\bstep[- ]?ups?\b|\bleg extensions?\b/i,
  hinge: /\bdead ?lifts?\b|\brdls?\b|\bromanian\b|\b(?:leg|hamstring) curls?\b|\bhip thrusts?\b|\bglute\b|\bgood mornings?\b/i,
  overhead: /\b(?:overhead|shoulder|military|push|strict) press\b|\bjerk\b|\bpike\b/i,
  pull: /\b(?:pull|chin|muscle)[- ]?ups?\b|\bpull ?-?downs?\b|\brows?\b/i,
  push: /\bpress\b|\bpush[- ]?ups?\b|\bdips?\b|\bfl(?:y|ye|yes|ies)\b/i,
};
const kindOf = name => Object.keys(kinds).find(kind => kinds[kind].test(name)) ?? null;
const daysSince = (workouts, keys, day) => {
  const last = workouts.findLast(({ exercises }) => exercises.some(({ name }) => keys.includes(exerciseKey(name))));
  return last ? dayNumber(day) - dayNumber(last.day) : Infinity;
};

// What to train while the real one is still out of reach.
// The harder steps only come once the easier one goes well.
const steps = [
  [/\b(?:pull|chin)[- ]?ups?\b/i, kit => (!kit || kit.have.includes('machines') ? ['Assisted pull-ups', 'Negative pull-ups'] : kit.have.includes('bands') ? ['Band-assisted pull-ups', 'Negative pull-ups'] : ['Negative pull-ups'])],
  [/\bhandstand push[- ]?ups?\b/i, (kit, best) => (best(/^pike push[- ]?ups?$/i) >= 8 ? ['Feet-raised pike push-ups', 'Pike push-ups'] : ['Pike push-ups'])], [/\bone[- ]arm(?:ed)? push[- ]?ups?\b/i, (kit, best) => (best(/^decline push[- ]?ups?$/i) >= 10 ? ['Archer push-ups', 'Decline push-ups'] : ['Decline push-ups'])],
  [/\bdips?\b/i, kit => (!kit || kit.have.includes('machines') ? ['Assisted dips', 'Bench dips'] : ['Bench dips'])],
  [/\bpush[- ]?ups?\b/i, () => ['Incline push-ups']], [/\bpistol\b/i, () => ['Assisted pistol squat']],
];

// The best set of a bodyweight move in the last two months.
const bestReps = (workouts, pattern, day) => Math.max(0, ...workouts.filter(entry => dayNumber(day) - dayNumber(entry.day) <= 60).flatMap(({ exercises }) => exercises).filter(({ name }) => pattern.test(name)).flatMap(({ sets }) => sets.map(set => set.reps ?? 0)));

// A muscle-up is a high pull and a deep dip, so both get stronger first. Then come the ones with help.
function towardsMuscleUp(state, exercise, workouts, day) {
  const kit = currentKit(state, day);
  const has = item => !kit || kit.have.includes(item);
  const pulls = bestReps(workouts, /^(?:pull|chin)[- ]?ups?$/i, day);
  const dips = bestReps(workouts, /^(?:parallel bar )?dips?$/i, day);
  const from = best => [Math.max(3, Math.round(best * 0.6)), Math.max(best + 1, 5)];
  const pull = pulls >= 8 ? [has('bands') ? 'Band-assisted muscle-ups' : 'Negative muscle-ups', [2, 4]] : pulls >= 5 ? ['Chest-to-bar pull-ups', [2, 5]] : pulls >= 1 ? ['Pull-ups', from(pulls)] : [has('machines') ? 'Assisted pull-ups' : 'Negative pull-ups', has('machines') ? [5, 8] : [3, 5]];
  const push = dips >= 8 ? ['Straight-bar dips', [5, 8]] : dips >= 1 ? ['Dips', from(dips)] : [has('machines') ? 'Assisted dips' : 'Bench dips', [6, 10]];
  return [pull, push].map(([name, range]) => ({ name, keys: [exerciseKey(name)], range, sets: 4, towards: exercise }));
}

// The last weeks before a meet: heavier, with fewer reps, so the weight on the day isn't a surprise.
export function meetFor(state, exercise, day) {
  const goal = liveGoals(state).find(({ plan }) => plan.event && plan.by && liftsOf(plan).some(lift => lift.weight > 0 && (lift.reps ?? 1) <= 1 && exerciseKey(lift.exercise) === exerciseKey(exercise)));
  const left = goal ? dayNumber(goal.plan.by) - dayNumber(day) : -1;
  return left < 0 || isChild(state.details) ? null : { goal: goal.text, day: goal.plan.by, left };
}
const meetRange = left => (left <= 21 ? [1, 2] : left <= 49 ? [2, 4] : left <= 84 ? [3, 5] : null);

function forGoal(state, { exercise, reps, weight }, workouts, day) {
  const key = exerciseKey(exercise);
  const { experience, sets } = liveGoals(state)[0].plan;
  if (weight || !bodyweightMoves.test(exercise)) {
    const peak = meetRange(meetFor(state, exercise, day)?.left ?? Infinity);
    if (peak) return { name: exercise, keys: [key], range: experience === 'new' ? [Math.max(3, peak[0]), Math.max(5, peak[1])] : peak, sets: Math.max(4, sets) };
    const range = reps <= 3 ? [3, 6] : reps <= 8 ? [reps, reps + 2] : [reps - 2, reps + 2];
    return { name: exercise, keys: [key], range: isChild(state.details) ? [10, 15] : experience === 'new' ? [Math.max(5, range[0]), Math.max(8, range[1])] : range, sets: Math.max(3, sets) };
  }
  const best = Math.max(0, ...workouts.filter(entry => dayNumber(day) - dayNumber(entry.day) <= 60).flatMap(({ exercises }) => exercises).filter(({ name }) => exerciseKey(name) === key).flatMap(({ sets: done }) => done.map(set => set.reps ?? 0)));
  if (best) return { name: exercise, keys: [key], range: [Math.max(1, Math.round(best * 0.6)), Math.max(best + 1, 3)], sets: 4 };
  if (reps <= 2 && /\bmuscle[- ]?ups?\b/i.test(exercise)) return towardsMuscleUp(state, exercise, workouts, day);
  // Never logged can also mean nobody asked, so only a goal of a rep or two says they can't do one yet.
  const options = reps <= 2 ? steps.find(([pattern]) => pattern.test(exercise))?.[1](currentKit(state, day), pattern => bestReps(workouts, pattern, day)) : null;
  if (!options) return { name: exercise, keys: [key], range: [1, Math.max(3, Math.round(reps * 0.6))], sets: 4 };
  const keys = options.map(exerciseKey);
  const [name] = [...options].sort((first, second) => daysSince(workouts, [exerciseKey(second)], day) - daysSince(workouts, [exerciseKey(first)], day));
  return { name, keys: [key, ...keys], range: /negative/i.test(name) ? [3, 5] : [5, 8], sets: 3, towards: exercise };
}

// Twice a week for most lifts and once for deadlifts, taking the place of the closest exercise in the session.
export function withGoalLifts(state, exercises, workouts, day, belongs = () => true) {
  const wanted = goalLifts(state).filter(({ exercise }) => belongs(exercise)).flatMap(goal => forGoal(state, goal, workouts, day));
  if (!wanted.length) return exercises;
  const few = (state.details.workoutDays ?? 3) < 3;
  let moves = [...exercises];
  const added = [];
  // Squats and deadlifts share the leg days. Whoever squatted this week and hasn't pulled for six days pulls first, or the deadlift would never get a turn.
  const squat = wanted.findIndex(({ name }) => /^(?:barbell |back |front )?squats?$/i.test(name));
  const pull = wanted.findIndex(({ name }) => /^(?:barbell |back |conventional |sumo )?dead ?lifts?$/i.test(name));
  if (squat !== -1 && pull > squat && daysSince(workouts, wanted[pull].keys, day) >= 6 && daysSince(workouts, wanted[squat].keys, day) <= 5) wanted.splice(squat, 0, ...wanted.splice(pull, 1));
  for (const { name, keys, range, sets, towards } of wanted) {
    const hinge = kindOf(name) === 'hinge';
    const own = moves.find(entry => keys.includes(exerciseKey(entry.name)));
    const gap = daysSince(workouts, keys, day);
    const lately = new Set(workouts.filter(entry => dayNumber(day) - dayNumber(entry.day) < 7 && entry.exercises.some(exercise => keys.includes(exerciseKey(exercise.name)))).map(entry => entry.day)).size;
    if (!own && (gap < (hinge ? 5 : 2) || lately >= 2)) continue;
    // A heavy pull takes longest to recover from, so the last one is more than a week before a meet.
    if (!own && hinge && (meetFor(state, name, day)?.left ?? Infinity) <= 7) continue;
    // Heavy squats and deadlifts on the same day only when the week leaves no other.
    const heavyLegs = { squat: /^(?:barbell |back )?dead ?lifts?$/i, hinge: /^(?:barbell |back |front )?squats?$/i }[kindOf(name)];
    if (!own && !few && heavyLegs && [...added, ...moves].some(other => heavyLegs.test(other.name))) continue;
    // The deadlift got today's turn, so the squat the session came with waits for the next one.
    if (own && !few && added.some(other => heavyLegs?.test(other.name))) { moves = moves.filter(entry => entry !== own); continue; }
    const place = own ?? moves.find(entry => kindOf(entry.name) === kindOf(name)) ?? moves.find(entry => kindOf(name) === 'overhead' && kindOf(entry.name) === 'push');
    moves = moves.filter(entry => entry !== place);
    added.push({ ...(place ?? {}), name, reps: range, range, sets, heavy: true, ...(towards ? { towards } : {}) });
  }
  // Close to a meet, the other exercises only keep things ticking over.
  const close = added.some(({ name }) => meetFor(state, name, day)?.left <= 21);
  return [...added, ...moves.map(move => (close ? { ...move, sets: Math.min(2, move.sets) } : move))].slice(0, Math.max(exercises.length, added.length + 2));
}

// The reps to use for a goal lift wherever it comes up, unless their program says something else.
export function goalRange(state, name, day) {
  const goal = goalLifts(state).find(({ exercise }) => exerciseKey(exercise) === exerciseKey(name));
  return goal ? [forGoal(state, goal, state.log.workouts.filter(entry => entry.day <= day), day)].flat()[0].range : null;
}

// Their own plan stays as it is, so say when it leaves out what they're aiming for.
export function missingGoalLifts(state, workouts, day) {
  const program = state.log.program[0]?.sessions.flatMap(({ exercises }) => exercises.map(({ name }) => exerciseKey(name)));
  return goalLifts(state).filter(({ exercise }) => (program ? !program.includes(exerciseKey(exercise)) : daysSince(workouts, [exerciseKey(exercise)], day) > 14)).map(({ exercise }) => exercise);
}
