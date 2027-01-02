import { coachNow } from './clock.mjs';
import { bodyOf, fillers, gentleMoves, gentleStart, trainingCare, unfit } from './conditions.mjs';
import { easedOn } from './hard-weeks.mjs';
import { ideasFor, areaOf, neglectedAreas } from './balance.mjs';
import { breakOn, comingBack, easyWeekDue, isOff, raceAfterSick } from './breaks.mjs';
import { anyCardio, cardioHistory, cardioMinutes, clock, easeReason, isCardio, isMachineCardio, isOffDay, isTired, nextCardio, runsApart, usuallyTired, walkFirst } from './cardio.mjs';
import { sleptBefore } from './daily.mjs';
import { gymDays, coachProfile, coachingContext, foodOnly, groupsFor, isChild, liveGoals, whyPaused } from './coaching.mjs';
import { describeSet, strangeSet } from './logging.mjs';
import { atPlace, currentKit, fitEquipment, isLimited, needs, sizesFor, withGear } from './equipment.mjs';
import { painPatterns, patternFor } from './pain.mjs';
import { allowedMoves, cardioKind, dayKey, exerciseKey, plannedMoves, sessionsFor, startOfWeek } from './planner.js';
import { finishedProgram, programSession } from './program.mjs';
import { firstTry, unlikely } from './first-weights.mjs';
import { canStack, noteFor, stepOf, topOf } from './exercise-notes.mjs';
import { fastingForTraining } from './fasting.mjs';
import { balanceWork } from './steady.mjs';
import { harderLoaded, harderThan, nextSetting } from './harder.mjs';
import { backFrom, heldBack, stillHealing, stillThere } from './healed.mjs';
import { variantOf } from './variants.mjs';
import { goalRange, isGoalLift, meetFor, missingGoalLifts, strongSession, withGoalLifts } from './lift-goals.mjs';
import { practiceFor, practiceOnly } from './practice.mjs';
import { isSore, soreNote, soreOn } from './soreness.mjs';
import { classGoal, clearDay, easeForEvent, eventPhase, forLegs, generatedTitles, fitnessClass, gymOnly, isAvoided, isGymDay, legsRest, nextGymDay, sportsOn } from './schedule.mjs';
import { bodyShare, convert, dayFromNumber, dayNumber, estimatedMax, isAssisted, localDate, weekdayOf } from './progress.js';
import { splitSession } from './splits.mjs';
import { focusMoves, fullBody, inFocus, liftingDays, withCore } from './full-body.mjs';
import { hyroxNote, hyroxSession } from './hyrox.mjs';
import { warmUpFor } from './warm-up.mjs';
import { choice, flag, integer, list, number, object, problem, text, tool } from './schema.mjs';
import { bodyweightMoves } from './workout-log.js';
import { withinCap } from './weight-cap.mjs';

const how = { sleepHours: number(0, 24), energy: choice(['low', 'normal', 'high']) };
const move = object({ name: text(80), sets: integer(1, 10), reps: list(integer(1, 50), 2, 2), minutes: number(1, 1440), distanceKm: number(0.05, 500), distanceMiles: number(0.03, 310) }, ['name']);

export const trainingTools = [
  tool('get_today', 'Plan today’s training with an exact weight and a reason for each exercise. Pass minutes, sleepHours, or energy when the user mentions them, for a session that fits a bad day. '
    + 'It follows their saved program and equipment. Pass exercises only for a different session. Once part of it is logged, it gives what’s left and the next set. On the day after training it can say restDay, to spread the week. Use anyway when they want to train although it says rest or completed, such as a second session. Pass place when they’re at another saved place than usual.',
  object({ minutes: integer(5, 300), ...how, exercises: list(move, 1, 12), anyway: flag, place: text(60) })),
  tool('get_weight', 'Get the exact weight and reps to use next, with the reason, for one or more exercises, such as a swap or the next set during a workout.',
    object({ exercises: list(move, 1, 12), ...how, place: text(60) }, ['exercises'])),
  tool('get_week', 'Show the next seven days: which session comes on which day, and the weights known so far. Use it for “what’s tomorrow?” or “what does my week look like?”', object({})),
];
for (const { annotations } of trainingTools) annotations.readOnlyHint = true;

const tidy = value => Number(value.toFixed(2));
const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
const isolation = /\b(?:curls?|raises?|fly|flyes?|flies|extensions?|push ?downs?|kickbacks?|shrugs?|crunch(?:es)?|planks?|abduct\w*|adduct\w*|dead bugs?|bird dogs?|pec[- ]?dec\w*|cross[- ]?overs?|butterfl\w*|sit[- ]?ups?|twists?|rear delts?|delts?|laterals|halos?|battl\w* ropes?|slams?|hyper\w*|pull[- ]?throughs?|jefferson|windmills?|wood[- ]?chop\w*|swim\w*|throw\w*|dead[- ]?hangs?|crawls?)\b/i;
const isMain = name => !isolation.test(name) && groupsFor(name).length > 0;
const barbell = name => /\b(?:barbell|bench press|dead ?lift|squat|overhead press|military press)/i.test(name)
  && !/\b(?:dumbbell|db|kettlebell|machine|smith|goblet|cable|split|bodyweight|air|hack|trap)\b/i.test(name);

// The next weight a gym is likely to have. Dumbbell racks go up in 2s or 2.5s, and the weight in use shows which.
function stepFor(name, weight, unit, kit) {
  const kg = unit === 'kg';
  const bigger = sizesFor(kit, name, unit)?.list.find(size => size > weight + 0.05);
  if (bigger) return tidy(bigger - weight);
  if (/\b(?:dumbbell|db)/i.test(name) || (needs(name)?.includes('dumbbells') && !/\bbarbell\b/i.test(name))) return kg ? (weight < 10 ? 1 : weight % 2.5 ? 2 : 2.5) : (weight < 15 ? 2.5 : 5);
  if (/\bleg press\b/i.test(name) && weight >= (kg ? 40 : 90)) return kg ? 5 : 10;
  if (/\b(?:squat|dead ?lift|hip thrust)/i.test(name) && weight >= (kg ? 60 : 135)) return kg ? 5 : 10;
  return kg ? 2.5 : 5;
}

// The heaviest of some sizes that isn't over a weight, or else the lightest one.
const atMost = (list, weight) => list.findLast(size => size <= weight + 0.05) ?? list[0];
// How many reps with one weight are as hard as some reps with another.
const matching = (reps, weight, other) => Math.round(30 * ((1 + reps / 30) * weight / other - 1));

function lighter(name, weight, unit, factor, kit) {
  const sizes = sizesFor(kit, name, unit);
  if (sizes) return Math.min(weight, atMost(sizes.list, weight * factor));
  const step = Math.min(stepFor(name, weight, unit), unit === 'kg' ? 2.5 : 5);
  const floor = barbell(name) ? (unit === 'kg' ? 20 : 45) : step;
  // Never heavier than now, even for something lighter than an empty bar.
  return tidy(Math.min(weight, Math.max(floor, Math.floor(weight * factor / step + 1e-9) * step)));
}

// The sets that matter: the weight used most, leaving out warm-ups. The heavier one wins a tie.
function workingSets(sets, wanted = null) {
  const top = Math.max(...sets.map(({ weight }) => weight));
  const counts = new Map();
  for (const { weight } of sets) if (weight >= top * 0.6) counts.set(weight, (counts.get(weight) ?? 0) + 1);
  // A heavy set and lighter ones after it are two exercises in some programs, and the reps tell them apart.
  if (wanted) for (const weight of [...counts.keys()]) if (counts.size > 1 && !sets.some(set => set.weight === weight && set.reps >= wanted[0] - 2 && set.reps <= wanted[1] + 3)) counts.delete(weight);
  const [weight] = [...counts].reduce((best, item) => (item[1] > best[1] || (item[1] === best[1] && item[0] > best[0]) ? item : best));
  const used = sets.filter(set => set.weight === weight);
  const left = used.map(({ repsLeft }) => repsLeft).filter(value => value !== undefined);
  return { weight, reps: used.map(({ reps }) => reps), left: left.length ? Math.min(...left) : null };
}

// Pounds logged elsewhere become the kilos this gym has, rounded down to what can be loaded.
const gymWeight = (weight, from, to) => { const size = to === 'kg' ? weight >= 20 ? 2.5 : 1 : weight >= 20 ? 5 : 2.5; return Math.max(Math.min(size, weight && size), Math.floor(convert(weight, from, to) / size + 0.02) * size); };

// Left and right logged apart: the weaker side sets the weight for both.
function weakerSide(sets) {
  const [left, right] = ['left', 'right'].map(side => sets.filter(set => set.side === side && set.reps && set.weight !== null));
  if (!left.length || !right.length) return null;
  const best = side => Math.max(...side.map(set => (set.weight ? estimatedMax(set) : set.reps)));
  const even = Math.abs(best(left) - best(right)) < 0.01 && total(left.map(({ reps }) => reps)) === total(right.map(({ reps }) => reps));
  const weaker = best(left) < best(right) || (best(left) === best(right) && total(left.map(({ reps }) => reps)) <= total(right.map(({ reps }) => reps))) ? 'left' : 'right';
  return { sets: weaker === 'left' ? left : right, ...(even ? {} : { weaker }) };
}
// A set on each side is one set.
const setCount = sets => { const [left, right] = ['left', 'right'].map(side => sets.filter(set => set.side === side).length); return sets.length - left - right + Math.max(left, right); };

// The number on a machine or cable means something else in another gym.
function atThisPlace(sessions, name, place, visiting) {
  if (!needs(name)?.some(item => ['machines', 'cables', 'smith machine'].includes(item))) return { found: sessions };
  // What has no place was at their usual gym, from before a hotel or a friend's gym was saved.
  const here = sessions.filter(session => (session.place ? session.place === place : !visiting));
  if (!place) return { found: here.length ? here : sessions };
  const elsewhere = sessions.filter(session => !here.includes(session));
  if (!elsewhere.length) return { found: sessions };
  return here.length ? { found: here } : { found: sessions, newPlace: true };
}

// With only light weights at hand, a session says what was there and not how strong they are.
function withoutHeldBack(state, name, sessions, place) {
  const top = ({ unit, sets }) => Math.max(0, ...sets.filter(({ weight, reps }) => weight > 0 && reps).map(({ weight }) => convert(weight, unit, 'kg')));
  const kept = [];
  for (const session of sessions) {
    const kg = top(session);
    const before = kept.filter(({ day }) => daysBetween(day, session.day) <= 120).slice(-3).map(top);
    // Without any weights there, it was the same exercise with nothing in the hands.
    if (!kg && session.place && session.place !== place && before.some(Boolean) && !state.log.equipment.find(entry => entry.place === session.place)?.have.some(item => heavyThings.includes(item))) continue;
    if (kg && session.place && session.place !== place && before.length && kg <= Math.max(...before) * 0.85) {
      const kit = state.log.equipment.find(entry => entry.place === session.place);
      const most = convert(heaviestFor(kit, name, session.unit), session.unit, 'kg');
      if (kg >= most * 0.95 || Math.max(...session.sets.map(({ reps }) => reps ?? 0)) >= 15) continue;
    }
    kept.push(session);
  }
  return kept;
}

// Twice as strong or half as strong as days ago, once: pounds saved as kilos, both dumbbells added up, or a missing digit.
function suddenly(state, name, sessions) {
  const kilos = weight => weight + (state.details.weight ?? 0) * bodyShare(name);
  const best = ({ unit, sets }) => Math.max(0, ...sets.filter(({ weight, reps }) => weight > 0 && reps).map(({ weight, reps }) => kilos(convert(weight, unit, 'kg')) * (1 + Math.min(15, reps) / 30)));
  const strength = sessions.map(best);
  const hurt = [...state.log.pain.filter(({ exercise }) => exercise && exerciseKey(exercise) === exerciseKey(name)), ...(state.log.healed ?? [])];
  return sessions.map((session, index) => {
    const earlier = strength.slice(Math.max(0, index - 3), index);
    if (index < sessions.length - 3 || session.sure || !strength[index] || earlier.length < 2 || earlier.includes(0)) return false;
    const usual = [...earlier].sort((first, second) => first - second)[earlier.length >> 1];
    const gap = daysBetween(sessions[index - 1].day, session.day);
    if (gap > 60 || Math.abs(strength[index] - usual) < 10) return false;
    if (strength[index] >= usual * 1.8) return true;
    // Going light can also be a tired day, a sore joint, or the way back after time off.
    return strength[index] <= usual / 1.8 && gap < 14 && !session.off && session.felt !== 'easy' && !hurt.some(({ day }) => daysBetween(day, session.day) <= 60)
      && !state.log.breaks.some(({ kind, until }) => kind !== 'diet' && until < session.day && daysBetween(until, session.day) <= 14);
  });
}

// 800 instead of 80. A weight like that waits for an answer instead of becoming the next one, unless they lift it again.
function withoutTypos(state, name, sessions) {
  const sudden = suddenly(state, name, sessions);
  const tops = sessions.map(({ unit, sets }) => Math.max(0, ...sets.filter(({ weight, reps }) => weight > 0 && reps).map(({ weight }) => convert(weight, unit, 'kg'))));
  const odd = tops.map((top, index) => {
    if (!top || sessions[index].sure) return false;
    const others = tops.filter((other, place) => other && place !== index).sort((first, second) => first - second);
    if (others.some(other => other >= top * 0.7 && other <= top * 1.4)) return false;
    return sudden[index] || Boolean(strangeSet(sessions[index].unit, sessions[index].sets)) || unlikely(name, top * 1.2, state.details) || (others.length > 1 && top >= others[others.length >> 1] * 5);
  });
  if (!odd.includes(true)) return { found: sessions };
  let doubt = null;
  const found = sessions.flatMap((session, index) => {
    if (!odd[index]) return [session];
    const typo = ({ weight }) => weight > 0 && convert(weight, session.unit, 'kg') >= tops[index] * 0.7;
    doubt = { workoutId: session.id, day: session.day, set: describeSet(session.sets.find(typo), session.unit) };
    const sets = session.sets.filter(set => !typo(set));
    return sets.length ? [{ ...session, sets }] : [];
  });
  return { found, doubt };
}

// Easy days they chose themselves: much lighter than the days before. One of them, or a whole easy week, says nothing about how
// strong they are. Lighter in the week after as well is their new weight.
const easyWeek = /\bde-?load\w*\b|\b(?:easy|light|lighter|recovery|rest) week\b/i;
function ownLightDays(state, name, sessions) {
  const light = new Set();
  if (isAssisted(name) || sessions.some(({ weight }) => !(weight > 0))) return light;
  const body = (state.details.weight ?? 0) * bodyShare(name);
  const strength = ({ weight, unit, reps }) => (convert(weight, unit, 'kg') + body) * (1 + Math.min(15, Math.max(...reps)) / 30);
  const quiet = (from, to) => !state.log.breaks.some(({ kind, from: start, until }) => kind !== 'diet' && until >= from && start <= to)
    && !(state.log.healed ?? []).some(({ day }) => daysBetween(day, to) <= 60 && day <= to)
    && !state.log.pain.some(({ day, exercise }) => day >= from && day <= to && exercise && exerciseKey(exercise) === exerciseKey(name))
    && !(easedOn(state.log.checkIns, to) >= from);
  for (let index = 2; index < sessions.length; index += 1) {
    const before = sessions.slice(0, index).filter((_, place) => !light.has(place)).slice(-3);
    if (before.length < 2) continue;
    const usual = before.map(strength).sort((first, second) => first - second)[before.length >> 1];
    const under = (one, share = 0.88) => one && !one.off && one.felt !== 'hard' && strength(one) < usual * share;
    // The way back after time off, pain, or a planned step down is lighter for a reason.
    if (!under(sessions[index]) || before.some(one => strength(one) < usual * 0.88) || before.at(-1).felt === 'hard' || Math.min(...before.at(-1).reps) < Math.min(5, ...before[0].reps)) continue;
    let end = index;
    while (under(sessions[end + 1])) end += 1;
    const run = sessions.slice(index, end + 1);
    const days = [...before, ...run];
    const week = daysBetween(run[0].day, run.at(-1).day) < 7 && run.every(one => one.label || under(one, 0.78));
    if ((run.length === 1 || week) && days.slice(1).every((one, place) => daysBetween(days[place].day, one.day) < 14) && quiet(before[0].day, run.at(-1).day)) {
      for (let place = index; place <= end; place += 1) light.add(place);
    }
    index = end;
  }
  return light;
}

function historyOf(state, name, until, wanted, place, twice = null) {
  const key = exerciseKey(name);
  const { found: there, newPlace } = atThisPlace(state.log.workouts.filter(({ day }) => day <= until).flatMap(workout => workout.exercises
    .filter(exercise => exerciseKey(exercise.name) === key).map(({ unit, sets }) => ({ id: workout.id, sure: workout.sure, place: workout.place, day: workout.day, title: workout.title, label: easyWeek.test((workout.title ?? '') + '. ' + (workout.note ?? '')), easy: breakOn(state, workout.day)?.kind === 'easy', off: isOffDay(workout) || breakOn(state, workout.day)?.kind === 'easy', felt: workout.felt, unit, sets }))), name, place, Boolean(state.log.equipment.find(entry => entry.place === place)?.until));
  const logged = withoutHeldBack(state, name, there, place);
  const { found, doubt } = withoutTypos(state, name, logged);
  for (const session of found) {
    const sides = weakerSide(session.sets);
    if (sides) Object.assign(session, sides);
  }
  const usual = found.at(-1)?.unit ?? 'kg';
  const unit = wanted ?? usual;
  const lifts = found.flatMap(session => {
    const sets = session.sets.filter(set => set.reps && set.weight !== null)
      .map(set => ({ ...set, weight: session.unit === unit ? set.weight : wanted ? gymWeight(set.weight, session.unit, unit) : tidy(convert(set.weight, session.unit, unit)) }));
    const found = sets.length ? workingSets(sets, twice) : null;
    // A set that failed counts when it was at the weight of the others.
    const failed = found && session.sets.some(set => set.reps === 0 && set.weight !== null && convert(set.weight, session.unit, unit) <= found.weight * 1.01);
    return found ? [{ ...session, unit, ...found, ...(failed ? { failed } : {}) }] : [];
  });
  const light = twice ? new Set() : ownLightDays(state, name, lifts);
  // Ten kilos because the doctor said so isn't their new weight, when they did more before.
  const held = (session, index) => session.weight > 0 && heldBack(state, session.day) && lifts.slice(0, index).some(({ day, weight }) => !heldBack(state, day) && weight * 0.75 > session.weight);
  return {
    unit, all: found, switched: unit !== usual, newPlace, doubt,
    lifts: lifts.map((session, index) => (held(session, index) ? { ...session, off: true } : light.has(index) ? { ...session, off: true, light: true } : session)),
  };
}

// Which of their sessions a lift is for today, when the program has it on more than one day with other reps, or twice in one day.
function programDay(state, name, asked, title) {
  if (!asked) return {};
  const key = exerciseKey(name);
  const same = reps => reps && Math.min(...reps) === Math.min(...asked) && Math.max(...reps) === Math.max(...asked);
  const days = (state.log.program[0]?.sessions ?? []).map(({ name: session, exercises }) => ({ session, sets: exercises.filter(entry => exerciseKey(entry.name) === key && entry.reps).map(({ reps }) => reps) })).filter(({ sets }) => sets.length);
  if (!days.length) return {};
  const day = days.find(({ session, sets }) => session === title && sets.some(same)) ?? days.find(({ sets }) => sets.some(same));
  if (!day) return {};
  return { ...(day.sets.length > 1 ? { twice: [Math.min(...asked), Math.max(...asked)] } : {}), ...(days.some(({ sets }) => !sets.some(same)) ? { sessions: days.filter(({ sets }) => sets.some(same)).map(({ session }) => session) } : {}) };
}

// Heavy one day and light the next, without a saved program: the same kind of day comes back every second or third time.
const alike = (one, other) => Math.abs(one.weight - other.weight) <= Math.max(one.weight, other.weight) * 0.07 && Math.abs(Math.max(...one.reps) - Math.max(...other.reps)) <= 2;
const unlike = (one, other) => (one.weight - other.weight) * (Math.max(...other.reps) - Math.max(...one.reps)) > 0 && Math.abs(one.weight - other.weight) >= Math.max(one.weight, other.weight) * 0.08 && Math.abs(Math.max(...one.reps) - Math.max(...other.reps)) >= 3;
function wave(lifts, today) {
  const recent = lifts.filter(({ day, weight }) => weight > 0 && dayNumber(today) - dayNumber(day) <= 42);
  for (const turn of [2, 3]) {
    const last = recent.slice(-turn * 2);
    if (last.length === turn * 2 && last.slice(0, turn).every((session, index) => alike(session, last[index + turn])) && last.slice(turn).some(session => unlike(session, last.at(-1)))) return { turn, recent };
  }
  return null;
}
// The sessions that say what comes next: the ones of the same kind.
function sameKind(lifts, asked, today) {
  const found = wave(lifts.filter(({ off }) => !off), today);
  if (!found) return null;
  const { turn, recent } = found;
  if (!asked) return recent.filter((session, index) => (recent.length - index) % turn === 0);
  const middle = (Math.min(...asked) + Math.max(...asked)) / 2;
  const far = session => Math.abs(Math.max(...session.reps) - middle);
  const like = recent.slice(-turn).reduce((best, session) => (far(session) < far(best) ? session : best));
  return recent.filter(session => !unlike(session, like) || session === like);
}

const showReps = (low, high) => (low === high ? String(low) : low + '–' + high);
const total = reps => reps.reduce((sum, value) => sum + value, 0);

// One good day sets a mark that takes weeks to beat, also for someone who is slowly getting stronger. So six weeks of
// sessions have to say so too: no upward line, and nothing better in the last two weeks than in the two before.
function creepsUp(sessions) {
  const last = sessions.at(-1).day;
  const lately = sessions.filter(({ day, weight }) => weight > 0 && daysBetween(day, last) <= 42);
  if (lately.length < 8 || daysBetween(lately[0].day, last) < 21) return false;
  const points = lately.map(({ day, weight, reps, left }) => [daysBetween(lately[0].day, day) / 7, weight * (1 + (total(reps) / reps.length + Math.min(3, left ?? 0)) / 30)]);
  const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [week, level] = [mean(points.map(([at]) => at)), mean(points.map(([, value]) => value))];
  const slope = points.reduce((sum, [at, value]) => sum + (at - week) * (value - level), 0) / points.reduce((sum, [at]) => sum + (at - week) ** 2, 0) / level;
  const third = Math.floor(points.length / 3);
  return slope >= 0.0025 && mean(points.slice(-third).map(([, value]) => value)) > mean(points.slice(-2 * third, -third).map(([, value]) => value)) * 1.002;
}

