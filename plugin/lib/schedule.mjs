import { cardioKind, exerciseKey, nameWords } from './planner.js';
import { dayFromNumber, dayNumber, weekdayOf } from './progress.js';
import { areaOf } from './balance.mjs';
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

// Daily life and resting. It's good to move, but it's no session.
const daily = /\b(?:garden(?:ing|ed)?|yard ?work|lawn|house ?work|chores?|clean(?:ing|ed) (?:the |my )?(?:house|home|flat|apartment|garage|car|kitchen|bathroom)|house ?cleaning|spring cleaning|vacuuming|hoovering|mopping|(?:shovel\w*|clear\w*) snow|snow shovel\w*|mov(?:ing|ed) (?:house|home|flat|furniture|boxes)|diy|shopping|errands|play(?:ing|ed) with (?:the |my |our )?(?:kids?|children|dog|son|daughter|grandchildren|grandkids)|sauna|steam room|hot tub|jacuzzi|(?:ice|cold) (?:bath|plunge|shower)s?|cryo\w*|massage(?: gun)?|physio(?:therapy)? (?:appointment|visit)|sex|golf|bowling|darts|fishing|kegels?|pelvic floor\b.*|nap)\b|^\W*(?:warm[- ]?up|cool[- ]?down)\W*$/i;

// Riding or walking there is part of the day, not a session. Running to work is training.
const commute = /\bcommut\w*\b|\b(?:bik(?:e|ed|ing)|cycl\w+|rid(?:e|ing)|rode|walk\w*|scoot\w*|e-?bike)\b[^.]{0,12}\b(?:to|from|and from) (?:the |my )?(?:work|school|uni\w*|college|office|station|job|gym)\b/i;
const isStrength = ({ name, sets }) => !cardioKind(name) && sets.some(({ reps }) => reps);
// Short rides on three or more weekdays of a week, from someone who lifts, are how they get around. Gives the workouts.
function rides(workouts) {
  const short = workouts.filter(({ day, title, exercises }) => !generatedTitles.includes(title) && !['Saturday', 'Sunday'].includes(weekdayOf(day)) && exercises.every(({ name, sets }) => cardioKind(name) === 'cycling' && sets.reduce((all, set) => all + (set.seconds ?? (set.distanceKm ?? 0) * 210), 0) <= 45 * 60));
  if (new Set(short.map(({ day }) => day)).size < 3) return new Set();
  const lifted = workouts.filter(({ exercises }) => exercises.some(isStrength)).map(({ day }) => dayNumber(day));
  const days = [...new Set(short.map(({ day }) => dayNumber(day)))];
  const often = days.filter(day => lifted.some(other => Math.abs(day - other) <= 10) && days.some(first => first <= day && first > day - 7 && days.filter(other => other >= first && other < first + 7).length >= 3));
  return new Set(short.filter(({ day }) => often.includes(dayNumber(day))));
}

// The log without matches, classes, and practice, so ten minutes of stretching doesn't use up a gym day.
export function gymOnly(state) {
  const practice = practiceKeys(state);
  const goals = liveGoals(state).flatMap(({ plan }) => (plan.cardio ? [exerciseKey(plan.cardio.activity)] : []));
  const walks = liveGoals(state).some(({ plan }) => /walk|hik|run|jog|step/i.test(plan.cardio?.activity ?? ''));
  const goalKinds = liveGoals(state).map(({ plan }) => plan.cardio).filter(Boolean);
  const inTheirProgram = (state.log.program[0]?.sessions ?? []).some(({ exercises }) => exercises.some(({ name }) => cardioKind(name) === 'cycling'));
  const commutes = goalKinds.length || inTheirProgram ? new Set() : rides(state.log.workouts);
  const side = name => !goals.includes(exerciseKey(name)) && (gentleClass.test(name) || daily.test(name) || commute.test(name) || (!walks && cardioKind(name) === 'walking'));
  if (!practice.size && !sports(state).length && !state.log.workouts.some(({ title, exercises }) => exercises.some(({ name }) => side(name)) || (title && commute.test(title)) || commutes.size)) return state;
  const extra = ({ name }) => side(name) || practice.has(exerciseKey(name)) || (!goals.includes(exerciseKey(name)) && Boolean(sportNamed(state, name)));
  // A run in their own program is part of that session, even when running is also their sport.
  const sessions = state.log.program[0]?.sessions ?? [];
  const inProgram = ({ title }, { name }) => Boolean(title) && sessions.some(session => session.name === title && session.exercises.some(entry => exerciseKey(entry.name) === exerciseKey(name)));
  const workouts = state.log.workouts.flatMap(workout => {
    if (commutes.has(workout) || (workout.title && commute.test(workout.title) && !goals.length && workout.exercises.every(({ name }) => ['cycling', 'walking'].includes(cardioKind(name))))) return [];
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
    const length = km >= 30 ? 14 : km >= 15 ? 10 : 7;
    if (live.includes(goal) && left > 0 && left <= length) return [{ kind: 'taper', event, left, length, cardio: Boolean(cardio), lifting: Boolean(goal.plan.targetLift) }];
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
export const forLegs = name => areaOf(name).some(area => /legs/.test(area)) || /\b(?:calf|calves|leg)\b/i.test(name);

// With sport three times a week, every free day is the day before one. Then two gym sessions without legs are enough, or they'd never get any.
function legsMissed(state, day) {
  const recent = gymOnly(state).log.workouts.filter(workout => workout.day < day && dayNumber(day) - dayNumber(workout.day) <= 9);
  return new Set(recent.map(workout => workout.day)).size >= 2 && !recent.some(({ exercises }) => exercises.some(({ name }) => forLegs(name)));
}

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
  if (tomorrow && legsMissed(state, day)) return { sets: 2, missed: true, why: 'Legs get two sets today, even with ' + tomorrow.name + ' tomorrow, because they’ve had none for over a week. Stop each set with three or four reps left. Strong legs also get hurt less in sport.' };
  if (tomorrow) return { sets: 0, why: 'Legs stay fresh for ' + tomorrow.name + ' tomorrow.' };
  const yesterday = near(-1);
  return yesterday ? { sets: 2, why: 'Legs stay light after ' + yesterday.name + ' yesterday.' } : null;
}

export const easeForEvent = (state, day) => {
  const phase = eventPhase(state, day);
  return phase?.kind === 'after' ? 'after' : phase?.kind === 'taper' && !state.log.program.length ? 'taper' : null;
};
