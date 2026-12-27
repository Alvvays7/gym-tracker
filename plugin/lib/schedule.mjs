import { cardioKind, exerciseKey, nameWords } from './planner.js';
import { dayFromNumber, dayNumber, weekdayOf } from './progress.js';
import { gymDays, liveGoals } from './coaching.mjs';

// "Squats" also means goblet squats, and "Football" also means a football match.
export function mentions(name, wanted) {
  const kind = cardioKind(wanted);
  if (kind) return cardioKind(name) === kind;
  const said = new Set(nameWords(name));
  const words = nameWords(wanted);
  return exerciseKey(name) === exerciseKey(wanted) || (words.length > 0 && words.every(word => said.has(word)));
}

export const isAvoided = (state, name) => (state.details.avoid ?? []).some(wanted => mentions(name, wanted));

const sports = state => state.details.sports ?? [];
export const sportsOn = (state, day) => sports(state).filter(({ weekdays }) => weekdays.includes(weekdayOf(day)));
export const sportNamed = (state, name) => sports(state).find(sport => mentions(name, sport.name)) ?? null;
export const isGymDay = (state, day) => gymDays(state.details).includes(weekdayOf(day));

const practiceKeys = state => new Set(liveGoals(state).flatMap(({ plan }) => plan.practice?.moves ?? []).map(({ name }) => exerciseKey(name)));

export const generatedTitles = ['Full-body session', 'Modified session', 'Push session', 'Pull session', 'Leg session', 'Upper-body session', 'Lower-body session', 'Chest session', 'Back session', 'Shoulder session', 'Arm session', 'Hyrox session'];

// Good for them, but not what builds the strength their sessions are for.
const gentleClass = /\b(?:yoga|pilates|stretch(?:ing|es)?|mobility|tai chi|qi ?gong|foam roll\w*|barre|meditation|breathing)\b/i;

// The log without matches, classes, and practice, so ten minutes of stretching doesn't use up a gym day.
export function gymOnly(state) {
  const practice = practiceKeys(state);
  const goals = liveGoals(state).flatMap(({ plan }) => (plan.cardio ? [exerciseKey(plan.cardio.activity)] : []));
  const walks = liveGoals(state).some(({ plan }) => /walk|hik|run|jog|step/i.test(plan.cardio?.activity ?? ''));
  const side = name => !goals.includes(exerciseKey(name)) && (gentleClass.test(name) || (!walks && cardioKind(name) === 'walking'));
  if (!practice.size && !sports(state).length && !state.log.workouts.some(({ exercises }) => exercises.some(({ name }) => side(name)))) return state;
  const extra = ({ name }) => side(name) || practice.has(exerciseKey(name)) || (!goals.includes(exerciseKey(name)) && Boolean(sportNamed(state, name)));
  // A run in their own program is part of that session, even when running is also their sport.
  const sessions = state.log.program[0]?.sessions ?? [];
  const inProgram = ({ title }, { name }) => Boolean(title) && sessions.some(session => session.name === title && session.exercises.some(entry => exerciseKey(entry.name) === exerciseKey(name)));
  const workouts = state.log.workouts.flatMap(workout => {
    const exercises = workout.exercises.filter(exercise => !extra(exercise) || inProgram(workout, exercise));
    // Saved as a session, it was one, even if pull-ups are also something they practise.
    if (!exercises.length && generatedTitles.includes(workout.title)) return [workout];
    return exercises.length === workout.exercises.length ? [workout] : exercises.length ? [{ ...workout, exercises }] : [];
  });
  return { ...state, log: { ...state.log, workouts } };
}

// Compared with running, a kilometre on a bike is easier and one in the water is harder.
const effort = { cycling: 0.3, walking: 0.5, swimming: 4, elliptical: 0.8, 'rowing machine': 0.8 };