// Finds how long a lift has gone without more weight or more reps. Time off or a planned drop starts the clock again.
function plateau(sessions, easyWeeks) {
  let best = null;
  let since = null;
  let tries = 0;
  let dropped = false;
  let start = 0;
  sessions.forEach((session, index) => {
    const before = sessions[index - 1];
    const rested = before && (daysBetween(before.day, session.day) >= 14 || easyWeeks.some(({ from }) => from > before.day && from <= session.day));
    const drop = before && session.weight > 0 && session.weight <= before.weight * 0.93;
    if (rested || drop) [dropped, start] = [drop && !rested, index];
    const now = { weight: session.weight, total: total(session.reps), top: Math.max(...session.reps) };
    const better = !best || rested || drop || now.weight > best.weight
      || (now.weight === best.weight && (now.total > best.total || now.top > best.top));
    if (better) [best, since, tries] = [now, session.day, 0];
    else tries += 1;
  });
  const days = since ? daysBetween(since, sessions.at(-1).day) : 0;
  return tries >= 3 && days >= 21 && !creepsUp(sessions.slice(start)) ? { since, weeks: Math.floor(days / 7), dropped } : null;
}

// Someone who trains in fives shouldn't be sent back to light weights because the plan says 8 to 12.
// Snatches and clean and jerks are done for one to three clean reps. More only makes them sloppy.
const olympic = name => /\b(?:snatch(?:es)?|jerks?|cleans?)\b/i.test(name) && !/\b(?:dumbbell|db|kettlebell|kb|sandbag|grip|pulls?|dead ?lifts?|shrugs?|balance)\b/i.test(name);

function repRange(sessions, asked, plan, child, wasPlanned = () => false, name = '', most = 0) {
  if (child) return plan;
  if (asked) return [Math.min(...asked), Math.max(...asked)];
  if (olympic(name)) { const fewest = Math.min(...sessions.slice(-4).map(({ reps }) => Math.max(...reps))); return [fewest, fewest + (fewest > 3 ? 2 : 1)]; }
  // A first weight from here that only allowed two reps was too heavy. It says nothing about the reps they like, unless they stick with it.
  const lately = sessions.slice(-4);
  if (lately.some(wasPlanned) && !(lately.length >= 4 && lately.at(-1).weight >= lately[0].weight)) return plan;
  const usual = sessions.slice(-4).map(({ reps }) => Math.max(...reps));
  const fewest = Math.min(...usual);
  // Reaching the planned reps lately means they do follow the plan and only missed once.
  if (usual.every(reps => reps < plan[0]) && (fewest < plan[0] - 2 || (fewest >= 6 && usual.length > 1))) return [fewest, fewest + 2];
  // Sets of 15 to 20 build muscle too. Three times like that at about the same weight is what they like, and not a weight that's too light.
  const least = Math.min(...lately.map(({ reps }) => Math.min(...reps)));
  return most && lately.length >= 3 && least >= most && lately.at(-1).weight <= lately[0].weight * 1.08 ? [Math.ceil(Math.min(30, fewest) * 0.8), Math.min(30, fewest)] : plan;
}

// Where they were before time off, while they're still on the way back to it. Strength returns within a few sessions,
// so nobody climbs back a rep at a time, and a second break doesn't start from the lighter weight of the first.
function wayBack(state, lifts, today) {
  const strength = ({ weight, reps }) => estimatedMax({ weight, reps: Math.max(...reps) });
  const ill = state.log.breaks.filter(({ kind, from, until }) => kind === 'sick' && dayNumber(until) - dayNumber(from) >= 2);
  let found = null;
  lifts.forEach((session, index) => {
    const last = lifts[index - 1];
    if (!last || !(session.weight > 0)) return;
    const gap = daysBetween(last.day, session.day);
    if (gap >= 14 || ill.some(({ from, until }) => from > last.day && until < session.day)) {
      const usual = lifts.slice(0, index).findLast(({ off, day }) => !off && daysBetween(day, last.day) <= 21) ?? last;
      const from = found && found.weight > usual.weight && daysBetween(found.day, session.day) <= 200 ? found : usual;
      // After a year or more, a part of it has to be built again.
      found = { weight: gap >= 365 ? Math.round(from.weight * 0.85 / 2.5) * 2.5 : from.weight, reps: from.reps, day: from.day, since: session.day, start: session.weight, gap };
    }
    if (found && (session.weight >= found.weight * 0.97 || strength(session) >= strength(found) * 0.97)) found = null;
  });
  return found && daysBetween(found.since, today) <= (found.gap < 56 ? 42 : 84) ? found : null;
}

// Sessions that say how strong they are. A tired or short one counts too when it was as good as the one before.
function goodOnes(lifts, tired, today, since = '9999') {
  const kept = [];
  for (const entry of lifts) {
    const before = kept.at(-1);
    const [worst, last] = [entry, before].map(one => (one ? Math.min(...one.reps) : 0));
    const recent = tired && daysBetween(entry.day, today) <= 28;
    if (!entry.off || recent || (entry.day >= since && !entry.easy) || (before && entry.weight > 0 && (entry.weight > before.weight ? worst >= Math.min(8, last) || worst >= last - 4 : entry.weight === before.weight && worst >= last))) kept.push(entry);
  }
  return kept;
}

const careful = state => coachingContext(state).limits.careful;

// Whether the weight of a first session was the one suggested here.
const suggestedFirst = (state, name, first, unit) => session => {
  if (generatedTitles.includes(session.title)) return true;
  if (session !== first) return false;
  const { tryFirst } = startingPoint({ ...state, log: { ...state.log, workouts: state.log.workouts.filter(({ day }) => day < first.day) } }, name, first.day, coachProfile(state).plan?.reps ?? [8, 12]);
  return Boolean(tryFirst) && Math.abs(convert(tryFirst.weight, tryFirst.unit, unit) / first.weight - 1) <= 0.02;
};

// One heavy single to see where they stand is a test, and not the weight to train with. Twice in a row is a choice.
function withoutTest(sessions, low) {
  const [before, last] = sessions.slice(-2);
  if (!last || low < 3) return sessions;
  const most = Math.max(...last.reps);
  return most <= 2 && Math.max(...before.reps) >= most + 3 && last.weight >= before.weight * 1.05 && daysBetween(before.day, last.day) <= 28 ? sessions.slice(0, -1) : sessions;
}

// A lunge has weights in a gym and none in a living room.
const isBodyweight = (state, name, kit) => bodyweightMoves.test(name) || (needs(name)?.length === 0
  && (kit ? !kit.have.some(item => ['barbell', 'dumbbells', 'kettlebells'].includes(item)) : /bodyweight|no equipment|none/i.test(coachProfile(state).plan?.equipment ?? '')));

// Most people can't do a pull-up at first, and nobody can tell from age and weight alone.
const fullPullUp = /^(?:(?:wide|neutral|close)[- ]grip |strict |bodyweight )?(?:pull|chin)[- ]?ups?$/i;
const lowering = /^negative (?:pull|chin)[- ]?ups?$/i;
const howToLower = 'step up on a chair so the chin is over the bar, lift the feet, and lower for about five seconds.';
function barTooHard(state, day) {
  const best = pattern => Math.max(-1, ...state.log.workouts.filter(workout => workout.day < day && daysBetween(workout.day, day) <= 120).flatMap(({ exercises }) => exercises).filter(({ name }) => pattern.test(name)).map(({ sets }) => Math.min(...sets.map(({ reps = 0 }) => reps))));
  const pulled = best(fullPullUp);
  if (pulled >= 0) return pulled < 1;
  if ((state.details.knownLifts ?? []).some(({ exercise }) => /\b(?:pull|chin)[- ]?ups?\b/i.test(exercise) && !isAssisted(exercise))) return false;
  const lowered = best(lowering);
  if (lowered >= 0) return lowered < 6;
  const { age, height, weight, sex } = state.details;
  return sex === 'female' || coachProfile(state).plan?.experience === 'new' || age >= 50 || weight / (height / 100) ** 2 >= 27;
}

// Full push-ups on the floor are too hard for most people who start at home.
const easierPushUps = /^(?:incline|wall) push[- ]?ups?$/i;
const pushUpStart = 'First time logging this. Hands on a sturdy table or sofa, body in one line. The higher the hands, the easier, so a wall works too. Stop with two or three left. If twelve feel easy, do the next set on the floor and save it as push-ups, and the plan goes on from there.';
function floorTooHard(state, day) {
  const best = Math.max(-1, ...state.log.workouts.filter(workout => workout.day < day && daysBetween(workout.day, day) <= 120).flatMap(({ exercises }) => exercises).filter(({ name }) => exerciseKey(name) === exerciseKey('Push-ups')).flatMap(({ sets }) => sets.map(({ reps = 0 }) => reps)));
  if (best >= 0) return best < 5;
  const { age, height, weight, knownLifts = [] } = state.details;
  if (knownLifts.some(({ exercise }) => /push[- ]?ups?/i.test(exercise))) return false;
  return coachProfile(state).plan?.experience === 'new' || age >= 60 || weight / (height / 100) ** 2 >= 32;
}

// Something to try first for a lift with no history, so nobody has to guess in front of the rack.
const maxOf = ({ weight, reps = 1, monthsAgo = 0 }) => (reps > 1 ? estimatedMax({ weight, reps }) : weight) * (monthsAgo >= 24 ? 0.7 : monthsAgo >= 12 ? 0.75 : monthsAgo >= 3 ? 0.85 : 1);
function startingPoint(state, name, today, range) {
  const kit = currentKit(state, today);
  // Bands have a colour and no kilos.
  if (isBodyweight(state, name, kit) || isAssisted(name) || isBand(name)) return {};
  // With only a barbell at home, there's nothing to hold in each hand.
  if (kit && needs(name)?.length === 0 && !barbell(name) && !kit.have.some(item => ['dumbbells', 'kettlebells', 'machines'].includes(item))) return { noWeight: true };
  const recent = state.log.workouts.slice(-30);
  const unit = kit?.unit ?? recent.flatMap(({ exercises }) => exercises).at(-1)?.unit ?? state.log.weights.at(-1)?.unit ?? 'kg';
  // Light weights because a doctor said so don't say how strong they are, and older ones count a bit less after the wait.
  const free = recent.filter(({ day }) => !heldBack(state, day));
  const logged = new Map((free.length ? free : recent).flatMap(({ day, exercises }) => exercises.map(exercise => ({ ...exercise, still: free.length ? stillThere(state, day, today) : 1 }))).flatMap(exercise => {
    const sets = exercise.sets.filter(({ weight, reps }) => weight > 0 && reps);
    // Compared at about ten reps, which is what the first try is for.
    const kg = sets.length ? convert(Math.max(...sets.map(estimatedMax)), exercise.unit, 'kg') : 0;
    return kg && !unlikely(exercise.name, kg, state.details) ? [[exerciseKey(exercise.name), { name: exercise.name, kg: kg * 0.75 * exercise.still }]] : [];
  }));
  // What they say they can lift counts until the log knows better. Strength fades with time off, but not all of it.
  const said = (state.details.knownLifts ?? []).filter(lift => !unlikely(lift.exercise, convert(maxOf(lift), lift.unit, 'kg'), state.details));
  const own = said.find(({ exercise }) => exerciseKey(exercise) === exerciseKey(name));
  if (own) {
    const max = convert(maxOf(own), own.unit, unit) * (careful(state) ? 0.7 : 1);
    const wanted = max * 0.92 / (1 + (range[0] + 3) / 30);
    const weight = lighter(name, wanted, unit, 1, kit);
    if (weight > 0) return { tryFirst: { weight: Math.min(weight, heaviestOf(state, kit, name, unit)), unit, how: 'From the ' + own.weight + ' ' + own.unit + (own.reps > 1 ? ' for ' + own.reps : '') + ' they told you about' + (own.monthsAgo >= 3 ? ', lowered because that was ' + own.monthsAgo + ' months ago' : '') + '. It should leave two or three reps. Do one set, and change it if it’s far off. Save it.' } };
  }
  for (const lift of said) if (!logged.has(exerciseKey(lift.exercise))) logged.set(exerciseKey(lift.exercise), { name: lift.exercise, kg: convert(maxOf(lift), lift.unit, 'kg') * 0.75 });
  const found = firstTry(name, {
    details: state.details, experience: coachProfile(state).plan?.experience, logged: [...logged.values()], unit, careful: careful(state),
    step: weight => (barbell(name) || !/\b(?:dumbbell|db|raise)/i.test(name) ? (unit === 'kg' ? 2.5 : 5) : weight < (unit === 'kg' ? 10 : 15) ? (unit === 'kg' ? 1 : 2.5) : unit === 'kg' ? 2 : 5),
    floor: barbell(name) ? barOf(kit, unit) : 0, cap: heaviestOf(state, kit, name, unit), sizes: sizesFor(kit, name, unit)?.list,
  });
  // A lunge works without weight, so a kettlebell that’s far too heavy isn't the place to start.
  if (found?.tooHeavy && !needs(name)?.length) return { noWeight: true };
  if (!found) return {};
  const { tooHeavy, ...tryFirst } = found;
  return { tryFirst };
}

// Holding still gets harder with weight. Skipping rope, stairs, and games just get longer or faster.
const isHold = name => /\b(?:planks?|holds?|hangs?|sits?|sitting|stands?|handstands?|bridges?|balance|hollow|lever|planche|raises?|isometric|squats?)\b/i.test(name) && !/\b(?:jump\w*|sit[- ]?ups?)\b/i.test(name);

// These are only ever done for time. Everything else that can be held can also be done for reps.
const stillHold = name => /\bplanks?\b|\b(?:dead|active|passive|bar|flexed[- ]arm|arm) hangs?\b|\bwall sits?\b|\bl[- ]?sits?\b|\bhollow (?:body )?holds?\b|\bisometric\b|\b(?:static|boat|squat|bridge|superman|plank|horse stance) holds?\b|\bhorse stance\b/i.test(name) && !/\b(?:rows?|jacks?|taps?|ups?|downs?|walks?|walkouts?|reach(?:es)?|rolls?|saws?|dips?|rocks?|twists?|drags?|pull[- ]?through)\b/i.test(name);

const isBand = name => /\bbands?(?:ed)?\b/i.test(name) && !isAssisted(name);

// The session to go by. With only tired days, the first of them says more than the last, which was made lighter.
const usual = (state, all, today) => (usuallyTired(state, today) ? all.at(-1) : all.findLast(({ off }) => !off) ?? all.find(({ day }) => daysBetween(day, today) <= 60) ?? all.at(-1));

// Bands and machines without kilos. Reps go up first, and then the band or the pin.
function settingLoad(state, name, all, { asked, range, today, eased, pattern, lastTime }) {
  const { day, sets, felt } = usual(state, all, today);
  const setting = sets.findLast(entry => entry.setting)?.setting;
  const reps = sets.filter(entry => entry.setting === setting).map(entry => entry.reps);
  const [low, most] = asked ? [Math.min(...asked), Math.max(...asked)] : range;
  const high = asked ? most : Math.max(most, 15);
  const worst = Math.min(...reps);
  const left = Math.min(...sets.map(({ repsLeft }) => repsLeft ?? Infinity));
  const result = (change, use, aim, why) => ({ exercise: name, reps: showReps(low, Math.max(high, aim)), ...(use ? { setting: use } : {}), aim, change, why, lastTime });
  const recap = 'Last time: ' + reps.join(', ') + ' reps' + (setting ? ' with ' + setting : '');
  const what = isBand(name) ? 'band' : 'setting';
  const easier = nextSetting(setting, false);
  const hurt = state.log.pain.some(entry => entry.exercise && exerciseKey(entry.exercise) === exerciseKey(name) && entry.day >= day && daysBetween(entry.day, today) <= 42);
  const away = daysBetween(day, today) >= 14;
  if (hurt || away || eased) return result('down', easier ?? setting, low, (hurt ? 'It hurt last time' : away ? 'It’s been ' + Math.floor(daysBetween(day, today) / 7) + ' weeks' : eased) + ', so use a lighter ' + what + ' or fewer reps' + (hurt ? ', and stop if it comes back.' : '.'));
  if (pattern) return result('same', setting, Math.min(worst, high), recap + '. ' + pattern.summary + ' It doesn’t go up for now.');
  if (careful(state)) return result('same', setting, Math.min(worst, high), recap + '. It doesn’t go up while a health condition is saved.');
  if (worst >= high || (worst >= low && left >= 3 && left < Infinity) || (worst >= low && felt === 'easy')) {
    const next = nextSetting(setting);
    return result('up', next ?? setting, low, recap + '. ' + (next ? 'Go up to ' + next + '.' : what === 'band' ? 'Use the next thicker band, or stand further away so it’s tighter from the start.' : 'Go up one step.') + ' Save what they used as the setting.');
  }
  return result('same', setting, Math.min(worst + 1, high), recap + '. Same ' + what + ' until every set reaches ' + high + '.');
}

// Farmer's carries, sleds, and weighted holds: the same distance or time twice, and then a little heavier.
function carryLoad(state, name, all, { today, eased, pattern, lastTime, kit }) {
  const session = usual(state, all, today);
  const { unit } = session;
  const amount = set => (set.distanceKm ? set.distanceKm * 1000 : set.seconds);
  const working = sets => { const loaded = sets.filter(set => set.weight > 0 && amount(set)); const top = Math.max(...loaded.map(({ weight }) => weight)); return { weight: top, sets: loaded.filter(({ weight }) => weight === top) }; };
  const { weight, sets } = working(session.sets);
  const metres = Boolean(sets[0].distanceKm);
  const far = Math.round(Math.max(...sets.map(amount)));
  const each = value => (metres ? value + ' m' : value + ' seconds');
  const kg = unit === 'kg';
  const step = sizesFor(kit, name, unit) ? stepFor(name, weight, unit, kit) : /\b(?:sled|prowler|yoke)\b/i.test(name) ? (weight >= (kg ? 60 : 130) ? (kg ? 10 : 25) : kg ? 5 : 10) : weight < (kg ? 30 : 65) ? (kg ? 2 : 5) : kg ? 4 : 10;
  const result = (change, load, distance, why) => ({ exercise: name, each: each(distance), weight: tidy(load), unit, ...(/\b(?:farmer|suitcase|dumbbell|db)/i.test(name) ? { perHand: true } : {}), change, why, lastTime });
  const recap = 'Last time: ' + sets.length + ' x ' + each(far) + ' at ' + weight + ' ' + unit + '. ';
  const down = why => result('down', Math.max(step, Math.floor(weight * 0.8 / step) * step), far, why);
  if (state.log.pain.some(({ exercise, day }) => exercise && exerciseKey(exercise) === exerciseKey(name) && day >= session.day && daysBetween(day, today) <= 42)) return down('It hurt last time, so go clearly lighter and stop if it comes back.');
  if (daysBetween(session.day, today) >= 14) return down('It’s been ' + Math.floor(daysBetween(session.day, today) / 7) + ' weeks, so start lighter.');
  if (eased) return down(eased + ', so go lighter.');
  if (pattern) return result('same', weight, far, recap + pattern.summary + ' It doesn’t go up for now.');
  if (careful(state)) return result('same', weight, far, recap + 'It doesn’t go up while a health condition is saved.');
  // Carries count from 20 metres or 20 seconds. Below that, distance comes first.
  if (far < 20) return result('up', weight, far + 5, recap + 'Go a little ' + (metres ? 'further' : 'longer') + ' first, up to about ' + each(metres ? 40 : 45) + '.');
  const whole = sets.every(set => amount(set) >= far * 0.9);
  const twice = all.filter(entry => entry !== session && !entry.off).some(entry => entry.sets.some(({ weight: before }) => before > 0) && entry.unit === unit && working(entry.sets).weight >= weight);
  if (session.felt !== 'hard' && whole && (session.felt === 'easy' || twice)) return result('up', weight + step, far, recap + 'Add ' + step + ' ' + unit + ' and keep the ' + (metres ? 'distance' : 'time') + '. Stand tall, and put it down when the grip or posture goes.');
  return result('same', weight, far, recap + (whole ? 'Do the same once more, and then it gets heavier.' : 'Get every set to ' + each(far) + ' first.'));
}

// Trained the same muscles about every week since they last did this lift.
function keptTraining(state, name, from, today) {
  const areas = areaOf(name);
  const days = [...new Set(gymOnly(state).log.workouts.filter(({ day, exercises }) => day > from && day <= today && exercises.some(({ name: other, sets }) => sets.some(({ reps }) => reps) && areaOf(other).some(area => areas.includes(area)))).map(({ day }) => day))];
  return days.length > 1 && [from, ...days, today].every((day, index, all) => !index || daysBetween(all[index - 1], day) <= 10);
}

const easyInARow = sessions => { const other = sessions.findLastIndex(({ felt }) => felt !== 'easy'); return Math.min(3, sessions.length - 2 - other); };

// The weight that would leave about three reps, from what they had left. Never a wild jump.
// The weights on a machine that goes up by 5 or 7 kg at a time, counted from one they've used.
function stackFor(state, name, weight, unit, kit, lifts) {
  const step = weight && !isAssisted(name) && canStack(state, name) ? stepOf(state, name, unit, kit, lifts.slice(-12).flatMap(({ sets }) => sets.map(set => set.weight)), lifts.slice(-12).some(({ sets }) => sets.some(({ reps, repsLeft }) => repsLeft >= 5 || reps >= 18)), lifts.slice(-12).map(({ sets }) => Math.max(0, ...sets.map(set => set.weight ?? 0)))) : null;
  const below = step && Math.min(29, Math.ceil(weight / step) - 1);
  return step && weight >= step * 0.9 ? { theirs: true, step, list: Array.from({ length: 60 }, (_, index) => tidy(weight + (index - below) * step)) } : null;
}

function muchHeavier(state, name, { weight, reps, left, told = true, unit, low, spare = 3, step, carried = 0, today, kit, loadable = from => lighter(name, from, unit, 1, kit) }) {
  if (isChild(state.details) || careful(state) || stillHealing(state, name, today)) return null;
  const most = !told || state.details.age >= 65 || coachProfile(state).plan?.experience === 'new' ? 1.15 : 1.3;
  const wanted = (weight + carried) * (1 + Math.min(20, reps + left) / 30) / (1 + (low + spare) / 30) - carried;
  const next = loadable(Math.min(wanted, weight * most));
  return next > weight + step + 0.01 ? next : null;
}

