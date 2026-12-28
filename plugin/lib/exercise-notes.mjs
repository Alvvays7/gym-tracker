// Small things to remember for one exercise, such as the seat height or a narrow grip.
import { currentKit } from './equipment.mjs';
import { exerciseKey } from './planner.js';
import { convert } from './progress.js';
import { choice, date, flag, list, number, object, problem, text, tool } from './schema.mjs';

const note = text(200);
export const noteTools = [
  tool('save_exercise_note', 'Save what to remember for one exercise, such as “seat 4”, “narrow grip”, or a form cue that helped. It comes back whenever that exercise is planned. A new note replaces the old one, so include what still counts. Use remove to delete it. heaviest is for a machine or cable that stops at a weight, such as the last plate of the stack, so nobody is asked for more.',
    object({ exercise: text(80), note, heaviest: number(1, 1000), unit: choice(['kg', 'lb']), remove: flag }, ['exercise'])),
];
export const storedNotes = list(object({ exercise: text(80), note, heaviest: number(1, 1000), unit: choice(['kg', 'lb']), place: text(60), savedOn: date }, ['exercise', 'savedOn']), 0, Infinity);

export const noteFor = (state, name) => state.log.notes.find(entry => exerciseKey(entry.exercise) === exerciseKey(name))?.note ?? null;

// Where this exercise can't get heavier, or Infinity. Lifting more later proves it wrong, and another gym has other machines.
export function topOf(state, name, unit, kit) {
  const entry = state.log.notes.find(({ exercise, heaviest }) => heaviest && exerciseKey(exercise) === exerciseKey(name));
  if (!entry || (entry.place && kit?.place && entry.place !== kit.place)) return Infinity;
  const top = convert(entry.heaviest, entry.unit, unit);
  const beaten = state.log.workouts.some(({ day, exercises }) => day > entry.savedOn && exercises.some(done => exerciseKey(done.name) === exerciseKey(name) && done.sets.some(({ weight }) => convert(weight ?? 0, done.unit, unit) > top * 1.01)));
  return beaten ? Infinity : Math.floor(top * 10 + 0.01) / 10;
}

export function keepNote(state, exercise, words, day, limit) {
  const before = state.log.notes.find(entry => exerciseKey(entry.exercise) === exerciseKey(exercise));
  const { heaviest, unit, place } = limit ?? before ?? {};
  const kept = { exercise: exercise.trim(), ...(words ? { note: words.trim() } : words === undefined && before?.note ? { note: before.note } : {}), ...(heaviest ? { heaviest, unit, ...(place ? { place } : {}) } : {}), savedOn: heaviest && !limit ? before.savedOn : day };
  state.log.notes = [...state.log.notes.filter(entry => entry !== before), ...(words !== null && (kept.note || kept.heaviest) ? [kept] : [])];
}

export function saveExerciseNote(state, args, day) {
  const found = problem(noteTools[0].inputSchema, args);
  if (found) throw new Error(found);
  if (Boolean(args.note || args.heaviest) === Boolean(args.remove)) throw new Error('Give a note or the heaviest weight, or use remove.');
  const regular = state.log.equipment.filter(({ until }) => !until);
  const limit = args.heaviest ? { heaviest: args.heaviest, unit: args.unit ?? state.log.workouts.at(-1)?.exercises.at(-1)?.unit ?? 'kg', ...(regular.length > 1 || currentKit(state, day)?.until ? { place: currentKit(state, day).place } : {}) } : undefined;
  const before = noteFor(state, args.exercise);
  keepNote(state, args.exercise, args.remove ? null : args.note, day, limit);
  return { saved: !args.remove, ...(args.remove ? { removed: Boolean(before) } : { exercise: args.exercise, ...(args.note ? { note: args.note.trim() } : {}), ...(limit ?? {}) }), ...(before && args.note ? { replaced: before } : {}) };
}