// A race, match, or competition needs fresh legs before it and easy days after it.
export function eventPhase(state, day) {
  const live = liveGoals(state);
  const phases = state.goals.filter(goal => goal.plan.event && goal.plan.by).flatMap(goal => {
    const { by, cardio } = goal.plan;
    const left = dayNumber(by) - dayNumber(day);
    const km = (cardio?.distanceKm ?? 0) * (effort[cardioKind(cardio?.activity ?? '')] ?? 1);
    const event = { goal: goal.text, day: by };
    if (live.includes(goal) && left === 0) return [{ kind: 'event', event, left, cardio: Boolean(cardio) }];
    if (live.includes(goal) && left > 0 && left <= (km >= 30 ? 14 : km >= 15 ? 10 : 7)) return [{ kind: 'taper', event, left, cardio: Boolean(cardio), lifting: Boolean(goal.plan.targetLift) }];
    const took = live.includes(goal) || (goal.finished && goal.finished.day >= by && goal.finished.result === 'reached');
    const easyDays = Math.min(10, Math.max(2, Math.ceil(km / 4)));
    return took && left < 0 && -left <= easyDays ? [{ kind: 'after', event, left, rest: -left <= (km >= 15 ? 3 : 1) }] : [];
  });
  return phases.sort((first, second) => Math.abs(first.left) - Math.abs(second.left))[0] ?? null;
}

export function nextGymDay(state, day) {
  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const next = dayFromNumber(dayNumber(day) + ahead);
    if (isGymDay(state, next)) return weekdayOf(next);
  }
  return null;
}

// Why a day has no ordinary session, or null when it can have one. Their own program only gives way to the event itself.
export function clearDay(state, day) {
  const phase = eventPhase(state, day);
  const program = state.log.program[0];
  if (phase?.kind === 'event') {
    return { type: 'event', event: phase.event, why: 'Today is the day: “' + phase.event.goal + '”. No other training. Eat and warm up the way they usually do, start easier than feels right, and use nothing new.' };
  }
  if (phase?.kind === 'taper' && phase.left === 1 && !program) {
    return { type: 'rest', event: phase.event, why: 'The event is tomorrow. Rest, or move very easily for 15 minutes. Nothing they do today makes them fitter for it.' };
  }
  if (phase?.kind === 'after' && phase.rest) return { type: 'rest', event: phase.event, why: 'They’re recovering from the event. Rest or an easy walk. Ask how it went.' };
  if (program?.sessions[0].weekday) return null;
  const sport = sportsOn(state, day).find(({ hard }) => hard);
  if (sport) return { type: 'rest', sport: sport.name, why: sport.name + ' is today, and that’s the training for the day.' };
  if (!isGymDay(state, day)) return { type: 'rest', why: weekdayOf(day) + ' isn’t one of their training days. Next is ' + (nextGymDay(state, day) ?? 'not set') + '.' };
  return null;
}

// Whether legs need a lighter day: none the day before a hard game, and little the day after.
export function legsRest(state, day) {
  const near = offset => {
    const date = dayFromNumber(dayNumber(day) + offset);
    const planned = sportsOn(state, date).find(({ hard, legs }) => hard && legs);
    const played = offset < 0 && state.log.workouts.filter(workout => workout.day === date).flatMap(({ exercises }) => exercises).map(({ name }) => sportNamed(state, name)).find(sport => sport?.legs && sport.hard);
    return planned ?? played ?? null;
  };
  const phase = eventPhase(state, day);
  if (phase?.kind === 'taper' && !phase.lifting && phase.left <= 4) return { sets: 0, why: 'Legs stay fresh for the event on ' + phase.event.day + '.' };
  const tomorrow = near(1);
  if (tomorrow) return { sets: 0, why: 'Legs stay fresh for ' + tomorrow.name + ' tomorrow.' };
  const yesterday = near(-1);
  return yesterday ? { sets: 2, why: 'Legs stay light after ' + yesterday.name + ' yesterday.' } : null;
}

export const easeForEvent = (state, day) => {
  const phase = eventPhase(state, day);
  return phase?.kind === 'after' ? 'after' : phase?.kind === 'taper' && !state.log.program.length ? 'taper' : null;
};
