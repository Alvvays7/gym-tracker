import { coachingContext, coachProfile, groupsFor } from './coaching.mjs';
import { describeSet } from './logging.mjs';
import { painPatterns, patternFor } from './pain.mjs';
import { allowedMoves, dayKey, exerciseKey, plannedMoves, planToday, startOfWeek } from './planner.js';
import { convert, dayFromNumber, dayNumber, estimatedMax } from './progress.js';
import { choice, flag, integer, list, number, object, problem, text, tool } from './schema.mjs';
import { bodyweightMoves } from './workout-log.js';

const how = { sleepHours: number(0, 24), energy: choice(['low', 'normal', 'high']) };
const move = object({ name: text(80), sets: integer(1, 10), reps: list(integer(1, 50), 2, 2) }, ['name']);

export const trainingTools = [
  tool('get_today', 'Plan today’s training with an exact weight and a reason for each exercise. Pass minutes, sleepHours, or energy when the user mentions them, for a session that fits a bad day. '
    + 'Pass exercises to use your own choice or their usual routine instead. Use anyway when they want to train although it says rest or completed.',
  object({ minutes: integer(5, 300), ...how, exercises: list(move, 1, 12), anyway: flag })),
  tool('get_weight', 'Get the exact weight and reps to use next, with the reason, for one or more exercises, such as a swap during a workout.',
    object({ exercises: list(move, 1, 12), ...how }, ['exercises'])),
];
for (const { annotations } of trainingTools) annotations.readOnlyHint = true;

// A short or exhausted session still counts as training, but it says nothing about strength.
export const isOffDay = workout => Boolean(workout.shortened) || workout.energy === 'low' || workout.sleepHours < 5;
const isTired = ({ sleepHours, energy }) => energy === 'low' || sleepHours < 5;

const tidy = value => Number(value.toFixed(2));
const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
const isolation = /\b(?:curls?|raises?|fly|flyes?|flies|extensions?|push ?downs?|kickbacks?|shrugs?|crunch(?:es)?|planks?|abduct\w*|adduct\w*|dead bugs?|bird dogs?)\b/i;
const isMain = name => !isolation.test(name) && groupsFor(name).length > 0;
const barbell = name => /\b(?:barbell|bench press|dead ?lift|squat|overhead press|military press)/i.test(name)
  && !/\b(?:dumbbell|db|kettlebell|machine|smith|goblet|cable|split|bodyweight|air|hack|trap)\b/i.test(name);

// The next weight a gym is likely to have. Dumbbell racks go up in 2s or 2.5s, and the weight in use shows which.
function stepFor(name, weight, unit) {
  const kg = unit === 'kg';
  if (/\bkettlebell/i.test(name)) return kg ? 4 : 10;
  if (/\b(?:dumbbell|db)/i.test(name)) return kg ? (weight < 10 ? 1 : weight % 2.5 ? 2 : 2.5) : (weight < 15 ? 2.5 : 5);
  if (/\b(?:squat|dead ?lift|leg press|hip thrust)/i.test(name) && weight >= (kg ? 60 : 135)) return kg ? 5 : 10;
  return kg ? 2.5 : 5;
}

function lighter(name, weight, unit, factor) {
  const step = Math.min(stepFor(name, weight, unit), /\bkettlebell/i.test(name) ? Infinity : unit === 'kg' ? 2.5 : 5);
  const floor = barbell(name) ? (unit === 'kg' ? 20 : 45) : step;
  // Never heavier than now, even for something lighter than an empty bar.
  return tidy(Math.min(weight, Math.max(floor, Math.floor(weight * factor / step + 1e-9) * step)));
}

// The sets that matter: the weight used most, leaving out warm-ups. The heavier one wins a tie.
function workingSets(sets) {
  const top = Math.max(...sets.map(({ weight }) => weight));
  const counts = new Map();
  for (const { weight } of sets) if (weight >= top * 0.6) counts.set(weight, (counts.get(weight) ?? 0) + 1);
  const [weight] = [...counts].reduce((best, item) => (item[1] > best[1] || (item[1] === best[1] && item[0] > best[0]) ? item : best));
  const used = sets.filter(set => set.weight === weight);
  const left = used.map(({ repsLeft }) => repsLeft).filter(value => value !== undefined);
  return { weight, reps: used.map(({ reps }) => reps), left: left.length ? Math.min(...left) : null };
}

