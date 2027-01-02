import { randomUUID } from 'node:crypto';
import { dietBreakOn, restFor, sickFor } from './breaks.mjs';
import { coachNow } from './clock.mjs';
import { dietBreakNote } from './diet-break.mjs';
import { fastingField, fastingNotices, validFasting } from './fasting.mjs';
import { countsFood, foodGuide } from './food-guide.mjs';
import { isDeepStrictEqual } from 'node:util';
import { dietTypes } from './allergies.mjs';
import { adviceFirst, bodyIn, bodyTypes, bumpIn, canBeCleared, conditionOf, conditionTypes, illnessIn, isSeriousInjury, isUrgentNeck, holdsFood, inCast, passingIn, readCondition, stopsTraining, trainingCare, unfit, warningIn } from './conditions.mjs';
import { cardioBurn } from './burn.mjs';
import { aboutOthers, focusArea, focusAreas, milestoneDates, needsCare, notMine, readPlan } from './goal.js';
import { capForAll, capIn, capNotes } from './weight-cap.mjs';
import { doctorNotes, movesIn, restIn, timeIsUp } from './doctor-says.mjs';
import { allowedMoves, calorieTarget, whyNoTarget, dayKey, exerciseKey, isUnderweight, jointGroups, movementGroups as broadGroups, proteinTarget } from './planner.js';
import { saveSore, soreMuscles, soreNote } from './soreness.mjs';
import { followAge, validAge } from './ages.mjs';
import { needsShare } from './real-needs.mjs';
import { saveHealed, storedHealed } from './healed.mjs';
import { bodyAreas, choice, date, flag, integer, list, isRecord as record, number, object, problem, string, text, tool } from './schema.mjs';
import { convert, dayFromNumber, dayNumber, weekdayOf, weekdays } from './progress.js';
import { datePassed, doneWords, weightGoalDone } from './goal-weight.mjs';
import { unlikely } from './first-weights.mjs';

const activities = { seated: '1.2', light: '1.4', active: '1.6', 'very active': '1.75' };
const movementGroups = { ...broadGroups, ...jointGroups };
const groups = Object.keys(movementGroups);
// Joints that have a group of their own.
const joint = /^(?:elbow|wrist|hip|ankle|foot)$/;
const limitTypes = ['injury', 'movement', 'health', 'condition', 'underweight'];
const careTypes = [null, 'young', 'medical', 'eating'];

const detailFields = {
  age: integer(1, 120), height: number(30, 300), weight: number(1, 750),
  sex: choice(['female', 'male']), activity: choice(Object.keys(activities)), workoutDays: integer(1, 7),
};
const sport = object({ name: text(60), weekdays: list(choice(weekdays), 1, 7), minutes: integer(5, 600), hard: flag, legs: flag }, ['name', 'weekdays', 'hard', 'legs']);
// These are only asked about when they come up, and saving one replaces the whole list. An empty list removes it.
const listFields = {
  trainingDays: { ...list(choice(weekdays), 0, 7), description: 'The weekdays they can train, only if they named days.' },
  avoid: { ...list(text(80), 0, 30), description: 'Exercises they never want, such as leg press. For pain or injuries use report_limit instead.' },
  allergies: { ...list(text(60), 0, 20), description: 'Foods they’re allergic to or can’t tolerate, one each in plain English, such as peanuts, milk, or gluten. Not dislikes.' },
  diet: { ...list(choice(dietTypes), 0, 5), description: 'How they eat by choice or faith. Many vegetarians in India skip eggs too, so add no eggs when they do.' },
  cannotUse: { ...list(choice(bodyTypes), 0, 4), description: 'What they can’t use for training because of a lasting disability, in their own words first: legs (such as a wheelchair user), one leg, one arm, or standing (can use the legs, but not standing up). Not for injuries.' },
  sports: { ...list(sport, 0, 8), description: 'Regular matches, team training, or classes next to the gym. hard means it tires them out, and legs means it works the legs. Log them under the same name.' },
};
const extraFields = {
  birthday: { ...date, description: 'Their date of birth, only if they give it. Their age then follows it. Without it, the age goes up a year after it was saved.' },
  sessionMinutes: { ...integer(0, 240), description: 'How long a gym session usually lasts for them, in minutes. Sessions planned here then fill it. 0 removes it. For one day only, use minutes in get_today.' },
  dayStartsAt: { ...integer(0, 15), description: 'The hour their day begins, 4 unless they work nights. For someone who sleeps until 14:00 it could be 12. Everything before that hour counts for the day before.' },
  distanceUnit: { ...choice(['km', 'miles']), description: 'miles when they think in miles. Distances then come back in miles, and you can give distanceMiles instead of distanceKm.' },
  countsFood: { ...flag, description: 'False when they want to eat better without counting calories or protein. Guidance is then in hand sizes.' },
  cycleCalories: { ...integer(0, 600), description: 'For people who want to eat more on training days than on rest days: how many kcal more. The week stays the same on average. 0 turns it off.' },
  breastfeeding: { ...choice(['fully', 'partly', 'no']), description: 'fully when the baby gets only breast milk, partly with formula or solid food as well. Adds the food it takes. Save no when they stop.' },
  split: { ...choice(['full body', 'upper lower', 'push pull legs', 'body parts']), description: 'How they like to divide the week, only if they said so. Without it, up to three gym days are full body, four and five are upper and lower, and six are push, pull, and legs.' },
  knownLifts: { ...list(object({ exercise: text(80), weight: number(0, 1000), unit: choice(['kg', 'lb']), reps: integer(1, 30), monthsAgo: integer(0, 600) }, ['exercise', 'weight', 'unit']), 1, 12),
    description: 'What they say they can lift, or once could, before it’s in the log, such as benching 100 kg. reps is 1 for a max. Add monthsAgo when it was a while ago. First weights are worked out from it. Each one is added to the ones before; weight 0 removes it.' },
  fasting: fastingField,
  foodTargets: { ...object({ calories: integer(600, 7000), restDayCalories: integer(600, 7000), proteinGrams: integer(20, 400), carbsGrams: integer(0, 1000), fatGrams: integer(10, 400), from: choice(['dietitian', 'doctor', 'own']) }),
    description: 'Daily numbers they already have, from a dietitian or doctor, or their own choice, instead of the estimate. Give from, and only the numbers they gave. With restDayCalories, calories is for training days. An empty object goes back to the estimate.' },
};
const targetFields = { steps: integer(1000, 40_000), waterMl: integer(500, 5000), sleepHours: number(5, 12) };
const dailyTargets = { ...object(targetFields), description: 'Daily targets for steps, water in ml, or sleep, only if they want them. An empty object removes them.' };
const liftGoal = { type: 'object', properties: { exercise: string, weight: { type: 'number' }, unit: choice(['kg', 'lb']), reps: { type: 'number' } }, required: ['exercise', 'weight', 'unit'] };
const planFields = {
  reason: { type: 'string' }, calories: { type: 'number', description: 'Percent above or below maintenance, from -20 to 15, such as -15 to lose fat. Never kcal.' }, protein: { type: 'number' }, sets: { type: 'number' },
  reps: { type: 'array', items: { type: 'number' } }, rest: { type: 'number' },
  focus: { type: 'array', items: string, description: 'Up to three muscles to train more: ' + focusAreas.join(', ') + '.' }, equipment: string, experience: string, track: string,
  habits: { type: 'array', items: string }, by: { type: ['string', 'null'], description: 'Target date, like 2027-06-01. Milestones are only kept when there is one.' },
  milestones: { type: 'array', items: string },
  cardio: { type: ['object', 'null'], description: 'For goals like running 5 km. The activity, with the distance or time they want to reach. When any machine or activity will do, use Cardio with minutes.',
    properties: { activity: string, distanceKm: { type: 'number' }, distanceMiles: { type: 'number' }, minutes: { type: 'number' }, days: { type: 'number', description: 'Days a week for it, only if they said so. The rest of workoutDays goes to strength.' }, climbM: { type: 'number', description: 'For hikes: metres of climbing on the hardest day.' }, packKg: { type: 'number', description: 'For hikes: the backpack in kg.' } }, required: ['activity'] },
  targetLift: { ...liftGoal, type: ['object', 'null'], description: 'For goals like benching 100 kg. reps is 1 unless they say otherwise. For bodyweight goals, such as a first pull-up or 20 push-ups, weight is 0 and reps is the goal. The sessions then train it.' },
  moreLifts: { type: 'array', items: liftGoal, description: 'More lifts for the same goal, such as bench and deadlift next to the squat for a powerlifting meet.' },
  foodOnly: { type: 'boolean', description: 'True when they only want help with food and no training. No sessions come up then.' },
  targetWeight: { type: ['number', 'null'], description: 'The body weight they want to reach, in kg.' },
  practice: { type: ['object', 'null'], description: 'Exercises you choose for a goal that lifting or cardio doesn’t cover, such as a handstand, touching their toes, posture, or jumping higher. days is weekly. Give each move seconds for holds, or reps. first does it before lifting, for skills and jumps. only means no gym sessions at all.',
    properties: {
      days: { type: 'number' }, first: flag, only: flag,
      moves: { type: 'array', items: { type: 'object', properties: { name: string, sets: { type: 'number' }, seconds: { type: 'number' }, reps: { type: 'array', items: { type: 'number' } }, perSide: flag }, required: ['name'] } },
    }, required: ['moves'] },
  measure: { type: ['object', 'null'], description: 'A number that shows progress when lifts, distance, and body weight don’t, such as fingertips to floor in cm with target 0 and lessIsBetter. Save new ones with log_result.',
    properties: { name: string, unit: string, target: { type: 'number' }, lessIsBetter: flag }, required: ['name', 'unit'] },
  phases: { type: 'array', description: 'When food changes on dates, such as gaining until May and then losing fat: each part in order with until (its last day) and calories in percent. The last one can leave out until. The food follows by itself.', items: { type: 'object', properties: { until: string, calories: { type: 'number' } }, required: ['calories'] } },
  hyrox: { type: 'boolean', description: 'True when they train for Hyrox or a similar race of runs and stations. Half of the gym days then practise the stations. Add cardio Running with 8 km as well, and event with the date.' },
  event: { type: 'boolean', description: 'True when by is a race, match, or competition. Training then gets lighter before it and stops on the day.' },
};