function liftLoad(state, name, { reps: asked, range = [8, 12], now = coachNow(), sleepHours, energy, ease, seconds, session: title } = {}, kit = null) {
  const today = dayKey(now);
  // When nearly every session is after a short night, that's their normal, and the weights go by it.
  if (usuallyTired(state, today)) [sleepHours, energy] = [undefined, undefined];
  const aimed = asked ? null : goalRange(state, name, today);
  if (aimed) range = aimed;
  if (!asked && olympic(name)) range = [2, 3];
  // Lowering from the bar is hard. Six slow ones are ready for a real pull-up.
  if (!asked && lowering.test(name) && range[0] > 3) range = [3, 6];
  const { twice, sessions } = programDay(state, name, asked, title);
  const { unit, all, lifts: every, switched, newPlace, doubt } = historyOf(state, name, today, kit?.unit, kit?.place, twice);
  // The heavy day goes by the last heavy day, and the light day by the last light one.
  const titled = sessions ? every.filter(entry => sessions.includes(entry.title)) : [];
  const lifts = titled.length ? titled : sameKind(every, asked, today) ?? every;
  const latest = lifts === every ? all.at(-1) : lifts.at(-1);
  const lastTime = latest && { day: latest.day, sets: latest.sets.map(set => describeSet(set, latest.unit)) };
  const perHand = /\b(?:dumbbells?|db)\b/i.test(name) ? { perHand: true } : {};

  if (latest && (latest.sets.some(({ setting }) => setting) || isBand(name)) && latest.sets.every(({ weight, reps, setting }) => reps && (weight === null || (!weight && (setting || isBand(name)))))) {
    return settingLoad(state, name, all, { asked, range, today, eased: easeReason({ sleepHours, energy, ease }), pattern: patternFor(painPatterns(state, now), name), lastTime });
  }
  // Forty written as reps for a plank means forty seconds.
  const hold = seconds ?? (stillHold(name) && !(latest && latest.sets.some(({ reps }) => reps > 3)) ? (asked && Math.max(...asked) >= 10 ? Math.max(...asked) : 0) : null);
  if (hold !== null && !latest) {
    const careful = state.details.age >= 65 || coachProfile(state).plan?.experience === 'new';
    return { exercise: name, seconds: hold || (careful ? 20 : 30), change: 'first', why: 'First time logging this. ' + (isHold(name) ? 'Hold it for about that long, keep breathing, and stop when the position goes, even if that’s sooner.' : 'Work for about that long.') + ' Save the seconds of each set.' };
  }
  if (!lifts.length && latest?.sets.length && latest.sets.every(set => set.reps === 0)) {
    if (fullPullUp.test(name)) return { exercise: name, reps: '1–3', weight: 0, aim: 1, change: 'down', lastTime, why: 'A full one doesn’t go yet, like for most people at first. Until it does, do ' + (kit?.have.includes('machines') ? 'assisted pull-ups on the machine.' : 'negative pull-ups: ' + howToLower + ' Three to six slow ones per set, and then try a full one again.') };
    const tried = Math.max(...latest.sets.map(set => set.weight ?? 0));
    const [low, high] = asked ? [Math.min(...asked), Math.max(...asked)] : range;
    return { exercise: name, reps: showReps(low, high), ...(tried ? { weight: lighter(name, tried, latest.unit, 0.65, kit), unit: latest.unit, ...perHand } : { weight: 0 }), aim: low, change: 'down', lastTime, why: (tried ? tried + ' ' + latest.unit + ' didn’t move' : 'It didn’t work yet') + ' last time, and that’s a normal way to find out. ' + (tried ? 'Start clearly lighter, and go up when it feels easy.' : 'Take an easier version first, or go only part of the way down.') };
  }
  if (!lifts.length) {
    const [low, high] = asked ? [Math.min(...asked), Math.max(...asked)] : range;
    const reps = showReps(low, high);
    if (latest?.sets.some(set => set.weight === null)) {
      return { exercise: name, reps, weight: null, change: 'unknown', lastTime, why: 'The weight wasn’t saved last time. Ask what they used, then correct that workout. For a machine without kilos, save the pin or level as the setting.' };
    }
    if (latest && latest.sets.some(({ weight, distanceKm, seconds }) => weight > 0 && (distanceKm || seconds))) return carryLoad(state, name, all, { today, eased: easeReason({ sleepHours, energy, ease }), pattern: patternFor(painPatterns(state, now), name), lastTime, kit });
    if (latest) {
      const best = Math.max(0, ...latest.sets.map(({ seconds = 0 }) => seconds));
      const timed = best && !latest.sets.some(({ distanceKm }) => distanceKm);
      if (timed && hold) {
        const all = latest.sets.every(({ seconds: held = 0 }) => held >= hold);
        return { exercise: name, seconds: hold, change: all ? 'up' : 'same', lastTime, why: all ? 'Every set reached the ' + hold + ' seconds in their program. Now a harder version or a little weight does more than more time.' : 'Last time the longest was ' + best + ' seconds. Their program says ' + hold + ', so add about 5 seconds until every set gets there.' };
      }
      return { exercise: name, ...(timed && stillHold(name) ? { seconds: Math.min(90, best + 5) } : {}), change: 'same', lastTime, why: timed && !isHold(name) && best >= 90 ? 'Last time: ' + clock(best) + ' in one go. Do about the same, or ' + (best >= 1200 ? 'two or three minutes' : 'half a minute') + ' more if it felt easy. Speed or shorter breaks make it harder too.'
        : timed ? best >= 90 ? 'Last time the longest was ' + best + ' seconds, which is long enough. A harder version or some extra weight does more now than more time.' : 'Last time the longest was ' + best + ' seconds. Aim for about 5 more.' : 'Match last time, or go slightly further if it feels good.' };
    }
    const { noWeight, ...start } = startingPoint(state, name, today, [low, high]);
    if (fullPullUp.test(name)) return {
      exercise: name, reps: asked ? reps : '1–' + high, weight: null, change: 'first',
      why: 'Never logged. Ask first if they can do one from hanging still. If yes: a few good ones per set, one or two left, even if that’s only two. If not, do ' + (kit?.have.includes('machines') ? 'assisted pull-ups on the machine' : 'negative pull-ups: ' + howToLower) + ' Log it under the name of what they did, and the plan goes on from there.',
    };
    if (lowering.test(name)) return { exercise: name, reps, weight: null, change: 'first', why: 'First time logging this. ' + howToLower[0].toUpperCase() + howToLower.slice(1) + ' Three good ones are enough. When six slow ones work in every set, a full pull-up is close.' };
    return {
      exercise: name, reps, weight: null, change: 'first', ...perHand, ...start,
      why: easierPushUps.test(name) ? pushUpStart : isBand(name) ? 'First time logging this. Start with a light band, or stand closer, and stop with three reps left. If it’s far too easy, take the next band. Save the band, such as “red band”, and the reps.' : noWeight ? 'First time logging this. Do it without weight, because nothing they have is light enough to start with. Stop with two or three reps left and save how many they did.' : isBodyweight(state, name, kit) ? 'First time logging this. Stop each set with two or three reps left and save how many they did.'
        : 'Never logged, so there’s no honest number to give. Start light, stop with three reps left, and save what they used.',
    };
  }

  const last = lifts.at(-1);
  const former = isAssisted(name) || careful(state) || stillHealing(state, name, today) ? null : wayBack(state, lifts, today);
  const good = goodOnes(lifts, usuallyTired(state, today), today, former?.since);
  const normal = isAssisted(name) ? good : withoutTest(good, Math.min(...(asked ?? range)));
  const tested = normal.length < good.length ? good.at(-1) : null;
  // With only tired days to go by, the best of them says the most. Going by the last one would make it lighter every time.
  const base = normal.at(-1) ?? lifts.filter(({ day }) => daysBetween(day, today) <= 60).reduce((best, entry) => (best && best.weight > entry.weight ? best : entry), null) ?? last;
  const { weight, reps, left } = base;
  // A stack in steps of 7 kg has 35 and 42, and nothing between.
  const stack = stackFor(state, name, weight, unit, kit, lifts);
  const sizes = stack ?? sizesFor(kit, name, unit);
  const step = stack ? stack.step : stepFor(name, weight, unit, kit);
  // Before a big jump to the next dumbbell, more reps were asked for, so only more than that is a choice.
  const many = !weight || aimed || range[1] < 8 || weight >= heaviestOf(state, kit, name, unit) - 0.05 ? 0 : step / weight > 0.1 ? (sizes?.theirs ? 0 : Math.max(18, range[1] + 5)) : Math.max(15, range[1] + 3);
  const [low, high] = repRange(normal.length ? normal : lifts, asked, range, !asked && isChild(state.details), last.weight ? suggestedFirst(state, name, lifts[0], unit) : undefined, name, many);
  // Rounds down to a weight that exists there.
  const loadable = (from, share = 1) => (stack ? Math.min(from, atMost(stack.list, from * share)) : lighter(name, from, unit, share, kit));
  const best = Math.max(...reps);
  // One long set and then a few short ones after some breaths: rest-pause, or myo-reps. There the long set says how it's going.
  const shorts = reps.slice(1);
  const burst = reps[0] >= low && shorts.length >= 3 && shorts.every(count => count <= 6 && count <= reps[0] / 2) && Math.max(...shorts) - Math.min(...shorts) <= 2;
  const worst = burst ? reps[0] : Math.min(...reps);
  // Their own body counts in a weighted pull-up, so 10 kg more isn't twice as hard as 5.
  const carried = weight ? convert((state.details.weight ?? 0) * bodyShare(name), 'kg', unit) : 0;
  const less = (from, share) => (carried ? tidy(Math.min(weight, Math.max(step, Math.floor(((from + carried) * share - carried) / step + 1e-9) * step))) : loadable(from, share));
  const did = reps.join(', ') + ' reps' + (weight ? ' at ' + (switched ? 'about ' : '') + weight + ' ' + unit : '') + (left === null ? '' : ' with ' + left + ' left');
  const recap = (tested ? 'They tested ' + tested.weight + ' ' + unit + ' for ' + Math.max(...tested.reps) + ', which is a test and not a weight to train with. ' : '') + (lifts !== every && every.at(-1) !== base ? 'The last session like this one: ' : base === last ? 'Last time: ' : normal.length ? 'Last normal session: ' : 'Their best lately: ') + did + (every.at(-1).light && every.at(-2)?.light ? ', before an easy week (if they mean to stay lighter, ask, and go by the lighter weight)' : '');
  const plan = coachProfile(state).plan;
  const key = exerciseKey(name);
  const pain = state.log.pain.filter(({ day, exercise }) => exercise && exerciseKey(exercise) === key && day >= last.day && daysBetween(day, today) <= 42).at(-1);
  // Bad days count as practice only when the weight was close to normal.
  const assisted = isAssisted(name);
  const practised = lifts.filter(session => session.easy || session.light || (assisted ? session.weight <= weight * 1.1 : session.weight >= weight * 0.9)).at(-1);
  const away = daysBetween(practised.day, today);
  // Every second week is normal for some lifts, above all with one session a week. That isn't time off.
  const gaps = every.slice(-4).map(({ day }, index, days) => (index ? daysBetween(days[index - 1].day, day) : 0)).slice(1).sort((first, second) => first - second);
  const usualGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
  const trained = away >= 14 && away < 21 ? [practised.day, ...new Set(gymOnly(state).log.workouts.filter(({ day, exercises }) => day > practised.day && day < today && exercises.some(({ name: other }) => isMain(other))).map(({ day }) => day)), today] : [];
  const training = trained.length > 2 && trained.every((day, index) => !index || daysBetween(trained[index - 1], day) <= 9);
  // Weeks with only hotel dumbbells still trained the same muscles.
  const same = away >= 14 ? keptTraining(state, name, practised.day, today) : false;
  const gone = away >= Math.max(same ? 28 : training ? 21 : 14, Math.min(28, usualGap * 1.5));
  const easyWeeks = state.log.breaks.filter(({ kind }) => kind === 'easy');
  // Fresh from an easy week, they get a real try at the old weight before anything drops.
  // Short nights say nothing about being stuck, unless that's all there is.
  const fair = normal.filter(({ off }) => !off);
  const tries = fair.length && daysBetween(fair.at(-1).day, today) <= 28 ? fair : normal;
  const stuck = easyWeeks.some(({ from, until }) => from > base.day && until < today) ? null : plateau(assisted ? tries.map(session => ({ ...session, weight: -session.weight })) : tries, easyWeeks);
  const pattern = patternFor(painPatterns(state, now), name);

  // The first weeks on a lift go fast, so nobody waits for one rep at a time.
  const quickly = high - low >= 3 && normal.length <= 10 && plan?.experience !== 'experienced' && !(state.details.age < 16) ? 2 : 1;
  // Twelve reps now are about ten with a little more weight, not eight again.
  const after = next => (high - low >= 3 && next > weight && worst >= high - 2 ? Math.max(low, Math.min(high - 1, matching(Math.min(high, worst), weight + carried, next + carried) - 1)) : low);
  // With nothing heavier at home, reps go further, and then a harder version takes over.
  const heaviest = heaviestOf(state, kit, name, unit);
  const theHeaviest = heaviest < heaviestFor(kit, name, unit) ? 'as heavy as it goes there' : 'the heaviest they have';
  const topped = weight > 0 && !assisted && weight >= heaviest - 0.05;

  const result = (change, next, aim, why, extra = {}) => ({
    exercise: name, reps: showReps(low, Math.max(high, aim)), weight: next, unit, ...perHand, aim, change, why: why + (base.weaker ? ' Start with the ' + base.weaker + ' side, which is weaker, and do no more on the other.' : ''), ...(base.weaker ? { weakerSide: base.weaker } : {}), lastTime, did: worst, was: weight, ...extra,
  });
  const drop = (factor, aim, why, extra) => {
    if (!weight) return result('down', 0, Math.max(1, Math.floor(worst * factor)), why, extra);
    if (assisted) return result('down', tidy(Math.ceil(weight / factor / step - 1e-9) * step), aim, why + ' On this machine, lighter means more help.', extra);
    const next = less(weight, factor);
    // One size down can be a lot lighter, so a few more reps make up for it.
    if (sizes && next && !extra?.eased) aim = Math.max(aim, Math.min(high + 4, matching(aim, weight * factor, next)));
    return next < weight ? result('down', next, aim, why, extra) : result('same', weight, Math.max(1, Math.floor(worst * factor)), why + ' That’s already the lightest, so do fewer reps instead.', extra);
  };

  if (pain) return drop(0.8, low, 'It hurt on ' + pain.day + ', so start clearly lighter and stop if it comes back.', { eased: true });
  if (newPlace && weight) return drop(0.8, low, 'The first time on this at ' + kit.place + '. The same number can feel very different on another machine, so start lighter, find the right weight, and save it. The next one here goes by that.', { eased: true, newPlace: true });
  const back = weight && !assisted ? backFrom(state, name, practised.day, today) : null;
  if (back) return drop(Math.min(back.factor, away >= 56 ? 0.7 : 1), low, 'The first time since ' + back.what + '. Before it they did ' + weight + ' ' + unit + '. Start clearly lighter, slow and without pain, and go up a step each time it feels fine the day after. If it hurts, stop and report it.', { eased: true, afterInjury: true });
  // Still on the way back from the last break, so this one is counted from the weight before both.
  if (gone && former && away < 56 && weight) {
    const next = Math.min(weight, less(former.weight, same ? 0.9 : away >= 28 ? 0.8 : 0.9));
    return result(next < weight ? 'down' : 'same', next, low, 'It’s been ' + Math.floor(away / 7) + ' weeks since they last did this, at ' + weight + ' ' + unit + ', on the way back from another break. Before both it was ' + former.weight + ' ' + unit + ', and that comes back quickly.', { eased: true });
  }
  if (gone) {
    if (same) return drop(away >= 84 ? 0.8 : 0.9, low, 'It’s been ' + Math.floor(away / 7) + ' weeks since they last did this, at ' + (weight ? weight + ' ' + unit : 'bodyweight') + ', but they trained the same muscles all along. Start only a little lighter, to get used to it again.', { eased: true });
    const months = Math.round(away / 30.4);
    return drop(away >= 365 ? 0.5 : away >= 182 ? 0.6 : away >= 56 ? 0.7 : away >= 28 ? 0.8 : 0.9, low, 'It’s been ' + (away >= 730 ? Math.floor(away / 365) + ' years' : away >= 182 ? months + ' months' : Math.floor(away / 7) + ' weeks') + ' since they ' + (practised === last ? 'last did this' : 'lifted about this much') + ', at ' + (weight ? weight + ' ' + unit : 'bodyweight') + '. ' + (away >= 182 ? 'Start far lighter. The muscles remember, but tendons and joints need a few weeks, so stop every set with three reps left.' : 'Start lighter; it comes back quickly.'), { eased: true });
  }
  const reason = easeReason({ sleepHours, energy, ease });
  // The first session back was already lighter. Going down again from there would lose ground for nothing.
  if (ease === 'back' && former && base.day >= former.since) return result('same', weight, low, 'The second easier session after being sick. Before that they did ' + former.weight + ' ' + unit + '. The same weight as last time, and stop each set with three reps left. If it goes well, the weight comes back quickly from here.', { eased: true });
  if (reason) return drop(ease === 'taper' && meetFor(state, name, today)?.left <= 5 ? 0.75 : 0.9, low, reason + ', so a little lighter than ' + (weight ? weight + ' ' + unit : 'usual') + '. Stop each set with three reps left.', { eased: true });
  // Two check-ins in a row said it was too hard, so everything comes down once.
  const tooHard = easedOn(state.log.checkIns, today);
  if (tooHard && base.day <= tooHard && !normal.some(({ day }) => day > tooHard)) return drop(0.9, low, 'Training felt too hard at two check-ins in a row, so ' + (weight ? 'start about 10% lighter than ' + weight + ' ' + unit : 'do two or three reps fewer than usual in every set') + ' and build back up. Stop each set with two reps left.', { eased: true });
  if (pattern) return result('same', weight, Math.min(worst, high), recap + '. ' + pattern.summary + ' Suggest a swap, or keep it easy and pain-free. It doesn’t go up for now.', { painPattern: pattern.area });
  if (careful(state)) return result('same', weight, Math.min(worst, high), recap + '. Weights don’t go up while a health condition is saved. Stop each set with three reps left, and follow the care team’s advice.');
  // Asked for clearly more reps than they do now, so work back from their best set.
  if (weight && best < low - 2) {
    if (assisted) return drop(0.85, low, recap + '. Lighter, to fit ' + low + ' to ' + high + ' reps.');
    const estimate = less(weight, (1 + best / 30) / (1 + (low + 2) / 30));
    return result('down', estimate, low, recap + (asked ? '. Lighter, to fit ' + low + ' to ' + high + ' reps.' : '. That was too heavy for now, so take a real step back and build up again to ' + low + ' to ' + high + ' reps.'));
  }
  const nothing = all.at(-1);
  if (nothing.day > last.day && nothing.sets.length && nothing.sets.every(set => set.reps === 0)) {
    const tried = convert(Math.max(...nothing.sets.map(set => set.weight ?? 0)), nothing.unit, unit);
    // Something heavier that didn't go says nothing bad about the usual weight.
    if (tried <= weight * 1.02) return drop(0.9, low, (weight ? tidy(tried) + ' ' + unit : 'It') + ' didn’t move last time. That can be one bad day, so take about 10% off, get clean reps, and build back up. If it happens again, ask about sleep, food, and pain.', { failed: true });
  }
  if (base.failed && !burst) {
    const before = normal.at(-2);
    if (before?.failed && before.weight === weight) return drop(0.9, low, recap + ', and a set failed, twice in a row. Take about 10% off and build back up.', { failed: true });
    return result('same', weight, Math.max(1, Math.min(worst, high)), recap + ', and one set failed. Same weight again, with a longer rest before the last sets. It goes up when every set is done.', { failed: true });
  }
  // Moving from eights to heavy fives is a jump in weight, not one small plate.
  const spare = high <= 2 ? 1 : 3;
  if (weight && !assisted && !stuck && !topped && !burst && worst > high + (aimed ? 1 : 2) && base.felt !== 'hard' && left !== 0) {
    // Twelve reps say less about a heavy single than eight do, so the first step is ten percent at most.
    const next = carried ? tidy(Math.floor(((weight + carried) * (1 + worst / 30) / (1 + (low + spare) / 30) - carried) / step + 1e-9) * step)
      : loadable(weight * 1.1, Math.min(1, estimatedMax({ weight, reps: worst }) / (1 + (low + spare) / 30) / (weight * 1.1)));
    if (next >= weight + step) return result('up', next, Math.min(high, low + 2), recap + '. ' + (aimed ? 'Heavier sets of ' + showReps(low, high) + ' now, because their goal is a heavy ' + name.toLowerCase() + '.' : 'Sets of ' + showReps(low, high) + ' now, so the weight goes up more than one step.'));
  }
  // With a lot left in the tank, one small step at a time would take months.
  const spareReps = left ?? (base.felt === 'easy' ? Math.min(10, 4 + 2 * easyInARow(normal)) : null);
  if (weight && !assisted && !stuck && !topped && worst >= low && spareReps >= 5) {
    const next = muchHeavier(state, name, { weight, reps: worst, left: spareReps, told: left !== null, unit, low, spare, step, carried, today, loadable });
    if (next) return result('up', next, Math.min(high, low + 2), recap + '. That was far too light' + (left === null ? '' : ', with ' + left + ' reps left') + ', so go up more than one step. If the first set is heavy, take the weight back down.');
  }
  if (former && base.day >= former.since && worst >= low && base.felt !== 'hard' && left !== 0 && !topped) {
    // About three sessions after two weeks off, and more after a longer break.
    const part = (former.gap < 28 ? 1 / 2 : former.gap < 56 ? 1 / 3 : former.gap < 182 ? 1 / 5 : 1 / 12) * (state.details.age >= 65 || isChild(state.details) ? 0.6 : 1);
    const wanted = Math.min(former.weight, weight + Math.max(step, (former.weight - former.start) * part));
    const next = sizes ? atMost(sizes.list, wanted) : wanted >= former.weight ? former.weight : lighter(name, wanted, unit, 1, kit);
    if (next > weight) return result('up', next, next >= former.weight * 0.97 ? Math.max(low, Math.min(high - 1, Math.min(...former.reps) - 2)) : low, recap + '. That went well, and before the break they did ' + former.weight + ' ' + unit + ', so go up faster than usual. If it feels heavy, stay at this weight once more.');
  }
  if (!weight) {
    // More and more reps stop building strength, unless reps are what they want.
    const enough = (worst >= 20 || (left >= 8 && worst + left >= 25)) && !liveGoals(state).some(({ text }) => exerciseKey(name).split(' ').every(word => exerciseKey(text).split(' ').includes(word)) || /\bendurance\b/i.test(text));
    const harder = enough && harderThan(name);
    const many = worst >= 20 ? recap + '. That’s mostly endurance now. ' : recap + ', so this one is too easy to build strength. ';
    if (harder) return result('harder', 0, 20, many + 'Offer ' + harder + ' instead, stopping with two reps left, even if that’s only five.', { harder });
    if (enough) return result('harder', 0, 20, many + (/\bneck\b/i.test(name) ? 'Go slower, three seconds each way, or hold a small plate on a folded towel, 1 to 2.5 kg, and save its weight. Never jerk it, and stop for any pain or tingling.' : kit?.have.includes('weight vest') ? 'Put on the weight vest, start light, and save its weight.' : 'Lower for three seconds each rep, pause at the bottom, or add a little weight, such as a backpack. Save the weight.'));
  }
  const harderNow = (why, extra) => {
    const harder = harderLoaded(name);
    return result('harder', weight, Math.max(low, Math.round(worst * 0.6)), why + ' More reps with it add little now, so make it harder: ' + harder + (/^Slow /.test(harder) ? ', three seconds down and one second still at the bottom.' : '.') + ' Start with fewer reps, two left at the end, and log it under that name.', { harder, ...extra });
  };
  // The last set is nearly always a rep or two short. Twice like that is enough, or they'd wait for one rep for months.
  const close = high - low >= 3 && reps.length > 1 && best >= high && worst >= high - 2 && base.felt !== 'hard' && left !== 0
    && normal.at(-2)?.weight === weight && Math.max(...normal.at(-2).reps) >= high && Math.min(...normal.at(-2).reps) >= high - 2;
  // To failure in every set, the reps always fall off. The first set shows they're past this weight.
  const faded = high - low >= 3 && reps.length > 1 && best > high && worst >= low && total(reps) / reps.length >= (low + high) / 2;
  // Every rep is there, so it isn't stuck. They only haven't gone up yet.
  if (stuck && (topped || assisted || !(worst >= high || close || faded))) {
    const { weeks, since, dropped } = stuck;
    // Losing a little on a diet is normal. Losing a lot in a few weeks means the diet, sleep, or protein asks too much.
    const strength = ({ weight: kg, reps: done }) => estimatedMax({ weight: kg + carried, reps: Math.min(12, Math.max(...done)) });
    const top = weight && !assisted ? normal.filter(({ day }) => day >= since).reduce((best, session) => (strength(session) > strength(best) ? session : best), base) : base;
    const lost = Math.round((1 - strength(base) / strength(top)) * 100);
    const extra = { stuckSince: since, ...(lost >= 6 ? { lost } : {}) };
    const fell = lost >= 6 ? 'It went from ' + top.weight + ' ' + unit + ' x ' + Math.max(...top.reps) + ' to ' + weight + ' ' + unit + ' x ' + best + ' in ' + weeks + ' weeks, about ' + lost + '% weaker. ' : null;
    if (fell && plan?.calories < 0) return result('same', weight, Math.max(low, Math.min(worst + 1, high)), fell + 'Losing a little on a diet is normal, but this is a lot. Hold this weight, and ask about sleep, protein, and how hard the diet feels. Eating a little more usually stops it.', extra);
    if (topped && worst >= low) return harderNow('No extra reps for ' + weeks + ' weeks, and ' + weight + ' ' + unit + ' is ' + theHeaviest + '.', extra);
    if (plan?.calories < 0) return result('same', weight, Math.min(worst + 1, high), 'Steady for ' + weeks + ' weeks while eating less, which is a good result. Keep it here.', extra);
    if (!weight) return result('same', 0, best, 'No extra reps for ' + weeks + ' weeks. Add one more set, or try a harder version.', extra);
    if (dropped) return result('swap', weight, Math.max(low, Math.min(best, high)), 'Stuck for ' + weeks + ' weeks, even after dropping the weight and building back up. Swap to a similar exercise for four to six weeks.', extra);
    return drop(0.9, high, (fell ?? 'Stuck at ' + weight + ' ' + unit + ' for ' + weeks + ' weeks. ') + 'Drop about 10%, aim for ' + high + ' reps, and build back up past it.', extra);
  }
  if (!weight) {
    const extra = left >= 4 ? Math.min(left - 2, best) : left === null && base.felt === 'easy' ? 3 : 1;
    if (extra > 1 && !isChild(state.details) && !stillHealing(state, name, today)) return result('up', 0, best + extra, recap + '. That was easy, so go for ' + (best + extra) + ' this time, and stop with two left.');
    return result('up', 0, best + 1, recap + '. Aim for one more rep in at least one set.');
  }

  if (assisted) {
    // On an assisted machine, less weight is harder.
    if (worst >= high && weight > step) return result('up', tidy(weight - step), low, recap + '. Every set reached ' + high + ', so use ' + step + ' ' + unit + ' less help.');
    return result('same', weight, Math.min(worst + 1, high), recap + '. Same help until every set reaches ' + high + '.');
  }
  if (topped && worst >= high) {
    if (worst >= 20) return harderNow(recap + '. ' + weight + ' ' + unit + ' is ' + theHeaviest + '.');
    return result('same', weight, Math.min(20, worst + quickly), recap + '. It’s ' + theHeaviest + ', so add reps, up to 20, lowering slowly. After that comes a harder version.');
  }
  const easy = worst >= low && (left >= 3 || (left === null && base.felt === 'easy'));
  if (worst >= high || easy || close || faded) {
    const before = normal.at(-2);
    const again = before?.weight === weight && Math.min(...before.reps) >= high;
    if (high - low < 2 && (left === 0 || base.felt === 'hard') && again) return result('up', tidy(weight + step), low, recap + '. Hard, but every rep was there twice in a row, so try ' + step + ' ' + unit + ' more. If they miss reps twice, it goes back down a little.');
    if (high - low < 2 && (left === 0 || base.felt === 'hard')) return result('same', weight, high, recap + ', but there was nothing left. Do it once more before adding weight.');
    // Small dumbbells jump by a lot. Wait until the lowest planned reps look realistic at the next weight.
    // With nothing heavier there, it goes up on paper and the rack limit turns that into more reps.
    const ready = sizes?.theirs && sizes.list.at(-1) <= weight ? 0 : Math.min(sizes?.theirs ? 25 : high + 4, matching(low, weight + step + carried, weight + carried));
    // After weeks of waiting for those reps, the jump is worth a try with fewer.
    const manages = stuck && matching(worst, weight + carried, weight + step + carried) >= Math.max(5, low - 3);
    if (step / (weight + carried) > 0.1 && Math.max(worst + (left ?? 0), faded ? best - 2 : 0) < ready && !manages) {
      return result('same', weight, sizes?.theirs ? Math.min(ready, worst + 2) : ready, recap + '. The next weight up' + (sizes?.theirs && sizes.list.at(-1) > weight ? ' they have is ' + tidy(weight + step) + ' ' + unit + ', which' : '') + ' is a big jump, so get ' + ready + ' reps in every set first.', sizes?.theirs ? { reps: showReps(low, ready) } : {});
    }
    return result('up', tidy(weight + step), after(weight + step), recap + '. ' + (burst && worst >= high ? 'The long first set went past ' + high + ', and with short breaks that’s the one that counts' : worst >= high ? 'Every set reached ' + (sizes?.theirs ? worst : high) : faded ? 'The first set went past ' + high + ', and the later ones only fell off because they were tired' : easy ? 'There was plenty left' : 'The first set reached ' + high + ' twice in a row, and the others were close') + ', so add ' + step + ' ' + unit + '.');
  }
  if (best < low) {
    const earlier = normal.at(-2);
    if (earlier && earlier.weight === weight && Math.max(...earlier.reps) < low && total(reps) / reps.length <= total(earlier.reps) / earlier.reps.length) {
      return drop(0.95, low, 'Under ' + low + ' reps twice in a row at ' + weight + ' ' + unit + ', so take a small step back.');
    }
    return result('same', weight, low, recap + '. Stay here until every set reaches ' + low + '.');
  }
  return result('same', weight, Math.min(worst + quickly, high), recap + '. Keep the weight and add ' + (quickly > 1 && worst + 2 <= high ? 'one or two reps' : 'a rep') + (burst ? ' in the long first set. It goes up when that one reaches ' : '. It goes up when every set reaches ') + high + '.');
}