function historyOf(state, name, until) {
  const key = exerciseKey(name);
  const found = state.log.workouts.filter(({ day }) => day <= until).flatMap(workout => workout.exercises
    .filter(exercise => exerciseKey(exercise.name) === key).map(({ unit, sets }) => ({ day: workout.day, off: isOffDay(workout), felt: workout.felt, unit, sets })));
  const unit = found.at(-1)?.unit ?? 'kg';
  return {
    unit, all: found,
    lifts: found.flatMap(session => {
      const sets = session.sets.filter(set => set.reps && set.weight !== null)
        .map(set => ({ ...set, weight: session.unit === unit ? set.weight : tidy(convert(set.weight, session.unit, unit)) }));
      return sets.length ? [{ ...session, ...workingSets(sets) }] : [];
    }),
  };
}

const showReps = (low, high) => (low === high ? String(low) : low + '–' + high);
const total = reps => reps.reduce((sum, value) => sum + value, 0);

// Finds how long a lift has gone without more weight or more reps. Time off or a planned drop starts the clock again.
function plateau(sessions) {
  let best = null;
  let since = null;
  let tries = 0;
  let dropped = false;
  sessions.forEach((session, index) => {
    const before = sessions[index - 1];
    const rested = before && daysBetween(before.day, session.day) >= 14;
    const drop = before && session.weight > 0 && session.weight <= before.weight * 0.93;
    if (rested || drop) dropped = drop && !rested;
    const now = { weight: session.weight, total: total(session.reps), top: Math.max(...session.reps) };
    const better = !best || rested || drop || now.weight > best.weight
      || (now.weight === best.weight && (now.total > best.total || now.top > best.top));
    if (better) [best, since, tries] = [now, session.day, 0];
    else tries += 1;
  });
  const days = since ? daysBetween(since, sessions.at(-1).day) : 0;
  return tries >= 3 && days >= 21 ? { since, weeks: Math.floor(days / 7), dropped } : null;
}

// Someone who trains in fives shouldn't be sent back to light weights because the plan says 8 to 12.
function repRange(sessions, asked, plan) {
  if (asked) return [Math.min(...asked), Math.max(...asked)];
  const usual = sessions.slice(-4).map(({ reps }) => Math.max(...reps));
  const fewest = Math.min(...usual);
  // Reaching the planned reps lately means they do follow the plan and only missed once.
  return usual.every(reps => reps < plan[0]) && fewest < plan[0] - 2 ? [fewest, fewest + 2] : plan;
}

