// Small things to remember for one exercise, such as the seat height or a narrow grip.
import { exerciseKey } from './planner.js';
import { date, flag, list, object, problem, text, tool } from './schema.mjs';

const note = text(200);
export const noteTools = [
  tool('save_exercise_note', 'Save what to remember for one exercise, such as “seat 4”, “narrow grip”, or a form cue that helped. It comes back whenever that exercise is planned. A new note replaces the old one, so include what still counts. Use remove to delete it.',
    object({ exercise: text(80), note, remove: flag }, ['exercise'])),
];
export const storedNotes = list(object({ exercise: text(80), note, savedOn: date }, ['exercise', 'note', 'savedOn']), 0, Infinity);

export const noteFor = (state, name) => state.log.notes.find(entry => exerciseKey(entry.exercise) === exerciseKey(name))?.note ?? null;

export function keepNote(state, exercise, words, day) {
  state.log.notes = [...state.log.notes.filter(entry => exerciseKey(entry.exercise) !== exerciseKey(exercise)), ...(words ? [{ exercise: exercise.trim(), note: words.trim(), savedOn: day }] : [])];
}

export function saveExerciseNote(state, args, day) {
  const found = problem(noteTools[0].inputSchema, args);
  if (found) throw new Error(found);
  if (Boolean(args.note) === Boolean(args.remove)) throw new Error('Give a note, or use remove.');
  const before = noteFor(state, args.exercise);
  keepNote(state, args.exercise, args.remove ? null : args.note, day);
  return { saved: !args.remove, ...(args.remove ? { removed: Boolean(before) } : { exercise: args.exercise, note: args.note.trim() }), ...(before && !args.remove ? { replaced: before } : {}) };
}
