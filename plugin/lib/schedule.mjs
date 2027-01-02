import { cardioKind, exerciseKey, nameWords } from './planner.js';
import { dayFromNumber, dayNumber, weekdayOf } from './progress.js';
import { bodyweightMoves } from './workout-log.js';
import { areaOf } from './balance.mjs';
import { reachOf } from './cardio.mjs';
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
const daily = /\b(?:garden(?:ing|ed)?|yard ?work|lawn|house ?work|chores?|clean(?:ing|ed) (?:the |my )?(?:house|home|flat|apartment|garage|car|kitchen|bathroom)|house ?cleaning|spring cleaning|vacuuming|hoovering|mopping|(?:shovel\w*|clear\w*) snow|snow shovel\w*|mov(?:ing|ed) (?:house|home|flat|furniture|boxes)|diy|shopping|errands|play(?:ing|ed) with (?:the |my |our )?(?:kids?|children|dog|son|daughter|grandchildren|grandkids)|sauna|steam room|hot tub|jacuzzi|(?:ice|cold) (?:bath|plunge|shower)s?|cryo\w*|massage(?: gun)?|physio(?:therapy)? (?:appointment|visit)|sex|golf|bowling|darts|fishing|hand ?grippers?|grip (?:trainer|strengthener)s?|kegels?|pelvic floor\b.*|nap)\b|^\W*(?:warm[- ]?up|cool[- ]?down)\W*$/i;

// Riding or walking there is part of the day, not a session. Running to work is training.
const commute = /\bcommut\w*\b|\b(?:bik(?:e|ed|ing)|cycl\w+|rid(?:e|ing)|rode|walk\w*|scoot\w*|e-?bike)\b[^.]{0,12}\b(?:to|from|and from) (?:the |my )?(?:work|school|uni\w*|college|office|station|job|gym)\b/i;
const isStrength = ({ name, sets }) => !cardioKind(name) && sets.some(({ reps }) => reps);
// Short rides on three or more weekdays of a week, from someone who lifts, are how they get around. Gives the workouts.
function rides(workouts, plannedRides = 0) {
  const short = workouts.filter(({ day, title, exercises }) => !generatedTitles.includes(title) && !['Saturday', 'Sunday'].includes(weekdayOf(day)) && exercises.every(({ name, sets }) => cardioKind(name) === 'cycling' && sets.reduce((all, set) => all + (set.seconds ?? (set.distanceKm ?? 0) * 210), 0) <= 45 * 60));
  if (new Set(short.map(({ day }) => day)).size < 3) return new Set();
  // With a cycling goal, short rides are also how they train. Twice a day, or on more days than planned and always about as long, is the way to work.
  if (plannedRides) {
    const amount = ({ exercises }) => exercises.reduce((all, { sets }) => all + sets.reduce((sum, set) => sum + (set.seconds ?? (set.distanceKm ?? 0) * 210), 0), 0);
    const found = new Set();
    for (const { day: first } of short) {
      const week = short.filter(({ day }) => day >= first && dayNumber(day) < dayNumber(first) + 7);
      const middle = week.map(amount).sort((one, two) => one - two)[week.length >> 1];
      const alike = week.filter(ride => Math.abs(amount(ride) - middle) <= middle * 0.25);
      const days = [...new Set(alike.map(({ day }) => day))];
      const twice = days.filter(day => alike.filter(ride => ride.day === day).length > 1).length;
      if (twice >= 2 || (days.length >= 4 && days.length > plannedRides)) alike.forEach(ride => found.add(ride));
    }
    return found;
  }
  const lifted = workouts.filter(({ exercises }) => exercises.some(isStrength)).map(({ day }) => dayNumber(day));
  const days = [...new Set(short.map(({ day }) => dayNumber(day)))];
  const often = days.filter(day => lifted.some(other => Math.abs(day - other) <= 10) && days.some(first => first <= day && first > day - 7 && days.filter(other => other >= first && other < first + 7).length >= 3));
  return new Set(short.filter(({ day }) => often.includes(dayNumber(day))));
}