// Dumbbells that stop too early for the weight they need mean more reps instead.
// With only bands around, a split squat is done without the dumbbells from home.
const heavyThings = ['barbell', 'dumbbells', 'kettlebells', 'machines', 'cables', 'smith machine', 'sandbag', 'medicine ball', 'weight vest'];
function withoutWeights(state, load, kit) {
  const weight = load.weight || load.tryFirst?.weight;
  if (!kit || !weight || !load.reps || load.setPlan || needs(load.exercise)?.length !== 0 || kit.have.some(item => heavyThings.includes(item))) return load;
  const { tryFirst, weight: _, unit = tryFirst?.unit, perHand, lastTime, stuckSince, ...rest } = load;
  const [low, high] = [Number.parseInt(load.reps, 10), Number(load.reps.split('–').at(-1))];
  // A light dumbbell hardly changes a split squat, but a heavy one is worth many reps.
  const aim = Math.max(load.aim ?? low, Math.min(25, high + Math.round(convert(weight, unit ?? 'kg', 'kg') / 2)));
  return { ...rest, weight: 0, reps: showReps(low, Math.max(high, aim)), aim, change: 'same', ...(lastTime ? { lastTime } : {}), why: 'There’s nothing to hold there, so do it without weight: lower for three seconds, pause at the bottom, and stop with two reps left, up to ' + aim + '.' + (load.weight ? ' With weights again, it goes on from ' + weight + ' ' + unit + '.' : '') };
}

function withinRack(state, load, kit) {
  if (!load.weight) return load;
  const heaviest = heaviestOf(state, kit, load.exercise, load.unit);
  const low = Number.parseInt(load.reps, 10);
  const sizes = sizesFor(kit, load.exercise, load.unit);
  // Holds and carries go by time or distance, so there are no reps to trade for weight.
  if (!load.reps) return { ...load, weight: Math.min(heaviest, sizes?.theirs ? atMost(sizes.list, load.weight) : load.weight) };
  if (load.weight <= heaviest) {
    const here = sizes?.theirs ? atMost(sizes.list, load.weight) : load.weight;
    if (Math.abs(here - load.weight) <= 0.05) return load;
    if (here > load.weight) return { ...load, weight: here, aim: Math.min(load.aim ?? low, low), why: load.why + ' The lightest here is ' + here + ' ' + load.unit + ', so do fewer reps if it’s heavy.' };
    const more = load.change === 'down' ? load.aim : Math.max(load.aim, Math.min(25, matching(load.aim, load.weight, here)));
    return { ...load, weight: here, reps: showReps(low, Math.max(more, Number(load.reps.split('–').at(-1)))), aim: more, change: load.change === 'up' ? 'same' : load.change, why: load.why + ' The closest they have here is ' + here + ' ' + load.unit + (more > load.aim ? ', so do up to ' + more + ' reps with it.' : '.') };
  }
  const aim = Math.max(low, Math.min(25, Math.floor(30 * (load.weight * (1 + low / 30) / heaviest - 1))));
  return {
    ...load, weight: heaviest, reps: showReps(low, aim), aim, change: 'same',
    why: 'They need about ' + load.weight + ' ' + load.unit + ', but ' + (heaviest < heaviestFor(kit, load.exercise, load.unit) ? 'it stops at ' : 'the ' + (/\bkettlebell|\bkb\b|\bgoblet\b/i.test(load.exercise) && !kit.dumbbells ? 'kettlebells' : 'dumbbells') + ' here stop at ') + heaviest + '. Do up to ' + aim + ' reps, lowering slowly, and stop with two left.',
  };
}

export function nextLoad(state, name, options = {}) {
  const now = options.now ?? coachNow();
  const today = dayKey(now);
  const how = { ...options, ease: options.ease ?? easeOn(state, today) };
  if (isCardio(state, name) && (cardioHistory(state.log.workouts, name, today).length || !historyOf(state, name, today).lifts.length)) {
    return nextCardio(state, name, { ...how, asked: options.cardio });
  }
  const kit = currentKit(state, options.day ?? today);
  const load = withPlates(withinRack(state, withoutWeights(state, liftLoad(state, name, how, kit), kit), kit), kit);
  const { eased, did, was, ...rest } = options.setPlan ? setLoads(state, name, how, load, kit) : load;
  const { doubt } = historyOf(state, name, today, kit?.unit, kit?.place);
  if (doubt) rest.check = 'The log says ' + doubt.set + ' on ' + doubt.day + ', which doesn’t fit the days around it, so this doesn’t go by it. Ask what it really was, such as pounds instead of kilos, or both dumbbells added up, and correct workout ' + doubt.workoutId + '. If it’s right, correct it with just sure.';
  return withinCap(state.limits, rest);
}

const easeOn = (state, day) => (breakOn(state, day)?.kind === 'easy' ? 'easy' : comingBack(state, day) ? 'back' : easeForEvent(state, day));

const plateSizes = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
const barOf = (kit, unit) => (kit?.barWeight && kit.unit === unit ? kit.barWeight : unit === 'kg' ? 20 : 45);

// The rack's heaviest dumbbell, rounded down when it was saved in the other unit.
const heaviestOf = (state, kit, name, unit) => Math.min(heaviestFor(kit, name, unit), topOf(state, name, unit, kit));
const heaviestFor = (kit, name, unit) => { const sizes = sizesFor(kit, name, unit); return sizes?.theirs ? sizes.list.at(-1) : !kit?.heaviestDumbbell || !/\b(?:dumbbells?|db)\b/i.test(name) ? Infinity
  : kit.unit === unit ? kit.heaviestDumbbell : Math.floor(convert(kit.heaviestDumbbell, kit.unit, unit) * 10 + 0.01) / 10; };

// The heaviest load up to a weight that the plates allow, and what goes on each side.
function onBar(weight, unit, kit) {
  const bar = barOf(kit, unit);
  const sizes = kit?.plates && kit.unit === unit ? [...kit.plates].sort((first, second) => second - first) : plateSizes[unit];
  let left = Math.max(0, (weight - bar) / 2);
  const side = [];
  for (const size of sizes) while (left >= size - 1e-6 && side.length < 12) { side.push(size); left -= size; }
  return { weight: tidy(bar + 2 * total(side)), side: side.length ? side.join(' + ') + ' per side' : 'empty bar' };
}

// A home gym without small plates can't load every weight, so reps grow until the next one is realistic.
function withPlates(load, kit) {
  if (!load.weight || !barbell(load.exercise) || !kit?.plates || kit.unit !== load.unit) return load;
  const { weight } = onBar(load.weight, load.unit, kit);
  if (weight >= load.weight) return load;
  if (load.change !== 'up') return { ...load, weight };
  const next = tidy(weight + 2 * Math.min(...kit.plates));
  const low = Number.parseInt(load.reps, 10);
  const ready = Math.min(20, Math.round(30 * ((1 + low / 30) * next / weight - 1)));
  if (load.did >= ready) return { ...load, weight: next, why: 'Every set reached ' + load.did + ' reps, enough for the next weight their plates can make.' };
  return { ...load, weight, reps: showReps(low, ready), aim: Math.min(ready, load.did + 1), change: 'same', why: 'Their plates jump from ' + weight + ' to ' + next + ' ' + load.unit + ', so build up to ' + ready + ' reps in every set first.' };
}

// A saved max stays as it is until someone raises it. A small step every few weeks, or a bigger one when it was clearly too low.
function maxToRaise(state, name, { max, unit, logged, lifts, carried, now }) {
  const program = state.log.program[0];
  if (!program || careful(state)) return null;
  const since = program.maxesOn ?? program.savedOn;
  const best = Math.max(0, ...lifts.filter(({ day, off }) => !off && day >= since).flatMap(({ sets }) => sets.map(set => convert(estimatedMax({ ...set, reps: Math.min(set.reps, 12), carried: convert(carried, unit, logged) }), logged, unit))));
  const step = stepFor(name, max, unit);
  const wayUp = tidy(Math.floor(best * 0.9 / step + 1e-9) * step);
  if (best > max * 1.15 && wayUp >= max + step) return { to: wayUp, why: 'They did far more reps than that max allows, about ' + Math.round(best) + ' by estimate, so offer to raise it to ' + wayUp + '.' };
  if (daysBetween(since, dayKey(now)) < 21 || best < max * 1.03) return null;
  return { to: tidy(max + step), why: 'They’ve beaten it for this block, so offer to raise it to ' + tidy(max + step) + '.' };
}

// Fewer reps than planned at the same weight, twice in a row, means the max is too high.
function maxToLower(state, name, { max, unit, logged, lifts }) {
  const program = state.log.program[0];
  if (!program) return null;
  const key = exerciseKey(name);
  const plans = program.sessions.flatMap(({ name: session, exercises }) => exercises.filter(entry => entry.setPlan && exerciseKey(entry.name) === key).map(({ setPlan }) => ({ session, sets: setPlan.filter(({ percent }) => percent) })));
  const recent = lifts.filter(({ day, off }) => !off && day >= (program.maxesOn ?? program.savedOn)).slice(-2);
  const step = stepFor(name, max, unit);
  const shareOf = set => convert(set.weight, logged, unit) / max * 100;
  const near = (percent, share) => Math.abs(percent - share) <= Math.max(1.5, step / max * 100);
  // 85% is five reps in one week and three in another, so first find out which week it was.
  const weekOf = ({ title, sets }) => [plans.filter(({ session }) => session === title), plans.filter(plan => near(Math.max(...plan.sets.map(({ percent }) => percent)), Math.max(...sets.map(shareOf)))), plans].find(found => found.length);
  const missed = lift => { const planned = weekOf(lift)?.flatMap(({ sets }) => sets) ?? []; return lift.sets.some(set => {
    const share = shareOf(set);
    const same = planned.filter(({ percent }) => near(percent, share));
    return same.length && set.reps < Math.min(...same.map(({ reps }) => reps));
  }); };
  if (recent.length < 2 || !recent.every(missed)) return null;
  const best = Math.max(...recent.flatMap(({ sets }) => sets.map(set => convert(set.reps > 1 ? estimatedMax(set) : set.weight, logged, unit))));
  const to = tidy(Math.floor(Math.min(max * 0.97, best * 0.95) / step + 1e-9) * step);
  return to > 0 && to < max ? { to, why: 'They got fewer reps than planned twice in a row, so ' + tidy(max) + ' ' + unit + ' is too high for now. Today goes by ' + to + '. Offer to save that, so the reps are there again and it can build back up.' } : null;
}

// Sets that differ, such as 5/3/1. Pain, time off, and tired days still make all of them lighter.
function setLoads(state, name, { setPlan, max, maxUnit, now = coachNow() }, load, kit) {
  const { lifts, unit: logged } = historyOf(state, name, dayKey(now), kit?.unit, kit?.place);
  const unit = kit?.unit ?? maxUnit ?? logged;
  if (max) max = convert(max, maxUnit ?? logged, unit);
  const carried = convert((state.details.weight ?? 0) * bodyShare(name), 'kg', unit);
  const recent = lifts.filter(({ day, off }) => !off && daysBetween(day, dayKey(now)) <= 60);
  const estimate = convert(Math.max(0, ...recent.flatMap(({ sets }) => sets.map(set => estimatedMax({ ...set, reps: Math.min(set.reps, 12), carried: convert(carried, unit, logged) })))), logged, unit);
  const told = (state.details.knownLifts ?? []).find(({ exercise }) => exerciseKey(exercise) === exerciseKey(name));
  const lower = max && !load.eased && !carried ? maxToLower(state, name, { max, unit, logged, lifts }) : null;
  const known = lower?.to ?? max ?? (estimate || (told ? convert(maxOf(told), told.unit, unit) : 0));
  const raise = max && !load.eased && !lower ? maxToRaise(state, name, { max, unit, logged, lifts, carried, now }) : null;
  const { weight: _, reps: __, aim: ___, unit: ____, why, change, tryFirst, ...rest } = load;
  if (!known) {
    return { ...rest, ...(tryFirst ? { tryFirst } : {}), unit, change: 'first', setPlan: setPlan.map(set => ({ ...set, weight: null })), why: 'Nothing is logged yet, so there’s nothing to work the weights out from. Ask for their max or a recent hard set.' };
  }
  const factor = load.eased ? 0.9 : 1;
  // While weights are on hold, nothing goes above what they already lift.
  const held = load.painPattern || (careful(state) && lifts.length) ? convert(Math.max(...lifts.at(-1).sets.map(({ weight }) => weight)), logged, unit) : Infinity;
  const step = Math.min(stepFor(name, known, unit), unit === 'kg' ? 2.5 : 5);
  const sizes = sizesFor(kit, name, unit)?.list;
  const sets = setPlan.map(({ reps, percent, more }) => {
    const wanted = Math.min(held, (percent ? known * percent / 100 : (known + carried) / (1 + (reps + (reps === 1 ? 0 : 1)) / 30) - carried) * factor);
    const rounded = sizes ? atMost(sizes, wanted) : Math.max(barbell(name) ? barOf(kit, unit) : step, Math.floor(wanted / step + 1e-9) * step);
    return { reps, weight: barbell(name) && kit?.plates ? onBar(rounded, unit, kit).weight : tidy(rounded), ...(more && !load.eased && held === Infinity ? { more: true } : {}) };
  });
  const cap = heaviestOf(state, kit, name, unit);
  const from = max ? 'their max of ' + Math.round(max) + ' ' + unit : 'an estimated max of ' + Math.round(known) + ' ' + unit + (estimate ? ' from the log' : ' from what they told you');
  return {
    ...rest, unit, change: load.eased ? 'down' : 'program', setPlan: sets.map(set => ({ ...set, weight: Math.min(set.weight, cap) })),
    why: load.eased || held < Infinity ? why : lower ? lower.why : 'From their program and ' + from + '.' + (raise ? ' ' + raise.why : ''),
    ...(lower ? { lowerMax: { from: tidy(max), to: lower.to, unit } } : {}),
    ...(raise ? { raiseMax: { from: tidy(max), to: raise.to, unit } } : {}),
  };
}

// Lighter sets before a heavy one. The first lift gets all of them, and later ones only the last two.
function lighterSets(name, heaviest, first, unit, kit, short) {
  if (!first || !isMain(name) || isAssisted(name)) return [];
  if (!barbell(name)) return heaviest >= (unit === 'kg' ? 15 : 35) && !short ? [{ weight: lighter(name, first, unit, 0.6, kit), reps: 8 }].filter(({ weight }) => weight < first) : [];
  const bar = barOf(kit, unit);
  if (first < bar * 1.5) return first > bar && !short ? [{ weight: bar, reps: 10 }] : [];
  const sets = [{ weight: bar, reps: 10 }];
  for (const [share, reps] of [[0.5, 5], [0.7, 3], ...(heaviest >= bar * 4 ? [[0.85, 1]] : [])]) {
    const { weight } = onBar(Math.round(heaviest * share / (unit === 'kg' ? 2.5 : 5)) * (unit === 'kg' ? 2.5 : 5), unit, kit);
    if (weight >= sets.at(-1).weight + bar / 4 && weight < first) sets.push({ weight, reps });
  }
  return short ? sets.slice(-2) : sets;
}