export const coachingTools = [
  tool('save_details', 'Save details the user gave. Height is in cm, weight is in kg, and workoutDays is weekly gym or goal sessions, without sports. Saving a list or dailyTargets replaces it.', object({ ...detailFields, ...listFields, ...extraFields, dailyTargets, sure: { ...flag, description: 'Only after a check, when they confirm that an unusual age, height, or weight is right.' } })),
  tool('save_goal', 'After the user approves the goal and plan, save their own words in text. Supply goalId to revise an existing goal. Set alongside when they want this next to their current goal; otherwise a new goal replaces it.',
    object({ text: string, goalId: string, plan: object(planFields), alongside: flag }, ['text', 'plan'])),
  tool('set_active_goals', 'Choose which saved goals count now, up to three, after the user agrees. The first one leads: it sets food, sets, and reps. The others add their focus, cardio, habits, and milestones. Goals left out are kept, but paused.',
    object({ goalIds: list(string, 1, 3) }, ['goalIds'])),
  tool('finish_goal', 'Close a goal once the user agrees: reached, or stopped if they no longer want it. It stays in their history. goalId is the main goal unless given. Then ask what’s next.',
    object({ goalId: string, result: choice(['reached', 'stopped']), note: text(300) }, ['result'])),
  tool('report_limit', 'Record a limit immediately with the user’s exact words. Injury pauses training, and is right for anything broken, dislocated, or torn. health also holds food, for pregnancy, a miscarriage, fertility treatment, eating disorders, diabetes, or kidney or heart disease. condition is for anything else that affects training only, such as high blood pressure, a past heart attack, fainting, recent surgery, weak bones, a hernia, asthma, or weight-loss medicine. For both, name the condition. movement is for something to train around, such as a sore elbow; the area alone is enough. Supply any affected movement groups, and for pain the body area and the exercise that caused it, if known.',
    object({
      text: string, kind: choice(limitTypes), blockedGroups: { type: 'array', items: choice(groups) }, area: choice(bodyAreas), exercise: string, condition: choice(conditionTypes),
    }, ['text', 'kind'])),
  tool('clear_limit', 'Clear one limit by ID. Quote the user’s own explicit request to clear it or resume the affected activity.',
    object({ limitId: string, text: string }, ['limitId', 'text']), true),
  tool('undo_last_change', 'Undo the most recent saved change. For a safety limit, quote the user’s explicit request to lift it.',
    object({ text: string }), true),
];

const nonempty = value => typeof value === 'string' && Boolean(value.trim());
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const only = (value, keys) => record(value) && Object.keys(value).every(key => keys.includes(key));
const validGroups = value => Array.isArray(value) && value.every(group => groups.includes(group));
const detailsMatch = (value, field) => field.enum ? field.enum.includes(value)
  : Number.isFinite(value) && value >= field.minimum && value <= field.maximum &&
    (field.type !== 'integer' || Number.isInteger(value));
const validDetails = ({ ageOn, ...details }) => (ageOn === undefined || day(ageOn)) && only(details, Object.keys({ ...detailFields, ...listFields, ...extraFields, dailyTargets })) &&
  Object.entries(details).every(([key, value]) => (key === 'dailyTargets' ? !problem(dailyTargets, value) : extraFields[key] ? !problem(extraFields[key], value) && (key !== 'fasting' || !Object.keys(value).length || validFasting(value)) : listFields[key] ? !problem(listFields[key], value) : detailsMatch(value, detailFields[key])));

// A hard match or class is the training for that day.
export const gymDays = ({ trainingDays = weekdays, sports = [] }) => trainingDays.filter(name => !sports.some(({ hard, weekdays: on }) => hard && on.includes(name)));

export function emptyState(facts = []) {
  return { facts, details: {}, goals: [], activeGoalId: null, alsoActive: [], limits: [] };
}

export function validState(state) {
  const goalVersion = goal => record(goal) && nonempty(goal.text) && record(goal.plan);
  return only(state, Object.keys(emptyState())) && Array.isArray(state.facts) &&
    state.facts.every(fact => typeof fact === 'string') && validDetails(state.details) &&
    Array.isArray(state.goals) && state.goals.every(goal => goalVersion(goal) && nonempty(goal.id) && day(goal.startedOn) &&
      Array.isArray(goal.revisions) && goal.revisions.every(goalVersion) &&
      (goal.finished === undefined || (record(goal.finished) && day(goal.finished.day) && ['reached', 'stopped'].includes(goal.finished.result)))) &&
    (state.activeGoalId === null || state.goals.some(goal => goal.id === state.activeGoalId)) &&
    Array.isArray(state.alsoActive) && new Set([state.activeGoalId, ...state.alsoActive]).size === state.alsoActive.length + 1 &&
    state.alsoActive.every(id => state.goals.some(goal => goal.id === id)) &&
    Array.isArray(state.limits) && state.limits.every(limit => record(limit) && nonempty(limit.id) &&
      nonempty(limit.text) && day(limit.reportedOn) && limitTypes.includes(limit.kind) && careTypes.includes(limit.care) && validGroups(limit.blockedGroups) &&
      (limit.condition === undefined || conditionTypes.includes(limit.condition)));
}

function restrictions({ details, limits }) {
  return {
    trainingPaused: limits.some(limit => limit.kind === 'injury' || stopsTraining(limit)),
    // Trains, but carefully: weights stay where they are and every set stops early.
    careful: trainingCare(limits).careful,
    blockedGroups: [...new Set(limits.flatMap(limit => limit.blockedGroups))],
    foodHold: details.age < 18 || limits.some(limit => limit.kind === 'health'),
    underweight: isUnderweight(details) || limits.some(limit => limit.kind === 'underweight'),
    reports: limits,
  };
}

// The movement groups an exercise belongs to, so pain during dips also covers other pressing.
// Only the broad ones: a squat that hurt a knee says nothing about hips or feet.
export const groupsFor = name => Object.keys(broadGroups).filter(group => allowedMoves([{ name }], [group]).removed.length);

const activeGoal = state => state.goals.find(goal => goal.id === state.activeGoalId);

// The main goal first, then any goals running next to it.
export const liveGoals = state => [state.activeGoalId, ...state.alsoActive].map(id => state.goals.find(goal => goal.id === id)).filter(Boolean);

function safePlan(raw, limits, details) {
  const plan = readPlan(raw);
  // A target below the healthy range, or any target while food is on hold, isn't one to coach towards.
  const tooLow = limits.underweight ? plan.targetWeight < details.weight : isUnderweight({ ...details, weight: plan.targetWeight });
  if (plan.targetWeight && (limits.foodHold || tooLow)) delete plan.targetWeight;
  if (limits.foodHold || (limits.underweight && plan.calories < 0)) plan.calories = 0;
  // The same goes for a smaller waist or eating less under another name.
  if (plan.measure?.lessIsBetter && (limits.foodHold || limits.underweight) && /\b(?:weight|waist|hips?|belly|fat|bmi|calor\w*|kcal|kg|lbs?|size)\b/i.test(plan.measure.name + ' ' + plan.measure.unit)) delete plan.measure;
  return plan;
}

// Weigh-ins and meals from before a food change say nothing about the new target.
// Healthy, but close to the lowest healthy weight.
const isLean = ({ height, weight }, under = 20) => height > 0 && weight > 0 && !isUnderweight({ height, weight }) && weight / (height / 100) ** 2 < under;

export function setPlan(goal, plan) {
  if (goal.plan.calories !== plan.calories) goal.foodSince = dayKey(coachNow());
  if (plan.calories < 0) goal.dietSince ??= goal.plan.calories < 0 ? goal.startedOn : dayKey(coachNow());
  else delete goal.dietSince;
  goal.plan = plan;
}

// When a goal has parts, such as more food until May and less after it, the calories follow the date.
export function followPhases(state, today = dayKey(coachNow())) {
  followAge(state, today);
  for (const goal of liveGoals(state)) {
    const { phases } = goal.plan;
    if (!phases) { delete goal.phase; continue; }
    const found = phases.findIndex(({ until }) => !until || until >= today);
    const now = found === -1 ? phases.length - 1 : found;
    if (goal.phase === now) continue;
    const since = now ? dayFromNumber(dayNumber(phases[now - 1].until) + 1) : goal.startedOn;
    const { foodSince, dietSince, plan } = goal;
    setPlan(goal, safePlan({ ...plan, calories: phases[now].calories }, restrictions(state), state.details));
    goal.phase = now;
    if (plan.calories !== goal.plan.calories) {
      goal.foodSince = since > goal.startedOn ? since : foodSince ?? goal.startedOn;
      if (goal.plan.calories < 0) goal.dietSince = plan.calories < 0 ? dietSince ?? since : since;
    }
  }
}

export function enforcePlan(state) {
  followPhases(state);
  for (const goal of liveGoals(state)) setPlan(goal, safePlan(goal.plan, restrictions(state), state.details));
}

// Someone who only wants help with food gets no sessions, unless they follow a program anyway.
export const foodOnly = state => { const live = liveGoals(state); return live.length > 0 && live.every(({ plan }) => plan.foodOnly) && !state.log?.program?.length; };

// Everything the live goals ask for in one plan. The main goal decides wherever they can't both be true.
function mergedPlan(state, limits) {
  const [plan, ...others] = liveGoals(state).map(goal => safePlan(goal.plan, limits, state.details));
  if (!plan) return null;
  const add = key => [...new Set([plan, ...others].flatMap(each => each[key]))];
  const first = key => { const found = [plan, ...others].find(each => each[key]); return found ? { [key]: found[key] } : {}; };
  // Someone training for two sports needs days for both.
  const cardios = [plan, ...others].flatMap(({ cardio }) => cardio ?? []).filter(({ activity }, index, all) => all.findIndex(other => exerciseKey(other.activity) === exerciseKey(activity)) === index);
  return others.length ? {
    ...plan, protein: Math.max(plan.protein, ...others.map(({ protein }) => protein)), focus: add('focus').slice(0, 4), habits: add('habits'),
    ...first('cardio'), ...first('hyrox'), ...(cardios.length > 1 ? { cardios } : {}), ...first('targetLift'), ...first('targetWeight'),
  } : plan;
}

export const isChild = ({ age }) => age < 16;
const youngNotice = ({ age }) => 'They’re ' + age + '. ' + (age < 13 ? 'At this age a parent should be part of this conversation. ' : 'Ask if a parent knows about the plan. ')
  + (isChild({ age }) ? 'Lifting is safe and good for them with a coach, trainer, or parent who knows the exercises there. Good form comes before weight: sets of 10 to 15 that always look clean, never to failure, two or three days a week with a day between, and never testing the most they can lift.'
    : 'Good form comes before weight, and someone should be there for heavy lifts.') + ' Sport and play count too.';