export function nextLoad(state, name, { reps: asked, range = [8, 12], now = new Date(), sleepHours, energy } = {}) {
  const today = dayKey(now);
  const { unit, all, lifts } = historyOf(state, name, today);
  const latest = all.at(-1);
  const lastTime = latest && { day: latest.day, sets: latest.sets.map(set => describeSet(set, latest.unit)) };
  const perHand = /\b(?:dumbbells?|db)\b/i.test(name) ? { perHand: true } : {};

  if (!lifts.length) {
    const [low, high] = asked ? [Math.min(...asked), Math.max(...asked)] : range;
    const reps = showReps(low, high);
    if (latest?.sets.some(set => set.weight === null)) {
      return { exercise: name, reps, weight: null, change: 'unknown', lastTime, why: 'The weight wasn’t saved last time. Ask what they used, then correct that workout.' };
    }
    if (latest) {
      const best = Math.max(0, ...latest.sets.map(({ seconds = 0 }) => seconds));
      const timed = best && !latest.sets.some(({ distanceKm }) => distanceKm);
      return { exercise: name, change: 'same', lastTime, why: timed ? 'Last time the longest was ' + best + ' seconds. Aim for about 5 more.' : 'Match last time, or go slightly further if it feels good.' };
    }
    return {
      exercise: name, reps, weight: null, change: 'first', ...perHand,
      why: bodyweightMoves.test(name) ? 'First time logging this. Stop each set with two or three reps left and save how many they did.'
        : 'Never logged, so there’s no honest number to give. Start light, stop with three reps left, and save what they used.',
    };
  }

  const last = lifts.at(-1);
  const normal = lifts.filter(({ off }) => !off);
  const base = normal.at(-1) ?? last;
  const { weight, reps, left } = base;
  const [low, high] = repRange(normal.length ? normal : lifts, asked, range);
  const step = stepFor(name, weight, unit);
  const best = Math.max(...reps);
  const worst = Math.min(...reps);
  const did = reps.join(', ') + ' reps' + (weight ? ' at ' + weight + ' ' + unit : '') + (left === null ? '' : ' with ' + left + ' left');
  const recap = (base === last ? 'Last time: ' : 'Last normal session: ') + did;
  const plan = coachProfile(state).plan;
  const { reports } = coachingContext(state).limits;
  const careful = reports.some(({ kind, text: words }) => kind === 'health' && /\b(?:pregnan\w*|post-?partum|heart)\b/i.test(words));
  const key = exerciseKey(name);
  const pain = state.log.pain.filter(({ day, exercise }) => exercise && exerciseKey(exercise) === key && day >= last.day && daysBetween(day, today) <= 42).at(-1);
  // Bad days count as practice only when the weight was close to normal.
  const practised = lifts.filter(session => session.weight >= weight * 0.9).at(-1);
  const away = daysBetween(practised.day, today);
  const stuck = plateau(normal);
  const pattern = patternFor(painPatterns(state, now), name);

  const result = (change, next, aim, why, extra = {}) => ({
    exercise: name, reps: showReps(low, Math.max(high, aim)), weight: next, unit, ...perHand, aim, change, why, lastTime, ...extra,
  });
  const drop = (factor, aim, why, extra) => {
    if (!weight) return result('down', 0, Math.max(1, Math.floor(worst * factor)), why, extra);
    const next = lighter(name, weight, unit, factor);
    return next < weight ? result('down', next, aim, why, extra) : result('same', weight, Math.max(1, Math.floor(worst * factor)), why + ' That’s already the lightest, so do fewer reps instead.', extra);
  };

  if (pain) return drop(0.8, low, 'It hurt on ' + pain.day + ', so start clearly lighter and stop if it comes back.');
  if (away >= 14) {
    return drop(away >= 56 ? 0.7 : away >= 28 ? 0.8 : 0.9, low, 'It’s been ' + Math.floor(away / 7) + ' weeks since they ' + (practised === last ? 'last did this' : 'lifted about this much') + ', at ' + (weight ? weight + ' ' + unit : 'bodyweight') + '. Start lighter; it comes back quickly.');
  }
  if (isTired({ sleepHours, energy })) return drop(0.9, low, 'A tired day, so a little lighter than ' + (weight ? weight + ' ' + unit : 'usual') + '. Stop each set with three reps left.');
  if (pattern) return result('same', weight, Math.min(worst, high), recap + '. ' + pattern.summary + ' Suggest a swap, or keep it easy and pain-free. It doesn’t go up for now.', { painPattern: pattern.area });
  if (careful) return result('same', weight, Math.min(worst, high), recap + '. Weights don’t go up while a pregnancy or heart condition is saved. Follow the care team’s advice.');
  // Asked for clearly more reps than they do now, so work back from their best set.
  if (asked && weight && best < low - 2) {
    const estimate = lighter(name, weight, unit, estimatedMax({ weight, reps: best }) / (1 + (low + 2) / 30) / weight);
    return result('down', estimate, low, recap + '. Lighter, to fit ' + low + ' to ' + high + ' reps.');
  }
  if (stuck) {
    const { weeks, since, dropped } = stuck;
    const extra = { stuckSince: since };
    if (plan?.calories < 0) return result('same', weight, Math.min(worst + 1, high), 'Steady for ' + weeks + ' weeks while eating less, which is a good result. Keep it here.', extra);
    if (!weight) return result('same', 0, best, 'No extra reps for ' + weeks + ' weeks. Add one more set, or try a harder version.', extra);
    if (dropped) return result('swap', weight, low, 'Stuck for ' + weeks + ' weeks, even after dropping the weight and building back up. Swap to a similar exercise for four to six weeks.', extra);
    return drop(0.9, high, 'Stuck at ' + weight + ' ' + unit + ' for ' + weeks + ' weeks. Drop about 10%, aim for ' + high + ' reps, and build back up past it.', extra);
  }
  if (!weight) return result('up', 0, best + 1, recap + '. Aim for one more rep in at least one set.');

  if (/\bassist/i.test(name)) {
    // On an assisted machine, less weight is harder.
    if (worst >= high && weight > step) return result('up', tidy(weight - step), low, recap + '. Every set reached ' + high + ', so use ' + step + ' ' + unit + ' less help.');
    return result('same', weight, Math.min(worst + 1, high), recap + '. Same help until every set reaches ' + high + '.');
  }
  const easy = worst >= low && (left >= 3 || (left === null && base.felt === 'easy'));
  if (worst >= high || easy) {
    if (high - low < 2 && (left === 0 || base.felt === 'hard')) return result('same', weight, high, recap + ', but there was nothing left. Do it once more before adding weight.');
    // Small dumbbells jump by a lot. Wait until the lowest planned reps look realistic at the next weight.
    const ready = Math.min(high + 4, Math.round(((1 + low / 30) * (weight + step) / weight - 1) * 30));
    if (step / weight > 0.1 && worst < ready) {
      return result('same', weight, ready, recap + '. The next weight up is a big jump, so get ' + ready + ' reps in every set first.');
    }
    return result('up', tidy(weight + step), low, recap + '. ' + (worst >= high ? 'Every set reached ' + high : 'There was plenty left') + ', so add ' + step + ' ' + unit + '.');
  }
  if (best < low) {
    const earlier = normal.at(-2);
    if (earlier && earlier.weight === weight && Math.max(...earlier.reps) < low) {
      return drop(0.95, low, 'Under ' + low + ' reps twice in a row at ' + weight + ' ' + unit + ', so take a small step back.');
    }
    return result('same', weight, low, recap + '. Stay here until every set reaches ' + low + '.');
  }
  return result('same', weight, Math.min(worst + 1, high), recap + '. Keep the weight and add a rep. It goes up when every set reaches ' + high + '.');
}