const withoutToday = (state, today) => ({ ...state, log: { ...state.log, workouts: state.log.workouts.filter(({ day }) => day !== today) } });

// The side that still has to do the set the other one just did.
const openSide = sets => { const { side } = sets.at(-1); if (!side) return null; const other = side === 'left' ? 'right' : 'left'; const count = which => sets.filter(set => set.side === which).length; return count(other) < count(side) ? other : null; };

// In the middle of an exercise, the set they just did says more than last week.
function liveLoad(state, name, options, plannedSets) {
  const today = dayKey(options.now);
  const key = exerciseKey(name);
  const done = state.log.workouts.filter(({ day }) => day === today).flatMap(({ exercises }) => exercises).filter(exercise => exerciseKey(exercise.name) === key);
  const sets = done.flatMap(exercise => exercise.sets);
  if (!sets.length || setCount(sets) >= plannedSets && !openSide(sets) || isCardio(state, name)) return nextLoad(state, name, options);
  const load = nextLoad(withoutToday(state, today), name, options);
  const { weight, reps, repsLeft } = sets.at(-1);
  const other = openSide(sets);
  if (other && !load.setPlan && reps && weight !== null) return { exercise: name, weight, unit: done.at(-1).unit, reps: String(reps), aim: reps, side: other, change: 'same', nextSet: true, setsLeft: Math.max(1, plannedSets - setCount(sets) + 1), why: 'Now the ' + other + ' side, with the same weight and no more than ' + reps + ' reps.' };
  if (load.setPlan || !reps || weight === null) return load;
  const { unit } = done.at(-1);
  const [low, high = low] = load.reps?.match(/\d+/g).map(Number) ?? options.range ?? [8, 12];
  const kit = currentKit(state, today);
  const past = historyOf(state, name, today, unit, kit?.place);
  const stack = past.unit === unit ? stackFor(state, name, weight, unit, kit, [...past.lifts, { sets }]) : null;
  const step = stack ? stack.step : stepFor(name, weight, unit, kit);
  const assisted = isAssisted(name);
  const loadable = (from, share = 1) => (stack ? Math.min(from, atMost(stack.list, from * share)) : lighter(name, from, unit, share, kit));
  const did = reps + ' reps' + (weight ? ' at ' + weight + ' ' + unit : '') + (repsLeft === undefined ? '' : ' with ' + repsLeft + ' left') + ' on that set';
  const { tryFirst, warmUp, plates, painPattern, stuckSince, harder, ...rest } = load;
  const next = (change, amount, aim, why) => withPlates(withinRack(state, { ...rest, unit, reps: showReps(low, high), weight: amount, aim, change, nextSet: true, setsLeft: plannedSets - setCount(sets), did: reps, why }, kit), kit);
  const strip = ({ did: _, ...entry }) => withinCap(state.limits, entry);
  if (weight && (reps < low || (repsLeft === 0 && reps <= low))) {
    const amount = assisted ? tidy(weight + step) : loadable(weight, reps < low - 3 ? Math.min(0.9, (1 + reps / 30) / (1 + (low + 2) / 30)) : reps < low - 2 ? 0.9 : 0.95);
    return strip(next(amount === weight ? 'same' : 'down', amount, low, did + ', which was heavy. ' + (amount === weight ? 'It’s already the lightest, so do what they can with good form.' : (amount < weight * 0.88 ? 'Take a good part off and aim for ' : 'Take a little off and aim for ') + low + '.')));
  }
  const gentle = load.change === 'down' || painPattern || careful(state) || options.ease || isTired(options);
  const jump = weight && !gentle && !assisted && repsLeft >= 5 ? muchHeavier(state, name, { weight, reps, left: repsLeft, unit, low, step, today, kit, loadable }) : null;
  if (jump) return strip(next('up', jump, low, did + ', far too light. Go up more than one step.'));
  if (weight && !gentle && (repsLeft >= 5 || reps > high + 2) && (!(stack ?? sizesFor(kit, name, unit)) || reps + (repsLeft ?? 0) >= matching(low, weight + step, weight)) && (!assisted || weight > step)) return strip(next('up', tidy(assisted ? weight - step : weight + step), low, did + ', which was easy. Go up one step.'));
  return strip(next('same', weight, Math.min(high, Math.max(low, reps)), did + '. Stay here for the next one.' + (repsLeft === 0 ? ' Rest a little longer first.' : '')));
}

// What to do before the first real set, and which plates to put on.
function readyFor(state, plain, short, now) {
  const remember = noteFor(state, plain.exercise);
  const load = remember ? { ...plain, note: remember } : plain;
  const kit = currentKit(state, dayKey(now));
  const weights = load.setPlan?.map(({ weight }) => weight) ?? [load.weight];
  if (!weights[0]) return load;
  const plate = weight => {
    const { weight: loaded, side } = onBar(weight, load.unit, kit);
    return barbell(load.exercise) && Math.abs(loaded - weight) < 0.01 ? { plates: side } : {};
  };
  const past = load.nextSet || !canStack(state, load.exercise) ? null : historyOf(state, load.exercise, dayKey(now), load.unit, kit?.place);
  const stack = past?.lifts.length && past.unit === load.unit ? stackFor(state, load.exercise, weights[0], load.unit, kit, past.lifts) : null;
  const warmUp = (load.nextSet ? [] : lighterSets(load.exercise, Math.max(...weights), weights[0], load.unit, kit, short))
    .map(set => (stack ? { ...set, weight: atMost(stack.list, set.weight) } : set)).filter(({ weight }, index, all) => weight < weights[0] && (!index || weight > all[index - 1].weight));
  return {
    ...load, ...(load.setPlan ? { setPlan: load.setPlan.map(set => ({ ...set, ...plate(set.weight) })) } : plate(load.weight)),
    ...(warmUp.length ? { warmUp: warmUp.map(set => ({ ...set, ...plate(set.weight) })) } : {}),
  };
}

const overlap = (first, second) => {
  const shared = first.filter(key => second.includes(key)).length;
  return shared / Math.min(first.length, second.length);
};
const keysOf = workout => workout.exercises.map(({ name }) => exerciseKey(name));

// People with their own routine get that routine back, starting with the session they did longest ago.
function ownRoutine(workouts, day, anyway, all) {
  const from = dayFromNumber(dayNumber(day) - 28);
  const library = new Set(plannedMoves.map(exerciseKey));
  const kinds = [];
  let count = 0;
  // Sessions planned here and swapped for a hotel gym aren't a routine they chose.
  for (const workout of workouts.filter(entry => entry.day >= from && !generatedTitles.includes(entry.title))) {
    const keys = keysOf(workout);
    const kind = kinds.find(known => overlap(known.keys, keys) >= 0.6);
    if (kind) {
      if (daysBetween(kind.last, workout.day) === 1) kind.inARow += 1;
      kind.last = workout.day;
      // A short or one-exercise day still counts as that session, but isn't what the full one looks like.
      if (keys.length > 1 && (!isOffDay(workout) || isOffDay(kind.usual))) Object.assign(kind, { usual: workout, keys });
    } else if (keys.length > 1 && keys.filter(key => !library.has(key)).length * 2 >= keys.length) {
      kinds.push({ keys, last: workout.day, usual: workout, inARow: 0 });
    } else continue;
    count += 1;
  }
  if (count < 2) return null;
  // The same big muscles two days in a row leave nothing to recover with, unless that's how they train.
  const yesterday = workouts.filter(entry => daysBetween(entry.day, day) === 1).flatMap(({ exercises }) => exercises).filter(({ name, sets }) => isMain(name) && sets.length > 1);
  const again = ({ usual, inARow }) => inARow < 2 && usual.exercises.filter(({ name }) => isMain(name) && yesterday.some(other => exerciseKey(other.name) === exerciseKey(name) || areaOf(other.name).some(area => areaOf(name).includes(area)))).length >= 2;
  const ready = anyway || workouts.length < all.length ? kinds : kinds.filter(kind => !again(kind));
  if (!ready.length) return { exercises: null, recover: 'They trained the same big muscles yesterday, and those grow on the day off. Rest or an easy walk today, and their usual session tomorrow. If they still want to train, use anyway, or do something light for other muscles.' };
  const { usual } = ready.reduce((oldest, kind) => (kind.last < oldest.last ? kind : oldest));
  return {
    title: usual.title ?? 'Your usual session', own: true,
    exercises: usual.exercises.map(({ name, sets }) => {
      const lifts = sets.filter(set => set.reps && set.weight !== null);
      return { name, sets: Math.min(6, lifts.length ? workingSets(weakerSide(lifts)?.sets ?? lifts).reps.length : setCount(sets)), main: isMain(name) };
    }),
  };
}

const planned = ({ name, area, each, sets, reps, range, minutes, distanceKm, setPlan, max, maxUnit, superset, heavy, towards, instead, seconds, restSeconds, note }) => ({
  ...(seconds ? { seconds } : {}), ...(restSeconds ? { restSeconds } : {}), ...(note ? { programNote: note } : {}),
  ...(each ? { each } : {}), ...(heavy ? { heavy } : {}), ...(towards ? { towards } : {}),
  ...(setPlan ? { setPlan, max, maxUnit } : {}), ...(superset ? { superset } : {}),
  name, area, sets, reps, range, main: isMain(name), ...(minutes || distanceKm ? { cardio: { minutes, distanceKm, ...(instead ? { instead } : {}) } } : {}),
});

// Farmer's walks and sleds go by sets of metres, unlike a run of 400 metres.
const inMetres = move => (move.distanceKm && move.distanceKm < 0.4 && !cardioKind(move.name) ? { ...move, distanceKm: undefined, each: Math.round(move.distanceKm * 1000) + ' m', ownDistance: true } : move);

// A shin or a knee that stops the running doesn't stop the heart. What they've done before comes first.
const gentler = ['Cycling', 'Elliptical', 'Swimming', 'Rowing'];
function standIn(state, name, day, fits) {
  if (!['running', 'cycling', 'rowing', 'swimming', 'walking'].includes(cardioKind(name))) return null;
  const open = gentler.filter(other => cardioKind(other) !== cardioKind(name) && fits(other));
  return open.find(other => cardioHistory(state.log.workouts, other, day).some(({ day: on }) => daysBetween(on, day) <= 90)) ?? open[0] ?? null;
}
// About as long as their usual session, from what they did before it had to stop.
function standInFor(state, name, day) {
  const { plan, blockedGroups } = coachProfile(state);
  const stopped = (plan?.cardios ?? [plan?.cardio ?? []].flat()).map(({ activity }) => activity).find(activity => cardioKind(activity) !== cardioKind(name) && !allowedMoves([{ name: activity }], blockedGroups).allowed.length);
  if (!stopped || !gentler.includes(name)) return null;
  const minutes = cardioHistory(state.log.workouts, stopped, day).slice(-6).map(({ seconds }) => seconds / 60).filter(Boolean).sort((one, other) => one - other);
  const usual = minutes.length ? minutes[minutes.length >> 1] : 25;
  return { stopped, minutes: Math.round(Math.min(60, Math.max(20, usual)) / 5) * 5 };
}

// Someone who wants to run further needs days for running and days for strength, one after the other.
function activitiesOf(state, day, { plan }) {
  const { blockedGroups } = coachProfile(state);
  const fits = name => allowedMoves([{ name }], blockedGroups).allowed.length > 0;
  return (plan?.cardios ?? [plan?.cardio ?? []].flat()).map(({ activity }) => (walkFirst(state, activity, day) ? 'Walking' : activity)).flatMap(name => (fits(name) ? [name] : standIn(state, name, day, fits) ?? [])).filter((name, index, all) => all.indexOf(name) === index);
}
function cardioDays({ plan, workoutDays, cardioIsMain }, activities) {
  if (!activities.length) return 0;
  return activities.length === 1 && plan?.cardio?.days ? Math.min(plan.cardio.days, workoutDays) : !cardioIsMain ? Math.min(3, Math.floor(workoutDays / 2)) : workoutDays < 3 ? workoutDays
    // A long race with plenty of days is mostly running, with one or two days of strength.
    : Math.max(workoutDays >= 5 && cardioKind(activities[0]) === 'running' && plan?.experience !== 'new' && plan?.cardio?.distanceKm >= 15 ? workoutDays - 1 : Math.min(4, Math.ceil(workoutDays * 0.6)), activities.length > 1 ? Math.min(workoutDays - 1, activities.length * 2) : 0);
}

function cardioSession(state, activity, day) {
  const instead = standInFor(state, activity, day);
  const others = gentler.filter(name => name !== activity && allowedMoves([{ name }], coachProfile(state).blockedGroups).allowed.length).map(name => name.toLowerCase());
  return {
    title: activity[0].toUpperCase() + activity.slice(1), exercises: [planned({ name: activity, sets: 1, ...(instead ? { minutes: instead.minutes, instead: instead.stopped } : {}) })],
    ...(instead ? { standIn: { for: instead.stopped, why: instead.stopped + ' is off because of their saved limit, and this keeps most of the fitness. Easy enough to talk, and only if it doesn’t hurt. ' + (others.length ? 'If they don’t have that, ' + others.join(' or ') + ' works too. ' : '') + 'Ask how the sore spot is.' } } : {}),
  };
}

function cardioDay(state, before, day, { plan, workoutDays, cardioIsMain }, anyway, activities = activitiesOf(state, day, { plan })) {
  if (!activities.length) return null;
  const doing = (workout, activity) => workout.exercises.some(({ name }) => exerciseKey(name) === exerciseKey(activity) || (anyCardio(activity) && isMachineCardio(name)));
  const did = workout => activities.some(activity => doing(workout, activity));
  const week = before.filter(workout => workout.day >= dayFromNumber(dayNumber(day) - (dayNumber(day) + 3) % 7));
  const cardio = new Set(week.filter(did).map(workout => workout.day));
  const other = new Set(week.map(workout => workout.day).filter(date => !cardio.has(date)));
  // As a second goal, cardio gets the smaller half of the week.
  // Each sport gets a day a week where that fits, and strength keeps at least one.
  const wanted = cardioDays({ plan, workoutDays, cardioIsMain }, activities);
  const phase = eventPhase(state, day);
  // Close to a race, a short easy run keeps them sharp and a gym session only makes them sore.
  const close = phase?.kind === 'taper' && phase.cardio && phase.left <= 4;
  // Strength comes after a day of cardio. Someone who keeps skipping it still gets their runs.
  const daysOff = (dayNumber(day) + 3) % 7 - new Set([...cardio, ...other]).size;
  const skipping = cardioIsMain && daysOff >= Math.max(1, 7 - workoutDays);
  if (!anyway && activities.length === 1 && runsApart(state, activities[0], day)) {
    // Strength fits on the days between, and otherwise it's a day off.
    return other.size < Math.max(1, workoutDays - wanted) ? null : { exercises: null, recover: 'They’re coming back to running after weeks off, so the day after a run is a day off or an easy walk. Tendons need it more than lungs do. The next run is tomorrow.' };
  }
  if (!close && (cardio.size >= wanted || (!skipping && other.size < workoutDays - wanted && before.length && did(before.at(-1))))) return null;
  // The one with the fewest days this week comes next, and then the one they did longest ago.
  const days = activity => new Set(week.filter(workout => doing(workout, activity)).map(workout => workout.day)).size;
  const last = activity => before.findLast(workout => doing(workout, activity))?.day ?? '';
  const racing = close && activities.find(name => liveGoals(state).some(goal => goal.text === phase.event.goal && goal.plan.cardio && exerciseKey(goal.plan.cardio.activity) === exerciseKey(name)));
  const activity = racing || activities.reduce((best, name) => (days(name) < days(best) || (days(name) === days(best) && last(name) < last(best)) ? name : best));
  return cardioSession(state, activity, day);
}

// Runs, rides, or swims for a goal, next to a program that has none of them. Null means the program is all there is.
function besideProgram(state, day, profile) {
  const program = state.log.program[0];
  if (!program) return null;
  const inProgram = program.sessions.flatMap(({ exercises }) => exercises).filter(({ name }) => isCardio(state, name));
  const activities = activitiesOf(state, day, profile).filter(activity => !inProgram.some(({ name }) => exerciseKey(name) === exerciseKey(activity) || cardioKind(name) === cardioKind(activity)));
  if (!activities.length) return null;
  const { plan, workoutDays, cardioIsMain } = profile;
  const asked = plan.cardio?.days;
  const usually = cardioIsMain ? 3 : 2;
  const fixed = Boolean(program.sessions[0].weekday);
  // Five days or more is usually everything together. Three days is usually only the program.
  const inside = !fixed && (asked ? workoutDays - asked >= 2 : workoutDays >= 5);
  const lifting = fixed ? new Set(program.sessions.map(({ weekday }) => weekday)).size : inside ? workoutDays - (asked ?? usually) : workoutDays;
  const wanted = Math.max(0, Math.min(asked ?? usually, 7 - lifting, asked ? 7 : Math.max(1, 6 - lifting)));
  // With only so many days they can train, both have to share them, and the program keeps most.
  const open = gymDays(state.details).length;
  if (!fixed && wanted && open >= 2 && lifting + wanted > open) {
    const runs = Math.min(wanted, asked ? open - 1 : Math.max(1, open - lifting));
    return { activities, fixed, wanted: runs, asked, total: open, program, ...(open - runs < Math.min(lifting, program.sessions.length) ? { shares: open - runs } : {}) };
  }
  return { activities, fixed, wanted, asked, total: lifting + wanted, program, ...(!asked && !inside && lifting + wanted > workoutDays ? { onTop: lifting } : {}) };
}

// A free day of a program with fixed days, or a day between the sessions of one without.
function runBesideProgram(state, before, day, profile, anyway) {
  const beside = besideProgram(state, day, profile);
  if (!beside?.wanted) return null;
  const { activities, fixed, wanted, total: all } = beside;
  if (!fixed) return cardioDay(state, before, day, { ...profile, workoutDays: all, plan: { ...profile.plan, cardio: { ...profile.plan.cardio, days: wanted } } }, anyway, activities);
  const theirs = new Set(beside.program.sessions.map(({ weekday }) => weekday));
  const free = date => !theirs.has(weekdayOf(date)) && !isOff(breakOn(state, date)) && !sportsOn(state, date).some(({ hard }) => hard);
  const monday = dayFromNumber(dayNumber(day) - (dayNumber(day) + 3) % 7);
  const ran = date => before.some(workout => workout.day === date && workout.exercises.some(({ name }) => activities.some(activity => exerciseKey(name) === exerciseKey(activity))));
  const left = wanted - Array.from({ length: 7 }, (_, index) => dayFromNumber(dayNumber(monday) + index)).filter(ran).length;
  const openDays = Array.from({ length: 7 - (dayNumber(day) - dayNumber(monday)) }, (_, index) => dayFromNumber(dayNumber(day) + index)).filter(free);
  if (left <= 0 || !free(day)) return null;
  const yesterday = ran(dayFromNumber(dayNumber(day) - 1));
  if (!anyway && ((yesterday && openDays.length > left) || activities.some(activity => runsApart(state, activity, day)))) return null;
  // The one they did longest ago comes next.
  const last = activity => before.findLast(({ exercises }) => exercises.some(({ name }) => exerciseKey(name) === exerciseKey(activity)))?.day ?? '';
  return cardioSession(state, activities.reduce((best, name) => (last(name) < last(best) ? name : best)), day);
}

// The full session for a day, using only what was logged before it. Null means their program has a day off.
// again plans a second session, after what was already done that day.
function fullSession(state, day, anyway, again = false, minutes = state.details.sessionMinutes) {
  const earlier = workout => workout.day < day || (again && workout.day === day);
  const before = gymOnly(state).log.workouts.filter(earlier);
  const profile = coachProfile(state);
  if (profile.plan?.focus?.includes('neck') && unfit(state, 'Neck curl')) profile.plan = { ...profile.plan, focus: profile.plan.focus.filter(area => area !== 'neck') };
  const program = programSession(state, state.log.workouts.filter(earlier), day, anyway, again);
  if (program) {
    const { session, missed, next, finished } = program;
    const beside = again || finished || (session && state.log.program[0].sessions[0].weekday) ? null : runBesideProgram(state, before, day, profile, anyway);
    if (beside) return { ...beside, missed, next };
    if (!session) return { exercises: null, missed, next, finished };
    return { title: session.name, program: true, missed, exercises: session.exercises.map(inMetres).map(move => planned({ ...move, sets: move.setPlan?.length ?? move.sets ?? profile.plan?.sets ?? 3 })) };
  }
  const own = cardioDay(state, before, day, profile, anyway) ?? (state.details.split ? null : ownRoutine(before, day, anyway, state.log.workouts.filter(workout => workout.day <= day)));
  if (own) return own;
  // Balance practice comes out of the time they have.
  if (minutes >= 25) minutes -= balanceWork(state, day)?.minutes ?? 0;
  const blocked = profile.blockedGroups;
  const suits = ({ name }) => allowedMoves([{ name }], blocked).allowed.length > 0;
  const canDo = move => suits(move) && !unfit(state, move.name) && !isAvoided(state, move.name);
  const stations = hyroxSession(profile.plan, before, name => !suits({ name }));
  if (stations?.length >= 3) return { title: 'Hyrox session', generated: true, hyrox: true, exercises: stations.map(planned) };
  const gymDaysAWeek = profile.workoutDays - cardioDays(profile, activitiesOf(state, day, profile));
  const split = splitSession(state, profile.plan, before, day, gymDaysAWeek, profile.blockedGroups);
  if (split) {
    const { middleDay, turn } = split;
    const both = withGoalLifts(state, split.exercises, before, day, split.belongs);
    const lifts = (middleDay && !eventPhase(state, day) ? withCore(both, { equipment: profile.plan?.equipment, turn, perWeek: 1, allowed: canDo, gentle: state.limits.length > 0 || state.details.age >= 65 }) : both).map(({ reps, ...move }) => planned(move));
    if (!minutes) return { title: split.title, split: split.split, generated: true, exercises: lifts };
    const more = split.pool.filter(({ name }, index, all) => all.findIndex(other => other.name === name) === index).map(({ light, ...move }) => planned({ ...move, sets: Math.min(3, profile.plan?.sets ?? 3), range: [8, 12] }));
    return { title: split.title, split: split.split, generated: true, room: minutes, exercises: toLength(lifts, minutes, { ...profile.plan, focus: focusTurn(state, day) }, more) };
  }
  const { exercises, pool } = fullBody(profile.plan, before, gymDaysAWeek, suits, name => withGear(currentKit(state, day), name));
  const title = blocked.length ? 'Modified session' : 'Full-body session';
  const usual = strongSession(state, profile.plan, day, liftingDays(before)) ?? exercises;
  const chosen = withGoalLifts(state, usual, before, day);
  const moves = (eventPhase(state, day) ? chosen : withCore(chosen, { equipment: profile.plan?.equipment, turn: liftingDays(before), perWeek: gymDaysAWeek, allowed: canDo, gentle: state.limits.length > 0 || state.details.age >= 65 })).map(({ reps, ...move }) => planned(move));
  if (!minutes) return { title, generated: true, exercises: moves };
  const kit = currentKit(state, day);
  const more = pool.filter(({ name }) => !kit || (needs(name) ?? []).every(item => kit.have.includes(item))).map(planned);
  return { title, generated: true, room: minutes, exercises: toLength(moves, minutes, { ...profile.plan, focus: focusTurn(state, day) }, more) };
}