// Numbers from a dietitian or doctor count even while food is on hold. Their own ones don't.
export function ownTargets(state) {
  const { from, ...numbers } = state.details.foodTargets ?? {};
  if (!from || hidesNumbers(state)) return null;
  const prescribed = from !== 'own';
  const { foodHold, underweight } = restrictions(state);
  if (!prescribed && (foodHold || underweight)) return null;
  return { ...numbers, from, prescribed };
}
function checkTargets({ foodTargets, sex }) {
  if (!foodTargets || !Object.keys(foodTargets).length) return;
  const { from, calories, restDayCalories, proteinGrams = 0, carbsGrams = 0, fatGrams = 0 } = foodTargets;
  if (!from || Object.keys(foodTargets).length < 2) throw new Error('foodTargets needs at least one number, and from: dietitian, doctor, or own.');
  const least = sex === 'female' ? 1200 : 1500;
  if (restDayCalories && !calories) throw new Error('With restDayCalories, give calories for the training days too.');
  if (from === 'own' && restDayCalories < least) throw new Error(restDayCalories + ' kcal is less than anyone should eat without a doctor, on rest days too. Offer at least ' + least + '.');
  if (from === 'own' && calories < least) throw new Error(calories + ' kcal a day is less than anyone should eat without a doctor. Explain that kindly, and offer at least ' + least + ' or the estimate. If a doctor or dietitian gave them this number, save who.');
  const sum = 4 * proteinGrams + 4 * carbsGrams + 9 * fatGrams;
  if (calories && sum > calories * 1.15) throw new Error('The protein, carbs, and fat add up to about ' + Math.round(sum) + ' kcal, more than ' + calories + '. Check the numbers with them.');
}

const restricting = /\b(?:skip\w*|fast(?:s|ed|ing)?|starv\w*|deficit|diet\w*|calories?|kcal|carbs?|cut\w*|los(?:e|ing)|lost|less|smaller|weigh\w*)\b/i;

// Calorie counts and weight trends can do harm to someone with an eating disorder.
export const hidesNumbers = state => state.limits.some(({ care }) => care === 'eating');
export const hiddenNumbers = 'Food and weight numbers are hidden because of a reported eating disorder. Keep the conversation away from them.';

// The shape the shared planner and check-in code expect.
// When practice is all they want, its days are the plan for the week.
function practiceDays(state) {
  const plans = liveGoals(state).filter(({ plan }) => !plan.foodOnly).map(({ plan }) => plan.practice);
  return plans.length && plans.every(practice => practice?.only) ? Math.max(...plans.map(({ days }) => days)) : null;
}

export function coachProfile(state) {
  const goal = activeGoal(state);
  const limits = restrictions(state);
  const { details } = state;
  const today = dayKey(coachNow());
  const numbers = ownTargets(state);
  const plan = mergedPlan(state, limits);
  // Feeding a baby takes energy, and eating far too little can cost milk.
  const feeding = { fully: 400, partly: 200 }[details.breastfeeding] ?? 0;
  // The same for someone who has little left to lose.
  const lean = isLean(details);
  if ((feeding || lean) && plan?.calories < -10) plan.calories = -10;
  const least = plan?.calories < 0 && isLean(details, 19);
  if (least) plan.calories = 0;
  // Clearly past the weight they wanted, the diet stops by itself until they say what's next.
  const done = hidesNumbers(state) ? null : weightGoalDone(goal, state.log?.weights, coachNow());
  if (done?.past && plan.calories) plan.calories = 0;
  const days = Math.min(7, details.workoutDays ?? 3);
  const average = numbers?.calories && numbers.restDayCalories ? Math.round((numbers.calories * days + numbers.restDayCalories * (7 - days)) / 7) : numbers?.calories;
  const off = plan?.calories < 0 ? dietBreakOn(state, today) : null;
  if (off) plan.calories = 0;
  // Before about 16, more reps with less weight teach the movements and are easier on growing bones.
  if (plan && isChild(details)) Object.assign(plan, { reps: [10, 15], sets: Math.min(plan.sets, 3) });
  // Weigh-ins from the diet say nothing about the break, and the other way round.
  const turns = (state.log?.breaks ?? []).filter(({ kind, from }) => kind === 'diet' && from <= today).map(({ from, until }) => (until < today ? dayFromNumber(dayNumber(until) + 1) : from));
  return {
    ...details, goal: goal?.text ?? '', goalStarted: goal?.startedOn, plan, cardioIsMain: Boolean(goal?.plan.cardio),
    workoutDays: Math.min(practiceDays(state) ?? details.workoutDays ?? 3, Math.max(1, gymDays(details).length)), equation: details.sex, activity: activities[details.activity],
    // A break from the diet means eating at maintenance, whatever number they diet with.
    calorieOverride: (off && !numbers?.prescribed ? '' : average) ?? '', ...(numbers?.prescribed ? { prescribed: true } : {}), ...(numbers?.proteinGrams ? { proteinOverride: numbers.proteinGrams } : {}), extraBurn: cardioBurn(state, today, activities[details.activity]) + feeding, ...(feeding ? { feeding, leastCalories: 1800 } : {}), ...(feeding || lean ? { smallDiet: true } : {}), ...(least ? { dietDone: true } : {}), ...(done ? { goalWeight: done } : {}),
    ...(needsShare(state) === 1 ? {} : { needsShare: needsShare(state) }), foodHold: limits.foodHold, foodSince: [goal?.foodSince ?? '', ...turns].sort().at(-1), paused: limits.trainingPaused, blockedGroups: limits.blockedGroups,
  };
}

// More food on training days and less on the others, with the same week. Null when every day is the same.
function dayFood(state, average, own, day) {
  const { cycleCalories, workoutDays = 3, trainingDays, sex } = state.details;
  if (!average || (!own?.restDayCalories && !cycleCalories) || workoutDays >= 7) return null;
  const round = value => Math.round(value / 50) * 50;
  const rest = own?.restDayCalories ?? Math.max(round(average - cycleCalories * workoutDays / 7), Math.min(average, sex === 'female' ? 1200 : 1500));
  const training = own?.restDayCalories ? own.calories : round(average + (average - rest) * (7 - workoutDays) / workoutDays);
  const trains = Boolean(state.log?.workouts.some(workout => workout.day === day)) || (Boolean(trainingDays) && gymDays(state.details).includes(weekdayOf(day)));
  return { calories: trains ? training : rest, today: trains ? 'training day' : 'rest day, or ' + training + ' if they train today', onTrainingDays: training, onRestDays: rest, weekAverage: average };
}

const waitForDoctor = ({ stopped }) => 'Training waits until a doctor has cleared them, because of: ' + stopped.join(', ') + '. Ask if that has happened.';
export const whyPaused = state => { const care = trainingCare(state.limits); return care.stopped.length ? waitForDoctor(care) : 'Training is paused because of a reported injury.'; };