const overlap = (first, second) => {
  const shared = first.filter(key => second.includes(key)).length;
  return shared / Math.min(first.length, second.length);
};
const keysOf = workout => workout.exercises.map(({ name }) => exerciseKey(name));

// People with their own routine get that routine back, starting with the session they did longest ago.
function ownRoutine(workouts, day) {
  const from = dayFromNumber(dayNumber(day) - 28);
  const library = new Set(plannedMoves.map(exerciseKey));
  const kinds = [];
  let count = 0;
  for (const workout of workouts.filter(entry => entry.day >= from)) {
    const keys = keysOf(workout);
    const kind = kinds.find(known => overlap(known.keys, keys) >= 0.6);
    if (kind) {
      kind.last = workout.day;
      // A short or one-exercise day still counts as that session, but isn't what the full one looks like.
      if (keys.length > 1 && (!isOffDay(workout) || isOffDay(kind.usual))) Object.assign(kind, { usual: workout, keys });
    } else if (keys.length > 1 && keys.filter(key => !library.has(key)).length * 2 >= keys.length) {
      kinds.push({ keys, last: workout.day, usual: workout });
    } else continue;
    count += 1;
  }
  if (count < 2) return null;
  const { usual } = kinds.reduce((oldest, kind) => (kind.last < oldest.last ? kind : oldest));
  return {
    title: usual.title ?? 'Your usual session',
    exercises: usual.exercises.map(({ name, sets }) => {
      const lifts = sets.filter(set => set.reps && set.weight !== null);
      return { name, sets: Math.min(6, lifts.length ? workingSets(lifts).reps.length : sets.length), main: isMain(name) };
    }),
  };
}

