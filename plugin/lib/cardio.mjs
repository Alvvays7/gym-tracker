import { breakOn } from './breaks.mjs';
import { coachNow } from './clock.mjs';
import { coachingContext, coachProfile, liveGoals } from './coaching.mjs';
import { trainingCare } from './conditions.mjs';
import { backFrom } from './healed.mjs';
import { painPatterns, patternFor } from './pain.mjs';
import { cardioKind, dayKey, exerciseKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';
import { longEnough, nextRun, runsOften, shortGoalDay, sprintDay, timeCap } from './run-week.mjs';
import { eventPhase, sportNamed } from './schedule.mjs';

// A short or exhausted session still counts as training, but it says nothing about strength or fitness.
export const isOffDay = workout => Boolean(workout.shortened) || workout.energy === 'low' || workout.sleepHours < 5;
// Nearly every session after a short night or with low energy, such as with a small baby. Then that's their normal.
const wornOut = ({ energy, sleepHours }) => energy === 'low' || sleepHours < 5;
export function usuallyTired(state, today) {
  const last = state.log.workouts.filter(({ day }) => day < today && dayNumber(today) - dayNumber(day) <= 28 && !breakOn(state, day)).slice(-5);
  return last.length >= 4 && last.filter(wornOut).length >= 4;
}
export const isTired = ({ sleepHours, energy }) => energy === 'low' || sleepHours < 5;
// Why today should be lighter, in the words that start the sentence.
export const easeReason = how => (how.ease === 'easy' ? 'An easy week' : how.ease === 'back' ? 'Coming back after being sick' : how.ease === 'taper' ? 'The event is close' : how.ease === 'after' ? 'Recovering from the event' : isTired(how) ? 'A tired day' : null);

const sum = values => values.reduce((all, value) => all + value, 0);
const hundredths = value => Math.round(value * 100) / 100;
// The smallest useful step up in km, and a usual easy pace in minutes per km for when there's none yet.
const kinds = {
  running: { step: 0.3, pace: 7 }, walking: { step: 0.5, pace: 12 }, cycling: { step: 1, pace: 3.5 },
  swimming: { step: 0.05, pace: 30 }, 'rowing machine': { step: 0.3, pace: 5.5 }, elliptical: { step: 0.3, pace: 7 },
};
const kindOf = name => kinds[cardioKind(name)] ?? { step: 0.2, pace: 7 };
export const cardioStep = name => kindOf(name).step;

const goalCardios = state => { const { plan } = coachProfile(state); return plan?.cardios ?? [plan?.cardio ?? []].flat(); };
const cardioGoal = (state, name) => { return goalCardios(state).find(({ activity }) => exerciseKey(activity) === exerciseKey(name)); };

// The goal can be any activity, such as skipping rope or football.
export const isCardio = (state, name) => {
  return Boolean(cardioKind(name)) || Boolean(cardioGoal(state, name)) || Boolean(sportNamed(state, name));
};

export function clock(seconds) {
  const whole = Math.round(seconds);
  const parts = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return (parts[0] ? parts : parts.slice(1)).map((part, index) => (index ? String(part).padStart(2, '0') : part)).join(':');
}

// Faster than nearly anyone, in minutes per km.
export const quickest = { running: 2.7, walking: 6, cycling: 1, swimming: 9, 'rowing machine': 2.6, elliptical: 2 };
const tooFast = (kind, { distanceKm, seconds }) => distanceKm >= 0.4 && seconds && seconds / 60 / distanceKm < quickest[kind];
// 55 km from someone who runs 5 is most likely a missing point. A second one like it, or their word, settles it.
const timesFurther = { cycling: 10, walking: 8 };
function oddOnes(sessions, kind) {
  return sessions.filter((session, index) => {
    if (session.sure || !session.distanceKm) return false;
    const earlier = sessions.slice(0, index).filter(({ day, distanceKm }) => distanceKm && dayNumber(session.day) - dayNumber(day) <= 56).map(({ distanceKm }) => distanceKm);
    const most = Math.max(...earlier);
    return earlier.length >= 3 && session.distanceKm >= 8 && session.distanceKm >= most * (timesFurther[kind] ?? 6) && !sessions.slice(index + 1).some(({ distanceKm }) => distanceKm >= session.distanceKm * 0.5);
  });
}
// The distance of a day that doesn't fit, for a question about it.
export function oddDistance(workouts, name, day) {
  const all = cardioDays(workouts, name, '9999');
  const found = oddOnes(all, cardioKind(name)).find(session => session.day === day);
  if (!found) return null;
  const most = Math.max(...all.filter(session => session.day < day && dayNumber(day) - dayNumber(session.day) <= 56).map(({ distanceKm }) => distanceKm));
  return { km: found.distanceKm, times: Math.round(found.distanceKm / most) };
}
// The newest day that was left out because its numbers can't be right.
function leftOutDay(state, name, today) {
  const { workouts } = state.log;
  const kind = cardioKind(name);
  const fast = workouts.findLast(({ day, sure, exercises }) => day <= today && !sure && exercises.some(exercise => exerciseKey(exercise.name) === exerciseKey(name) && exercise.sets.some(set => tooFast(kind, set))));
  const odd = oddOnes(cardioDays(workouts, name, today), kind).at(-1);
  const day = [fast?.day, odd?.day].filter(Boolean).sort().at(-1);
  if (!day || dayNumber(today) - dayNumber(day) > 21) return null;
  return 'The distance or time saved for ' + day + (day === fast?.day ? ' would be faster than the best in the world' : ' is many times their usual one') + ', so this doesn’t go by it. Ask what it really was and correct that workout. If it’s right, correct it with just sure.';
}
// One entry per day with what they really did. Numbers that can't be right wait for an answer.
export function cardioHistory(workouts, name, until = '9999') {
  const days = cardioDays(workouts, name, until);
  const odd = oddOnes(days, cardioKind(name));
  return odd.length ? days.filter(session => !odd.includes(session)) : days;
}

// “Half an hour of cardio” on whatever machine is free: the minutes count, whichever it was.
export const anyCardio = name => !cardioKind(name) && /\b(?:cardio|endurance|aerobics?|conditioning)\b/i.test(name);
export const isMachineCardio = name => Boolean(cardioKind(name)) && (cardioKind(name) !== 'walking' || /\b(?:treadmill|incline|brisk|power)\b/i.test(name));
const asMinutes = (workouts, goal) => workouts.map(workout => ({
  ...workout, exercises: workout.exercises.map(exercise => (isMachineCardio(exercise.name) || exerciseKey(exercise.name) === exerciseKey(goal)
    ? { ...exercise, name: goal, sets: exercise.sets.filter(set => !tooFast(cardioKind(exercise.name), set)).map(({ seconds, distanceKm }) => ({ seconds: seconds ?? (distanceKm ?? 0) * kindOf(exercise.name).pace * 60 })) } : exercise)),
}));

// Intervals are added up. The longest part is the furthest they went without stopping.
function cardioDays(workouts, name, until) {
  if (anyCardio(name)) workouts = asMinutes(workouts, name);
  const key = exerciseKey(name);
  const kind = cardioKind(name);
  const days = new Map();
  for (const workout of workouts) {
    if (workout.day > until) continue;
    const sets = workout.exercises.filter(exercise => exerciseKey(exercise.name) === key).flatMap(exercise => exercise.sets.map(set => (exercise.run ? { ...set, run: exercise.run } : set)))
      .filter(set => (set.distanceKm || set.seconds) && (workout.sure || !tooFast(kind, set)));
    if (!sets.length) continue;
    const before = days.get(workout.day);
    // To work and home again are two runs. Only the longer one says how far they get, and both count for the week.
    const size = part => sum(part.map(({ distanceKm, seconds }) => distanceKm ?? (seconds ?? 0) / 60 / kindOf(name).pace));
    const all = before && size(before.sets) >= size(sets) ? before.sets : sets;
    const everySet = [...(before?.everySet ?? []), ...sets];
    days.set(workout.day, {
      day: workout.day, sets: all, everySet, ...(workout.sure || before?.sure ? { sure: true } : {}), dayKm: sum(everySet.map(set => set.distanceKm ?? 0)), daySeconds: sum(everySet.map(set => set.seconds ?? 0)), ...(all.some(({ run }) => run) ? { run: all.find(({ run }) => run).run } : {}), off: isOffDay(workout) && (before?.off ?? true), felt: workout.felt ?? before?.felt,
      // One length of a pool is 25 metres.
      distanceKm: (cardioKind(name) === 'swimming' ? value => Math.round(value * 1000) / 1000 : hundredths)(sum(all.map(set => set.distanceKm ?? 0))), seconds: sum(all.map(set => set.seconds ?? 0)),
      longestKm: Math.max(...all.map(set => set.distanceKm ?? 0)), longestSeconds: Math.max(...all.map(set => set.seconds ?? 0)),
    });
  }
  return [...days.values()].sort((first, second) => first.day.localeCompare(second.day));
}

// Swimmers think per 100 metres, rowers per 500, and cyclists in kilometres an hour.
function paceOf(name, distanceKm, seconds) {
  const kind = cardioKind(name ?? '');
  if (kind === 'swimming') return { metres: Math.round(distanceKm * 1000), pacePer100m: clock(seconds / distanceKm / 10) };
  if (kind === 'rowing machine') return { metres: Math.round(distanceKm * 1000), pacePer500m: clock(seconds / distanceKm / 2) };
  if (kind === 'cycling') return { speedKmh: Math.round(distanceKm / (seconds / 3600) * 10) / 10 };
  return { pacePerKm: clock(seconds / distanceKm) };
}
const paceWords = (name, distanceKm, seconds) => { const { pacePer100m, pacePer500m, speedKmh, pacePerKm } = paceOf(name, distanceKm, seconds); return pacePer100m ? pacePer100m + ' per 100 m' : pacePer500m ? pacePer500m + ' per 500 m' : speedKmh ? speedKmh + ' km/h' : pacePerKm + ' per km'; };

export const describeCardio = ({ day, run, distanceKm, seconds }, name) => ({
  day, ...(run ? { run } : {}), ...(distanceKm ? { distanceKm } : {}), ...(seconds ? { time: clock(seconds) } : {}),
  ...(distanceKm && seconds ? paceOf(name, distanceKm, seconds) : {}),
});

export function cardioMinutes({ exercise, distanceKm, minutes, run, intervals }, history) {
  if (minutes) return minutes;
  // A few short sprints take a long warm-up and long rests.
  if (run === 'sprint') return 35;
  const timed = history.filter(session => session.distanceKm && session.seconds).at(-1);
  const rests = intervals?.restSeconds ? intervals.restSeconds * (intervals.times - 1) / 60 : 0;
  return Math.round(distanceKm * (timed ? timed.seconds / 60 / timed.distanceKm : kindOf(exercise).pace) + rests);
}

// New runners get further with walking breaks: minutes running, minutes walking, and how many times.
const runWalk = [[1, 2, 8], [1.5, 2, 7], [2, 2, 6], [3, 2, 5], [5, 2, 4], [8, 2, 3], [12, 2, 2], [20, 0, 1]];
const runParts = (index, most = Infinity) => {
  const [run, walk, rounds] = runWalk[index];
  const times = Math.max(1, Math.min(rounds, most));
  return { minutes: Math.round(run * times + walk * (times - 1)), ...(walk ? { intervals: { runMinutes: run, walkMinutes: walk, rounds: times } } : {}) };
};
const longestRun = ({ longestSeconds, longestKm }) => longestSeconds || longestKm * 7 * 60;
// A long run logged kilometre by kilometre isn't a run with breaks.
const isSplits = ({ sets }) => sets.length > 1 && sets.slice(0, -1).every(({ distanceKm }) => distanceKm && (Math.abs(distanceKm - 1) < 0.05 || Math.abs(distanceKm - 1.61) < 0.05));
const onBreaks = session => session.sets.length > 1 && !isSplits(session) && longestRun(session) < 15 * 60;

function nextRunWalk(state, name, sessions, how, today) {
  const last = sessions.at(-1);
  const ago = day => dayNumber(today) - dayNumber(day);
  const levelOf = session => Math.max(0, runWalk.findLastIndex(([run]) => run * 60 <= longestRun(session) * 1.05));
  const normal = sessions.filter(({ off, felt }) => !off && felt !== 'hard');
  const level = Math.max(...(normal.length ? normal : sessions).slice(-6).map(levelOf));
  const there = normal.filter(session => levelOf(session) === level);
  const result = (change, index, most, why) => ({
    exercise: name, ...runParts(Math.max(0, Math.min(runWalk.length - 1, index)), most), change, why: why + ' Start and finish with five minutes of walking. In the running parts they should still be able to talk.', lastTime: describeCardio(last, name),
  });
  const longest = 'They run ' + clock(runWalk[level][0] * 60) + ' at a time now. ';
  const hurt = state.log.pain.some(({ day, exercise }) => exercise && exerciseKey(exercise) === exerciseKey(name) && day >= last.day && ago(day) <= 42);
  if (hurt) return result('down', level - 1, 4, 'It hurt last time, so do less, and stop if it comes back.');
  if (ago(last.day) >= 14) return result('down', level - (ago(last.day) >= 28 ? 2 : 1), Infinity, 'It’s been ' + Math.floor(ago(last.day) / 7) + ' weeks, so go one step back. It comes back quickly.');
  if (easeReason(how)) return result('down', level - 1, 4, easeReason(how) + ', so keep it short.');
  const pattern = patternFor(painPatterns(state, how.now), name);
  if (pattern) return { ...result('same', level - 1, 5, pattern.summary + ' It doesn’t go up for now.'), painPattern: pattern.area };
  if (trainingCare(state.limits).pacing) return result('same', level - 1, 3, 'Well within what they can do. Stop before they feel tired, and ask how the next two days were.');
  if (coachingContext(state).limits.careful) return result('same', level, last.sets.length, 'It doesn’t go up while a health condition is saved. Follow the care team’s advice.');
  if (last.felt === 'hard') return result('same', level, Infinity, longest + 'The last one felt hard, so do this once more.');
  const rounds = runWalk[level][2];
  const most = Math.max(...there.map(({ sets }) => sets.length));
  if (most < rounds) return result('up', level, most + 2, longest + 'First more rounds, up to ' + rounds + '.');
  // Bones and tendons need longer than lungs, so each step gets three runs or a week.
  if (there.length >= 3 || (there.length >= 2 && ago(there[0].day) >= 6)) return result('up', level + 1, Infinity, longest + (runWalk[level + 1]?.[1] === 0 ? 'Time to try it in one go, slowly. Walking for a minute is fine if they need it.' : 'Time for the next step: longer runs, fewer breaks.'));
  return result('same', level, Infinity, longest + 'Do this ' + (there.length > 1 ? 'once' : 'twice') + ' more before the next step.');
}

// People who can't swim far yet get lengths with rests, because one go of 100 metres is over in three minutes: metres, how many, rest in seconds.
const lengths = [[25, 10, 30], [50, 10, 40], [100, 8, 45], [200, 4, 60]];
const wholeSwim = 0.4;
const swimsParts = ({ sets, longestKm }) => sets.length > 2 && longestKm < wholeSwim;
const swimParts = (index, wanted, limit = 0) => {
  const [metres, most, restSeconds] = lengths[Math.max(0, Math.min(lengths.length - 1, index))];
  const times = Math.max(2, Math.min(Math.max(most, limit), Math.round(wanted)));
  return { distanceKm: metres * times / 1000, intervals: { metres, times, restSeconds } };
};
const swimsFar = (history, goal) => history.some(({ longestKm }) => longestKm >= Math.min(wholeSwim, goal.distanceKm ?? wholeSwim) * 0.99);

function nextSwim(state, name, sessions, goal, how, today) {
  const last = sessions.at(-1);
  const ago = day => dayNumber(today) - dayNumber(day);
  // Longer parts than the goal make no sense, and one go says that half of it works with rests.
  const highest = Math.max(0, lengths.findLastIndex(([metres]) => metres < (goal.distanceKm ?? wholeSwim) * 1000));
  const levelOf = session => Math.max(0, Math.min(highest, lengths.findLastIndex(([metres]) => metres <= session.longestKm * (swimsParts(session) ? 1050 : 525))));
  const roundsOf = session => (swimsParts(session) ? Math.floor(session.distanceKm * 1000 / lengths[levelOf(session)][0] + 0.01) : 0);
  const normal = sessions.filter(({ off, felt }) => !off && felt !== 'hard');
  const lately = (normal.length ? normal : sessions).slice(-6);
  const level = Math.max(...lately.map(levelOf));
  const most = Math.max(...lately.filter(session => levelOf(session) === level).map(roundsOf));
  const [metres, full] = lengths[level];
  // Someone who already swims forty lengths keeps most of that, up to twenty parts.
  const result = (change, index, wanted, why) => {
    const plan = swimParts(index, wanted, 20);
    return { exercise: name, ...plan, change, why: why + ' ' + plan.intervals.metres + ' m, rest ' + plan.intervals.restSeconds + ' seconds at the wall, and again. Slow enough to breathe calmly. Longer rests are fine. Save every part as its own set.', lastTime: describeCardio(last, name) };
  };
  const now = most || Math.min(6, full);
  const hurt = state.log.pain.some(({ day, exercise }) => exercise && exerciseKey(exercise) === exerciseKey(name) && day >= last.day && ago(day) <= 42);
  if (hurt) return result('down', level, now / 2, 'It hurt last time, so do about half, and stop if it comes back.');
  if (ago(last.day) >= 14) return result('down', level - (ago(last.day) >= 56 ? 1 : 0), now * 0.6, 'It’s been ' + Math.floor(ago(last.day) / 7) + ' weeks, so fewer parts today. It comes back quickly.');
  if (easeReason(how)) return result('down', level, now * 0.6, easeReason(how) + ', so keep it short.');
  const pattern = patternFor(painPatterns(state, how.now), name);
  if (pattern) return { ...result('same', level, now * 0.8, pattern.summary + ' It doesn’t go up for now.'), painPattern: pattern.area };
  if (trainingCare(state.limits).pacing) return result('same', level, now * 0.6, 'Well within what they can do. Stop before they feel tired, and ask how the next two days were.');
  if (coachingContext(state).limits.careful) return result('same', level, now, 'It doesn’t go up while a health condition is saved. Follow the care team’s advice.');
  if (last.felt === 'hard') return result('same', level, now, 'The last one felt hard, so no more than that today.');
  if (!most) return result('same', level, now, 'With rests they swim far more than in one go, and that’s what makes them better.');
  if (most < full) return result('up', level, most + (metres > 100 ? 1 : 2), 'They do ' + most + ' times ' + metres + ' m now. First more of them, up to ' + full + '.');
  if (level < highest) return result('up', level + 1, most * metres * 0.8 / lengths[level + 1][0], 'They do ' + most + ' times ' + metres + ' m now, so it’s time for longer parts, and fewer of them.');
  const whole = Math.min(wholeSwim, goal.distanceKm ?? wholeSwim);
  return { exercise: name, distanceKm: whole, change: 'up', why: 'They do ' + most + ' times ' + metres + ' m now, so try ' + Math.round(whole * 1000) + ' m in one go, slower than feels needed. If they have to stop, a short rest is fine. Save what they swam before the first rest as its own set. A few easy lengths after it are welcome.', lastTime: describeCardio(last, name) };
}

// How long the distance took. A warm-up saved in the same session doesn't count, so a set that covers it by itself says it best.
export const timeFor = ({ sets, everySet = sets, seconds, distanceKm: done }, km) => {
  const times = [...everySet, { seconds, distanceKm: done }].filter(set => set.seconds && set.distanceKm >= km * 0.99).map(set => set.seconds / set.distanceKm * km);
  return times.length ? Math.min(...times) : null;
};
const goalMet = ({ distanceKm, minutes }, sessions) => sessions.some(session => session.longestKm >= distanceKm && (!minutes || (timeFor(session, distanceKm) ?? Infinity) <= minutes * 60));

// A race, or going the whole way for the first time, says nothing about what an ordinary week can take. This finds the last long one like that.
const usefulMinutes = { running: 90 };
function lastBigOne(state, name, history, goal, today) {
  const key = exerciseKey(name);
  const dates = new Set(state.goals.filter(({ plan }) => plan.event && plan.by && plan.cardio && exerciseKey(plan.cardio.activity) === key).map(({ plan }) => plan.by));
  const pace = kindOf(name).pace;
  const long = ({ distanceKm, seconds }) => (seconds ? seconds / 60 : distanceKm * pace) >= 100;
  const recent = history.filter(({ day, distanceKm }) => distanceKm && dayNumber(today) - dayNumber(day) <= 56);
  // A race nobody saved was most likely run anyway, and the legs know it.
  const race = state.goals.filter(({ plan, finished }) => finished?.result !== 'stopped' && plan.event && plan.by < today && plan.cardio?.distanceKm && exerciseKey(plan.cardio.activity) === key && dayNumber(today) - dayNumber(plan.by) <= 28)
    .sort((first, second) => first.plan.by.localeCompare(second.plan.by)).at(-1)?.plan;
  if (race && !history.some(({ day }) => Math.abs(dayNumber(day) - dayNumber(race.by)) <= 1)) {
    const assumed = { day: race.by, distanceKm: race.cardio.distanceKm, sets: [], seconds: 0, longestKm: 0, longestSeconds: 0, assumed: true };
    if (long(assumed)) return assumed;
  }
  return recent.findLast((session, index) => dayNumber(today) - dayNumber(session.day) <= 28 && long(session)
    && (dates.has(session.day) || (goal.distanceKm && session.distanceKm >= goal.distanceKm && !recent.slice(0, index).some(({ distanceKm }) => distanceKm >= session.distanceKm * 0.85)))) ?? null;
}
// About an hour and a half keeps the fitness for a long distance. Nobody needs the whole of it every week.
function keepsIt(name, sessions, wanted) {
  const paces = sessions.filter(({ distanceKm, seconds }) => distanceKm && seconds).slice(-8).map(({ distanceKm, seconds }) => seconds / 60 / distanceKm).sort((first, second) => first - second);
  const pace = paces.length ? paces[Math.floor(paces.length / 2)] : kindOf(name).pace;
  return Math.min(wanted, (usefulMinutes[cardioKind(name)] ?? 150) / pace);
}

// An easy week or the last weeks before a race: every kind of run gets shorter than it usually is, instead of all of them getting the same share of the longest.
function easierRun({ state, name, how, today, usable, current, amount, best, byDistance }) {
  const phase = how.ease === 'taper' ? eventPhase(state, today) : null;
  const from = phase ? dayFromNumber(dayNumber(today) - (phase.length - phase.left)) : how.ease === 'easy' ? breakOn(state, today)?.from ?? today : today;
  const before = usable.filter(({ day }) => day < from && dayNumber(from) - dayNumber(day) <= 42).map(amount).filter(value => value > 0);
  const shorter = before.filter(value => value < best * 0.78).sort((first, second) => first - second);
  const usual = shorter.length ? shorter[Math.floor((shorter.length - 1) / 2)] : best;
  const reason = easeReason(how);
  const kind = cardioKind(name) === 'running' ? run => ({ run }) : () => ({});
  if (how.ease !== 'taper' && how.ease !== 'easy') return { value: Math.min(best * 0.6, usual * 0.8), why: reason + ', so keep it short and easy.', extra: kind('easy') };
  const sinceLong = current.filter(session => amount(session) >= best * 0.6).at(-1);
  const due = usual < best * 0.78 && (!sinceLong || dayNumber(today) - dayNumber(sinceLong.day) >= 6);
  if (due && (!phase || phase.left >= 7)) return { value: best * 0.65, why: reason + ', so the long one is about two thirds of the longest. Slow enough to talk.', extra: kind('long') };
  const last = phase && phase.left <= 7;
  const sharp = last && byDistance && phase.left >= 3 && phase.left <= 5 && cardioKind(name) === 'running' ? ' If the legs feel good, put four relaxed 20-second faster bits in it.' : '';
  return { value: Math.min(usual * (last ? 0.6 : 0.75), best * 0.6), why: reason + ', so this one is shorter than usual, and easy.' + (phase ? ' The fitness is there already. Now the legs get fresh.' : '') + sharp, extra: kind('easy') };
}

// Twenty minutes on foot or on a bike is an easy start. Twenty minutes with a rope isn't, and neither is twenty when the goal is ten.
const rope = /\b(?:skipping|skip|jump(?:ing)?|speed)[- ]?ropes?\b|\brope (?:skipping|jumping)\b|^\W*skipping\W*$/i;
const demanding = /\b(?:stairs?|stair ?\w+|step ?mill|(?:kick)?box\w*|row(?:ing|er)?|burpees?|assault|air ?bike|fan bike|ski ?erg|battle ropes?|jumping jacks?)\b/i;
function firstMinutes(state, name, goal) {
  const { age, weight, height } = state.details;
  const gentle = coachProfile(state).plan?.experience === 'new' || age >= 60 || (weight && height && weight / (height / 100) ** 2 >= 30);
  const start = rope.test(name) ? (gentle ? 5 : 10) : demanding.test(name) ? (gentle ? 8 : 15) : 20;
  return !goal.distanceKm && goal.minutes ? Math.min(start, Math.max(2, Math.round(goal.minutes * 0.6))) : start;
}

// How far they get, also when they only save how long it took.
const guessed = { running: 7.5, walking: 12, cycling: 3 };
export function reachOf(workouts, activity, today, within = 42) {
  const sessions = cardioHistory(workouts, activity, today).filter(session => !session.off && dayNumber(today) - dayNumber(session.day) <= within);
  const km = Math.max(0, ...sessions.map(session => session.longestKm ?? 0));
  const longest = Math.max(0, ...sessions.filter(session => !session.distanceKm).map(session => session.seconds));
  const pace = guessed[cardioKind(activity)];
  return { sessions: sessions.length, km, minutes: Math.round(longest / 60), ...(!km && pace && longest ? { guess: Math.round(longest / 60 / pace * 10) / 10 } : {}) };
}

// What to do next: longer about once a week, shorter and easy in between. asked is what their own program says.
function planCardio(state, name, { now = coachNow(), asked = {}, ...how } = {}) {
  const today = dayKey(now);
  const ago = day => dayNumber(today) - dayNumber(day);
  const history = cardioHistory(state.log.workouts, name, today);
  const goal = cardioGoal(state, name) ?? {};
  const wants = asked.distanceKm || asked.minutes ? asked : null;
  if (!history.length) {
    const easy = easeReason(how) ? 0.6 : 1;
    if (!wants && cardioKind(name) === 'running' && goal.distanceKm < 0.4) { const { value, ...rest } = sprintDay({ goal, weeks: 0, turn: 0, back: easy < 1 }); return { exercise: name, distanceKm: hundredths(value), ...rest, change: 'first' }; }
    if (wants) {
      return {
        exercise: name, ...(wants.distanceKm ? { distanceKm: hundredths(wants.distanceKm * easy) } : { minutes: Math.round(wants.minutes * easy) }), change: 'first',
        why: wants.instead ? 'About as long as their usual ' + wants.instead.toLowerCase() + ', and easy.' : 'From their program. Nothing is logged yet, so ask if it still feels right, and keep it easy.',
      };
    }
    if (cardioKind(name) === 'swimming' && !(goal.distanceKm < 0.05)) {
      return { exercise: name, ...swimParts(0, easy < 1 ? 4 : 6), change: 'first', why: 'First one logged. Swim 25 m, rest 30 seconds at the wall, and repeat, slowly enough to breathe calmly. If they already swim, ask how far they get without stopping, and start with what feels easy. Save every part as its own set.' };
    }
    return {
      exercise: name, ...(cardioKind(name) === 'running' ? runParts(0, easy < 1 ? 4 : 7) : { minutes: Math.max(2, Math.round(firstMinutes(state, name, goal) * easy)) }), change: 'first',
      why: cardioKind(name) === 'running' ? 'First one logged. Jog 1 minute, walk 2 minutes, and repeat. They should be able to talk. If they already run, ask how far and start with what feels easy.'
        : rope.test(name) ? 'First one logged. Skip for 30 seconds, rest for 30, and repeat; the minutes count both. Small jumps, soft knees. If they skip regularly, ask how long they go now and start there.'
          : 'First one logged. Keep a pace where they can talk, and save the distance too if they know it.' + (demanding.test(name) ? ' Short breaks are fine. If they already do this, ask how long they usually go and start there.' : ''),
    };
  }

  const last = history.at(-1);
  if (!wants && cardioKind(name) === 'running' && goal.distanceKm < 0.4) return sprints(state, name, history, goal, how, now, today);
  const big = wants ? null : lastBigOne(state, name, history, goal, today);
  // Coming back after a break starts a new run of sessions, so old bests don't push them too far.
  const back = history.findLastIndex((session, index) => index && dayNumber(session.day) - dayNumber(history[index - 1].day) >= 14);
  const swims = cardioKind(name) === 'swimming';
  // Before the first long swim in one go, a day of short parts says nothing about how far they get.
  const firstWhole = swims ? history.find(({ longestKm }) => longestKm >= wholeSwim)?.day : null;
  const lately = history.slice(Math.max(0, back));
  const current = firstWhole && lately.at(-1).day >= firstWhole ? lately.filter(session => session.day >= firstWhole || !swimsParts(session)) : lately;
  // When short nights are their normal, those sessions are what they can do.
  const tired = usuallyTired(state, today);
  if (tired) how = { ease: how.ease };
  const normal = tired ? current : current.filter(({ off }) => !off);
  const usable = normal.length ? normal : current;
  const byDistance = Boolean(usable.at(-1).distanceKm);
  const amount = session => (byDistance ? session.distanceKm : session.seconds / 60);
  const recent = usable.filter(session => amount(session) > 0 && dayNumber(usable.at(-1).day) - dayNumber(session.day) <= 28);
  const best = Math.max(...recent.map(amount));
  const since = recent.find(session => amount(session) >= best * 0.97).day;
  const { step } = kindOf(name);
  const unit = byDistance ? 'km' : 'minutes';
  const size = value => (!byDistance ? Math.max(5, Math.round(value)) : step < 0.1 ? Math.max(0.05, hundredths(Math.round(value * 20) / 20)) : Math.max(0.2, Math.round(value * 10) / 10));
  const result = (change, value, why, extra = {}) => ({
    exercise: name, ...(byDistance ? { distanceKm: size(value) } : { minutes: size(value) }), change, why, lastTime: describeCardio(last, name), ...extra,
  });
  if (!wants && swims && byDistance && last.distanceKm && !swimsFar(history, goal)) return nextSwim(state, name, history.filter(({ distanceKm }) => distanceKm).slice(-12), goal, { ...how, now }, today);
  if (!wants && cardioKind(name) === 'running' && onBreaks(last) && usable.every(session => longestRun(session) < 15 * 60)) return nextRunWalk(state, name, history.slice(-12), { ...how, now }, today);
  // After a month or more off, legs come back slower than lungs. The first two weeks stay short, with days between.
  const gap = back > 0 ? dayNumber(history[back].day) - dayNumber(history[back - 1].day) : 0;
  const before = history.slice(0, back > 0 ? back : history.length).filter(({ off }) => !off).slice(-12).map(amount).filter(value => value > 0).sort((first, second) => first - second);
  const usualBefore = before.length ? before[Math.floor((before.length - 1) / 2)] : best;
  const longest = 'Their longest lately is ' + size(best) + ' ' + unit + '. ';

  const key = exerciseKey(name);
  const pain = state.log.pain.filter(({ day, exercise }) => exercise && exerciseKey(exercise) === key && day >= last.day && ago(day) <= 42).at(-1);
  if (pain) return result('down', best * 0.5, 'It hurt on ' + pain.day + ', so do about half, easy, and stop if it comes back.');
  const away = ago(last.day);
  const healed = away < 28 ? backFrom(state, name, last.day, today, true) : null;
  if (healed) return result('down', best * healed.factor * 0.6, 'The first time since ' + healed.what + ', so short and easy. If it feels fine the day after, the next one can be a little longer. If it hurts, stop and report it.', { afterInjury: true });
  // The long run was one day a week, so a usual one says more about where to start again.
  if (away >= 28 && cardioKind(name) === 'running' && byDistance) return result('down', Math.min(away >= 56 ? 5 : 8, usualBefore * (away >= 56 ? 0.4 : 0.5)), 'It’s been ' + Math.floor(away / 7) + ' weeks. The lungs come back fast, but tendons and shins need a few weeks, so start short and slow, with a day between runs for the first two weeks.');
  if (away >= 14 && !big) return result('down', best * (away >= 56 ? 0.4 : away >= 28 ? 0.6 : 0.8), 'It’s been ' + Math.floor(away / 7) + ' weeks. Start shorter and easy; it comes back quickly.');
  if (easeReason(how)) {
    const { value, why, extra } = easierRun({ state, name, how, today, usable, current, amount, best, byDistance });
    return result('down', big && how.ease === 'after' ? Math.min(value, keepsIt(name, usable, big.distanceKm) * 0.4) : value, why, extra);
  }
  if (big) {
    const days = ago(big.day);
    const share = days <= 7 ? 0.4 : days <= 14 ? 0.55 : days <= 21 ? 0.7 : 0.85;
    const longer = keepsIt(name, usable, big.distanceKm) * share;
    const since = history.filter(({ day }) => day > big.day);
    const easy = !since.length || since.some(({ day, distanceKm }) => ago(day) < 6 && distanceKm >= longer * 0.85);
    return result('same', easy ? longer * 0.65 : longer, (big.assumed ? 'Their race over ' + size(big.distanceKm) + ' km was ' + (days === 1 ? 'yesterday' : days + ' days ago') + ', and it isn’t saved. Ask how it went and save it, or finish the goal as stopped if they didn’t run it. After it,' : 'They did ' + size(big.distanceKm) + ' km ' + (days === 1 ? 'yesterday' : days + ' days ago') + ', and')
      + ' muscles and tendons need about four weeks after that, even when the legs feel fine. '
      + (days <= 3 ? 'A day off or a walk is better today. If they want to go, keep it very short and easy.' : easy ? 'So short and easy, slow enough to talk.' : 'So the longer one of this week is still well below their usual, slow enough to talk.'), goalMet(goal, [big]) ? { goalReached: true } : {});
  }
  const pattern = patternFor(painPatterns(state, now), name);
  if (pattern) return result('same', best * 0.8, pattern.summary + ' Keep it easy or swap it. It doesn’t go up for now.', { painPattern: pattern.area });
  if (trainingCare(state.limits).pacing) return result('same', best * 0.6, 'Well within what they can do. Stop before they feel tired, and ask how the next two days were. It only goes up when their good days stay good.');
  if (coachingContext(state).limits.careful) {
    return result('same', best * 0.8, 'It doesn’t go up while a health condition is saved. Follow the care team’s advice.');
  }

  if (!wants && gap >= 28 && byDistance && cardioKind(name) === 'running' && ago(history[back].day) < 14 && best < usualBefore) {
    const longer = Math.min(best * 1.15, usualBefore * 0.8);
    return ago(last.day) < 2 ? result('same', best * 0.7, 'Coming back after ' + Math.floor(gap / 7) + ' weeks off, and they ran yesterday, so a day off or a walk is better. If they run, keep it very short.')
      : result('up', longer, 'Coming back after ' + Math.floor(gap / 7) + ' weeks off. A little longer each time, easy, with a day between runs for the first two weeks.');
  }

  // With the race still ahead, running the distance in training isn't the finish.
  const raceAhead = state.goals.some(({ finished, plan }) => !finished && plan.event && plan.by > today && [plan.cardio, ...(plan.cardios ?? [])].some(one => one && exerciseKey(one.activity) === key));
  // Once the race is over there's nothing left to build up to until the next goal.
  const over = byDistance && !raceAhead && (goal.distanceKm ?? 0) > 0 && liveGoals(state).some(({ plan }) => plan.event && plan.by && plan.by <= today && plan.cardio && exerciseKey(plan.cardio.activity) === key);
  // Regular runners with a race or a time get a real running week. Once the goal time is run, it's time to celebrate instead.
  if (!wants && byDistance && cardioKind(name) === 'running' && (raceAhead || !goalMet(goal, recent)) && !(over && goal.distanceKm >= 15) && runsOften(usable, today, goal, coachProfile(state).plan?.experience)) {
    const from = dayNumber(today) - 21;
    const runsAWeek = Math.max(goal.days ?? 0, Math.round(usable.filter(({ day }) => dayNumber(day) > from).length / 3));
    return { exercise: name, ...nextRun({ sessions: usable, today, goal, runsAWeek, best, startedOn: liveGoals(state).find(({ plan }) => plan.cardio)?.startedOn }), lastTime: describeCardio(last, name) };
  }
  const planned = wants && (byDistance ? wants.distanceKm : wants.minutes);
  if (planned && best >= planned * 0.95) return result('same', planned, longest + (wants.instead ? 'About as long as their usual ' + wants.instead.toLowerCase() + ', and easy.' : 'This is what their program says.'));
  const wanted = byDistance ? goal.distanceKm : goal.minutes;
  const keep = byDistance && wanted ? keepsIt(name, usable, wanted) : wanted;
  if (!planned && over && best < wanted) {
    const long = Math.min(keep, best);
    const lately = usable.some(session => ago(session.day) < 6 && amount(session) >= long * 0.9);
    return result('same', lately ? long * 0.6 : long, 'The event is over, so this keeps their fitness: one longer one a week and the others shorter, all easy. Ask what they want next.');
  }
  if (!planned && wanted && best >= wanted) {
    const whole = recent.filter(session => (byDistance ? session.longestKm : session.longestSeconds / 60) >= wanted);
    if (!whole.length) return result('same', wanted, 'They cover the ' + wanted + ' ' + unit + ' with breaks. Make the breaks shorter each time.');
    const times = whole.filter(({ seconds }) => seconds).map(session => timeFor(session, wanted) ?? session.seconds / session.distanceKm * wanted);
    const fastest = byDistance && goal.minutes && times.length ? Math.min(...times) : null;
    if (fastest && fastest > goal.minutes * 60) {
      const kind = cardioKind(name);
      if (['running', 'rowing machine', 'swimming'].includes(kind)) {
        const monday = dayFromNumber(dayNumber(today) - (dayNumber(today) + 3) % 7);
        const started = liveGoals(state).find(({ plan }) => plan.cardio)?.startedOn ?? usable[0].day;
        const { value, change, why, ...rest } = shortGoalDay({
          kind, goal, best, fastest, felt: last.felt, tenths: kind === 'running', turn: new Set(history.filter(({ day }) => day >= monday && day < today).map(({ day }) => day)).size,
          weeks: Math.max(0, Math.floor(ago(started) / 7)), perWeek: Math.max(goal.days ?? 0, usable.filter(({ day }) => ago(day) <= 21).length / 3),
        });
        return result(change, value, why, rest);
      }
      return result('same', wanted, 'They can do ' + wanted + ' km, in ' + clock(fastest) + ' at best lately. The goal is ' + clock(goal.minutes * 60)
        + '. Once a week do 4 to 6 faster parts of 2 minutes with easy ones between. Keep the other days easy.');
    }
    if (byDistance && goal.minutes && !times.length) return result('same', wanted, 'They can do the distance. Ask how long it takes, because the goal has a time.');
    // Doing the whole distance every time wears people out. Once a week keeps it.
    const minutes = byDistance ? (times.length ? Math.min(...times) / 60 : wanted * kindOf(name).pace) : wanted;
    // Past about an hour and a half, the whole distance is for the day itself.
    if (byDistance && keep < wanted * 0.95) {
      const lately = usable.some(session => ago(session.day) < 6 && amount(session) >= keep * 0.9);
      return result('same', lately ? keep * 0.6 : keep, longest + 'That reaches the ' + wanted + ' km goal. ' + (lately ? 'A shorter, easy one today.' : 'About ' + size(keep) + ' km once a week keeps the fitness, without the wear of the whole distance.') + ' Pick the next goal together.', { goalReached: true });
    }
    if (minutes >= 25 && ago(whole.at(-1).day) < 6) return result('same', wanted * 0.6, longest + 'That reaches the ' + wanted + ' ' + unit + ' goal, and once a week keeps it. Make this one shorter and easy, or pick the next goal together.', { goalReached: true });
    return result('same', wanted, longest + 'That reaches the ' + wanted + ' ' + unit + ' goal. Celebrate, then repeat it, get a little faster, or pick the next goal together.', { goalReached: true });
  }
  // One long one a week. When that takes over an hour, the others are clearly shorter.
  const timed = usable.findLast(({ distanceKm, seconds }) => distanceKm && seconds);
  const hours = (byDistance ? best * (timed ? timed.seconds / 60 / timed.distanceKm : kindOf(name).pace) : best) / 60;
  const weekly = usable.filter(({ day }) => ago(day) <= 21).length / 3;
  const easier = hours <= 1 ? 0.8 : weekly >= 3.5 ? 0.45 : weekly >= 2 || hours > 2 ? 0.55 : 0.65;
  // Nobody runs a whole marathon to get ready for one.
  const enough = !planned && byDistance && cardioKind(name) === 'running' && wanted >= 15 && (raceAhead || wanted > 30) ? Math.min(longEnough(wanted), timeCap(recent)) : Infinity;
  const full = usable.findLast(session => amount(session) >= enough * 0.97);
  if (best >= enough * 0.99 && last.felt !== 'hard' && (!full || ago(full.day) >= 6)) return result('same', enough, longest + 'About ' + size(enough) + ' km is as far as their training needs to go. Slow enough to talk.');
  if (last.felt === 'hard') return result('same', best * easier, longest + 'The last one felt hard, so do an easy one before going further.');
  if (ago(best >= enough * 0.99 ? full.day : since) < 6) return result('same', best * easier, longest + 'That was less than a week ago, so make this an easy, shorter one.');
  const limit = Math.min(planned ?? wanted ?? Infinity, enough);
  return result('up', Math.min(Math.max(best * 1.1, best + (byDistance ? step : 2)), limit),
    longest + 'Go a little further, at a pace where they can still talk.' + (wanted ? ' The goal is ' + wanted + ' ' + unit + '.' : ''));
}

// A sprinter's day. Every rule that makes other cardio easier makes this slower and shorter.
function sprints(state, name, history, goal, how, now, today) {
  const ago = day => dayNumber(today) - dayNumber(day);
  const last = history.at(-1);
  const times = history.filter(({ day }) => ago(day) <= 42).flatMap(({ sets }) => sets).filter(({ distanceKm, seconds }) => seconds && Math.abs(distanceKm / goal.distanceKm - 1) <= 0.05).map(({ distanceKm, seconds }) => seconds / distanceKm * goal.distanceKm);
  const fastest = times.length ? Math.min(...times) : null;
  const monday = dayFromNumber(dayNumber(today) - (dayNumber(today) + 3) % 7);
  const started = history.findLast((session, index) => !index || dayNumber(session.day) - dayNumber(history[index - 1].day) >= 28).day;
  const hurt = state.log.pain.some(({ day, exercise }) => exercise && exerciseKey(exercise) === exerciseKey(name) && day >= last.day && ago(day) <= 42);
  const slower = hurt || ago(last.day) >= 14 || easeReason(how) || backFrom(state, name, last.day, today) || patternFor(painPatterns(state, now), name) || trainingCare(state.limits).pacing || coachingContext(state).limits.careful;
  const met = goal.minutes && fastest && fastest <= goal.minutes * 60;
  const { value, ...rest } = sprintDay({ goal, fastest, felt: last.felt, back: Boolean(slower), weeks: Math.floor(ago(started) / 7), turn: history.filter(({ day }) => day >= monday && day < today).length });
  return { exercise: name, distanceKm: hundredths(value), ...rest, ...(met ? { goalReached: true } : {}), lastTime: describeCardio(last, name) };
}

// In the first two weeks after a month off, a run needs a day off after it.
export function runsApart(state, name, day) {
  if (cardioKind(name) !== 'running') return false;
  const history = cardioHistory(state.log.workouts, name, day).filter(session => session.day < day);
  const start = history.findLastIndex((session, index) => index && dayNumber(session.day) - dayNumber(history[index - 1].day) >= 28);
  return start > 0 && dayNumber(day) - dayNumber(history[start].day) < 14 && dayNumber(day) - dayNumber(history.at(-1).day) < 2;
}

// With a very high body weight, joints get a few weeks of walking before the first jog.
const walksNeeded = 8;
function walksDone(state, day) {
  const from = dayNumber(day) - 60;
  return state.log.workouts.filter(entry => entry.day < day && dayNumber(entry.day) >= from).flatMap(({ exercises }) => exercises)
    .filter(({ name, sets }) => cardioKind(name) === 'walking' && sum(sets.map(set => set.seconds ?? (set.distanceKm ?? 0) * 720)) >= 20 * 60 - 1).length;
}
export function walkFirst(state, name, day) {
  const { height, weight } = state.details;
  if (cardioKind(name) !== 'running' || !(weight / (height / 100) ** 2 >= 35)) return null;
  if (cardioHistory(state.log.workouts, name, day).some(session => dayNumber(day) - dayNumber(session.day) <= 60)) return null;
  const left = walksNeeded - walksDone(state, day);
  return left > 0 ? { left, why: 'Walking comes first, so knees, shins, and feet get used to it. After ' + left + ' more walks of 20 minutes or longer, the first short jogs come in. If they already run regularly, log a recent run and it starts from there.' } : null;
}

// One hike a week grows. It carries the backpack and has the climbing, and the others stay easy.
function withHill(state, name, load, today) {
  const { climbM, packKg } = cardioGoal(state, name) ?? {};
  if (!climbM && !packKg) return load;
  if (load.change === 'same' && !load.goalReached) return { ...load, why: load.why + ' No heavy backpack on this one.' };
  const sets = cardioHistory(state.log.workouts, name, today).filter(({ day, off }) => !off && dayNumber(today) - dayNumber(day) <= 42).flatMap(session => session.sets);
  const [pack, climb] = [Math.max(0, ...sets.map(({ weight }) => weight ?? 0)), Math.max(0, ...sets.map(set => set.climbM ?? 0))];
  const down = load.change === 'down' ? 0.7 : 1;
  const cap = state.details.weight ? state.details.weight * 0.25 : Infinity;
  const nextPack = packKg && Math.round(Math.min(packKg, cap, pack ? pack + Math.max(1, packKg * 0.1) : Math.max(2, packKg * 0.3)) * down * 2) / 2;
  const nextClimb = climbM && Math.max(50, Math.round(Math.min(climbM, climb ? Math.max(climb * 1.15, climb + 50) : Math.max(100, climbM * 0.2)) * down / 10) * 10);
  return {
    ...load, ...(nextPack ? { packKg: nextPack } : {}), ...(nextClimb ? { climbM: nextClimb } : {}),
    why: load.why + (nextPack ? ' With a ' + nextPack + ' kg backpack; the goal is ' + packKg + ' kg.' + (packKg > cap ? ' That goal is over a quarter of their body weight, so talk about packing lighter.' : '') : '')
      + (nextClimb ? ' Climb about ' + nextClimb + ' m; the goal is ' + climbM + ' m. Without hills, use stairs, where 10 m is about three floors, or a treadmill at 8 to 12%. Go down slowly, because that’s what makes legs sore.' : ''),
  };
}

export function nextCardio(state, name, options = {}) {
  const today = dayKey(options.now ?? coachNow());
  const first = options.asked?.distanceKm || options.asked?.minutes ? null : walkFirst(state, name, today);
  if (first) return { ...planCardio(state, 'Walking', options), insteadOf: name, walkFirst: first.why };
  const running = cardioKind(name) === 'walking' && !cardioGoal(state, name) && goalCardios(state).find(({ activity }) => walkFirst(state, activity, today));
  const check = leftOutDay(state, name, today);
  const load = { ...withHill(state, name, planCardio(state, name, options), today), ...(check ? { check } : {}) };
  if (running) return { ...load, walkFirst: walkFirst(state, running.activity, today).why };
  return ['swimming', 'rowing machine'].includes(cardioKind(name)) && load.distanceKm ? { ...load, metres: Math.round(load.distanceKm * 1000) } : load;
}

const names = workouts => [...new Map(workouts.flatMap(({ exercises }) => exercises.map(({ name }) => [exerciseKey(name), name]))).values()];

// Then and now for everything measured in distance or time.
export function cardioProgress(state, workouts, exercise) {
  const wanted = exercise ? [exercise] : names(workouts).filter(name => isCardio(state, name));
  return wanted.map(name => ({ name, sessions: cardioHistory(workouts, name).filter(({ off }) => !off) }))
    .filter(({ sessions }) => sessions.length > (exercise ? 0 : 1)).map(({ name, sessions }) => {
      const paced = sessions.filter(({ distanceKm, seconds }) => distanceKm && seconds);
      const quickest = paced.length && paced.reduce((best, session) => (session.seconds / session.distanceKm < best.seconds / best.distanceKm ? session : best));
      const far = sessions.some(({ distanceKm }) => distanceKm) ? 'distanceKm' : 'seconds';
      return {
        activity: name, sessions: sessions.length, from: describeCardio(sessions[0], name), now: describeCardio(sessions.at(-1), name),
        longest: describeCardio(sessions.reduce((best, session) => (session[far] > best[far] ? session : best)), name),
        ...(paced.length > 1 ? { fastest: describeCardio(quickest, name) } : {}),
        ...(sessions.some(({ distanceKm }) => distanceKm) ? { totalKm: hundredths(sum(sessions.map(({ dayKm }) => dayKm))) } : {}),
        ...(exercise ? { history: sessions.slice(-30).map(session => describeCardio(session, name)) } : {}),
      };
    });
}

// This week's distance or time against last week's.
export function cardioWeeks(state, monday, before) {
  const range = (name, from, to) => cardioHistory(state.log.workouts, name).filter(({ day }) => day >= from && (!to || day < to));
  const add = sessions => ({ sessions: sessions.length, km: hundredths(sum(sessions.map(({ dayKm }) => dayKm))), minutes: Math.round(sum(sessions.map(({ daySeconds }) => daySeconds)) / 60) });
  return names(state.log.workouts.filter(({ day }) => day >= before)).filter(name => isCardio(state, name))
    .map(name => ({ activity: name, thisWeek: add(range(name, monday)), lastWeek: add(range(name, before, monday)) }));
}

export function cardioImprovements(state, workout, earlier) {
  return names([workout]).filter(name => isCardio(state, name)).flatMap(name => {
    const [now] = cardioHistory([workout], name);
    const past = cardioHistory(earlier, name);
    if (!now || !past.length) return [];
    const best = key => Math.max(...past.map(session => session[key]));
    if (now.longestKm > best('longestKm') && best('longestKm')) return [name + ': ' + now.longestKm + ' km, the furthest yet (was ' + best('longestKm') + ' km)'];
    const same = past.filter(({ distanceKm, seconds }) => seconds && distanceKm && Math.abs(distanceKm - now.distanceKm) <= now.distanceKm * 0.05);
    const quickest = Math.min(...same.map(({ distanceKm, seconds }) => seconds / distanceKm));
    if (now.distanceKm && now.seconds && now.seconds / now.distanceKm < quickest * 0.99 && same.length) return [name + ': ' + paceWords(name, now.distanceKm, now.seconds) + ', the fastest over this distance'];
    if (!now.distanceKm && now.longestSeconds > best('longestSeconds')) return [name + ': ' + clock(now.longestSeconds) + ', the longest yet'];
    return [];
  });
}
