import { liveGoals } from './coaching.mjs';
import { allowedMoves, exerciseKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';
import { isOffDay } from './cardio.mjs';
import { eventPhase, sportsOn } from './schedule.mjs';

const practising = state => liveGoals(state).filter(({ plan }) => plan.practice);
const keysOf = practice => practice.moves.map(({ name }) => exerciseKey(name));
const mondayOf = day => dayFromNumber(dayNumber(day) - (dayNumber(day) + 3) % 7);

// For someone whose only goal is a handstand or touching their toes, the practice is the training.
export const practiceOnly = state => practising(state).length > 0 && liveGoals(state).every(({ plan }) => plan.practice?.only || plan.foodOnly);

// A day counts once at least half of the moves were done.
function daysDone(workouts, practice, from, to) {
  const keys = keysOf(practice);
  const byDay = new Map();
  for (const { day, exercises } of workouts) {
    if (day < from || day > to) continue;
    byDay.set(day, new Set([...(byDay.get(day) ?? []), ...exercises.map(({ name }) => exerciseKey(name)).filter(key => keys.includes(key))]));
  }
  return [...byDay].filter(([, done]) => done.size * 2 >= new Set(keys).size).map(([day]) => day);
}

export const practiceWeek = (state, from, to) => practising(state).map(({ text, plan }) => ({ goal: text, done: daysDone(state.log.workouts, plan.practice, from, to).length, planned: plan.practice.days }));

const lengthOf = ({ sets, seconds, reps, perSide }) => sets * ((seconds ?? reps[1] * 3) * (perSide ? 2 : 1) + 30) / 60;
const minutesOf = moves => Math.max(1, Math.round(moves.reduce((sum, move) => sum + lengthOf(move), 0)));

// Two good sessions in a row at the target mean it's time for a harder version, which the coach picks.
function nextMove(state, move, day, easy) {
  const { name, sets, seconds, reps, perSide } = move;
  const key = exerciseKey(name);
  const sessions = state.log.workouts.filter(workout => workout.day < day).flatMap(workout => workout.exercises
    .filter(exercise => exerciseKey(exercise.name) === key).map(exercise => ({ day: workout.day, off: isOffDay(workout), sets: exercise.sets })));
  const amount = set => (seconds ? set.seconds : set.reps) ?? 0;
  const reached = sessions.filter(({ off }) => !off).slice(-2);
  const ready = reached.length === 2 && reached.every(session => session.sets.filter(set => amount(set) >= (seconds ?? reps[1])).length >= sets);
  const last = sessions.at(-1);
  const best = last && Math.max(...last.sets.map(amount));
  return {
    exercise: name, sets: easy ? Math.max(1, Math.ceil(sets / 2)) : sets, ...(seconds ? { seconds } : { reps: reps[0] === reps[1] ? String(reps[0]) : reps.join('–') }), ...(perSide ? { perSide } : {}),
    ...(best ? { lastTime: { day: last.day, best: best + (seconds ? ' s' : ' reps') } } : {}),
    ...(ready && !easy ? { ready: 'They reached this in every set twice in a row. Offer a harder version, and save it in the plan.' } : {}),
  };
}

// Practice due on a day, for each goal that has some. It joins a gym day first and fills other days when the week needs it.
export function practiceFor(state, day, { gym = false, easy = false, anyway = false, minutes = Infinity, blockedGroups = [], suspect = () => false } = {}) {
  const position = (dayNumber(day) + 3) % 7;
  const yesterday = dayFromNumber(dayNumber(day) - 1);
  const played = sportsOn(state, day).some(({ hard }) => hard);
  // Two days before an event is for resting, unless practice is all they do or a session is planned anyway.
  const phase = eventPhase(state, day);
  if (phase?.kind === 'taper' && phase.left <= 2 && !gym && !anyway && !(practiceOnly(state) && !state.log.program.length)) return [];
  let room = minutes;
  return practising(state).flatMap(({ text, plan: { practice } }) => {
    const done = daysDone(state.log.workouts, practice, mondayOf(day), day);
    const needed = practice.days - done.length;
    if (done.includes(day) || (!anyway && needed <= 0) || (played && practice.first)) return [];
    if (!anyway && !gym && needed < 7 - position && daysDone(state.log.workouts, practice, yesterday, yesterday).length) return [];
    const { allowed, removed } = allowedMoves(practice.moves, blockedGroups);
    const hurt = ({ name }) => suspect(name) || state.log.pain.some(entry => entry.exercise && exerciseKey(entry.exercise) === exerciseKey(name) && dayNumber(day) - dayNumber(entry.day) <= 14);
    let moves = allowed.filter(move => !hurt(move)).map(move => ({ ...move, sets: easy ? Math.max(1, Math.ceil(move.sets / 2)) : move.sets }));
    while (moves.length && minutesOf(moves) > room) {
      const long = moves.findLastIndex(({ sets }) => sets > 1);
      if (long === -1) moves = moves.slice(0, -1);
      else moves = moves.map((move, index) => (index === long ? { ...move, sets: move.sets - 1 } : move));
    }
    if (!moves.length) return [];
    room -= minutesOf(moves);
    const left = [...removed, ...allowed.filter(hurt)].map(({ name }) => name);
    return [{
      goal: text, when: practice.only ? 'today' : gym ? practice.first ? 'before lifting, while fresh' : 'after the session' : 'any time today', minutes: minutesOf(moves),
      moves: moves.map(move => ({ ...nextMove(state, practice.moves.find(({ name }) => name === move.name), day, easy), sets: move.sets })), week: { done: done.length, planned: practice.days },
      ...(left.length ? { leftOut: left } : {}),
    }];
  });
}