// Fits a session to the saved limits, the pain history, and the equipment they have.
// Tells two arm exercises apart from a press and a row.
const sorts = [/\bneck\b/i, /\bwrist curls?\b/i, /\b(?:leg|hamstring) curls?\b/i, /\bcurls?\b/i, /\btriceps?\b|\bpush ?downs?\b/i, /\braises?\b/i, /\b(?:shoulder|overhead) press\b/i, /\bpull ?-?downs?\b/i, /\brows?\b/i, /\b(?:chest|bench|floor|dumbbell) press\b|\bpush[- ]?ups?\b|\bfly\b/i];
const sortOf = name => { const found = sorts.findIndex(pattern => pattern.test(name)); return found === -1 ? exerciseKey(name) : found; };

// Without a saved place, the plan's own words say what they train with.
const suitsGoal = (state, name) => {
  const words = coachProfile(state).plan?.equipment ?? '';
  const need = needs(name) ?? [];
  if (!state.log.equipment.length && /bodyweight|no equipment|none/i.test(words)) return !need.length;
  return state.log.equipment.length || !/dumbbell/i.test(words) || need.every(item => ['dumbbells', 'bench'].includes(item));
};

const isSimple = state => (state.log.equipment.length ? !currentKit(state, dayKey(coachNow()))?.have.length : /bodyweight/.test(coachProfile(state).plan?.equipment ?? ''));

const didWell = (state, name, day) => historyOf(state, name, day).lifts.slice(-3).some(({ day: on, reps }) => daysBetween(on, day) <= 60 && Math.max(...reps) >= 5);

// Exercises they do again and again in place of a planned one, which they haven't done for six weeks.
function ownChoices(state, moves, day, fits) {
  // What they had to do in a hotel isn't what they choose at home.
  const place = currentKit(state, day)?.place ?? null;
  const recent = gymOnly(state).log.workouts.filter(workout => workout.day < day && daysBetween(workout.day, day) <= 42 && (workout.place ?? place) === place);
  const done = new Map();
  for (const { day: on, exercises } of recent) for (const { name, sets } of exercises) if (sets.some(({ reps }) => reps)) {
    const key = exerciseKey(name);
    done.set(key, { name, days: new Set([...(done.get(key)?.days ?? []), on]), last: on });
  }
  const used = new Set();
  const ours = new Set(sessionsFor(coachProfile(state).plan?.equipment ?? 'gym').flat().map(({ name }) => exerciseKey(name)));
  return moves.flatMap(move => {
    if (done.has(exerciseKey(move.name)) || move.each || move.towards || move.cardio || isGoalLift(state, move.name)) return [];
    // A row stands in for a row, and a pull-up for a pulldown. Goal lifts have their own days.
    const pulls = name => (/\brow/i.test(name) ? 'row' : 'down');
    const alike = name => isMain(name) === isMain(move.name) && (areaOf(move.name).length ? areaOf(name)[0] === areaOf(move.name)[0] && (areaOf(name)[0] !== 'back' || pulls(name) === pulls(move.name)) : typeof sortOf(name) === 'number' && sortOf(name) === sortOf(move.name));
    const found = [...done.values()].filter(({ name, days, last }) => days.size >= 2 && daysBetween(last, day) <= 21 && !isGoalLift(state, name) && !ours.has(exerciseKey(name)) && !lowering.test(name) && !used.has(name) && alike(name) && fits(name)).sort((first, second) => second.days.size - first.days.size)[0];
    if (!found) return [];
    used.add(found.name);
    return [{ from: move.name, to: found.name }];
  });
}

function fitSession(state, full, day, patterns, swap = true) {
  const { blockedGroups } = coachProfile(state);
  const care = trainingCare(state.limits);
  // What isn't safe for them goes even from their own program. What they dislike doesn't.
  // Sessions planned here never ask for what their body can't do. In their own program, they know best.
  const body = full.generated ? bodyOf(state) : [];
  const unwanted = name => swap && (unfit(body.length ? state : { ...state, details: { ...state.details, cannotUse: [] } }, name) ?? (!full.program && isAvoided(state, name)));
  const sore = soreOn(state, day);
  const possible = name => allowedMoves([{ name }], blockedGroups).allowed.length > 0 && !patternFor(patterns, name) && !unwanted(name) && !(swap && !full.program && isSore(sore, name));
  const { allowed, removed } = allowedMoves(full.exercises, blockedGroups);
  const painful = allowed.filter(({ name }) => patternFor(patterns, name));
  const usable = allowed.filter(({ name }) => !patternFor(patterns, name));
  // At their usual place, exercises they chose themselves are fine even if the equipment list missed something.
  const kit = currentKit(state, day);
  const fitted = fitEquipment(usable, swap && (isLimited(state, kit) || full.generated) ? kit : null, name => possible(name) && (!full.generated || suitsGoal(state, name)), unwanted);
  const { swapped, missing } = fitted;
  // Once they've done a harder version properly, it takes the easy one's place.
  // The few heavy or hard reps belong to the goal lift itself, not to what stands in for it.
  if (full.generated && swapped.length) {
    fitted.moves = fitted.moves.map(move => (swapped.some(({ from, to }) => to === move.name && isGoalLift(state, from)) ? { ...move, reps: undefined, range: coachProfile(state).plan?.reps } : move));
  }
  // Two easy ones can lead to the same harder one, and it only comes in once.
  const taken = new Set(fitted.moves.map(({ name }) => exerciseKey(name)));
  const take = name => { if (taken.has(exerciseKey(name))) return false; taken.add(exerciseKey(name)); return true; };
  if (full.generated && swap && floorTooHard(state, day)) {
    fitted.moves = fitted.moves.map(move => {
      if (exerciseKey(move.name) !== exerciseKey('Push-ups') || isGoalLift(state, move.name)) return move;
      const name = ['Incline push-ups', 'Wall push-ups'].find(option => possible(option) && take(option));
      return name ? { ...move, name } : move;
    });
  }
  // Lowering from the bar comes before pulling up to it.
  if (full.generated && swap && barTooHard(state, day)) fitted.moves = fitted.moves.map(move => (fullPullUp.test(move.name) && !isGoalLift(state, move.name) && possible('Negative pull-ups') && take('Negative pull-ups') ? { ...move, name: 'Negative pull-ups' } : move));
  // They do squats every time leg presses come up, so squats it is.
  const chosen = full.generated && swap && !full.hyrox ? ownChoices(state, fitted.moves, day, name => possible(name) && !taken.has(exerciseKey(name)) && (!kit || (needs(name) ?? []).every(item => kit.have.includes(item)))) : [];
  if (chosen.length) fitted.moves = fitted.moves.map(move => { const found = chosen.find(({ from }) => from === move.name); return found && take(found.to) ? { ...move, name: found.to } : move; });
  if (full.generated && swap) {
    fitted.moves = fitted.moves.map(move => {
      let { name } = move;
      const after = from => harderThan(from) ?? (heaviestOf(state, kit, from, 'kg') < Infinity ? harderLoaded(from) : null);
      for (let next = after(name); next && next !== name && possible(next) && didWell(state, next, day); next = after(name)) name = next;
      return name === move.name || !take(name) ? move : { ...move, name };
    });
  }
  // Whoever always runs out of time never gets to the last exercises, so those come sooner next time.
  const early = full.generated && swap && !full.hyrox ? leftForLast(state, full, fitted.moves, day).filter(({ area }) => area !== 'Core') : [];
  if (early.length) {
    const [first, ...others] = fitted.moves.filter(move => !early.includes(move));
    fitted.moves = [first, ...early, ...others];
  }
  // Stuck for good means a few weeks of something close. After that the old one comes back, a little lighter.
  if (full.generated && swap) {
    fitted.moves = fitted.moves.map(move => {
      if (move.each || move.towards || move.cardio || isGoalLift(state, move.name)) return move;
      const last = state.log.workouts.findLast(({ day: on, exercises }) => on < day && exercises.some(({ name }) => exerciseKey(name) === exerciseKey(move.name)))?.day;
      if (!last || daysBetween(last, day) >= 35 || nextLoad(state, move.name, { range: move.range, now: new Date(localDate(last).getTime() + 43_200_000), ease: 'none' }).change !== 'swap') return move;
      const name = variantOf(move.name, other => possible(other) && !taken.has(exerciseKey(other)) && (!kit || (needs(other) ?? []).every(item => kit.have.includes(item))) && suitsGoal(state, other));
      return name && take(name) ? { ...move, name, insteadOf: move.name } : move;
    });
  }
  // The places that opened up go to what they can train, so the session stays a full one.
  if (body.length && swap && fitted.moves.length < 5) {
    const list = fillers[body[0]];
    for (const name of list) {
      const taken = fitted.moves.some(move => exerciseKey(move.name) === exerciseKey(name) || sortOf(move.name) === sortOf(name));
      if (fitted.moves.length < 5 && !taken && possible(name) && (!kit || (needs(name) ?? []).every(item => kit.have.includes(item))) && suitsGoal(state, name)) fitted.moves.push(planned({ name, sets: coachProfile(state).plan?.sets ?? 3 }));
    }
    // What had to go isn't news to them.
    fitted.unsafe = [];
    fitted.swapped = [];
  }
  // A sore foot or hip takes the presses and squats away, but the front of the legs can still work.
  if (blockedGroups.length && !body.length && full.generated && !full.split && swap && fitted.moves.length >= 2 && fitted.moves.length < 5 && !legsRest(state, day)) {
    const name = 'Leg extension';
    if (possible(name) && !fitted.moves.some(move => areaOf(move.name).includes('front of the legs')) && (!kit || (needs(name) ?? []).every(item => kit.have.includes(item))) && suitsGoal(state, name)) fitted.moves.push(planned({ name, sets: Math.min(3, coachProfile(state).plan?.sets ?? 3) }));
  }
  const aching = fitted.moves.filter(({ name }) => isSore(sore, name));
  if (sore.length && swap) {
    const fresh = fitted.moves.filter(move => !aching.includes(move));
    if (full.generated && aching.length) {
      // Another muscle gets the turn of the sore one.
      const pool = plannedMoves.filter(name => possible(name) && (!kit || (needs(name) ?? []).every(item => kit.have.includes(item))) && suitsGoal(state, name) && (isSimple(state) ? !needs(name)?.length : needs(name)?.length));
      for (const name of pool) if (fresh.length < fitted.moves.length && !fresh.some(move => exerciseKey(move.name) === exerciseKey(name) || sortOf(move.name) === sortOf(name))) fresh.push(planned({ name, sets: Math.min(3, coachProfile(state).plan?.sets ?? 3) }));
    }
    fitted.moves = full.generated && aching.length && fresh.length >= 2 ? fresh
      : fitted.moves.map(move => (aching.includes(move) || sore.includes('everything') ? { ...move, sets: Math.min(move.sets, 2) } : move));
  }
  // Fewer sets than usual, but always enough to be worth it.
  if (care.pacing && swap) fitted.moves = fitted.moves.slice(0, 4).map(move => ({ ...move, sets: Math.min(move.sets, 2), ...(move.setPlan ? { setPlan: move.setPlan.slice(0, 2) } : {}) }));
  else if ((care.careful || fastingForTraining(state, day)) && swap) fitted.moves = fitted.moves.map(move => ({ ...move, sets: move.setPlan ? move.sets : Math.max(Math.min(move.sets, 2), move.sets - 1) }));
  const fresh = swap && !full.program ? legsRest(state, day) : null;
  const upper = fresh ? fitted.moves.filter(({ name }) => !forLegs(name)) : [];
  const moves = !fresh || upper.length === fitted.moves.length ? fitted.moves
    : fresh.sets === 0 && upper.length >= 2 ? upper : fitted.moves.map(move => (forLegs(move.name) ? { ...move, sets: Math.min(move.sets, 2) } : move));
  // Saved under its title, a session changed to fit them doesn't look like a routine they chose themselves.
  const adapted = full.generated && fitted.moves.some(({ name, area }) => area !== 'Core' && !plannedMoves.some(planned => exerciseKey(planned) === exerciseKey(name)));
  // Swapped exercises can take longer than the ones they replace.
  const final = full.room ? fitTime(moves, full.room, coachProfile(state).plan?.rest ?? 90, focusTurn(state, day)) : moves;
  const theirs = chosen.filter(({ to }) => final.some(({ name }) => name === to));
  return {
    kit, adapted, moves: final.map(move => ({ ...move, main: isMain(move.name) })), possible,
    notes: {
      ...(removed.length || fitted.unsafe.length ? { leftOut: [...removed.map(({ name }) => name), ...fitted.unsafe] } : {}),
      ...(early.length ? { sooner: { exercises: early.map(({ name }) => name).filter(name => fitted.moves.some(move => move.name === name)), why: 'These came last and weren’t done the last times this session came up, so they come sooner today. Ask once if time runs short, and save how long they have as sessionMinutes. If they don’t like one, swap it and save it in avoid.' } } : {}),
      ...(theirs.length ? { theirChoice: theirs.map(({ from, to }) => ({ exercise: to, insteadOf: from, why: 'They keep doing this one instead, so it’s part of the plan now.' })) } : {}),
      ...(painful.length ? { leftOutForPain: painful.map(({ name }) => ({ exercise: name, why: patternFor(patterns, name).summary })) } : {}),
      ...(kit?.until ? { place: kit.place, until: kit.until } : kit?.weekdays ? { place: kit.place } : {}), ...(swapped.length ? { swapped } : {}), ...(missing.length ? { noEquipmentFor: missing } : {}),
      ...(moves === fitted.moves ? {} : { legs: fresh.why }),
      ...(aching.length || sore.includes('everything') ? { soreness: { ...soreNote(sore), ...(full.generated && swap && !sore.includes('everything') ? {} : { exercises: aching.map(({ name }) => name), how: 'Keep these light, or offer to swap the days.' }) } } : {}),
    },
  };
}

// Big lifts that a short session left out earlier this week.
function missedThisWeek(state, monday, today) {
  const week = gymOnly(state).log.workouts.filter(({ day }) => day >= monday && day <= today);
  const done = new Set(week.flatMap(keysOf));
  return week.filter(workout => workout.shortened && workout.day < today)
    .flatMap(({ day }) => fullSession(state, day).exercises ?? [])
    .filter(({ name, main }, index, moves) => main && !done.has(exerciseKey(name)) && moves.findIndex(other => exerciseKey(other.name) === exerciseKey(name)) === index);
}

// Few reps with a lot of weight need minutes, not seconds, also in a program somebody else wrote.
const onTheBar = /\b(?:squats?|dead ?lifts?|bench|overhead press|military press|push press|barbell|cleans?|snatch(?:es)?|jerks?|weighted (?:pull|chin|dip)\w*)\b/i;
const lightVersion = /\b(?:bodyweight|goblet|split|machine|smith|dumbbells?|db|kettlebells?|band(?:ed)?|air|jump|pistol|wall)\b/i;
const isHeavy = ({ heavy, main, name }) => heavy || (main && onTheBar.test(name) && !lightVersion.test(name));
const fewest = ({ range, reps, setPlan }) => (setPlan ? Math.min(...setPlan.map(set => set.reps)) : range?.[0] ?? (Array.isArray(reps) ? reps[0] : 99));
const restFor = (move, rest) => (move.restSeconds ? move.restSeconds : isHeavy(move) && fewest(move) <= 6 ? Math.max(rest, fewest(move) <= 3 ? 180 : 150) : move.main || move.heavy ? rest : Math.min(rest, 60));
// In a superset, the rest only comes after the last exercise.
const flowsOn = (move, next) => Boolean(move.superset && next?.superset === move.superset);
const lengthOf = (moves, rest) => Math.round(4 + moves.reduce((sum, move, index) => sum + 1.5 + move.sets * (0.75 + (flowsOn(move, moves[index + 1]) ? 10 : restFor(move, rest)) / 60), 0));

// Trims extra sets first, then the least important exercise, until it fits.
// Planned exercises that weren't done while the rest of the session was, at least twice in a row.
function leftForLast(state, full, moves, day) {
  const since = [dayFromNumber(dayNumber(day) - 35), state.goals.find(({ id }) => id === state.activeGoalId)?.startedOn ?? ''].sort()[1];
  const keys = moves.map(({ name }) => exerciseKey(name));
  const done = state.log.workouts.filter(workout => workout.day < day && workout.day >= since && (!workout.title || workout.title === full.title))
    .map(({ exercises }) => new Set(exercises.map(({ name }) => exerciseKey(name)))).filter(names => keys.filter(key => names.has(key)).length >= 2);
  if (done.length < 2 || moves.length < 4) return [];
  const missed = moves.filter((move, index) => index && !move.each && done.slice(-2).every(names => !names.has(keys[index])));
  return missed.length < moves.length - 1 ? missed.slice(0, 2) : [];
}
function fitTime(moves, minutes, rest, focus = []) {
  const kept = moves.map(move => ({ ...move }));
  // What they care about most stays in, next to one big lift.
  const about = area => kept.filter(move => move.area && !move.cardio && inFocus([area], move.area));
  const wanted = focus.map(area => about(area).find(({ main }) => main) ?? about(area)[0]).filter(Boolean);
  const first = kept.find(move => move.main && !(move.area && focus.some(area => inFocus([area], move.area)))) ?? kept.find(({ main }) => main);
  while (lengthOf(kept, rest) > minutes) {
    const long = kept.findLastIndex(({ sets }) => sets > 2);
    if (long !== -1) kept[long].sets -= 1;
    else if (kept.length > 1) {
      const free = move => !wanted.includes(move) && move !== first;
      const small = kept.findLastIndex(move => !move.main && free(move));
      const other = kept.findLastIndex(free);
      // The focus areas take turns at the front, so the last one waits for its turn.
      const least = () => (wanted.length > 1 ? kept.indexOf(wanted.pop()) : kept.length - 1);
      kept.splice(small !== -1 ? small : other !== -1 ? other : least(), 1);
    } else {
      kept[0].sets = 1;
      break;
    }
  }
  return kept;
}

// Fills the time they usually have: more exercises first, then more sets, within what someone can recover from.
function toLength(moves, minutes, plan, pool) {
  const rest = plan.rest ?? 90;
  if (lengthOf(moves, rest) > minutes) return fitTime(moves, minutes, rest, plan.focus);
  const most = plan.experience === 'new' ? { moves: 7, sets: 3, all: 21 } : { moves: 9, sets: 5, all: 32 };
  let kept = moves;
  while (total(kept.map(({ sets }) => sets)) < most.all) {
    const fresh = pool.filter(move => !kept.some(other => exerciseKey(other.name) === exerciseKey(move.name)));
    const areas = area => kept.filter(move => move.area === area).length;
    const next = kept.length < most.moves && [...fresh].sort((first, second) => areas(first.area) - areas(second.area))[0];
    const small = kept.reduce((least, move) => (move.sets < least.sets ? move : least));
    const longer = next ? [...kept, next] : small.sets < Math.min(most.sets, (plan.sets ?? 3) + 1) ? kept.map(move => (move === small ? { ...move, sets: move.sets + 1 } : move)) : null;
    if (!longer || lengthOf(longer, rest) > minutes) break;
    kept = longer;
  }
  return kept;
}

// With several areas to care about, each one gets to go first in turn.
function focusTurn(state, day) {
  const focus = (coachProfile(state).plan?.focus ?? []).filter(area => area !== 'neck' || !unfit(state, 'Neck curl'));
  const turn = focus.length && liftingDays(gymOnly(state).log.workouts.filter(workout => workout.day < day)) % focus.length;
  return [...focus.slice(turn), ...focus.slice(0, turn)];
}

// With a quarter of an hour, three quick exercises in a row do more than one with long rests.
const quick = {
  legs: ['Goblet squat', 'Dumbbell split squat', 'Kettlebell goblet squat', 'Bodyweight squat', 'Reverse lunge', 'Leg press', 'Glute bridge'],
  push: ['Dumbbell bench press', 'Dumbbell shoulder press', 'Machine chest press', 'Dumbbell floor press', 'Kettlebell press', 'Band chest press', 'Push-ups', 'Incline push-ups', 'Seated dumbbell shoulder press', 'One-arm dumbbell floor press'],
  pull: ['One-arm dumbbell row', 'Kettlebell row', 'Seated cable row', 'Lat pulldown', 'Band row', 'Pull-ups', 'One-arm lat pulldown'],
  core: ['Dead bug', 'Bird dog', 'Side-lying leg raise', 'Seated side bends'],
};
function circuitFor(state, minutes, possible, kit, today, tired) {
  const last = name => state.log.workouts.findLast(({ day, exercises }) => day < today && exercises.some(exercise => exerciseKey(exercise.name) === exerciseKey(name)))?.day ?? '';
  const plan = coachProfile(state).plan;
  const usable = name => possible(name) && suitsGoal(state, name) && (!kit || (needs(name) ?? []).every(item => kit.have.includes(item)));
  // The one they did longest ago comes next. Without anything to pull, core work takes its place.
  const groups = Object.values(quick).map(names => names.filter(usable).slice(0, 3).reduce((best, name) => (best === null || last(name) < last(best) ? name : best), null)).filter(Boolean);
  const picks = groups.slice(0, 3);
  while (minutes < 6 && picks.length > 2) picks.splice(picks.reduce((latest, name, index) => (last(name) > last(picks[latest]) ? index : latest), 0), 1);
  if (picks.length < 2) return null;
  // Chest, back, and legs are in there already. Anything else they care about joins in, or takes the last place when it's very short.
  const turns = liftingDays(state.log.workouts.filter(({ day }) => day < today));
  const extra = focusTurn(state, today).filter(area => !['chest', 'back', 'legs', 'neck'].includes(area)).map(area => focusMoves([area], plan?.equipment, turns, picks).map(({ name }) => name).find(name => usable(name) && !/\b(?:barbell|hip thrust)\b/i.test(name)) ?? focusMoves([area], 'bodyweight', turns, picks).map(({ name }) => name).find(usable)).find(Boolean);
  if (extra && minutes >= 13) picks.push(extra);
  else if (extra) picks.splice(picks.length > 2 ? 1 + turns % 2 : 1, 1, extra);
  const rounds = Math.max(1, Math.min(4, Math.floor((minutes - 1.5) / (picks.length * 1.1))) - (tired ? 1 : 0));
  return { rounds, minutes: Math.round(1.5 + rounds * picks.length * 1.1), moves: picks.map((name, index) => ({ ...planned({ name, sets: rounds }), main: false, slot: index })) };
}

