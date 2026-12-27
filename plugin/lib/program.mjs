import { breakOn, isOff } from './breaks.mjs';
import { dayKey, exerciseKey } from './planner.js';
import { dayFromNumber, dayNumber, weekdayOf, weekdays } from './progress.js';
import { choice, date, flag, integer, list, number, object, problem, text, tool } from './schema.mjs';

const oneSet = object({ reps: integer(1, 50), percent: number(20, 110), more: flag }, ['reps']);
const exercise = object({
  setPlan: list(oneSet, 1, 10), max: number(1, 1000), maxUnit: choice(['kg', 'lb']), superset: text(10),
  name: text(80), sets: integer(1, 10), reps: list(integer(1, 50), 2, 2), minutes: number(1, 1440), distanceKm: number(0.05, 500),
}, ['name']);
const sessions = minimum => list(object({ name: text(60), weekday: choice(weekdays), exercises: list(exercise, 1, 15) }, ['name', 'exercises']), minimum, 28);

export const programTools = [
  tool('save_program', 'Save the training program they follow, or one you wrote together, after they confirm it. Sessions repeat in order. Give weekday only when they train on fixed days, then for every session. '
    + 'List a session twice if it comes twice. For sets that differ, such as 5/3/1, use setPlan: one entry per set, with percent of their max if the program uses it and more for “as many as possible”. Give max if they know it; otherwise it’s estimated from the log. Exercises with the same superset letter are done back to back. For a cycle of several weeks, list every session in order without weekdays. This replaces the whole saved program; an empty list stops following it. Weights aren’t part of it, because they are worked out each day.',
  object({ sessions: sessions(0) }, ['sessions'])),
];
export const storedProgram = list(object({ savedOn: date, sessions: sessions(1) }, ['savedOn', 'sessions']), 0, 1);

const mondayOf = day => dayFromNumber(dayNumber(day) - weekdays.indexOf(weekdayOf(day)));
const same = (first, second) => first.trim().toLowerCase() === second?.trim().toLowerCase();

export function saveProgram(state, args, now = new Date()) {
  const found = problem(programTools[0].inputSchema, args);
  if (found) throw new Error(found);
  if (args.sessions.some(({ exercises }) => exercises.some(({ max, maxUnit }) => Boolean(max) !== Boolean(maxUnit)))) throw new Error('Give max and maxUnit together.');
  const fixed = args.sessions.filter(({ weekday }) => weekday);
  if (fixed.length && fixed.length < args.sessions.length) throw new Error('Give a weekday for every session, or for none of them.');
  if (new Set(fixed.map(({ weekday }) => weekday)).size < fixed.length) throw new Error('Two sessions are on the same weekday. Put them together as one session.');
  state.log.program = args.sessions.length ? [{
    savedOn: dayKey(now),
    sessions: [...args.sessions].sort((first, second) => weekdays.indexOf(first.weekday) - weekdays.indexOf(second.weekday))
      .map(session => ({ ...session, exercises: session.exercises.map(move => (move.reps ? { ...move, reps: [Math.min(...move.reps), Math.max(...move.reps)] } : move)) })),
  }] : [];
  if (fixed.length) {
    state.details.workoutDays = fixed.length;
    if (state.details.trainingDays) state.details.trainingDays = fixed.map(({ weekday }) => weekday);
  }
  if (!fixed.length && args.sessions.length) state.details.workoutDays ??= Math.min(7, args.sessions.length);
  return { saved: true, program: programSummary(state, now), workoutDays: state.details.workoutDays ?? null };
}

function likeness(workout, session) {
  if (same(session.name, workout.title)) return 2;
  const done = new Set(workout.exercises.map(({ name }) => exerciseKey(name)));
  const wanted = session.exercises.map(({ name }) => exerciseKey(name));
  const shared = wanted.filter(key => done.has(key)).length / Math.min(wanted.length, done.size);
  return shared >= 0.5 ? shared : 0;
}

// Which session of the program a workout was. When two look the same, it's the one that was due next.
function matchSession(workout, all, due) {
  let best = null;
  for (let step = 0; step < all.length; step += 1) {
    const index = (due + step) % all.length;
    const score = likeness(workout, all[index]);
    if (score > (best?.score ?? 0)) best = { index, score };
  }
  return best?.index ?? null;
}

// The session for a day, or null on a day off with a fixed schedule. Something unrelated, such as a swim, doesn't use up a turn.
export function programSession(state, workouts, day, anyway = false, again = false) {
  const program = state.log.program[0];
  if (!program) return null;
  const all = program.sessions;
  const from = dayFromNumber(dayNumber(day) - 60);
  let due = 0;
  const done = [];
  for (const workout of workouts) {
    if (workout.day < from || workout.day > day || (workout.day === day && !again)) continue;
    const index = matchSession(workout, all, due);
    if (index === null) continue;
    due = (index + 1) % all.length;
    done.push({ day: workout.day, index });
  }
  if (!all[0].weekday) return { session: all[due] };

  const today = weekdays.indexOf(weekdayOf(day));
  const place = index => weekdays.indexOf(all[index].weekday);
  const doneNow = new Set(done.filter(entry => entry.day >= mondayOf(day)).map(({ index }) => index));
  const open = all.map((_, index) => index).filter(index => !doneNow.has(index));
  const scheduled = open.find(index => place(index) === today);
  // Only count a session as missed once the program was in use.
  const dateOf = index => dayFromNumber(dayNumber(mondayOf(day)) + place(index));
  const missed = open.filter(index => place(index) < today && dateOf(index) >= program.savedOn && !isOff(breakOn(state, dateOf(index))));
  const next = open.find(index => place(index) > today) ?? 0;
  const about = { ...(missed.length ? { missed: missed.map(index => all[index].name) } : {}), next: { name: all[next].name, weekday: all[next].weekday } };
  if (scheduled !== undefined) return { session: all[scheduled], ...about };
  return { session: anyway ? all[missed[0] ?? next] : null, ...about };
}

export function programSummary(state, now = new Date()) {
  const program = state.log.program[0];
  if (!program) return null;
  const { session, next } = programSession(state, state.log.workouts, dayKey(now));
  return {
    savedOn: program.savedOn, next: session?.name ?? next.name + ' on ' + next.weekday,
    sessions: program.sessions.map(({ name, weekday, exercises }) => ({
      name, ...(weekday ? { weekday } : {}),
      exercises: exercises.map(({ name: move, sets, reps, minutes, distanceKm, setPlan, superset }) => [move, setPlan ? setPlan.map(set => set.reps + (set.more ? '+' : '') + (set.percent ? ' at ' + set.percent + '%' : '')).join(' / ') : sets && reps ? sets + ' x ' + (reps[0] === reps[1] ? reps[0] : reps.join('–')) : sets ? sets + ' sets' : reps ? reps.join('–') + ' reps' : '',
        distanceKm ? distanceKm + ' km' : '', minutes ? minutes + ' min' : '', superset ? 'superset ' + superset : ''].filter(Boolean).join(', ')),
    })),
  };
}
