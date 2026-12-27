// Fixing exercise names, and deleting everything.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { backupStatus, describeData, removeCopies } from './backup.mjs';
import { photoFolder } from './photos.mjs';
import { exerciseKey } from './planner.js';
import { flag, object, problem, text, tool } from './schema.mjs';

export const tidyTools = [
  tool('rename_exercise', 'Change an exercise’s name everywhere, or join two names for the same exercise, such as “leg press” and “45 degree leg press”, so its history is in one place. Joining needs confirm once they’ve said it’s the same exercise on the same equipment.',
    object({ from: text(80), to: text(80), confirm: flag }, ['from', 'to'])),
  tool('delete_everything', 'Delete all of this person’s data: goals, workouts, food, health limits, and photos. The first call only shows what would go. Call again with confirm once they’ve clearly said yes. It can’t be undone. Set backupsToo to also delete the coach’s copies in their backup folder.',
    object({ confirm: flag, backupsToo: flag }), true),
];

function checked(name, args) {
  const found = problem(tidyTools.find(tool => tool.name === name).inputSchema, args);
  if (found) throw new Error(found);
}

export function renameExercise(state, args) {
  checked('rename_exercise', args);
  const [from, to] = [args.from.trim(), args.to.trim()];
  const [old, fresh] = [exerciseKey(from), exerciseKey(to)];
  const { log } = state;
  const daysOf = key => new Set(log.workouts.filter(({ exercises }) => exercises.some(({ name }) => exerciseKey(name) === key)).map(({ day }) => day)).size;
  const program = () => log.program.flatMap(({ sessions }) => sessions).flatMap(({ exercises }) => exercises);
  const lifts = () => state.goals.flatMap(({ plan }) => [plan.targetLift ?? [], plan.moreLifts ?? []].flat());
  const practice = () => state.goals.flatMap(({ plan }) => plan.practice?.exercises ?? []);
  const [had, has] = [daysOf(old), daysOf(fresh)];
  const planned = [...program(), ...practice()].some(({ name }) => exerciseKey(name) === old) || lifts().some(({ exercise }) => exerciseKey(exercise) === old);
  if (!had && !planned) throw new Error('Nothing is saved under “' + from + '”. Look it up in the log first.');
  if (old !== fresh && had && has && !args.confirm) return { renamed: false, next: '“' + from + '” has ' + had + ' and “' + to + '” has ' + has + ' training days. Joined, they become one history and set one weight. Ask if it’s really the same exercise on the same equipment, then call again with confirm.' };
  const isOld = name => exerciseKey(name) === old;
  for (const workout of log.workouts) {
    const joined = [];
    for (const exercise of workout.exercises) {
      const entry = isOld(exercise.name) ? { ...exercise, name: to } : exercise;
      const same = joined.find(other => old !== fresh && exerciseKey(other.name) === fresh && exerciseKey(entry.name) === fresh && other.unit === entry.unit);
      if (same) same.sets = [...same.sets, ...entry.sets];
      else joined.push({ ...entry });
    }
    workout.exercises = joined;
  }
  for (const entry of [...program(), ...practice()]) if (isOld(entry.name)) entry.name = to;
  for (const lift of lifts()) if (isOld(lift.exercise)) lift.exercise = to;
  for (const entry of log.pain) if (entry.exercise && isOld(entry.exercise)) entry.exercise = to;
  const noted = log.notes.some(({ exercise }) => exerciseKey(exercise) === fresh);
  log.notes = old === fresh || !noted ? log.notes.map(entry => (isOld(entry.exercise) ? { ...entry, exercise: to } : entry)) : log.notes.filter(({ exercise }) => !isOld(exercise));
  return { renamed: true, name: to, trainingDays: daysOf(fresh), ...(had && has && old !== fresh ? { joined: true } : {}) };
}

const ours = /^(?:data|before-restore-.*)\.json$/;

export function deleteEverything(dataDir, state, args, person) {
  checked('delete_everything', args);
  const backup = backupStatus(dataDir);
  const files = existsSync(dataDir) ? readdirSync(dataDir) : [];
  if (!args.confirm) {
    return {
      deleted: false, wouldDelete: { ...describeData(state), photos: state.log.photos.length }, ...(backup ? { backupFolder: backup.folder, backups: 'Copies there stay unless they want those gone too.' } : {}),
      next: 'Nothing is deleted yet. Say what would go, that it can’t be undone, and offer a backup first. Call again with confirm only after a clear yes.',
    };
  }
  const copies = args.backupsToo && backup ? removeCopies(dataDir) : 0;
  for (const file of files.filter(name => ours.test(name))) rmSync(join(dataDir, file), { force: true });
  rmSync(photoFolder(dataDir), { recursive: true, force: true });
  rmSync(join(dataDir, 'backup.json'), { force: true });
  return {
    deleted: true, ...(copies ? { backupsDeleted: copies } : backup ? { copiesStayIn: backup.folder } : {}),
    next: 'Everything is gone, including safety limits, so ask about injuries and health again before any training.' + (person ? ' To take ' + person + ' off the list too, use manage_people.' : '') + ' Scheduled reminders in their app still exist, so tell them to delete those there. Old chats aren’t touched either.',
  };
}