function checked(name, args) {
  const found = problem(trainingTools.find(tool => tool.name === name).inputSchema, args);
  if (found) throw new Error(found);
}

export function getWeight(state, args, now = coachNow()) {
  checked('get_weight', args);
  state = atPlace(state, args.place, dayKey(now));
  const { limits, notices } = coachingContext(state);
  if (limits.trainingPaused) return { type: 'hold', exercises: [], notices };
  const { gentle } = trainingCare(state.limits);
  if (gentle && args.exercises.some(({ name }) => !gentleMoves.test(name))) return { type: 'hold', exercises: [], why: gentleStart.why, insteadOfThat: gentleStart.exercises, notices };
  const { allowed, removed } = allowedMoves(args.exercises, limits.blockedGroups);
  const { plan } = coachProfile(state);
  return {
    exercises: allowed.map(({ name, sets, reps, minutes, distanceKm }) => ({ ...(sets && !isCardio(state, name) ? { sets } : {}), ...readyFor(state, liveLoad(state, name, { ...args, reps, cardio: { minutes, distanceKm }, range: plan?.reps, now }, sets ?? plan?.sets ?? 3), false, now) })),
    ...(removed.length ? { leftOut: removed.map(({ name }) => name) } : {}), notices,
  };
}

export const stuckLifts = (state, now) => {
  const from = dayFromNumber(dayNumber(dayKey(now)) - 14);
  const byProgram = new Set((state.log.program[0]?.sessions ?? []).flatMap(({ exercises }) => exercises.filter(({ setPlan }) => setPlan).map(({ name }) => exerciseKey(name))));
  const names = new Map(state.log.workouts.filter(({ day }) => day >= from).flatMap(({ exercises }) => exercises.map(({ name }) => [exerciseKey(name), name])));
  // Lifts on a wave such as 5/3/1 go down on purpose.
  return [...names].filter(([key]) => !byProgram.has(key)).map(([, name]) => nextLoad(state, name, { range: coachProfile(state).plan?.reps, now, ease: 'none' })).filter(({ stuckSince }) => stuckSince);
};

// Offers a little work for whatever the last four weeks left out, without changing the session they chose.
function balanceOffer(state, moves, kit, possible, now) {
  const found = neglectedAreas(state, coachProfile(state).blockedGroups, now).filter(({ area }) => !moves.some(({ name }) => areaOf(name).includes(area)));
  if (!found.length) return {};
  const add = found.slice(0, 2).flatMap(({ area }) => {
    const [move] = ideasFor(area).filter(name => possible(name) && !unfit(state, name)).flatMap(name => fitEquipment([{ name }], kit, possible).moves);
    return move ? [{ sets: 3, ...nextLoad(state, move.name, { range: coachProfile(state).plan?.reps, now }) }] : [];
  });
  return { neglected: { areas: found, add } };
}

export function getToday(state, args, now = coachNow()) {
  checked('get_today', args);
  state = atPlace(state, args.place, dayKey(now));
  // A short night they already told the coach about counts without saying it again.
  const slept = sleptBefore(state, dayKey(now));
  if (args.sleepHours === undefined && slept !== undefined) args = { ...args, sleepHours: slept };
  const session = sessionToday(state, args, now);
  const only = practiceOnly(state) && !state.log.program.length;
  if (args.exercises || coachingContext(state).limits.trainingPaused || trainingCare(state.limits).gentle || ['setup', 'event'].includes(session.type) || isOff(session.break) || session.event || (only && session.type !== 'train')) return session;
  const today = dayKey(now);
  const gym = session.type === 'train' && !only;
  const patterns = painPatterns(state, now).filter(({ exercises }) => exercises.length < 3);
  const practice = practiceFor(state, today, {
    gym, easy: isTired(args) || Boolean(easeOn(state, today)), anyway: args.anyway && only, minutes: args.minutes && (gym ? Math.floor(args.minutes / 2) : args.minutes),
    blockedGroups: coachProfile(state).blockedGroups, suspect: name => Boolean(patternFor(patterns, name)),
  });
  const minutes = total(practice.map(part => part.minutes));
  if (only) {
    if (practice.length) return { ...session, minutes, practice };
    const { exercises, title, ...rest } = session;
    return { ...rest, type: 'rest', exercises, why: 'The practice for today or this week is done.' };
  }
  if (!practice.length) return session;
  // The time they usually have covers the practice too.
  const usualTime = state.details.sessionMinutes;
  if (gym && !args.minutes && usualTime) return { ...sessionToday({ ...state, details: { ...state.details, sessionMinutes: Math.max(16, usualTime - minutes) } }, args, now), practice };
  // With little time, the practice gets up to half of it and the lifting gets the rest.
  if (gym && args.minutes) return { ...sessionToday(state, { ...args, minutes: Math.max(5, args.minutes - minutes) }, now), minutes: args.minutes, practice };
  return { ...session, ...(gym ? { minutes: session.minutes + minutes } : {}), practice };
}

// Fewer lengths of the pool when time is short.
const swimShare = ({ intervals: { metres, times } }, share) => {
  const kept = metres * Math.max(1, Math.floor(times * share));
  return { distanceKm: kept / 1000, metres: kept };
};

// The first few sessions after months without training: two sets each, or they can hardly walk for days.
function backInTraining(state, today) {
  const days = [...new Set(gymOnly(state).log.workouts.filter(({ day, exercises }) => day < today && exercises.some(({ name }) => isMain(name) || areaOf(name).length)).map(({ day }) => day))];
  if (days.length < 2) return null;
  const all = [...days, today];
  const since = all.findLastIndex((day, index) => index && daysBetween(all[index - 1], day) >= 90);
  // Three sessions, unless they came back weeks ago.
  if (since < 1 || all.length - since > 3 || daysBetween(all[since], today) > 21) return null;
  const months = Math.round(daysBetween(all[since - 1], all[since]) / 30.4);
  return { monthsOff: months, why: 'About ' + months + ' months without training, so the first three sessions are only two sets each, even if it feels easy. Being sore for a few days is normal. After that it builds up again, faster than the first time.' };
}

// They trained yesterday, and enough days are left to spread the rest of the week. get_week plans by the same rule.
// Null when today is a good day to train. Their own routine and program follow their own rhythm.
function sameAsYesterday(state, full, today, perWeek) {
  const { workouts } = gymOnly(state).log;
  const trained = new Set(workouts.map(({ day }) => day));
  const on = back => dayFromNumber(dayNumber(today) - back);
  const before = workouts.filter(({ day }) => day === on(1));
  if (!before.length || before.every(isOffDay) || !full.exercises || full.own) return null;
  const done = before.flatMap(({ exercises }) => exercises).filter(({ name, sets }) => cardioKind(name) !== 'walking' && sets.length);
  const again = full.exercises.filter(({ name }) => done.some(other => exerciseKey(other.name) === exerciseKey(name) || areaOf(other.name).some(area => areaOf(name).includes(area))));
  let streak = 1;
  while (trained.has(on(streak + 1))) streak += 1;
  const position = (dayNumber(today) + 3) % 7;
  const count = Array.from({ length: position }, (_, back) => on(back + 1)).filter(day => trained.has(day)).length;
  const open = Array.from({ length: 7 - position }, (_, ahead) => on(-ahead)).filter(day => isGymDay(state, day)).length;
  const inARow = perWeek >= 7 ? 7 : Math.ceil(perWeek / (7 - perWeek));
  return perWeek - count >= open || streak < inARow ? null : { same: again.length * 2 >= full.exercises.length, days: streak, left: perWeek - count, next: isGymDay(state, on(-1)) ? 'tomorrow' : 'on ' + nextGymDay(state, today), run: full.exercises.every(({ name }) => cardioKind(name) === 'running') };
}

// They train on set weekdays, missed one this week, and ask on another day.
function missedGymDay(state, today, monday, trained) {
  if (!state.details.trainingDays?.length) return null;
  const from = [monday, state.goals.find(({ id }) => id === state.activeGoalId)?.startedOn ?? ''].sort().at(-1);
  const due = Array.from({ length: Math.max(0, daysBetween(from, today)) }, (_, ahead) => dayFromNumber(dayNumber(from) + ahead))
    .filter(day => isGymDay(state, day) && !isOff(breakOn(state, day)) && !['sport', 'event'].some(key => clearDay(state, day)?.[key]));
  // A session on another day already made up for it.
  if (trained.length >= due.length) return null;
  const missed = due.filter(day => !trained.includes(day)).at(-1);
  const tomorrow = isGymDay(state, dayFromNumber(dayNumber(today) + 1));
  return { weekday: weekdayOf(missed), day: missed, offer: 'Nothing is logged for ' + weekdayOf(missed) + '. Ask if they trained and forgot to log it. If not, offer that session today: call get_today with anyway.' + (tomorrow ? ' Tomorrow is a training day too, so skipping it is just as fine as two days in a row.' : ' Skipping it is fine too.') };
}

// What's left of today's session once some of it is logged. Null means they did something else.
function stillOpen(state, full, today, patterns) {
  const { moves } = fitSession(state, full, today, patterns);
  const keys = new Set([...moves, ...full.exercises].map(({ name }) => exerciseKey(name)));
  const onDay = ({ day }) => day === today;
  const gym = new Set(gymOnly(state).log.workouts.filter(onDay).flatMap(({ exercises }) => exercises));
  // Running can be their sport and part of this session too, and then it's done.
  const workouts = state.log.workouts.filter(onDay).map(workout => ({ ...workout, exercises: workout.exercises.filter(exercise => gym.has(exercise) || keys.has(exerciseKey(exercise.name))) })).filter(({ exercises }) => exercises.length);
  const logged = workouts.flatMap(({ exercises }) => exercises);
  // One other lift is a start. Anything more was a session of its own.
  const lifted = new Set(logged.filter(({ name }) => !isCardio(state, name)).map(({ name }) => exerciseKey(name)));
  if (!logged.some(({ name }) => keys.has(exerciseKey(name))) && lifted.size !== 1) return null;
  // Something else for the same muscles took a planned exercise's place.
  const others = logged.filter(({ name }) => !keys.has(exerciseKey(name)));
  const last = logged.at(-1);
  const open = moves.flatMap(move => {
    const same = logged.filter(({ name }) => exerciseKey(name) === exerciseKey(move.name));
    if (same.length) {
      const count = total(same.map(({ sets }) => setCount(sets)));
      // Only the exercise they're on now can be half done. Fewer sets earlier was their choice.
      return same.includes(last) && !isCardio(state, move.name) && count < move.sets ? [{ ...move, sets: move.sets - count, planned: move.sets }] : [];
    }
    const instead = others.findIndex(({ name }) => areaOf(name).some(area => areaOf(move.name).includes(area)));
    if (instead === -1) return [move];
    others.splice(instead, 1);
    return [];
  });
  const { id, shortened } = workouts.at(-1);
  return { open, off: workouts.some(isOffDay), soFar: { workoutId: id, done: [...new Set(logged.map(({ name }) => name))] }, wasShort: Boolean(shortened) };
}

// Their class is the training. What's done in it is up to the teacher or the video, so only the day and the time are planned.
function classToday(state, args, { base, ownClass, doneToday, left }) {
  if (doneToday) return { ...base, type: 'completed', exercises: [], why: 'Today’s ' + ownClass + ' is logged.' };
  if (!left) return { ...base, type: 'rest', exercises: [], why: 'All the ' + ownClass + ' for this week is done. Another one is fine if they feel like it.' };
  const minutes = args.minutes ?? state.details.sessionMinutes ?? 45;
  const limited = coachProfile(state).blockedGroups;
  return {
    ...base, type: 'class', title: ownClass, minutes, exercises: [],
    why: isTired(args) ? 'They’re tired, so a gentle ' + ownClass + ' class, or only the first half. It still counts.' : 'Their goal is ' + ownClass + ', so that’s the session: a class or a video of about ' + minutes + ' minutes.',
    ...(limited.length ? { careful: 'They have to go easy on ' + limited.join(' and ') + ', so they should tell the teacher first and skip what hurts.' } : {}),
    logWith: { exercises: [{ name: ownClass, sets: [{ seconds: minutes * 60 }] }] },
    strength: 'Offer once, and only as an idea: one or two short strength sessions a week keep muscle and bone in a way ' + ownClass + ' alone doesn’t. For one today, use anyway. If they want it every week, revise the goal so it says so too. If not, drop it.',
  };
}