export function coachingContext(state) {
  const goal = activeGoal(state);
  const limits = restrictions(state);
  const { details } = state;
  const profile = coachProfile(state);
  let { plan } = profile;
  const phased = goal?.plan.phases;
  let milestones = liveGoals(state).flatMap(live => milestoneDates(live.plan, live.startedOn));
  const food = calorieTarget(profile);
  const own = ownTargets(state);
  const targets = {
    calories: hidesNumbers(state) ? null : food?.calories ?? null,
    proteinGrams: hidesNumbers(state) || (limits.foodHold && !own?.proteinGrams) ? null : proteinTarget(profile),
    ...(own ? { from: own.from, ...(own.carbsGrams === undefined ? {} : { carbsGrams: own.carbsGrams }), ...(own.fatGrams ? { fatGrams: own.fatGrams } : {}) } : {}),
    ...(profile.extraBurn && !profile.calorieOverride && food && !hidesNumbers(state) ? { ...(profile.extraBurn > (profile.feeding ?? 0) ? { forTraining: profile.extraBurn - (profile.feeding ?? 0) } : {}), ...(profile.feeding ? { forBreastfeeding: profile.feeding } : {}) } : {}),
  };
  if (targets.calories) Object.assign(targets, dayFood(state, targets.calories, own, dayKey(coachNow())));
  if (profile.needsShare && targets.calories && !own?.calories) targets.realNeeds = { theyUse: Math.round(calorieTarget({ ...profile, leastCalories: 0, plan: { ...plan, calories: 0 } }).calories / 50) * 50, learnedOn: state.log.needs.at(-1).day };
  const guide = foodGuide(state, profile, targets.proteinGrams);
  const notices = [];
  if (own?.prescribed) notices.push('Their food numbers come from their ' + own.from + '. Follow them, never change them, and send questions about them back to the ' + own.from + '.');
  else if (details.foodTargets && !own && !hidesNumbers(state)) notices.push('Their own food numbers don’t count while the food limits apply.');
  if (details.age < 18) notices.push(youngNotice(details));
  if (state.limits.some(({ kind, care }) => kind === 'health' && care !== 'young')) notices.push('Food is held at maintenance. Follow any nutrition advice from your care team.');
  else if (limits.foodHold) notices.push('They’re still growing, so food stays at maintenance: regular meals and enough to eat. Don’t talk about calories or losing weight. If they worry about their weight, a parent and a doctor are the right people to ask.');
  const wantsChange = !profile.calorieOverride && Boolean(plan?.calories) && !limits.foodHold && !limits.underweight && !hidesNumbers(state);
  if (wantsChange && food?.lowest && plan.calories < 0) notices.push(food.lowest === 'as much as they use'
    ? 'They don’t use much more than ' + food.calories + ' kcal a day, so the target can’t go lower. More walking and lifting does the work here, not less food.'
    : 'The calorie target stops at ' + food.calories + ', because eating less than that without a doctor isn’t safe. Losing weight will be slow, and more walking helps more than less food.');
  if (wantsChange && !food && countsFood(state)) notices.push('There’s no calorie number yet: ' + whyNoTarget(profile) + ' Until then, use portions and the weight trend.');
  if (profile.feeding) notices.push('They’re breastfeeding, so the food target includes about ' + profile.feeding + ' kcal more a day, and it never goes under 1800. Losing about half a kilo a week at most is fine once feeding goes well. Drink when thirsty, feed or pump before training, and ask now and then if they still breastfeed.');
  if (profile.dietDone ? !limits.foodHold && !hidesNumbers(state) && !own?.prescribed : wantsChange && isLean(details) && plan.calories < 0) {
    const { height, weight } = details;
    notices.push('They’re already close to the lowest healthy weight for their height, which is about ' + Math.ceil(18.5 * (height / 100) ** 2) + ' kg, and they weigh ' + weight + ' kg. So ' + (profile.dietDone ? 'the diet is done, and the target is now what they use.' : 'the target is never more than 10% under what they use, and losing should stop well before that line.') + ' Say it once, kindly: keeping this weight, eating enough protein, and lifting changes how they look more than losing more. If food or weight is on their mind a lot, a doctor is the right person to talk to.');
  }
  if (profile.goalWeight && !limits.foodHold && !limits.underweight) notices.push(doneWords(profile.goalWeight));
  if (!limits.trainingPaused) notices.push(...datePassed(liveGoals(state), coachNow()));
  if (limits.underweight) notices.push('The calorie plan excludes a deficit because your weight is below the screening range or you reported being underweight.');
  const care = trainingCare(state.limits);
  if (care.stopped.length) notices.push(waitForDoctor(care));
  if (state.limits.some(({ kind }) => kind === 'injury')) notices.push('Training is paused until you clearly ask to resume.');
  notices.push(...doctorNotes(state.limits, dayKey(coachNow())));
  notices.push(...capNotes(state.limits, dayKey(coachNow()), (day, days) => dayFromNumber(dayNumber(day) + days)));
  if (care.tips.length) notices.push('Because of ' + care.names.join(' and ') + ': ' + care.tips.join(' '));
  if (phased && goal.phase < phased.length - 1 && !limits.foodHold && !hidesNumbers(state)) {
    const { until } = phased[goal.phase];
    const left = dayNumber(until) - dayNumber(dayKey(coachNow()));
    if (left <= 10 && left >= 0) notices.push('This part of the food plan ends on ' + until + '. After that it’s ' + (phased[goal.phase + 1].calories < 0 ? 'less food, to lose fat' : phased[goal.phase + 1].calories > 0 ? 'more food, to build' : 'eating to stay the same') + '. Tell them before it changes.');
  }
  notices.push(...fastingNotices(state, dayKey(coachNow())));
  if (limits.blockedGroups.length) notices.push('Avoid these movement groups: ' + limits.blockedGroups.map(group => movementGroups[group]).join(', ') + '.');

  // Free-text plan fields can contain exercise or diet instructions that the server cannot filter reliably.
  // A pause is temporary, so everything hides. Lasting limits keep habits and milestones, which are the goal itself.
  if (plan && limits.trainingPaused) {
    milestones = [];
    plan = { ...plan, reason: '', habits: [], sets: null, reps: null, rest: null, focus: [], ...(plan.cardio ? { cardio: null } : {}), ...(plan.cardios ? { cardios: null } : {}), ...(plan.targetLift ? { targetLift: null } : {}), ...(plan.moreLifts ? { moreLifts: null } : {}), ...(plan.practice ? { practice: null } : {}) };
    notices.push('Plan notes, habits, and milestones are hidden while training is paused.');
  } else if (plan && notices.length) {
    if (limits.foodHold || limits.underweight) {
      const safe = label => !restricting.test(label);
      const kept = { habits: plan.habits.filter(safe), milestones: milestones.filter(({ label }) => safe(label)) };
      if (kept.habits.length < plan.habits.length || kept.milestones.length < milestones.length) {
        notices.push('Habits or milestones about eating less or losing weight are hidden while food limits apply.');
      }
      milestones = kept.milestones;
      plan = { ...plan, reason: '', habits: kept.habits };
    }
    if (plan.habits.length || milestones.length) {
      notices.push('Check habits and milestones against these limits before suggesting them.');
    }
  }

  const why = !targets.calories && !food && !wantsChange && goal && countsFood(state) && !limits.foodHold && !limits.underweight && !hidesNumbers(state) ? whyNoTarget(profile) : '';
  if (/^the estimate/.test(why)) notices.push('There’s no calorie number for them: ' + why + ' That’s no problem. Go by portions, protein in every meal, and the weight trend. If their doctor or dietitian gave them a number, save it. Losing weight without trying is a reason to see a doctor.');

  return {
    facts: state.facts,
    details: Object.fromEntries(Object.entries(details).filter(([key]) => key !== 'ageOn')),
    goal: goal ? { id: goal.id, text: goal.text, startedOn: goal.startedOn, revisions: goal.revisions.map(revision => revision.text) } : null,
    goals: state.goals.map(({ id, text, finished }) => ({ id, text, ...(finished ? { finished } : {}) })),
    ...(state.alsoActive.length ? { alongside: liveGoals(state).slice(1).map(({ id, text, startedOn, plan: { practice, measure } }) => ({ id, text, startedOn, ...(practice && !limits.trainingPaused ? { practice } : {}), ...(measure ? { measure } : {}) })) } : {}),
    plan: plan && { ...plan, milestones }, ...dietBreakNote(state, dayKey(coachNow())), limits, targets: guide ? { ...targets, notForThem: 'They don’t count food, so don’t mention these numbers.' } : targets, ...(guide ? { foodGuide: guide } : {}), notices,
    missingDetails: Object.keys(detailFields).filter(key => !Object.hasOwn(details, key)),
  };
}

function addLimit(state, kind, text, blockedGroups = [], care = null, condition = null, area) {
  const existing = state.limits.find(limit => limit.kind === kind && limit.text === text && !(condition && limit.condition && limit.condition !== condition && (condition === 'told not to train' || limit.condition === 'told not to train')));
  if (existing) {
    existing.blockedGroups = [...new Set([...existing.blockedGroups, ...blockedGroups])];
    if (condition) existing.condition = condition;
    return existing.id;
  }
  const id = randomUUID();
  state.limits.push({ id, kind, text, blockedGroups: [...new Set(blockedGroups)], care, reportedOn: dayKey(coachNow()), ...(condition ? { condition } : {}), ...(area ? { area } : {}) });
  return id;
}

