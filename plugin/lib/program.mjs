import { coachNow } from './clock.mjs';
import { breakOn, isOff } from './breaks.mjs';
import { dayKey, exerciseKey } from './planner.js';
import { dayFromNumber, dayNumber, weekdayOf, weekdays } from './progress.js';
import { choice, date, flag, integer, list, number, object, problem, string, text, tool } from './schema.mjs';

const oneSet = object({ reps: integer(1, 50), percent: number(20, 110), more: flag }, ['reps']);
const exercise = object({
  setPlan: list(oneSet, 1, 10), max: number(1, 1000), maxUnit: choice(['kg', 'lb']), superset: text(10),
  name: text(80), sets: integer(1, 10), reps: list(integer(1, 50), 2, 2), minutes: number(1, 1440), distanceKm: number(0.005, 500), distanceMiles: number(0.003, 310),
  seconds: integer(1, 3600), restSeconds: integer(10, 900), note: text(200),
}, ['name']);
const sessions = minimum => list(object({ name: text(60), weekday: choice(weekdays), exercises: list(exercise, 1, 15) }, ['name', 'exercises']), minimum, 84);

export const programTools = [
  tool('save_program', 'Save the training program they follow, or one you wrote together, after they confirm it. Sessions repeat in order. Give weekday only when they train on fixed days, then for every session. '
    + 'List a session twice if it comes twice. For sets that differ, such as 5/3/1, use setPlan: one entry per set, with percent of their max if the program uses it and more for “as many as possible”. Give max if they know it; otherwise it’s estimated from the log. To raise a max later, pass only maxes, without sessions; the rest stays the same. Exercises with the same superset letter are done back to back. Give seconds for what they hold or do for time, such as a 45-second plank, distanceKm for carries and sleds (0.03 is 30 m), restSeconds when the program says how long to rest, and note for what it says about an exercise, such as a slow lowering. For a cycle of several weeks, list every session in order without weekdays. This replaces the whole saved program; an empty list stops following it. Weights aren’t part of it, because they are worked out each day.',
  object({ sessions: sessions(0), maxes: { ...list(object({ exercise: text(80), max: number(1, 1000), unit: choice(['kg', 'lb']) }, ['exercise', 'max', 'unit']), 1, 15), description: 'New maxes for lifts in the saved program, after a yes.' }, once: { ...flag, description: 'True for a program with an end, such as eight weeks that change every week. List every session in order, from the one they do next. When the last one is done, the coach asks what’s next instead of starting over. For the same few sessions again and again, leave it out.' } })),
];
export const storedProgram = list(object({ savedOn: date, sessions: sessions(1), once: flag, after: string, maxesOn: date }, ['savedOn', 'sessions']), 0, 1);

const mondayOf = day => dayFromNumber(dayNumber(day) - weekdays.indexOf(weekdayOf(day)));
const same = (first, second) => first.trim().toLowerCase() === second?.trim().toLowerCase();