function sessionToday(state, args, now) {
  const { limits, notices } = coachingContext(state);
  const profile = coachProfile(state);
  const today = dayKey(now);
  const monday = startOfWeek(now);
  const practising = practiceOnly(state) && !state.log.program.length;
  const trained = [...new Set((practising ? state : gymOnly(state)).log.workouts.filter(({ day }) => day >= monday && day <= today).map(({ day }) => day))];
  const doneToday = trained.includes(today);
  const daysLeft = Array.from({ length: 7 - daysBetween(monday, today) }, (_, ahead) => dayFromNumber(dayNumber(today) + ahead)).filter(day => isGymDay(state, day) && !(doneToday && day === today)).length;
  const beside = args.exercises ? null : besideProgram(state, today, profile);
  const perWeek = beside?.total ?? profile.workoutDays;
  const left = Math.max(0, perWeek - trained.length);
  const few = beside && beside.wanted < (beside.asked ?? 2);
  // Said only at the start, while nobody has got used to it.
  const fresh = beside && daysBetween([state.goals.find(({ id }) => id === state.activeGoalId)?.startedOn ?? '', beside.program.savedOn].sort().at(-1), today) < 14;
  const sport = beside?.activities[0].toLowerCase();
  const week = {
    done: trained.length, planned: perWeek, daysLeft,
    ...(beside?.shares && fresh ? { cardio: 'Their ' + beside.total + ' training days have to hold the program and the ' + sport + ', so it’s ' + beside.shares + ' program session' + (beside.shares === 1 ? '' : 's') + ' and ' + beside.wanted + ' day' + (beside.wanted === 1 ? '' : 's') + ' of ' + sport + ' a week. Once through the program then takes longer than a week. Ask once whether that’s fine, or whether they’d rather add a day, or do a short, easy one right after lifting.' }
      : beside?.onTop && fresh ? { cardio: 'The ' + sport + ' comes on top of their program: ' + beside.onTop + ' lifting days and ' + beside.wanted + ' of ' + sport + ', so ' + beside.total + ' days a week. Ask once whether that’s fine. For fewer days, save the weekdays they can train as trainingDays, or save the goal again with fewer cardio days.' }
      : few ? { cardio: 'Their program leaves room for ' + (beside.wanted || 'no') + ' ' + beside.activities[0].toLowerCase() + ' day' + (beside.wanted === 1 ? '' : 's') + ' a week. A short, easy one also fits right after lifting. For the goal, a program with a day or two fewer would leave more room.' } : {}),
    ...(left > daysLeft ? { note: daysLeft ? 'There’s room for ' + daysLeft + ' more this week, not ' + left + '. Put the big lifts first and don’t cram the rest in.' : 'No training days are left this week. There’s nothing to make up.' } : {}),
  };
  const base = { day: today, week, notices };
  const custom = args.exercises;
  if (limits.trainingPaused) return { ...base, type: 'hold', exercises: [], why: whyPaused(state) };
  if (!profile.goal && !custom && !state.log.program.length) return { ...base, type: 'setup', exercises: [], why: 'There’s no goal yet. Ask what they want, or pass the exercises they want to do today.' };
  const rest = breakOn(state, today);
  if (trainingCare(state.limits).gentle && !(isOff(rest) && !args.anyway)) {
    if (state.log.workouts.some(({ day }) => day === today) && !args.anyway) return { ...base, type: 'completed', exercises: [], why: 'Today’s gentle movement is logged. That’s plenty.' };
    const waits = (custom ?? []).filter(({ name }) => !gentleMoves.test(name)).map(({ name }) => name);
    return { ...base, week: { done: week.done, planned: week.planned }, type: 'train', ...gentleStart, ...(waits.length ? { leftOut: waits } : {}) };
  }
  if (isOff(rest) && !custom && !args.anyway) {
    return { ...base, type: 'rest', exercises: [], break: rest, ...(rest.kind === 'sick' && raceAfterSick(state, rest.until, today) ? { race: raceAfterSick(state, rest.until, today) } : {}), why: rest.reason ? 'No training until the end of ' + rest.until + ', because of ' + rest.reason + '. After that it goes on as usual, with the first session a little easier if they feel tired.' : rest.kind === 'sick' ? 'They’re off sick until ' + rest.until + '. Rest, and ease back in afterwards. With a fever or anything in the chest, don’t train at all.' : 'They’re away until ' + rest.until + '. Nothing to make up afterwards.' };
  }
  // Matches, race days, and days they can't train come first, unless they ask to train anyway.
  const clear = custom || args.anyway ? null : clearDay(state, today);
  if (clear && !(doneToday && clear.type === 'rest')) {
    const missedDay = clear.type === 'rest' && !clear.sport && !clear.event && !foodOnly(state) && !practising ? missedGymDay(state, today, monday, trained) : null;
    return { ...base, exercises: [], ...clear, ...(missedDay ? { missedDay } : {}) };
  }
  if (foodOnly(state) && !custom && !args.anyway) return { ...base, week: { done: trained.length }, type: 'rest', foodOnly: true, exercises: [], why: 'They only want help with food, so there’s no training planned. Use anyway if they ask for a session once. If they want to train from now on, revise the goal.' };
  const ownClass = custom || args.anyway ? null : classGoal(state);
  if (ownClass) return classToday(state, args, { base, ownClass, doneToday, left });
  if (practising && !custom) return doneToday && !args.anyway ? { ...base, type: 'completed', exercises: [], why: 'Today’s practice is already logged.' } : { ...base, type: 'train', title: 'Practice', exercises: [] };
  const plan = profile.plan ?? {};
  const { sessionMinutes: usualTime } = state.details;
  // More time than usual makes a longer session. Less time cuts the usual one, below.
  const room = isTired(args) || !args.minutes ? usualTime : Math.max(args.minutes, usualTime ?? 45);
  const brief = args.minutes ?? usualTime;
  const standing = custom || brief < 25 ? null : balanceWork(state, today);
  const standingTime = standing?.minutes ?? 0;
  let full = custom ? { title: 'Today’s session', exercises: custom.map(move => planned({ ...move, sets: move.sets ?? plan.sets ?? 3 })) } : fullSession(state, today, args.anyway, false, room);
  // An exercise that keeps coming before pain is left out unless they ask for it.
  // With three or more suspects, dropping them all would gut the session, so their weights are only held.
  const patterns = custom ? [] : painPatterns(state, now).filter(({ exercises }) => exercises.length < 3);
  // A lunchtime run doesn't replace the gym session of someone whose goal has no running in it.
  const todays = gymOnly(state).log.workouts.filter(({ day }) => day === today).flatMap(({ exercises }) => exercises);
  const onlyRan = !custom && doneToday && (!plan.cardio || (full.program && beside?.fixed)) && full.exercises?.every(({ name }) => !isCardio(state, name)) && todays.every(({ name }) => isCardio(state, name) || fitnessClass.test(name));
  // This morning's physio exercises don't replace the session, but one that's also in it is done.
  const inIt = !custom && !doneToday && full.exercises ? new Set(full.exercises.filter(({ name }) => !isCardio(state, name)).map(({ name }) => exerciseKey(name))) : null;
  const touched = Boolean(inIt) && !args.anyway && state.log.workouts.some(({ day, exercises }) => day === today && exercises.some(({ name }) => inIt.has(exerciseKey(name))));
  const started = !custom && (doneToday || touched) && !onlyRan && full.exercises ? stillOpen(state, full, today, patterns) : null;
  // After a short or tired session, the rest is only offered when they say they have time for more.
  const going = started?.open.length && (!started.off || args.minutes || args.anyway) ? started : null;
  if (!custom && (doneToday || (touched && started && !started.open.length)) && !going && !onlyRan) {
    if (!args.anyway) return { ...base, type: 'completed', exercises: [], ...(started?.open.length ? { leftOver: started.open.map(({ name }) => name) } : {}), why: 'Today’s training is already logged. If they want a second session, use anyway.' };
    full = fullSession(state, today, true, true);
  }
  if (!custom && !args.anyway && !going) {
    const { missed, next, finished } = full;
    if (full.recover) return { ...base, type: 'rest', exercises: [], why: full.recover };
    if (finished) return { ...base, type: 'program finished', exercises: [], finished, ...finishedProgram };
    if (!full.exercises) {
      return { ...base, type: 'rest', exercises: [], ...(missed ? { missed } : {}), next, why: 'Their program has a day off today. Next is ' + next.name + ' on ' + next.weekday + '.' };
    }
    // Fixed days are the plan themselves, so an extra swim doesn't cancel Friday.
    if (!left && !(onlyRan && trained.length <= perWeek) && !state.log.program[0]?.sessions[0].weekday) return { ...base, type: 'rest', exercises: [], why: 'All ' + perWeek + ' planned sessions are done this week.' };
    const close = !args.minutes && (!doneToday || onlyRan) ? sameAsYesterday(state, full, today, perWeek) : null;
    if (close?.left && !full.program) {
      return { ...base, type: 'rest', exercises: [], restDay: true, why: (!close.same ? 'They trained ' + (close.days > 1 ? close.days + ' days in a row' : 'yesterday') + '.' : close.run ? 'They ran yesterday, and tendons and shins need the day off more than the lungs do.' : 'They trained the same muscles yesterday, and those grow on the day off.')
        + ' There’s time for the other ' + (close.left === 1 ? 'session' : close.left + ' sessions') + ' this week, so rest or take an easy walk today. The next one is ' + close.next + '. If today suits them better or they simply want to train, that’s fine too: use anyway.' };
    }
  }

  const { kit, moves: fitted, notes, possible, adapted } = fitSession(state, full, today, patterns, !custom);
  const allowed = going ? going.open : fitted;
  if (!allowed.length) return { ...base, type: 'hold', exercises: [], why: 'Nothing in this session fits the saved limits, pain history, and equipment. Suggest exercises that do.', ...notes };

  // Training while still marked as sick gets the gentlest version.
  const ease = rest?.kind === 'sick' ? 'back' : easeOn(state, today);
  const tired = isTired(args) || Boolean(ease);
  // Under 20 minutes there's no room for both kinds, so the one that comes first stays.
  const kindOf = ({ name }) => isCardio(state, name);
  // The same exercise can come twice in a program, so each keeps its own place.
  allowed.forEach((move, slot) => { move.slot = slot; });
  const fits = args.minutes < 20 ? allowed.filter(move => kindOf(move) === kindOf(allowed[0])) : allowed;
  const cardio = fits.filter(kindOf);
  const lifts = fits.filter(move => !cardio.includes(move));
  // A normal day picks up big lifts that a short session missed. A saved program or a running day stays as it is.
  const missed = custom || trainingCare(state.limits).pacing || tired || rest || going || args.minutes || full.program || !lifts.length ? [] : allowedMoves(missedThisWeek(state, monday, today), limits.blockedGroups).allowed;
  const caught = missed.filter(({ name, area }) => possible(name) && !unfit(state, name) && !lifts.some(other => (area && other.area === area) || exerciseKey(other.name) === exerciseKey(name))).slice(0, 2);
  const extra = caught.length ? fitEquipment(caught, kit, possible).moves : [];
  const pause = args.minutes && args.minutes < 60 ? Math.min(plan.rest ?? 90, 90) : plan.rest ?? 90;
  let moves = [...lifts, ...extra.filter(({ name }) => !lifts.some(other => exerciseKey(other.name) === exerciseKey(name))).map((move, index) => ({ ...move, slot: allowed.length + index, sets: Math.min(move.sets, 2), caughtUp: true }))];
  while (full.room && moves.at(-1)?.caughtUp && lengthOf(moves, pause) > full.room) moves.pop();
  const restart = custom || tired ? null : backInTraining(state, today);
  if (restart) moves = moves.map(move => (move.setPlan ? move : { ...move, sets: Math.min(move.sets, 2) }));
  if (tired) moves = moves.map(move => ({ ...move, sets: ease ? Math.max(Math.min(move.sets, 2), Math.ceil(move.sets / 2)) : Math.max(Math.min(move.sets, 2), move.sets - 1) }));

  // Cardio gets the time, or half of it when there's lifting too.
  const loadOf = move => liveLoad(state, move.name, {
    ...args, ease, ...(full.program ? { session: full.title } : {}), reps: move.reps, seconds: move.seconds, range: move.range ?? plan.reps, cardio: move.cardio, now, max: move.max, maxUnit: move.maxUnit,
    // On an easy day the heaviest sets go. When time is short, the first ones do.
    setPlan: move.setPlan && (tired && !move.planned ? move.setPlan.slice(0, move.sets) : move.setPlan.slice(-move.sets)),
  }, move.planned ?? move.sets);
  const phase = custom || full.program || going ? null : eventPhase(state, today);
  if (phase?.kind === 'taper' && phase.left === 2 && !cardio.length && !args.anyway) return { ...base, type: 'rest', exercises: [], event: phase.event, why: 'The event is in two days. Rest or move easily, so they arrive fresh.' };
  let work = cardio.map(move => ({ ...loadOf(move), slot: move.slot }));
  const minutesOf = load => cardioMinutes(load, cardioHistory(state.log.workouts, load.exercise, today));
  const budget = args.minutes ? (lifts.length ? args.minutes / 2 : Math.max(5, args.minutes - 4)) : Infinity;
  const share = budget / total(work.map(minutesOf));
  if (share < 1) {
    work = work.map(load => ({
      ...load, ...(load.intervals?.metres ? swimShare(load, share) : load.distanceKm ? { distanceKm: tidy(Math.max(0.05, Math.floor(load.distanceKm * share * 20) / 20)) } : { minutes: Math.max(1, Math.floor(load.minutes * share)) }),
      ...(load.intervals ? { intervals: load.intervals.rounds ? { ...load.intervals, rounds: Math.max(1, Math.floor(load.intervals.rounds * share)) } : { ...load.intervals, times: swimShare(load, share).metres / load.intervals.metres } } : {}),
      why: 'Shortened to fit the time. Keep it easy and it still counts.',
    }));
  }
  const cardioTime = Math.round(total(work.map(minutesOf)));
  const circuit = brief <= 15 && full.generated && !going && !cardio.length ? circuitFor(state, brief, possible, kit, today, tired) : null;
  // A few minutes hold the whole body, whatever day it would have been.
  if (circuit && full.split) full.title = 'Full-body session';
  if (circuit) moves = circuit.moves;
  else if (args.minutes && moves.length) moves = fitTime(moves, Math.max(5, args.minutes - cardioTime - standingTime), pause, full.generated ? focusTurn(state, today) : []);
  if (notes.theirChoice && !notes.theirChoice.every(({ exercise }) => moves.some(({ name }) => name === exercise))) delete notes.theirChoice;
  const cut = circuit ? [] : allowed.filter(move => !cardio.includes(move) && !moves.some(({ slot }) => slot === move.slot)).map(({ name }) => name);
  const shortened = Boolean(circuit && args.minutes) || share < 1 || cut.length > 0 || (!circuit && !restart && total(moves.map(({ sets }) => sets)) < total(lifts.map(({ sets }) => sets)));
  const lifted = moves.filter(({ caughtUp }) => !caughtUp).find(({ name }) => isMain(name) && barbell(name));
  const loads = new Map(moves.map((move, index) => {
    let load = readyFor(state, loadOf(move), Boolean(going) || (Boolean(lifted) && lifted !== move), now);
    // Sleds, carries, and jumps go by distance, not by reps.
    // What they carried last time still says the weight, over the distance their program asks for.
    if (move.each) load = full.program && load.weight ? { ...load, each: move.each } : byDistance(state, move, load, today);
    return [move.slot, {
      ...load, ...(load.setPlan ? {} : { sets: move.sets }), restSeconds: circuit ? 15 : flowsOn(move, moves[index + 1]) ? 0 : restFor(move, pause),
      ...(move.superset && moves.some(other => other !== move && other.superset === move.superset) ? { superset: move.superset } : {}),
      ...(move.programNote ? { programNote: move.programNote } : {}),
      ...(move.towards ? { towards: move.towards } : {}), ...(isGoalLift(state, move.name) ? { goalLift: true } : {}),
      ...(move.insteadOf ? { insteadOf: move.insteadOf, whySwapped: move.insteadOf + ' has been stuck for weeks, so this trains the same muscles for four to six weeks. Then it comes back.' } : {}),
      ...(move.caughtUp ? { caughtUp: 'Missed in a short session earlier this week.' } : {}),
    }];
  }));
  for (const { slot, ...load } of work) loads.set(slot, load);
  const around = going || circuit || args.minutes < 20 ? {} : warmUpFor([...moves, ...cardio].map(({ name }) => name), name => possible(name) && !unfit(state, name), { longer: state.details.age >= 60 || trainingCare(state.limits).careful, seated: bodyOf(state).includes('legs') });
  const steady = (full.generated || full.own) && !going && !circuit && !cardio.length ? standing : null;
  const fasting = fastingForTraining(state, today);
  const usual = !custom && !tired && !args.minutes && !going;
  const skipped = usual && !full.generated && !work.length ? missingGoalLifts(state, state.log.workouts, today).filter(name => possible(name) && !moves.some(move => exerciseKey(move.name) === exerciseKey(name))) : [];
  const due = usual && !rest ? easyWeekDue(state, stuckLifts(state, now).length, now) : null;

  return {
    ...base, type: 'train', title: full.title, minutes: circuit ? circuit.minutes : (moves.length ? lengthOf(moves, pause) : 4) + cardioTime + (steady?.minutes ?? 0),
    ...(circuit ? { circuit: { rounds: circuit.rounds, how: 'One set of each in a row, then start over. Start gently as a warm-up.' } } : {}),
    exercises: [...loads].sort(([first], [second]) => first - second).map(([, load]) => load),
    ...around, ...attempts(state, moves, today), ...(full.hyrox && !going ? { hyrox: hyroxNote } : {}), ...(steady ? { balance: steady } : {}), ...(fasting ? { fasting } : {}),
    ...(room && !tired && !circuit && !cardio.length && full.generated && lengthOf(moves, pause) < room - 15 ? { spare: 'That’s enough lifting for one day. Use the rest of the time for a longer warm-up, stretching, or an easy walk.' } : {}),
    ...(restart ? { restart } : {}),
    ...(rest ? { break: rest } : {}), ...(due ? { easyWeekDue: due } : {}), ...(usual && !full.generated ? balanceOffer(state, allowed, kit, possible, now) : {}),
    ...(full.standIn ? { standIn: full.standIn } : {}), ...notes, ...(skipped.length ? { goalLiftMissing: { exercises: skipped, why: 'Their goal is about this, but ' + (full.program ? 'their program never trains it' : 'they haven’t done it for two weeks') + '. Offer to add it.' } } : {}), ...(cut.length ? { cutForTime: cut } : {}), ...(full.missed ? { missed: full.missed } : {}),
    ...(gymOnly(state).log.workouts.some(({ day }) => day === dayFromNumber(dayNumber(today) - 1)) ? { trainedYesterday: true } : {}),
    ...(!custom && !going && (args.anyway || args.minutes || full.program) && sameAsYesterday(state, full, today, perWeek)?.same ? { sameMuscles: 'They trained the same muscles yesterday. Say once that a day between works better, and then give them this session anyway.' } : {}), ...(custom || going ? {} : restNote(state, today)),
    ...(onlyRan ? { alreadyToday: [...new Set(todays.map(({ name }) => name))] } : {}),
    ...(isTired(args) || rest?.kind === 'sick' ? { restIsFine: 'Resting or a short walk is a good choice too. Missing one day costs nothing.' } : {}),
    // Saved with the workout, the title keeps the program in order, and the rest keeps a bad day from looking like lost strength.
    // The rest of a session belongs to the workout that's already saved.
    ...(going ? { soFar: going.soFar, logWith: { addTo: going.soFar.workoutId, ...(going.wasShort || shortened ? { shortened } : {}) } } : tired || args.minutes || full.program || full.split || notes.swapped || adapted || args.place ? {
      logWith: { ...(args.place ? { place: kit?.place ?? args.place } : {}), ...(full.program || full.split || notes.swapped || adapted || circuit ? { title: full.title } : {}), ...(shortened || ease ? { shortened: true } : {}), ...Object.fromEntries(['sleepHours', 'energy'].filter(key => key in args).map(key => [key, args[key]])) },
    } : {}),
  };
}

// The weight goes up once every set covered the whole distance.
function byDistance(state, { name, each, sets }, { exercise, lastTime }, today) {
  const last = state.log.workouts.filter(({ day }) => day <= today).flatMap(({ exercises }) => exercises).findLast(entry => exerciseKey(entry.name) === exerciseKey(name));
  const metres = Number(/(\d+) m$/.exec(each)?.[1]);
  const all = last && last.sets.length >= sets && last.sets.every(({ distanceKm }) => distanceKm * 1000 >= metres);
  return { exercise, each, change: !last ? 'first' : all ? 'up' : 'same', ...(lastTime ? { lastTime } : {}),
    why: !last ? 'First time logging this. ' + (/\b(?:sprints?|runs?|shuttles?)\b/i.test(name) ? 'Run it fast but not flat out, and save the distance and the time' : 'Start light and save the weight and the distance') + ' for each set.' : all ? 'They did the whole distance in every set last time. ' + (last.sets.some(({ weight }) => weight) ? 'Add a little weight.' : 'Go a little faster.') : 'The same weight as last time, until every set covers ' + metres + ' m.' };
}

// What to open with at a meet, from what they lift now. The first one has to feel sure.
function attempts(state, moves, today) {
  const lifts = moves.flatMap(({ name }) => {
    const meet = isGoalLift(state, name) ? meetFor(state, name, today) : null;
    if (!meet || meet.left > 21) return [];
    const { unit, lifts: done } = historyOf(state, name, today);
    const best = Math.max(0, ...done.filter(({ day, off }) => !off && daysBetween(day, today) <= 60).flatMap(({ sets }) => sets.filter(({ reps }) => reps <= 8).map(estimatedMax)));
    const size = unit === 'kg' ? 2.5 : 5;
    const at = share => Math.floor(best * share / size) * size;
    return best ? [{ exercise: name, unit, opener: at(0.9), second: at(0.95), third: at(1), daysLeft: meet.left }] : [];
  });
  return lifts.length ? { meetAttempts: { lifts, how: 'A guess from their recent sets. The opener is a weight they could do three times on a bad day. Practise it once about a week before, with the commands and the pause, and choose the third on the day.' } } : {};
}

// Days of training without one off. A walk or some stretching is a day off.
export function daysInARow(state, today) {
  const hard = new Set(gymOnly(state).log.workouts.filter(({ day, exercises }) => day < today && exercises.some(({ name }) => cardioKind(name) !== 'walking' && !gentleMoves.test(name))).map(({ day }) => day));
  let days = 0;
  while (hard.has(dayFromNumber(dayNumber(today) - days - 1))) days += 1;
  return days;
}
function restNote(state, today) {
  const days = daysInARow(state, today);
  return days < 7 ? {} : { restDue: { daysInARow: days, why: 'They’ve trained ' + days + ' days in a row. Muscle is built on the days off, so suggest resting or an easy walk today, and at least one day off a week from now on. If they still want to train, this session is fine.' } };
}

// Plays the next seven days forward, as if each planned session gets done.
export function getWeek(state, args, now = coachNow()) {
  checked('get_week', args);
  const { limits, notices } = coachingContext(state);
  const profile = coachProfile(state);
  const only = practiceOnly(state) && !state.log.program.length;
  if (limits.trainingPaused) return { type: 'hold', days: [], why: whyPaused(state), notices };
  if (foodOnly(state)) return { type: 'rest', foodOnly: true, days: [], why: 'They only want help with food, so no training is planned.', notices };
  if (!profile.goal && !state.log.program.length) return { type: 'setup', days: [], why: 'There’s no goal or program yet. Ask what they want.', notices };
  const today = dayKey(now);
  if (trainingCare(state.limits).gentle) {
    return { type: 'week', days: Array.from({ length: 7 }, (_, ahead) => dayFromNumber(dayNumber(today) + ahead)).map(day => ({ day, weekday: weekdayOf(day), ...(isOff(breakOn(state, day)) ? { off: breakOn(state, day).kind } : { title: gentleStart.title, exercises: gentleStart.exercises.map(({ why, ...move }) => move) }) })), note: gentleStart.why + ' Every day is fine, and so is skipping one.', notices };
  }
  const patterns = painPatterns(state, now).filter(({ exercises }) => exercises.length < 3);
  const fixed = Boolean(state.log.program[0]?.sessions[0].weekday);
  const ahead = { ...state, log: { ...state.log, workouts: state.log.workouts.filter(({ day }) => day <= today) } };
  const ownClass = classGoal(state);
  const shown = new Set();
  const perWeek = besideProgram(state, today, profile)?.total ?? profile.workoutDays;
  // Four days a week means two on, one off. Six means one day off.
  const inARow = perWeek >= 7 ? 7 : Math.ceil(perWeek / (7 - perWeek));
  // The practice on a gym day comes out of the time they usually have.
  const roomOn = day => {
    const { sessionMinutes } = state.details;
    if (!sessionMinutes) return undefined;
    const easier = breakOn(state, day)?.kind === 'easy' || Boolean(easeForEvent(state, day));
    const parts = practiceFor(ahead, day, { gym: true, easy: easier, blockedGroups: profile.blockedGroups, suspect: name => Boolean(patternFor(patterns, name)) });
    return parts.length ? Math.max(16, sessionMinutes - total(parts.map(({ minutes }) => minutes))) : sessionMinutes;
  };
  const days = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const day = dayFromNumber(dayNumber(today) + offset);
    const weekday = weekdayOf(day);
    const trained = new Set(gymOnly(ahead).log.workouts.map(workout => workout.day));
    // The practice for a day, saved into the days ahead so the count for the week stays right.
    const practise = gym => {
      const easier = breakOn(state, day)?.kind === 'easy' || Boolean(easeForEvent(state, day));
      const parts = practiceFor(ahead, day, { gym, easy: easier, blockedGroups: profile.blockedGroups, suspect: name => Boolean(patternFor(patterns, name)) });
      if (!parts.length) return {};
      ahead.log.workouts.push({ id: 'practice', day, exercises: parts.flatMap(({ moves }) => moves).map(({ exercise }) => ({ name: exercise, unit: 'kg', sets: [{ weight: null, reps: 1 }] })) });
      return { practice: parts.map(({ goal, minutes, moves }) => ({ goal, minutes, moves: moves.map(({ exercise }) => exercise) })) };
    };
    if (trained.has(day)) {
      days.push({ day, weekday, done: ahead.log.workouts.filter(workout => workout.day === day).map(({ title }) => title ?? 'Workout').join(', ') });
      continue;
    }
    const off = breakOn(state, day);
    if (isOff(off)) {
      days.push({ day, weekday, off: off.kind });
      continue;
    }
    const clear = clearDay(state, day);
    const others = sportsOn(state, day).map(({ name }) => name).filter(name => name !== clear?.sport);
    const also = others.length ? { also: others } : {};
    if (clear) {
      const { type, sport, event, why } = clear;
      days.push({ day, weekday, ...(type === 'event' ? { event: event.goal } : sport ? { sport } : { rest: true, ...(event ? { why } : {}) }), ...also, ...(event || only ? {} : practise(false)) });
      continue;
    }
    if (only) {
      const work = practise(false);
      days.push({ day, weekday, ...(work.practice ? { title: 'Practice' } : { rest: true }), ...work, ...also });
      continue;
    }
    const phase = eventPhase(state, day);
    const ease = off?.kind === 'easy' ? 'easy' : comingBack(ahead, day) ? 'back' : easeForEvent(state, day);
    const easy = ease === 'easy' || ease === 'taper' || ease === 'after';
    const position = (dayNumber(day) + 3) % 7;
    const count = Array.from({ length: position }, (_, back) => dayFromNumber(dayNumber(day) - back - 1)).filter(date => trained.has(date)).length;
    const left = perWeek - count;
    let streak = 0;
    const busy = date => trained.has(date) || (date >= today && sportsOn(state, date).some(({ hard }) => hard));
    while (busy(dayFromNumber(dayNumber(day) - streak - 1))) streak += 1;
    const open = Array.from({ length: 7 - position }, (_, next) => dayFromNumber(dayNumber(day) + next)).filter(date => isGymDay(state, date)).length;
    if (ownClass) {
      const on = left > 0 && (left >= open || streak < inARow);
      if (on) ahead.log.workouts.push({ id: 'ahead', day, exercises: [{ name: ownClass, unit: 'kg', sets: [{ weight: null, seconds: 3600 }] }] });
      days.push({ day, weekday, ...(on ? { title: ownClass, class: true, minutes: state.details.sessionMinutes ?? 45 } : { rest: true }), ...also });
      continue;
    }
    const full = fixed || (left > 0 && (left >= open || streak < inARow)) ? fullSession(ahead, day, undefined, false, roomOn(day)) : null;
    const tooClose = phase?.kind === 'taper' && phase.left === 2 && !full?.program && !full?.exercises?.some(({ cardio, name }) => cardio || isCardio(state, name));
    const fitted = full?.exercises && !tooClose ? fitSession(state, full, day, patterns) : { moves: [] };
    const circuit = state.details.sessionMinutes <= 15 && full?.generated && fitted.moves.length ? circuitFor(ahead, state.details.sessionMinutes, fitted.possible, fitted.kit, day, easy) : null;
    if (circuit) full.exercises = circuit.moves;
    if (circuit && full.split) full.title = 'Full-body session';
    const { moves, notes } = circuit ? { moves: circuit.moves } : fitted;
    if (!moves.length) {
      days.push({ day, weekday, ...(full?.finished ? { programFinished: true } : { rest: true }), ...notes, ...also, ...practise(false) });
      continue;
    }
    const runs = new Map();
    const restart = backInTraining(ahead, day);
    days.push({
      day, weekday, title: full.title, ...(ease === 'easy' ? { easyWeek: true } : easy ? { easier: true } : {}), ...notes, ...also,
      exercises: moves.map(({ name, each, sets: all, reps, range, cardio, setPlan, max, maxUnit, superset, seconds }) => {
        const sets = easy ? Math.max(Math.min(all, 2), Math.ceil(all / 2)) : restart && !setPlan ? Math.min(all, 2) : all;
        const first = !shown.has(exerciseKey(name));
        shown.add(exerciseKey(name));
        if (each) return { exercise: name, sets, each };
        // A runner's days follow from each other: long, easy, fast.
        const run = cardioKind(name) === 'running' && !cardio ? nextCardio(ahead, name, { now: new Date(localDate(day).getTime() + 43_200_000), ease: easy ? ease : 'none' }) : null;
        if (run?.run) {
          runs.set(exerciseKey(name), run);
          return { exercise: name, run: run.run, distanceKm: run.distanceKm, ...(run.pacePerKm ? { pacePerKm: run.pacePerKm } : {}), ...(run.parts ? { work: run.parts.work } : {}) };
        }
        const load = nextLoad(state, name, { reps, seconds, range: range ?? profile.plan?.reps, cardio, now, day, ease: ease ?? 'none', ...(full.program ? { session: full.title } : {}), max, maxUnit, setPlan: setPlan?.slice(0, sets) });
        const { distanceKm, minutes, weight, unit, reps: aim, perHand } = load;
        const pair = superset ? { superset } : {};
        if (load.setPlan) return { exercise: name, setPlan: load.setPlan, unit, ...pair };
        if (load.seconds) return { exercise: name, sets, seconds: load.seconds, ...pair };
        const amount = distanceKm ? { distanceKm, ...(load.intervals ? { intervals: load.intervals } : {}) } : minutes ? { minutes } : { sets, reps: aim, ...(first && weight != null ? { weight, unit, ...(perHand ? { perHand } : {}) } : {}) };
        return { exercise: load.insteadOf ? load.exercise : name, ...pair, ...(first || !(distanceKm || minutes) ? amount : { easy: true }) };
      }),
    });
    // Before the session is added, or a move in both would count as today's practice.
    Object.assign(days.at(-1), practise(true));
    ahead.log.workouts.push({ id: 'ahead', day, title: full.title, exercises: full.exercises.map(({ name, sets = 1 }) => ({ name, ...(runs.has(exerciseKey(name)) ? { run: runs.get(exerciseKey(name)).run } : {}), unit: 'kg', sets: runs.has(exerciseKey(name)) ? [{ distanceKm: runs.get(exerciseKey(name)).distanceKm, seconds: Math.round(runs.get(exerciseKey(name)).distanceKm * 420) }] : Array.from({ length: sets }, () => ({ weight: null, reps: 1 })) })) });
  }
  return { type: 'week', days, note: 'Days are a suggestion unless their program has fixed ones. Later weights depend on how the earlier sessions go.', notices };
}