const injuryWords = /\bi (?:just |recently )?(?:hurt|injured|sprained|strained|tore|broke|fractured|pulled) my\b(?! (?:\w+ )?(?:streak|diet|fast|habits?|routine|rules?|promise|plan|phone|watch|scales?|glasses|bike|car|laptop|record|pb|pr|best|feelings)\b)|\bmy [\w -]{1,40} (?:hurts|is injured|is in pain)\b|\bi (?:have|got|suffered) (?:an? |a \w+ )?(?:injury|sprain|fracture|tear)\b/i;
// “My elbow hurts when I curl”, saved as something to train around, is exactly that. Something that was hurt or torn still pauses.
const achesDoing = /\bmy [\w -]{1,40} (?:hurts|is in pain)\b/i;
const happened = /\b(?:hurt|injured|sprained|strained|tore|torn|broke|broken|fractured|pulled|popped|injury|sprain|fracture|tear|swollen|swelling)\b/i;
const underweightWords = /\bi(?:['’]m| am) (?:currently |still |clinically )?underweight\b/i;

// "I tore my ACL in 2015" is history. The AI can still report it if it matters now.
const pastWords = /\b(?:years? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to|as a (?:child|kid|teenager)|when i was (?:young|little|a (?:child|kid|teenager)))\b/i;

// Legs that ache after leg day aren’t an injury, whatever tool the words came in with.
export const soreFrom = (state, text, kind, area) => (state.log && !['health', 'condition', 'movement', 'underweight'].includes(kind) ? soreMuscles(text, area) : null);

// Food stays at maintenance with these, whichever kind they were reported as.
const aboutBaby = ['pregnancy', 'after birth', 'pregnancy loss', 'fertility treatment'];

const raised = /\b(?:now|again|already|can lift|may lift|allow\w*|up to|from now|more)\b|\b(?:jetzt|wieder|ahora|ya|maintenant|adesso|ora|agora|nu|weer|teraz|już|ab|abhi)\b|अब/i;
// The newest word from the doctor counts. An old one that stands for something else, such as a hernia, stays until it's cleared.
function newerCap(state, text, ids) {
  const now = capIn(text);
  if (!capForAll(text)) return;
  for (const limit of [...state.limits]) {
    const before = ids.includes(limit.id) || limit.cleared || ['injury', 'underweight'].includes(limit.kind) ? null : capIn(limit.text);
    if (!before || !capForAll(limit.text) || conditionOf(limit) !== 'other') continue;
    if (convert(now.number, now.unit, 'kg') > convert(before.number, before.unit, 'kg') && !raised.test(text)) continue;
    state.limits = state.limits.filter(({ id }) => id !== limit.id);
    saveHealed(state, { since: limit.reportedOn, all: 'weights' });
  }
}

// After an operation or a heart attack the wait was longer than the days since they said so here.
const waitedSince = limit => (['recent surgery', 'heart attack or stroke', 'aneurysm', 'cancer treatment', 'blood clot'].includes(conditionOf(limit)) ? [limit.reportedOn, dayFromNumber(dayNumber(dayKey(coachNow())) - 42)].sort()[0] : limit.reportedOn);
const trainedLately = state => Boolean(state.log?.workouts.some(({ day }) => dayNumber(dayKey(coachNow())) - dayNumber(day) <= 14));

export function recordLimits(state, text, kind, blockedGroups = [], named = null, area) {
  // Signs that need a doctor count whatever they were reported as, unless it's already clear what they come from.
  const warning = (!named || ['other', 'warning sign'].includes(named)) && ['health', 'condition', 'injury'].includes(kind) && !blockedGroups.length && !readCondition(text) ? warningIn(text) : null;
  if (warning) return [addLimit(state, warning.food ? 'health' : 'condition', text, [], null, 'warning sign')];
  const sore = soreFrom(state, text, kind, area);
  if (sore) { saveSore(state, sore, dayKey(coachNow()), randomUUID()); return []; }
  const care = needsCare(text);
  const around = kind === 'movement' && blockedGroups.length && achesDoing.test(text) && !happened.test(text);
  // A doctor's limit in a goal or a fact counts as much as one they report.
  const capped = kind !== 'injury' && Boolean(capIn(text)) && (Boolean(kind) || doctor.test(text.toLowerCase()));
  const condition = named && named !== 'other' ? named : readCondition(text, kind === 'condition') ?? (kind === 'health' && ['numbness or weakness', 'eating far too little'].includes(readCondition(text, true)) ? readCondition(text, true) : null) ?? (kind === 'condition' || capped ? 'other' : null);
  const food = (kind === 'health' && condition !== 'trying for a baby' && !((capped || restIn(text)) && [null, 'other'].includes(condition))) || care || aboutBaby.includes(condition) || holdsFood(condition);
  const ids = [];
  // The pregnancy is over once the baby is there, or lost.
  if (['after birth', 'pregnancy loss'].includes(condition)) state.limits = state.limits.filter(limit => conditionOf(limit) !== 'pregnancy');
  // Nobody is still trying once they're pregnant.
  if (['pregnancy', 'after birth'].includes(condition)) state.limits = state.limits.filter(limit => conditionOf(limit) !== 'trying for a baby');
  // In a goal or a fact, “my knee hurts when I squat” says what to leave out too. Anything more than that comes in as an injury.
  // A neck that aches from the desk is a reason to ask and to leave a few things out, not to stop.
  const mild = /\b(?:from (?:the |my |sitting|work)\w*|want to (?:fix|get rid|strengthen)|fix (?:it|that)|posture|stiff\w*|stronger|strengthen)\b/i.test(text) && !/\b(?:can't|cannot|severe\w*|numb\w*|tingl\w*|sudden\w*|since (?:the|my|a) (?:fall|accident|crash)|fell|sharp|unbearable|down my)\b/i.test(text);
  const spot = !kind && !blockedGroups.length && !condition && achesDoing.test(text) && (mild || /\b(?:when(?:ever)?|during|on|while)\b/i.test(text)) && !happened.test(text.replace(achesDoing, '')) && !pastWords.test(text) ? groupsAround({ text }) : [];
  if (spot.length) ids.push(addLimit(state, 'movement', text, spot, null, null, area));
  else if (kind === 'injury' || (!around && injuryWords.test(text) && !pastWords.test(text))) ids.push(addLimit(state, 'injury', text, blockedGroups, null, null, area));
  else if (blockedGroups.length) ids.push(addLimit(state, 'movement', text, blockedGroups, null, null, area));
  if (food) ids.push(addLimit(state, 'health', text, [], care ?? (aboutBaby.includes(condition) || holdsFood(condition) ? 'medical' : null), condition));
  else if (condition && !(condition === 'other' && restIn(text))) ids.push(addLimit(state, 'condition', text, [], null, condition));
  // “No training for six weeks” counts next to whatever it's for.
  if (['health', 'condition', 'movement'].includes(kind) && restIn(text) && !state.limits.some(limit => ids.includes(limit.id) && (limit.kind === 'injury' || stopsTraining(limit)))) ids.push(addLimit(state, 'condition', text, [], null, 'told not to train'));
  if (capped) newerCap(state, text, ids);
  // “My doctor cleared me after my heart attack” already has the answer in it.
  for (const limit of state.limits) if (ids.includes(limit.id) && !limit.cleared && stopsTraining(limit) && clearedAlready(text)) {
    limit.cleared = dayKey(coachNow());
    if (!trainedLately(state)) saveHealed(state, { since: waitedSince(limit), all: 'everything' });
  }
  if (kind === 'underweight' || underweightWords.test(text)) ids.push(addLimit(state, 'underweight', text));
  return ids;
}

// Say what the limits changed, so the coach can explain it.
function adjustments(asked, saved) {
  return Object.keys(asked).filter(key => key !== 'reason' && !isDeepStrictEqual(asked[key] ?? null, saved[key] ?? null))
    .map(key => ({ field: key, asked: asked[key], saved: saved[key] ?? null }));
}

// Inches typed as centimetres, or pounds as kilos, would make every target wrong.
function strangeBody({ age, height, weight }, given) {
  const grown = !(age < 14);
  const inches = value => Math.round(value * 2.54) + ' cm';
  if (given.age < 8) return given.age + ' years old can’t be right for someone using this.';
  if (given.height && grown && (height < 130 || height > 220)) return height + ' cm is very unusual.' + (height >= 48 && height <= 84 ? ' Is it ' + height + ' inches, which is ' + inches(height) + '?' : height < 48 ? ' Is a digit missing, or was it feet?' : ' Is it a typo?');
  if (given.weight && grown && weight < 30) return weight + ' kg is very unusual for an adult. Is a digit missing?' + (weight >= 7 && weight <= 25 ? ' Or is it stone, which is ' + Math.round(weight * 6.35) + ' kg?' : '');
  if ((given.weight || given.height) && grown && height && weight) {
    const share = weight / (height / 100) ** 2;
    if (share < 12) return weight + ' kg at ' + height + ' cm doesn’t fit together. Is one of them a typo?';
  }
  return null;
}

// “Get rid of my knee pain” names a knee that hurts, so nothing loads it until they've said more.
const joints = '(?:knees?|(?:lower |upper )?back|shoulders?|hips?|elbows?|wrists?|ankles?|neck|foot|feet|heels?|shins?|achilles)';
const achingJoint = new RegExp('\\b' + joints + ' (?:pain|ache|aches|problems?|trouble|issues?)\\b|\\b(?:pain|ache) in (?:my |the |both )?(?:left |right )?' + joints + '\\b|\\bmy (?:left |right )?' + joints + ' (?:hurts?|aches?|(?:is|are) (?:always |so |really )?(?:sore|painful|killing me))\\b|\\b(?:bad|painful|aching) ' + joints + '\\b|\\bpain[- ]free (?:\\w+ )?' + joints + '\\b|\\b' + joints + '\\b[^.]{0,20}\\b(?:stops?|to stop|stopped|quits?) (?:hurting|aching)\\b|\\b' + joints + ' (?:is |are |feels? )?pain[- ]free\\b|\\b' + joints + '\\b[^.]{0,15}\\bwithout (?:any )?pain\\b', 'i');
const onceHurt = /\b(?:recover\w*|rehab\w*|back|return\w*|again|after|since|following|from)\b[^.]{0,40}\b(?:surgery|operation|[apm]cl|menisc\w*|replacement|fracture|broken \w+|tear|torn \w+|injur\w*|slipped dis[ck]|hernia|dislocat\w*)\b/i;
function achingGoal(state, text, goal) {
  const words = text.replace(/’/g, "'");
  const found = words.match(achingJoint);
  // “Football again after my ACL” is a reason to ask, not to leave anything out.
  if (!found && onceHurt.test(words) && !aboutOthers.test(words.toLowerCase()) && !restrictions(state).trainingPaused && !(goal && onceHurt.test(goal.text))) return { askFirst: 'The goal mentions an old injury or operation. Before the first session, ask when it was, whether a doctor or physio has cleared them for everything, and what still bothers them: pain, swelling, stiffness, giving way, or not trusting it. Report what’s still there with report_limit. Without a go-ahead for jumping, sprinting, or contact, start with strength and let a physio decide on the rest.' };
  if (!found || /\b(?:without|no|avoid\w*|prevent\w*|not get|stay free|never)\b[^.,;]{0,20}$/i.test(words.slice(0, found.index)) || pastWords.test(words) || /\b(?:gone|no longer|used to|healed|recovered)\b/i.test(words) || aboutOthers.test(words.toLowerCase()) || (goal && achingJoint.test(goal.text.replace(/’/g, "'")))) return null;
  const spot = groupsAround({ text: found[0] });
  const mine = state.limits.find(limit => limit.kind === 'movement' && limit.text === text);
  const open = spot.filter(group => mine?.blockedGroups.includes(group) || !restrictions(state).blockedGroups.includes(group));
  if (!open.length || restrictions(state).trainingPaused) return null;
  const id = addLimit(state, 'movement', text, spot);
  return { leftOut: { limitId: id, why: 'The goal says something hurts, so exercises that load it are left out for now.', next: 'Before the first session, ask since when, what brings it on, and whether anyone has looked at it. Pain at night or at rest, after a fall, with swelling, numbness, or that gets worse needs a doctor first. Strong muscles around a joint often help, so if some of these exercises feel fine, clear this with their words and report only what hurts.' } };
}

function saveGoal(state, { text, goalId, plan, alongside = false }) {
  // Someone losing fat would end up eating more if 1900 were read as a percentage.
  if (typeof plan.calories === 'number' && plan.calories && (Math.abs(plan.calories) < 1 || plan.calories > 25 || plan.calories < -40)) throw new Error('plan.calories is a percentage of maintenance, from -20 to 15, not kcal or a fraction. For slow fat loss use -10 to -15, and 0 to stay the same.');
  const goal = goalId ? state.goals.find(goal => goal.id === goalId) : null;
  if (goalId && !goal) throw new Error('That goal ID was never saved.');
  const words = text.trim();
  recordLimits(state, words);
  // The same words can have been saved as what to leave out a line above.
  const aching = words === goal?.text ? null : achingGoal(state, words, goal);
  const entry = { text: words, plan: safePlan({ ...goal?.plan, ...plan }, restrictions(state), state.details) };
  // “Abs” is saved as core. That isn't a change they need to hear about.
  const adjusted = adjustments(Array.isArray(plan.focus) ? { ...plan, focus: [...new Set(plan.focus.map(area => focusArea(area) ?? area))] } : plan, entry.plan);

  // Rewording a goal that's already live leaves its place alone.
  const live = goal && liveGoals(state).includes(goal);
  const joins = alongside && state.activeGoalId !== null;
  if (joins && !live && state.alsoActive.length >= 2) throw new Error('Three goals at once is the most. Ask which one to pause, then use set_active_goals.');
  const stopped = live || joins ? [] : liveGoals(state).map(({ text: words }) => words);
  const activate = id => {
    if (live) return;
    if (joins) state.alsoActive.push(id);
    else [state.activeGoalId, state.alsoActive] = [id, []];
  };
  const about = () => {
    const [main, ...others] = liveGoals(state);
    return {
      ...(stopped.length ? { paused: stopped } : {}),
      // Muscles are all the built-in sessions can focus on, so anything else needs its own exercises.
      ...(entry.plan.focus.includes('neck') && unfit(state, 'Neck curl') ? { neck: 'The sessions leave neck exercises out for them, because of their age or something saved about their health. Say so, and that a physio can show what’s safe.' } : {}),
      ...(!entry.plan.practice && adjusted.some(({ field }) => field === 'focus') ? { hint: 'The gym sessions can only focus on up to three of ' + focusAreas.join(', ') + '. For anything else, choose exercises for it and save them in plan.practice.' } : {}),
      ...(state.details.foodTargets?.calories && 'calories' in plan ? { ownNumbers: 'They still eat to ' + state.details.foodTargets.calories + ' kcal, a number from ' + (state.details.foodTargets.from === 'own' ? 'themselves' : 'their ' + state.details.foodTargets.from) + ', so the calories in this plan change nothing. Ask if that number still holds.' } : {}),
      ...(others.some(other => other.plan.calories * main.plan.calories < 0) ? { conflict: 'One goal needs more food and another less. Food follows the main goal, “' + main.text + '”. Say so, and offer to do them one after the other.' } : {}),
    };
  };

  if (goal) {
    delete goal.finished;
    activate(goal.id);
    if (words !== goal.text || JSON.stringify(entry.plan) !== JSON.stringify(goal.plan)) {
      goal.revisions.push({ text: goal.text, plan: goal.plan });
      goal.text = words;
      setPlan(goal, entry.plan);
    }
    return { goalId: goal.id, adjusted, ...about(), ...(aching ?? {}) };
  }

  const id = randomUUID();
  // A new goal in the middle of a diet doesn't start the diet again.
  const before = liveGoals(state)[0];
  const dietSince = before?.plan.calories < 0 ? before.dietSince ?? before.startedOn : dayKey(coachNow());
  state.goals.push({ id, ...entry, startedOn: dayKey(coachNow()), foodSince: dayKey(coachNow()), ...(entry.plan.calories < 0 ? { dietSince } : {}), revisions: [] });
  activate(id);
  return { goalId: id, adjusted, ...about(), ...(aching ?? {}) };
}

// The person can say this in any words or language. English gets a closer look for doubt, and the host app
// asks them to approve the call, because clear_limit is marked destructive.
const recovered = [
  /\b(?:no|without|zero)(?: more| longer any)? (?:pain|issues?|problems?|symptoms?|discomfort)\b/g,
  /\b(?:doesn't|does not|isn't|is not|not) (?:hurt(?:ing)?|painful|sore)\b/g,
  /\b(?:i'm|i am|it's|it is) (?:not|no longer) [^.,;]{1,30} any ?more\b/g,
  /\bno longer (?:pregnant|breast ?feeding|underweight|injured|hurts?|in pain)\b/g,
];
const doubt = /\?|\b(?:maybe|perhaps|might|unsure|later|not|no|never|\w+n't|cannot|still|hurts?|hurting)\b/;
const english = /\b(?:i|i'm|my|it|it's|the|this|is|feels?|yes|yeah|ok|okay|sure|better|fine)\b/;
const intent = /\b(?:resum\w*|restart\w*|return\w*|back (?:to|into|in)|start\w*|train\w*|work ?outs?|lift\w*|exercis\w*|clear (?:my|the|this|that|it)|remov\w*|undo|delete|unpause)\b/;

function confirmsClear(text) {
  if (typeof text !== 'string') return false;
  const words = recovered.reduce((rest, pattern) => rest.replace(pattern, ' '), text.trim().toLowerCase().replace(/’/g, "'"));
  if (doubt.test(words)) return false;
  if (english.test(words) || intent.test(words)) return intent.test(words);
  return words.split(/\s+/).length >= 3 || /[^\p{Script=Latin}\s\p{P}]{6,}/u.test(words);
}

const part = '(?:ankle|foot|feet|toe|knee|hip|groin|back|shoulder|neck|elbow|wrist|hand|finger|thumb|arm|leg|calf|hamstring|quad|chest|rib|shin|achilles)s?';
const which = '(?:my |the )?(?:left |right |lower |upper |sore |bad |injured |hurt |sprained )*' + part;
const elsewhere = /\b(?:upper body|lower body|the rest|everything else|(?:my )?other (?:arm|leg|side|muscles?|parts?|exercises?)|around (?:it|my|the))\b/;
const aroundIt = [
  /\bstill (?=(?:want|would|like|love|hope|plan|train|work|lift|exercise|do|go|be able)\b)/g,
  new RegExp('\\b(?:just |but |only )*(?:not|without|except|avoiding|excluding|skipping|nothing (?:with|for|on)|no) (?:(?:with|using|use|on|for|loading|training|working) )?' + which + '\\b', 'g'),
  new RegExp("\\b(?:don't|do not|won't|will not) (?:want to )?(?:use|load|train|work|touch) " + which + '\\b', 'g'),
];
const soreSpot = new RegExp('\\b' + which + ' (?:still |really |just )*(?:hurts?|aches?|is (?:still )?(?:sore|hurting|painful|injured|sprained))\\b', 'g');

// “I want to keep training, just not my ankle” is a clear wish, even though it says not.
function trainsAround(text) {
  if (typeof text !== 'string') return false;
  const plain = text.toLowerCase().replace(/’/g, "'");
  const words = aroundIt.reduce((rest, pattern) => rest.replace(pattern, ' '), elsewhere.test(plain) ? plain.replace(soreSpot, ' ') : plain);
  return (words !== plain || elsewhere.test(plain)) && confirmsClear(words);
}

// What to keep off an injured spot when nobody named the movements.
// Injuries people know by name, which say where it is without naming the spot, or say that it needs training around.
const namedInjury = /\b(?:(?:tennis|golfer\S*|climber\S*) elbow|(?:runner|jumper)\S* knee|(?:bi|tri)ceps? tend\w*|frozen shoulder|rotator cuff|labr(?:um|al)|carpal tunnel|de quervain\S*|shin splints?|plantar|achilles|heel spurs?|turf toe|menisc\w*|patell\w*|[ampl]cl|it band|iliotibial|tend[io]n\w*|bursitis|impingement|sprain\w*|strain\w*)\b/i;
const spots = [
  [/\b(?:tennis|golfer\S*|climber\S*) elbow\b/i, ['elbows']], [/\b(?:rotator cuff|biceps? tend\w*)\b/i, ['shoulders']], [/\btriceps? tend\w*/i, ['elbows']], [/\b(?:carpal tunnel|de quervain\S*)/i, ['wrists']], [/\b(?:menisc\w*|patell\w*|[ampl]cl|it band|iliotibial)\b/i, ['knees', 'impact']], [/\b(?:ankle|foot|feet|toe|calf|shin|achilles|heel|plantar)s?\b/i, ['feet', 'impact']], [/\b(?:knee|quad)s?\b/i, ['knees', 'impact']], [/\b(?:hip|groin)s?\b/i, ['hips', 'impact']], [/\b(?:leg|hamstring)s?\b/i, ['knees', 'back', 'hips', 'impact']],
  [/\bback\b/i, ['back', 'impact']], [/\b(?:shoulder|chest|rib|collar ?bone|clavicle)s?\b/i, ['shoulders']], [/\belbows?\b/i, ['elbows']], [/\bwrists?\b/i, ['wrists']], [/\b(?:hand|finger|thumb|forearm)s?\b/i, ['wrists', 'elbows']], [/\bneck\b/i, ['shoulders', 'back']], [/\barms?\b/i, ['shoulders', 'back', 'elbows', 'wrists']],
];
// What was saved in the log about healed injuries.
export const storedInjuries = storedHealed(groups);
export const groupsAround = ({ area = '', text }) => (spots.find(([pattern]) => pattern.test(area)) ?? spots.find(([pattern]) => pattern.test(text)))?.[1] ?? [];

// A joint with its own group takes away only what loads it. Otherwise the exercise that hurt says what to leave out.
export const painGroups = ({ area, exercise, text }) => (!exercise ? [] : joint.test(area) ? groupsAround({ area, text }) : groupsFor(exercise));

const doctor = /\b(?:doctors?|dr|gp|physician|cardiologist|surgeon|midwife|consultant|specialist|physio\w*|physical therapist|nurse|rehab\w*|hospital)\b/;
// A doctor's no, in the languages people are most likely to use besides English.
const refusal = /\b(?:nicht|kein\w*|nein|pas|non|nunca|jamais|niet|geen|nahi|nahin|nahee)\b|नहीं|मत|मना/;
const doctorElsewhere = /arzt|ärztin|m[eé]dic[oa]|doctora|médecin|docteur|dottor|hebamme|डॉक्टर/;
const goAhead = /\b(?:clear(?:ed|s)|all[- ]?clear|green light|go[- ]?ahead|approv\w+|allow\w*|signed (?:me )?off|(?:said|says) (?:it's|it is|that's|i'm|i am|i can|yes|ok|okay|fine)|happy (?:for|with))\b/;

// After a heart attack or an operation, wanting to train isn't enough. A doctor has to have said yes.
function clearedByDoctor(text) {
  const words = recovered.reduce((rest, pattern) => rest.replace(pattern, ' '), text.trim().toLowerCase().replace(/’/g, "'"));
  if (doubt.test(words) || refusal.test(words)) return false;
  return english.test(words) || intent.test(words) || /\b(?:said|says|told|wait|cleared)\b/.test(words) ? (doctor.test(words) || doctorElsewhere.test(words)) && (goAhead.test(words) || intent.test(words)) : confirmsClear(text);
}

// Said in the same breath as the condition. “Once he clears me” and “only light exercise” aren't a yes yet.
const clearedAlready = text => doctor.test(text.toLowerCase()) && goAhead.test(text.toLowerCase().replace(/’/g, "'")) && clearedByDoctor(text) && !/\b(?:will|would|next|until|till|once|if|when|as soon as|soon|waiting|hop(?:e|ing)|want\w*|ask\w*|should|in \w+ (?:days|weeks|months)|light|gentl\w*|only|walk\w*|easy|limit\w*|careful\w*|unless)\b/i.test(text);

function requireClear(state, limit, text) {
  if (stopsTraining(limit)) {
    if (typeof text === 'string' && (clearedByDoctor(text) || (conditionOf(limit) === 'told not to train' && timeIsUp(limit, dayKey(coachNow())) && confirmsClear(text)))) return;
    throw new Error('Ask whether a doctor has cleared them to train, and quote their answer. Until then, training waits.');
  }
  if (!confirmsClear(text) && !(limit.kind === 'injury' && trainsAround(text))) throw new Error(limit.kind === 'injury'
    ? 'Ask the user to explicitly say they want to resume training, or to train the rest of the body meanwhile.'
    : 'Ask the user to explicitly say they want to clear this limit.');
  if (limit.care === 'young' && !(state.details.age >= 18)) {
    throw new Error('Food stays at maintenance while the saved information says the user is under 18.');
  }
}

export function checkUndo(state, previous, args) {
  if (!only(args, ['text']) || (Object.hasOwn(args, 'text') && !nonempty(args.text))) throw invalidArguments();
  if (!previous) return;
  for (const limit of state.limits) {
    const earlier = previous.limits.find(entry => entry.id === limit.id);
    if (!earlier || limit.blockedGroups.some(group => !earlier.blockedGroups.includes(group))) {
      requireClear(state, limit, args.text);
    }
  }
  if (state.details.age < 18 && !(previous.details.age < 18)) {
    throw new Error('Food stays at maintenance while the saved information says the user is under 18.');
  }
  if (restrictions(state).underweight && !restrictions(previous).underweight &&
      !state.limits.some(limit => limit.kind === 'underweight')) {
    throw new Error('The saved measurements indicate an underweight range. Save corrected details to change them.');
  }
}

const invalidArguments = () => new Error('Unknown tool or invalid tool arguments.');

export function changeCoaching(state, name, args) {
  switch (name) {
    case 'save_details': {
      const { sure, ...given } = args;
      args = given;
      if (sure !== undefined && typeof sure !== 'boolean') throw invalidArguments();
      if (!Object.keys(args).length || args.ageOn || !validDetails(args)) throw invalidArguments();
      if (args.birthday && !validAge(args.birthday, dayKey(coachNow()))) throw new Error('That date of birth can’t be right. Ask again.');
      const strange = sure ? null : strangeBody({ ...state.details, ...args }, args);
      if (strange) throw new Error('Nothing was saved. ' + strange + ' Ask kindly, without judging, and send it again. If it’s right, add sure.');
      if (args.fasting && Object.keys(args.fasting).length && hidesNumbers(state)) throw new Error('With an eating disorder, don’t plan fasting. Say kindly that their care team, and for a religious fast their religious leader too, should decide this with them.');
      checkTargets({ ...state.details, ...args });
      if (args.foodTargets && !isDeepStrictEqual(args.foodTargets, state.details.foodTargets ?? {})) for (const goal of liveGoals(state)) goal.foodSince = dayKey(coachNow());
      const lifts = args.knownLifts && [...(state.details.knownLifts ?? []).filter(old => !args.knownLifts.some(({ exercise }) => exerciseKey(exercise) === exerciseKey(old.exercise))), ...args.knownLifts.filter(({ weight }) => weight > 0)].slice(-20);
      Object.assign(state.details, args, lifts ? { knownLifts: lifts } : {});
      if (lifts && !lifts.length) delete state.details.knownLifts;
      // A corrected age wins over an older date of birth, and starts a new year from today.
      if (args.birthday) delete state.details.ageOn;
      else if (args.age) { delete state.details.birthday; state.details.ageOn = dayKey(coachNow()); }
      followAge(state, dayKey(coachNow()));
      if (state.details.foodTargets && !Object.keys(state.details.foodTargets).length) delete state.details.foodTargets;
      if (state.details.fasting && !Object.keys(state.details.fasting).length) delete state.details.fasting;
      if (!state.details.sessionMinutes) delete state.details.sessionMinutes;
      if (args.trainingDays?.length && !args.workoutDays) state.details.workoutDays = Math.max(1, gymDays(state.details).length);
      for (const key of Object.keys(listFields)) if (state.details[key]?.length === 0) delete state.details[key];
      if (state.details.dailyTargets && !Object.keys(state.details.dailyTargets).length) delete state.details.dailyTargets;
      // Many people weigh this much, so it's saved. But 180 pounds typed as kilos looks the same.
      const { height, weight } = state.details;
      const pounds = !sure && (args.weight || args.height) && height && weight / (height / 100) ** 2 > 50 && weight * 0.4536 / (height / 100) ** 2 < 32 ? ['If they gave the weight without saying kilos, ask whether it’s pounds: ' + weight + ' lb is ' + Math.round(weight * 0.4536) + ' kg. If they said kilos, it’s right, so don’t ask and don’t comment on it.'] : [];
      const odd = (args.knownLifts ?? []).filter(({ exercise, weight, unit, reps = 1 }) => unlikely(exercise, convert(weight, unit, 'kg') * (1 + (reps > 1 ? reps : 0) / 30), state.details));
      return { saved: true, ...(odd.length || pounds.length ? { check: [...pounds, ...odd.map(({ exercise, weight, unit }) => exercise + ' at ' + weight + ' ' + unit + ' is more than nearly anyone lifts. Ask if that’s right.')] } : {}) };
    }
    case 'save_goal':
      if (!only(args, ['text', 'plan', 'goalId', 'alongside']) || !['undefined', 'boolean'].includes(typeof args.alongside) || !nonempty(args.text) || !record(args.plan) ||
          (Object.hasOwn(args, 'goalId') && !nonempty(args.goalId))) throw invalidArguments();
      return saveGoal(state, args);
    case 'set_active_goals': {
      const { goalIds } = args;
      if (!only(args, ['goalIds']) || !Array.isArray(goalIds) || !goalIds.length || goalIds.length > 3 || new Set(goalIds).size < goalIds.length) throw invalidArguments();
      if (goalIds.some(id => !state.goals.some(goal => goal.id === id))) throw new Error('That goal ID was never saved.');
      state.activeGoalId = goalIds[0];
      state.alsoActive = goalIds.slice(1);
      for (const goal of liveGoals(state)) delete goal.finished;
      return { active: liveGoals(state).map(({ text }) => text) };
    }
    case 'finish_goal': {
      if (problem(coachingTools.find(tool => tool.name === name).inputSchema, args)) throw invalidArguments();
      const { goalId = state.activeGoalId, result, note } = args;
      const goal = liveGoals(state).find(({ id }) => id === goalId);
      if (!goal) throw new Error('That goal isn’t one of the current ones.');
      goal.finished = { day: dayKey(coachNow()), result, ...(note ? { note } : {}) };
      // Eating less, and what the goal was measured by, end with it.
      const { targetWeight, targetLift, moreLifts, by, milestones, event, calories, ...kept } = goal.plan;
      const lastPlan = { ...kept, calories: 0 };
      const [main = null, ...others] = liveGoals(state).filter(other => other !== goal).map(({ id }) => id);
      state.activeGoalId = main;
      state.alsoActive = others;
      return {
        finished: { text: goal.text, startedOn: goal.startedOn, ...goal.finished }, lastPlan,
        ...(main ? {} : { next: 'No goal is active now. Ask what they want next. To simply keep going, save a goal such as “Stay in shape” with lastPlan.' + (goal.plan.calories ? ' It eats at maintenance, because the ' + (goal.plan.calories < 0 ? 'cut' : 'extra food') + ' ended with the goal. Tell them that, and that a kilo or so of change in the first weeks is normal.' : '') }),
      };
    }
    case 'report_limit': {
      const { kind, text, blockedGroups = [], exercise } = args;
      if (!only(args, ['kind', 'text', 'blockedGroups', 'area', 'exercise', 'condition']) || (args.condition !== undefined && (!conditionTypes.includes(args.condition) || !['health', 'condition'].includes(kind))) ||
          ['area', 'exercise'].some(key => Object.hasOwn(args, key) && !nonempty(args[key])) || !limitTypes.includes(kind) ||
          !nonempty(text) || !validGroups(blockedGroups)) throw invalidArguments();
      // A father's heart attack says nothing about what they can train. Their own birth, or a sentence that is also about them, still counts.
      if (['health', 'condition'].includes(kind) && aboutOthers.test(text.toLowerCase()) && !/\b(?:i|i['’](?:m|ve)|me|myself|born|birth|breast\s?-?feed\w*)\b/i.test(text)) {
        return { limitIds: [], notSaved: 'This is about someone else, so nothing changes in their own training or food, and nothing is saved.', next: /\b(?:heart|stroke|cardiac|died|dead|sudden\w*)\b/i.test(text) ? 'Say something kind first. Heart trouble in the family, above all before 55 in a man or 65 in a woman, is worth telling their own doctor, once. Ask if they ever had chest pain, fainting, or odd breathlessness themselves. If not, training is one of the best things they can do about it.' : 'Say something kind, and ask if it changes their time or energy. If it is about them too, report it again in their own words.' };
      }
      // Two people say “we’re pregnant”, and one of them is.
      if (kind !== 'injury' && (notMine(text.toLowerCase()) !== text.toLowerCase() || (state.details.sex === 'male' && /\bwe(?:['’]re| are) (?:\w+ )?(?:pregnant|expecting|having a baby)\b/i.test(text)))) return { limitIds: [], notSaved: 'Their partner is pregnant, so nothing changes in their own training or food, and nothing is saved.', next: 'Congratulate them, and ask if it changes their time or sleep. If they are the one who is pregnant, report it again as “I’m pregnant”.' };
      // “On crutches” says enough, whichever kind it came in as.
      if (kind === 'movement' && inCast(text)) return changeCoaching(state, name, { ...args, kind: 'injury' });
      // A limit in kilos isn't a movement to leave out. It's the most any exercise gets.
      if (['movement', 'health'].includes(kind) && !blockedGroups.length && !args.area && !exercise && capIn(text) && [null, 'other'].includes(readCondition(text, true) ?? null) && !needsCare(text)) return changeCoaching(state, name, { ...args, kind: 'condition' });
      // “No squats” from a doctor is a movement to leave out, and “no lifting” is no training for now.
      if (kind === 'movement' && !blockedGroups.length && !args.area && !exercise && restIn(text)) return changeCoaching(state, name, { ...args, kind: 'condition' });
      const named = ['health', 'condition', 'movement'].includes(kind) && !args.condition && !blockedGroups.length && !args.area && !exercise && !restIn(text) ? movesIn(text, kind === 'movement') : [];
      const without = [...new Set(named.flatMap(move => (groups.includes(move) ? [move, 'impact'] : groupsFor(move))))];
      if (without.length && (kind === 'movement' || [null, 'other'].includes(readCondition(text, true) ?? null))) return { limitIds: recordLimits(state, text.trim(), 'movement', without), ...(kind === 'movement' ? {} : { savedAs: 'movement' }), next: 'This leaves out ' + named.map(move => (move === 'impact' ? 'running and jumping' : move === 'feet' ? 'what loads the foot' : move.toLowerCase())).join(' and ') + ' and what loads the same spots, until the doctor says it’s fine. Ask what it’s for and whether anything close to it is allowed, and say what’s left to train.' };
      // A sore elbow is enough to know what to leave out.
      const around = kind === 'movement' && !blockedGroups.length ? groupsAround({ area: args.area, text }) : blockedGroups;
      if (kind === 'movement' && !around.length) throw new Error('Nothing saved: it isn’t clear which exercises to leave out. Add the body area, or blockedGroups with one or more of ' + groups.join(', ') + '.');
      if (isUrgentNeck(text)) {
        return { limitIds: recordLimits(state, text.trim(), 'injury'), savedAs: 'injury', next: 'A stiff neck with fever or a bad headache can be meningitis. Tell them to get medical help now, not tomorrow. Training is paused.' };
      }
      // A broken rib reported as a health condition is still a broken rib.
      if (['health', 'condition'].includes(kind) && (!args.condition || args.condition === 'other') && isSeriousInjury(text)) {
        return { limitIds: recordLimits(state, text.trim(), 'injury', [...new Set([...blockedGroups, ...groupsAround({ area: args.area, text })])], null, args.area), savedAs: 'injury', next: 'Training is paused. Ask if a doctor has seen it and what they said, and if nobody has, that comes first. When the doctor is fine with it and they want to train the rest of the body, clear this with their words, and what loads the spot stays left out.' };
      }
      // Tennis elbow is something to train around, whichever kind it came in as. What healed long ago isn't.
      const spot = kind === 'condition' && (!args.condition || args.condition === 'other') && !blockedGroups.length && namedInjury.test(text) && !pastWords.test(text) && !/\b(?:healed|recovered|no longer|gone|fine now|not? (?:pain|problems?|trouble))\b/i.test(text) && [null, 'other'].includes(readCondition(text, true) ?? null)
        ? groupsAround({ area: args.area, text }) : [];
      if (spot.length) return { limitIds: recordLimits(state, text.trim(), 'movement', spot, null, args.area), savedAs: 'movement', next: 'Exercises that load it are left out until they clear it. Say which kind, ask what else bothers it, and suggest a physio if it isn’t getting better.' };
      // A wheelchair or a missing leg isn't a condition to be careful with. It's what they can't use, and the plan goes by that.
      const part = ['health', 'condition', 'movement'].includes(kind) && (!args.condition || args.condition === 'other') ? bodyIn(text) : null;
      if (part && [null, 'other'].includes(readCondition(text, true))) {
        state.details.cannotUse = [...new Set([...(state.details.cannotUse ?? []), part])];
        return { limitIds: [], savedAs: 'cannotUse', cannotUse: state.details.cannotUse, next: 'Sessions now leave out what needs ' + (part === 'legs' ? 'their legs' : 'both ' + part.split(' ')[1] + 's') + '. Ask what they can do well, and correct it with cannotUse in save_details if it’s different' + (part === 'one leg' ? ', such as when they train on both legs with a prosthesis (send an empty list)' : part === 'legs' ? ', such as when they can use their legs but not stand' : '') + '.' };
      }
      // Coughing blood isn't a cold, and dark urine isn't sore muscles.
      if (['health', 'condition', 'injury'].includes(kind) && [undefined, 'other', 'warning sign'].includes(args.condition) && !blockedGroups.length && !readCondition(text) && warningIn(text)) {
        return { limitIds: recordLimits(state, text.trim(), kind, [], args.condition, args.area), savedAs: 'warning sign', next: warningIn(text).advice };
      }
      // A stubbed toe isn't a reason to stop training.
      const bump = ['injury', 'health', 'condition'].includes(kind) && !args.exercise && !args.condition && !blockedGroups.length && state.log ? bumpIn(text) : null;
      if (bump) return { limitIds: [], notSaved: 'This is small and passes by itself, so training isn’t paused and nothing is saved.', next: bump };
      // Being ill for a few days is time off, not something to train around for good.
      const ill = ['health', 'condition'].includes(kind) && !args.condition ? illnessIn(text) : null;
      if (ill && state.log) return ill === 'cold' ? { limitIds: [], notSaved: 'A cold isn’t saved as a condition. With only a runny nose or a mild sore throat, a shorter, easier session is fine: pass energy low to get_today. With fever, a cough from the chest, or aching all over, rest: use plan_break with kind sick.' } : { limitIds: [], ...sickFor(state, ill === 'long' ? 7 : 4) };
      const small = ['health', 'condition', 'movement', 'injury'].includes(kind) && (!args.condition || args.condition === 'other') ? passingIn(text) : null;
      // An injury pauses training unless it's as small as a blister.
      const passing = kind !== 'injury' || (small?.small && !args.exercise && !blockedGroups.length) ? small : null;
      if (passing && state.log) return { limitIds: [], notSaved: 'This passes by itself, so it isn’t saved as a health condition, and food and weights stay as they are.', ...(passing.rest ? { rest: restFor(state, passing) } : {}), next: passing.advice };
      const sore = soreFrom(state, text, kind, args.area);
      if (sore) saveSore(state, sore, dayKey(coachNow()), randomUUID());
      if (sore) return { limitIds: [], savedAsSoreness: soreNote(sore) };
      const limitIds = recordLimits(state, text.trim(), kind, [...around, ...(kind === 'injury' ? painGroups(args) : [])], args.condition, args.area);
      const first = adviceFirst(state.limits.filter(({ id }) => limitIds.includes(id)));
      const told = state.limits.filter(({ id, cleared }) => limitIds.includes(id) && cleared && cleared === dayKey(coachNow()) && clearedAlready(text));
      if (told.length) return { limitIds, next: 'A doctor already said yes, so training goes on, carefully: weights stay where they are for now. Ask if the doctor set any limits, such as a heart rate or a weight. ' + trainingCare(told).tips.join(' ') };
      const cap = capNotes(state.limits.filter(({ id }) => limitIds.includes(id)), dayKey(coachNow()), (day, days) => dayFromNumber(dayNumber(day) + days));
      const stricter = cap.length && capIn(text) && capForAll(text) && state.limits.find(limit => !limitIds.includes(limit.id) && !limit.cleared && capForAll(limit.text) && capIn(limit.text) && convert(capIn(limit.text).number, capIn(limit.text).unit, 'kg') < convert(capIn(text).number, capIn(text).unit, 'kg'));
      if (stricter) cap.push('But “' + stricter.text + '” still holds too, and it’s stricter, so the plan goes by that. Ask if the new one takes its place, and then clear the old one with their words.');
      if (limitIds.some(id => state.limits.find(limit => limit.id === id)?.condition === 'told not to train')) cap.push('Training waits. Ask what it’s for, for how long, and what’s still allowed, such as walking. Ask again when the time is over.');
      const held = state.limits.find(limit => limitIds.includes(limit.id) && holdsFood(conditionOf(limit)));
      const next = [first, ...cap, held ? trainingCare([held]).tips.join(' ') : null].filter(Boolean).join(' ');
      return { limitIds, ...(next ? { next } : {}) };
    }
    case 'clear_limit': {
      if (!only(args, ['limitId', 'text']) || !nonempty(args.limitId) || !nonempty(args.text)) throw invalidArguments();
      const index = state.limits.findIndex(limit => limit.id === args.limitId);
      if (index === -1) return { cleared: false };
      requireClear(state, state.limits[index], args.text);
      const today = dayKey(coachNow());
      const cap = capIn(state.limits[index].text);
      // “Up to 20 kg now” isn't the end of it, only the next step.
      const step = cap && capIn(args.text);
      if (step) {
        const [{ text: before, reportedOn }] = state.limits.splice(index, 1);
        saveHealed(state, { since: reportedOn, all: 'weights' });
        return { cleared: true, limitIds: recordLimits(state, args.text.trim(), 'condition'), next: 'The new limit counts from now on, instead of “' + before + '”. Weights go up to it a step at a time.' };
      }
      if (cap && ['health', 'condition', 'movement'].includes(state.limits[index].kind)) saveHealed(state, capForAll(state.limits[index].text) ? { since: state.limits[index].reportedOn, all: 'weights' } : { since: state.limits[index].reportedOn, groups: state.limits[index].text.toLowerCase().match(/squat|dead ?lift|bench|press|row|curl|lunge/g)?.flatMap(groupsFor) ?? [] });
      if (stopsTraining(state.limits[index])) {
        // Cleared to train isn't the same as nothing to look out for.
        saveHealed(state, { since: waitedSince(state.limits[index]), all: 'everything' });
        if (conditionOf(state.limits[index]) === 'told not to train') {
          state.limits.splice(index, 1);
          return { cleared: true, next: 'They can train again. The first session is clearly lighter than before, and it goes up a step each time it feels fine the day after. Ask if the doctor set any limits.' };
        }
        state.limits[index].cleared = today;
        return { cleared: true, stillCareful: args.limitId, next: 'They can train again, carefully, and clearly lighter than before. Weights stay there until they ask to clear this too.' };
      }
      if (canBeCleared(state.limits[index]) && [doctor, doctorElsewhere].some(pattern => pattern.test(args.text.toLowerCase()))) {
        state.limits[index].cleared = today;
        return { cleared: true, stillRemember: args.limitId, next: (cap ? 'The first sessions start clearly lighter than before the limit, and go up a step at a time. ' : 'Weights can go up again. ') + 'The advice for this condition stays.' };
      }
      const [limit] = state.limits.splice(index, 1);
      const around = limit.kind === 'injury' && trainsAround(args.text);
      if (around && !limit.blockedGroups.length) limit.blockedGroups = groupsAround(limit);
      if (!['injury', 'movement'].includes(limit.kind)) return { cleared: true, ...(cap ? { next: 'The first sessions start clearly lighter than before the limit, and go up a step each time it feels fine the day after.' } : {}) };
      if (limit.kind === 'movement' || !limit.blockedGroups.length) {
        const groups = limit.blockedGroups.length ? limit.blockedGroups : groupsAround(limit);
        saveHealed(state, { since: limit.reportedOn, groups });
        return { cleared: true, ...(groups.length && state.log ? { next: 'Exercises they had to leave out start clearly lighter the first time back, and then go up a step each time it feels fine the day after.' } : {}) };
      }
      // Training again isn't the same as the movement being safe again.
      const stillAvoid = addLimit(state, 'movement', limit.text, limit.blockedGroups, null, null, limit.area);
      state.limits.find(({ id }) => id === stillAvoid).reportedOn = limit.reportedOn;
      return { cleared: true, stillAvoid, ...(around ? { next: 'They can train the rest of the body. Ask which exercises bother the injured spot, leave those out, and suggest seeing a doctor or physio if it isn’t getting better. If they only want upper body, skip any leg exercise that is still listed.' } : {}) };
    }
    default:
      throw invalidArguments();
  }
}