// The log without matches, classes, and practice, so ten minutes of stretching doesn't use up a gym day.
// Hard work, but it trains something else than a gym session does.
export const fitnessClass = /\b(?:hiit|tabata|aerobics?|step class|spin(?:ning)?(?: class)?|boot ?camp|body ?(?:combat|attack)|danc(?:e|ing)|zumba|ballet)\b/i;
// For someone who also lifts, classes come on top. For everyone else they are the training.
function classes(state) {
  const { workouts } = state.log;
  const found = workouts.filter(({ exercises }) => exercises.every(({ name }) => fitnessClass.test(name)));
  if (!found.length) return [];
  const lifted = workouts.filter(workout => workout.exercises.some(isStrength) && !isSmall(state, workout)).map(({ day }) => dayNumber(day));
  return found.filter(({ day }) => lifted.some(other => Math.abs(dayNumber(day) - other) <= 10));
}

// Pilates twice a week is the training of someone who does nothing else. Ten minutes of stretching isn't, and next to lifting it's extra.
const fullClass = /\b(?:yoga|pilates|barre|tai chi|qi ?gong)\b/i;
const danceClass = /\b(?:zumba|ballet|danc(?:e|ing)|aerobics)\b/i;
const alsoLifts = /\b(?:gym|lift(?:s|ing)?|weights|weight training|strength|muscles?|barbells?|dumbbells?|bench|squats?|deadlifts?|pull[- ]?ups?|push[- ]?ups?|hypertrophy|bulk\w*|handstand|splits)\b/i;
const besideIt = /\b(?:not|no|hate|don't like|instead of|rather than|quit|stop|besides|next to|alongside|on top of|as well as|for my|in addition to|injured (?:in|at|doing))(?: (?:my|the|doing|going to|weekly|daily|any))*\s*$/i;
// Someone whose goal is Pilates wants their Pilates planned, and not bench presses on every day without a class.
export function classGoal(state) {
  const live = liveGoals(state).filter(({ plan }) => !plan.foodOnly);
  if (!live.length || state.log.program.length) return null;
  const found = live.map(({ text, plan }) => {
    if (plan.cardio || plan.practice || plan.targetLift || plan.hyrox || plan.event || alsoLifts.test(text)) return null;
    const said = text.match(fullClass) ?? text.match(danceClass);
    return said && !besideIt.test(text.slice(0, said.index).replace(/’/g, "'")) ? said[0] : null;
  });
  if (found.includes(null)) return null;
  // Once they lift as well, both are planned.
  const last = state.log.workouts.at(-1)?.day;
  if (state.log.workouts.some(workout => dayNumber(last) - dayNumber(workout.day) <= 14 && workout.exercises.some(isStrength) && !isSmall(state, workout))) return null;
  const name = found[0].toLowerCase();
  return /^danc/.test(name) ? 'Dancing' : name[0].toUpperCase() + name.slice(1);
}

function onlyClasses(state) {
  const { workouts } = state.log;
  const found = workouts.filter(({ exercises }) => exercises.length && exercises.every(({ name }) => gentleClass.test(name)) && exercises.some(({ name }) => fullClass.test(name))
    && exercises.reduce((all, { sets }) => all + sets.reduce((sum, { seconds }) => sum + (seconds ?? 0), 0), 0) >= 25 * 60);
  // A class or two in the first days doesn't say they'll never lift, unless classes are the goal.
  const meant = liveGoals(state).some(({ text }) => fullClass.test(text));
  if (!found.length || state.log.program.length || !(meant || dayNumber(found.at(-1).day) - dayNumber(found[0].day) >= 7)) return new Set();
  const other = workouts.filter(workout => workout.exercises.some(exercise => !gentleClass.test(exercise.name) && !daily.test(exercise.name) && !commute.test(exercise.name) && cardioKind(exercise.name) !== 'walking') && !isSmall(state, workout)).map(({ day }) => dayNumber(day));
  return new Set(found.filter(({ day }) => !other.some(at => Math.abs(dayNumber(day) - at) <= 10)));
}

// A few unloaded exercises for a sore knee, a daily plank, or a push-up challenge. Good for them, but it isn't the session of the day.
const smallMove = /\b(?:planks?|crunch(?:es)?|sit[- ]?ups?|clam ?shells?|glute bridges?|bird[- ]?dogs?|dead ?bugs?|(?:calf|heel|toe|leg|knee|straight[- ]leg) raises?|pull[- ]?aparts?|(?:external|internal) rotations?|rotator cuff|wall (?:slides?|angels?|sits?)|chin tucks?|scapula\w*|shoulder blades?|hip (?:abductions?|circles?|openers?)|monster walks?|(?:lateral|side) band walks?|quad sets?|heel slides?|ankle circles?|nordic curls?|eccentric (?:heel|calf)\w*|hollow|superman\w*|cat[- ]cow|neck (?:curls?|exercises?|isometrics?)|wrist curls?|finger extensions?|towel (?:curls?|scrunches))\b/i;
const unloaded = ({ sets }) => sets.every(({ weight }) => !weight);
// Five sets of pull-ups are training for someone who does nothing else that day or week. Next to real sessions, or every day, they're a habit.
function enoughWork(state, { day, exercises }) {
  const sets = exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
  if (sets < (exercises.length === 1 && !smallMove.test(exercises[0].name) ? 4 : 12)) return false;
  const at = dayNumber(day);
  const near = state.log.workouts.filter(other => Math.abs(dayNumber(other.day) - at) <= 10);
  const keys = exercises.map(({ name }) => exerciseKey(name));
  const sameDays = new Set(near.filter(other => Math.abs(dayNumber(other.day) - at) <= 3 && other.exercises.some(({ name }) => keys.includes(exerciseKey(name)))).map(other => other.day));
  return sameDays.size < 5 && !near.some(other => other.exercises.length > 3 || other.exercises.some(exercise => isStrength(exercise) && !unloaded(exercise)));
}
function isSmall(state, { day, title, exercises }) {
  if (generatedTitles.includes(title) || exercises.length > 3 || !exercises.every(unloaded) || exercises.some(({ name }) => cardioKind(name))) return false;
  if (!exercises.every(({ name }) => smallMove.test(name)) && !(exercises.length === 1 && bodyweightMoves.test(exercises[0].name))) return false;
  if (enoughWork(state, { day, exercises })) return false;
  const keys = new Set(exercises.map(({ name }) => exerciseKey(name)));
  // Unless it's what their own program or their goal is about.
  if (liveGoals(state).some(({ plan }) => [plan.targetLift, ...(plan.moreLifts ?? [])].some(lift => lift && keys.has(exerciseKey(lift.exercise))))) return false;
  return !(state.log.program[0]?.sessions ?? []).some(session => session.name === title || session.exercises.filter(({ name }) => keys.has(exerciseKey(name))).length * 2 >= session.exercises.length);
}

// With small, those exercises stay in, for counting how much each muscle did.
export function gymOnly(state, { small = false } = {}) {
  const practice = practiceKeys(state);
  const goals = liveGoals(state).flatMap(({ plan }) => (plan.cardio ? [exerciseKey(plan.cardio.activity)] : []));
  const walks = liveGoals(state).some(({ plan }) => /walk|hik|run|jog|step/i.test(plan.cardio?.activity ?? ''));
  const goalKinds = liveGoals(state).map(({ plan }) => plan.cardio).filter(Boolean);
  const inTheirProgram = (state.log.program[0]?.sessions ?? []).some(({ exercises }) => exercises.some(({ name }) => cardioKind(name) === 'cycling'));
  const cycling = goalKinds.filter(({ activity }) => cardioKind(activity) === 'cycling');
  const plannedRides = Math.max(0, ...cycling.map(({ days }) => days ?? state.details.workoutDays ?? 3));
  const commutes = inTheirProgram ? new Set() : rides(state.log.workouts, plannedRides);
  const wanted = name => goals.includes(exerciseKey(name));
  // The ride to work isn't one of the rides for their goal, however they called the exercise.
  const byTitle = ({ title, exercises }) => Boolean(title) && (commute.test(title) || /^\W*(?:to|from|back from|to and from) (?:the |my )?(?:work|school|uni\w*|college|office)\b/i.test(title))
    && exercises.every(({ name }) => cardioKind(name) === 'cycling' || (cardioKind(name) === 'walking' && !goals.length));
  const little = new Set([...(small ? [] : state.log.workouts.filter(workout => isSmall(state, workout))), ...classes(state).filter(({ exercises }) => !exercises.some(({ name }) => wanted(name)))]);
  const side = name => !goals.includes(exerciseKey(name)) && (gentleClass.test(name) || daily.test(name) || commute.test(name) || (!walks && cardioKind(name) === 'walking'));
  if (!practice.size && !sports(state).length && !state.log.workouts.some(workout => byTitle(workout) || workout.exercises.some(({ name }) => side(name)) || commutes.size || little.size)) return state;
  const classesOnly = onlyClasses(state);
  const extra = ({ name }) => side(name) || practice.has(exerciseKey(name)) || (!goals.includes(exerciseKey(name)) && Boolean(sportNamed(state, name)));
  // A run in their own program is part of that session, even when running is also their sport.
  const sessions = state.log.program[0]?.sessions ?? [];
  const inProgram = ({ title }, { name }) => Boolean(title) && sessions.some(session => session.name === title && session.exercises.some(entry => exerciseKey(entry.name) === exerciseKey(name)));
  const workouts = state.log.workouts.flatMap(workout => {
    if (classesOnly.has(workout)) return [workout];
    if (little.has(workout) || commutes.has(workout) || byTitle(workout)) return [];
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
    const sick = (state.log.breaks ?? []).findLast(({ kind, until }) => kind === 'sick' && until < day && dayNumber(day) - dayNumber(until) <= 10);
    const ago = sick && dayNumber(day) - dayNumber(sick.until);
    if (sick) {
      return { type: 'event', event: phase.event, afterSick: sick.until, why: 'Today is the day: “' + phase.event.goal + '”. But they were sick until ' + (ago === 1 ? 'yesterday' : ago + ' days ago') + ', so ask first how they feel. With any fever, cough, chest pain, racing pulse, or aching left, or a fever in the last week, they shouldn’t start: racing on a virus can harm the heart. If it’s all gone and an easy session felt normal, they can start without a target time, clearly slower than planned, and stop for chest pain, dizziness, or a pounding heart. Not starting is a good decision, and there will be another one.' };
    }
    // Standing at the start after a few short runs, “start easier than feels right” isn't enough.
    const { cardio } = state.goals.find(goal => goal.text === phase.event.goal && goal.plan.by === day)?.plan ?? {};
    const reach = cardio?.distanceKm >= 5 ? reachOf(state.log.workouts, cardio.activity, day, 70) : null;
    const far = reach?.sessions ? reach.km || reach.guess : 0;
    if (far && far < cardio.distanceKm * (cardio.distanceKm >= 15 ? 0.45 : 0.4)) {
      return { type: 'event', event: phase.event, notReady: true, why: 'Today is the day: “' + phase.event.goal + '”. Be honest before the start: the longest one logged is about ' + Math.round(far * 10) / 10 + ' km, and today is ' + cardio.distanceKm + ' km. Ask if they’ve done more that isn’t saved. If not, a shorter distance at the same event is the best choice. If they still want to start, then without a target time, with walking breaks from the first kilometres instead of when they’re tired, and stopping for pain that changes how they move, dizziness, or chest pain. Stopping early or not starting is a good decision, and a later race can be planned today.' };
    }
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