// The full session for a day, using only what was logged before it.
function fullSession(state, day) {
  const before = state.log.workouts.filter(workout => workout.day < day);
  const own = ownRoutine(before, day);
  if (own) return own;
  const sessions = before.map(workout => ({ kind: 'workout', day: workout.day }));
  const [year, month, date] = day.split('-').map(Number);
  const { title, exercises } = planToday({ ...coachProfile(state), workoutDays: 8, paused: false }, [], sessions, null, new Date(year, month - 1, date, 12));
  return { title, exercises: exercises.map(({ name, area, sets, reps }) => ({ name, area, sets, range: reps.split('–').map(Number), main: isMain(name) })) };
}

// Big lifts that a short session left out earlier this week.
function missedThisWeek(state, monday, today) {
  const week = state.log.workouts.filter(({ day }) => day >= monday && day <= today);
  const done = new Set(week.flatMap(keysOf));
  return week.filter(workout => workout.shortened && workout.day < today)
    .flatMap(({ day }) => fullSession(state, day).exercises)
    .filter(({ name, main }, index, moves) => main && !done.has(exerciseKey(name)) && moves.findIndex(other => exerciseKey(other.name) === exerciseKey(name)) === index);
}

const restFor = (move, rest) => (move.main ? rest : Math.min(rest, 60));
const lengthOf = (moves, rest) => Math.round(4 + moves.reduce((sum, move) => sum + 1.5 + move.sets * (0.75 + restFor(move, rest) / 60), 0));

// Trims extra sets first, then the least important exercise, until it fits.
function fitTime(moves, minutes, rest) {
  const kept = moves.map(move => ({ ...move }));
  while (lengthOf(kept, rest) > minutes) {
    const long = kept.findLastIndex(({ sets }) => sets > 2);
    if (long !== -1) kept[long].sets -= 1;
    else if (kept.length > 1) {
      const small = kept.findLastIndex(({ main }) => !main);
      kept.splice(small === -1 ? kept.length - 1 : small, 1);
    } else {
      kept[0].sets = 1;
      break;
    }
  }
  return kept;
}

function checked(name, args) {
  const found = problem(trainingTools.find(tool => tool.name === name).inputSchema, args);
  if (found) throw new Error(found);
}

export function getWeight(state, args, now = new Date()) {
  checked('get_weight', args);
  const { limits, notices } = coachingContext(state);
  if (limits.trainingPaused) return { type: 'hold', exercises: [], notices };
  const { allowed, removed } = allowedMoves(args.exercises, limits.blockedGroups);
  const { plan } = coachProfile(state);
  return {
    exercises: allowed.map(({ name, sets, reps }) => ({ ...(sets ? { sets } : {}), ...nextLoad(state, name, { ...args, reps, range: plan?.reps, now }) })),
    ...(removed.length ? { leftOut: removed.map(({ name }) => name) } : {}), notices,
  };
}

