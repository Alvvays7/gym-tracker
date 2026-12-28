// Small things to remember for one exercise, such as the seat height or a narrow grip.
import { currentKit, needs } from './equipment.mjs';
import { exerciseKey } from './planner.js';
import { convert } from './progress.js';
import { choice, date, flag, list, number, object, problem, text, tool } from './schema.mjs';

const note = text(200);
const pickLimit = ({ heaviest, step, unit, place } = {}) => (heaviest || step ? { ...(heaviest ? { heaviest } : {}), ...(step ? { step } : {}), unit, ...(place ? { place } : {}) } : {});
export const noteTools = [
  tool('save_exercise_note', 'Save what to remember for one exercise, such as “seat 4”, “narrow grip”, or a form cue that helped. It comes back whenever that exercise is planned. A new note replaces the old one, so include what still counts. Use remove to delete it. step is for a machine or cable that goes up by more than usual, such as 5 or 7 kg a plate, so weights are ones it has. heaviest is for a machine or cable that stops at a weight, such as the last plate of the stack, so nobody is asked for more.',
    object({ exercise: text(80), note, heaviest: number(1, 1000), step: number(0.5, 50), unit: choice(['kg', 'lb']), remove: flag }, ['exercise'])),
];
export const storedNotes = list(object({ exercise: text(80), note, heaviest: number(1, 1000), step: number(0.5, 50), unit: choice(['kg', 'lb']), place: text(60), savedOn: date }, ['exercise', 'savedOn']), 0, Infinity);

export const noteFor = (state, name) => state.log.notes.find(entry => exerciseKey(entry.exercise) === exerciseKey(name))?.note ?? null;

// Where this exercise can't get heavier, or Infinity. Lifting more later proves it wrong, and another gym has other machines.
export function topOf(state, name, unit, kit) {
  const entry = state.log.notes.find(({ exercise, heaviest }) => heaviest && exerciseKey(exercise) === exerciseKey(name));
  if (!entry || (entry.place && kit?.place && entry.place !== kit.place)) return Infinity;
  const top = convert(entry.heaviest, entry.unit, unit);
  const beaten = state.log.workouts.some(({ day, exercises }) => day > entry.savedOn && exercises.some(done => exerciseKey(done.name) === exerciseKey(name) && done.sets.some(({ weight }) => convert(weight ?? 0, done.unit, unit) > top * 1.01)));
  return beaten ? Infinity : Math.floor(top * 10 + 0.01) / 10;
}

export const canStack = (state, name) => (needs(name) ?? []).some(item => ['machines', 'cables'].includes(item)) || state.log.notes.some(({ exercise, step }) => step && exerciseKey(exercise) === exerciseKey(name));

// How far apart the weights on a machine or stack are: what they said, or what their own sets show, oldest first. Null when the usual steps are fine.
export function stepOf(state, name, unit, kit, logged, farTooLight = false, tops = logged) {
  const entry = state.log.notes.find(({ exercise, step }) => step && exerciseKey(exercise) === exerciseKey(name));
  if (entry && !(entry.place && kit?.place && entry.place !== kit.place)) return Math.round(convert(entry.step, entry.unit, unit) * 100) / 100;
  const seen = [...new Set(logged.filter(weight => weight > 0))];
  const weights = [...seen].sort((first, second) => first - second);
  if (weights.length < 2) return null;
  const usual = unit === 'kg' ? 2.5 : 5;
  // Round steps such as 30, 20, 10 are how people do drop sets. Only their heaviest sets on different days say something about the machine.
  const heaviest = [...new Set(tops.filter(weight => weight > 0))];
  const round = weights.every(weight => Math.abs(weight / usual - Math.round(weight / usual)) < 0.02);
  if (round && heaviest.length < Math.min(3, weights.length)) return null;
  const step = Math.min(...weights.slice(1).map((weight, index) => weight - weights[index]));
  const whole = value => Math.abs(value / step - Math.round(value / step)) < 0.02;
  if (step < usual * 1.4 || step > usual * 5 || !weights.every(weight => whole(weight - weights[0]))) return null;
  // Two weights 5 kg apart can be anyone's choice. Two that are 7 kg apart can't be, on a stack in steps of 2.5.
  // Going from 29 to 32.5 because the coach said so isn't a step on their machine. Its advice is always a round number,
  // and never more than one step unless a set was far too light.
  if ((farTooLight || step < usual * 2.6) && Math.abs(step / usual - Math.round(step / usual)) > 0.1 && !seen.slice(1).some(weight => Math.abs(weight / usual - Math.round(weight / usual)) > 0.02)) return null;
  return weights.length >= 3 || step <= usual * 3 && Math.abs(step / usual - Math.round(step / usual)) > 0.1 ? Math.round(step * 100) / 100 : null;
}

export function keepNote(state, exercise, words, day, limit) {
  const before = state.log.notes.find(entry => exerciseKey(entry.exercise) === exerciseKey(exercise));
  const { heaviest, step, unit, place } = { ...(limit?.unit && before?.unit !== limit.unit ? {} : pickLimit(before)), ...limit };
  const kept = { exercise: exercise.trim(), ...(words ? { note: words.trim() } : words === undefined && before?.note ? { note: before.note } : {}), ...(heaviest || step ? { ...(heaviest ? { heaviest } : {}), ...(step ? { step } : {}), unit, ...(place ? { place } : {}) } : {}), savedOn: heaviest && !limit ? before.savedOn : day };
  state.log.notes = [...state.log.notes.filter(entry => entry !== before), ...(words !== null && (kept.note || kept.heaviest || kept.step) ? [kept] : [])];
}

export function saveExerciseNote(state, args, day) {
  const found = problem(noteTools[0].inputSchema, args);
  if (found) throw new Error(found);
  if (Boolean(args.note || args.heaviest || args.step) === Boolean(args.remove)) throw new Error('Give a note, the step, or the heaviest weight, or use remove.');
  const regular = state.log.equipment.filter(({ until }) => !until);
  const limit = args.heaviest || args.step ? { ...(args.heaviest ? { heaviest: args.heaviest } : {}), ...(args.step ? { step: args.step } : {}), unit: args.unit ?? state.log.workouts.at(-1)?.exercises.at(-1)?.unit ?? 'kg', ...(regular.length > 1 || currentKit(state, day)?.until ? { place: currentKit(state, day).place } : {}) } : undefined;
  const before = noteFor(state, args.exercise);
  keepNote(state, args.exercise, args.remove ? null : args.note, day, limit);
  return { saved: !args.remove, ...(args.remove ? { removed: Boolean(before) } : { exercise: args.exercise, ...(args.note ? { note: args.note.trim() } : {}), ...(limit ?? {}) }), ...(before && args.note ? { replaced: before } : {}) };
}