export function saveProgram(state, args, now = coachNow()) {
  const found = problem(programTools[0].inputSchema, args);
  if (found) throw new Error(found);
  if (Boolean(args.sessions) === Boolean(args.maxes)) throw new Error('Give either sessions, for the whole program, or maxes, for new maxes only.');
  if (args.maxes) return saveMaxes(state, args.maxes, now);
  if (args.sessions.some(({ exercises }) => exercises.some(({ max, maxUnit }) => Boolean(max) !== Boolean(maxUnit)))) throw new Error('Give max and maxUnit together.');
  const fixed = args.sessions.filter(({ weekday }) => weekday);
  if (fixed.length && fixed.length < args.sessions.length) throw new Error('Give a weekday for every session, or for none of them.');
  if (new Set(fixed.map(({ weekday }) => weekday)).size < fixed.length) throw new Error('Two sessions are on the same weekday. Put them together as one session.');
  if (args.once && fixed.length) throw new Error('A program that ends needs every session in order, without weekdays.');
  const last = state.log.workouts.at(-1);
  state.log.program = args.sessions.length ? [{
    savedOn: dayKey(now), ...(args.once === undefined ? {} : { once: args.once }), ...(last ? { after: last.id } : {}),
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

function saveMaxes(state, maxes, now) {
  const program = state.log.program[0];
  if (!program) throw new Error('No program is saved. Save it first, with every session.');
  for (const { exercise, max, unit } of maxes) {
    const moves = program.sessions.flatMap(({ exercises }) => exercises).filter(({ name, setPlan }) => setPlan && exerciseKey(name) === exerciseKey(exercise));
    if (!moves.length) throw new Error(exercise + ' has no sets that go by a max in the saved program.');
    for (const move of moves) Object.assign(move, { max, maxUnit: unit });
  }
  program.maxesOn = dayKey(now);
  return { saved: true, program: programSummary(state, now) };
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

// Week 1 to week 8 is a plan with an end. The same names again and again aren't.
export function endsOnce({ once, sessions: all }) {
  if (once !== undefined || all[0].weekday) return Boolean(once);
  return new Set(all.map(({ name }) => name.match(/\b(?:w|wk|week)\s*(\d+)/i)?.[1]).filter(Boolean)).size > 1;
}
export const finishedProgram = {
  why: 'That was the last session of their program. Celebrate, say what they got out of it, and ask what’s next: do it again with the new weights, or a new one. Then save it with save_program. For the same one again, send every session again, and raise max where they got stronger. Where they missed the last set week after week, lower it by about 5 to 10%, so the reps are there again. That isn’t a step back: it’s how it keeps going.',
};

// The session for a day, or null on a day off with a fixed schedule. Something unrelated, such as a swim, doesn't use up a turn.
export function programSession(state, workouts, day, anyway = false, again = false) {
  const program = state.log.program[0];
  if (!program) return null;
  const all = program.sessions;
  const ends = endsOnce(program);
  const from = ends ? program.savedOn : dayFromNumber(dayNumber(day) - 60);
  // What was logged before they started it belongs to something else.
  const first = ends ? workouts.findIndex(({ id }) => id === program.after) + 1 : 0;
  let due = 0;
  const done = [];
  for (const workout of workouts.slice(first)) {
    if (workout.day < from || workout.day > day || (workout.day === day && !again)) continue;
    const index = matchSession(workout, all, due);
    if (index === null) continue;
    due = (index + 1) % all.length;
    done.push({ day: workout.day, index });
  }
  if (ends) {
    const place = done.length ? done.at(-1).index + 1 : 0;
    if (place === all.length) return { session: anyway ? all[0] : null, finished: done.at(-1).day, next: { name: all[0].name } };
    return { session: all[due], place: place + 1, of: all.length };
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

export function programSummary(state, now = coachNow()) {
  const program = state.log.program[0];
  if (!program) return null;
  const { session, next, finished, place, of } = programSession(state, state.log.workouts, dayKey(now), false, true);
  return {
    savedOn: program.savedOn, ...(finished ? { finished } : of ? { progress: 'session ' + place + ' of ' + of + ' comes next' } : {}), next: finished ? null : session?.name ?? next.name + ' on ' + next.weekday,
    sessions: program.sessions.map(({ name, weekday, exercises }) => ({
      name, ...(weekday ? { weekday } : {}),
      exercises: exercises.map(({ name: move, sets, reps, minutes, distanceKm, setPlan, superset, seconds, restSeconds, note }) => [move, setPlan ? setPlan.map(set => set.reps + (set.more ? '+' : '') + (set.percent ? ' at ' + set.percent + '%' : '')).join(' / ') : sets && reps ? sets + ' x ' + (reps[0] === reps[1] ? reps[0] : reps.join('–')) : sets ? sets + ' sets' : reps ? reps.join('–') + ' reps' : '',
        distanceKm ? (distanceKm < 1 ? Math.round(distanceKm * 1000) + ' m' : distanceKm + ' km') : '', seconds ? seconds + ' seconds' : '', restSeconds ? 'rest ' + restSeconds + ' s' : '', note ? 'note: ' + note : '', minutes ? minutes + ' min' : '', superset ? 'superset ' + superset : ''].filter(Boolean).join(', ')),
    })),
  };
}