export function getToday(state, args, now = new Date()) {
  checked('get_today', args);
  const { limits, notices } = coachingContext(state);
  const profile = coachProfile(state);
  const today = dayKey(now);
  const monday = startOfWeek(now);
  const trained = [...new Set(state.log.workouts.filter(({ day }) => day >= monday && day <= today).map(({ day }) => day))];
  const doneToday = trained.includes(today);
  const daysLeft = 7 - daysBetween(monday, today) - (doneToday ? 1 : 0);
  const left = Math.max(0, profile.workoutDays - trained.length);
  const week = {
    done: trained.length, planned: profile.workoutDays, daysLeft,
    ...(left > daysLeft ? { note: 'There’s room for ' + daysLeft + ' more this week, not ' + left + '. Put the big lifts first and don’t cram the rest in.' } : {}),
  };
  const base = { day: today, week, notices };
  const custom = args.exercises;
  if (limits.trainingPaused) return { ...base, type: 'hold', exercises: [], why: 'Training is paused because of a reported injury.' };
  if (!profile.goal && !custom) return { ...base, type: 'setup', exercises: [], why: 'There’s no goal yet. Ask what they want, or pass the exercises they want to do today.' };
  if (!custom && !args.anyway) {
    if (doneToday) return { ...base, type: 'completed', exercises: [], why: 'Today’s training is already logged.' };
    if (!left) return { ...base, type: 'rest', exercises: [], why: 'All ' + profile.workoutDays + ' planned sessions are done this week.' };
  }

  const plan = profile.plan ?? {};
  const full = custom ? { title: 'Today’s session', exercises: custom.map(({ name, sets, reps }) => ({ name, sets: sets ?? plan.sets ?? 3, reps, main: isMain(name) })) } : fullSession(state, today);
  const { allowed: fitting, removed } = allowedMoves(full.exercises, limits.blockedGroups);
  // An exercise that keeps coming before pain is left out unless they ask for it.
  // With three or more suspects, dropping them all would gut the session, so their weights are only held.
  const patterns = custom ? [] : painPatterns(state, now).filter(({ exercises }) => exercises.length < 3);
  const allowed = fitting.filter(({ name }) => !patternFor(patterns, name));
  const painful = fitting.filter(({ name }) => patternFor(patterns, name)).map(({ name }) => ({ exercise: name, why: patternFor(patterns, name).summary }));
  if (!allowed.length) return { ...base, type: 'hold', exercises: [], why: 'Nothing in this session fits the saved limits and pain history. Suggest exercises that do.', ...(painful.length ? { leftOutForPain: painful } : {}) };

  const tired = isTired(args);
  const missed = missedThisWeek(state, monday, today);
  let moves = allowed;
  // A normal day picks up big lifts that a short session missed.
  const caught = !custom && !tired && !args.minutes ? allowedMoves(missed, limits.blockedGroups).allowed
    .filter(({ name, area }) => !patternFor(patterns, name) && !moves.some(other => (area && other.area === area) || exerciseKey(other.name) === exerciseKey(name))).slice(0, 2) : [];
  moves = [...moves, ...caught.map(move => ({ ...move, sets: Math.min(move.sets, 2), caughtUp: true }))];
  if (tired) moves = moves.map(move => ({ ...move, sets: Math.max(Math.min(move.sets, 2), move.sets - 1) }));
  const rest = args.minutes ? Math.min(plan.rest ?? 90, 90) : plan.rest ?? 90;
  if (args.minutes) moves = fitTime(moves, args.minutes, rest);
  const cut = allowed.filter(({ name }) => !moves.some(other => other.name === name)).map(({ name }) => name);
  const shortened = cut.length > 0 || total(moves.map(({ sets }) => sets)) < total(allowed.map(({ sets }) => sets));

  return {
    ...base, type: 'train', title: full.title, minutes: lengthOf(moves, rest),
    exercises: moves.map(({ name, sets, reps, range, main, caughtUp }) => ({
      ...nextLoad(state, name, { ...args, reps, range: range ?? plan.reps, now }), sets, restSeconds: restFor({ main }, rest),
      ...(caughtUp ? { caughtUp: 'Missed in a short session earlier this week.' } : {}),
    })),
    ...(removed.length ? { leftOut: removed.map(({ name }) => name) } : {}),
    ...(painful.length ? { leftOutForPain: painful } : {}),
    ...(cut.length ? { cutForTime: cut } : {}),
    ...(state.log.workouts.some(({ day }) => day === dayFromNumber(dayNumber(today) - 1)) ? { trainedYesterday: true } : {}),
    ...(tired ? { restIsFine: 'Resting or a short walk is a good choice too. Missing one day costs nothing.' } : {}),
    // Saved with the workout, these keep a bad day from looking like lost strength.
    ...(tired || args.minutes ? { logWith: { ...(shortened ? { shortened: true } : {}), ...Object.fromEntries(['sleepHours', 'energy'].filter(key => key in args).map(key => [key, args[key]])) } } : {}),
  };
}
