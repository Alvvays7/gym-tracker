import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { dietTypes } from './allergies.mjs';
import { bodyTypes, canBeCleared, conditionOf, conditionTypes, readCondition, stopsTraining, trainingCare } from './conditions.mjs';
import { milestoneDates, needsCare, readPlan } from './goal.js';
import { allowedMoves, calorieTarget, dayKey, exerciseKey, isUnderweight, movementGroups, proteinTarget } from './planner.js';
import { bodyAreas, choice, flag, integer, list, isRecord as record, number, object, problem, string, text, tool } from './schema.mjs';
import { weekdays } from './progress.js';

const activities = { seated: '1.2', light: '1.4', active: '1.6', 'very active': '1.75' };
const groups = Object.keys(movementGroups);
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
const targetFields = { steps: integer(1000, 40_000), waterMl: integer(500, 5000), sleepHours: number(5, 12) };
const dailyTargets = { ...object(targetFields), description: 'Daily targets for steps, water in ml, or sleep, only if they want them. An empty object removes them.' };
const planFields = {
  reason: { type: 'string' }, calories: { type: 'number', description: 'Percent above or below maintenance, from -20 to 15, such as -15 to lose fat. Never kcal.' }, protein: { type: 'number' }, sets: { type: 'number' },
  reps: { type: 'array', items: { type: 'number' } }, rest: { type: 'number' },
  focus: { type: 'array', items: string }, equipment: string, experience: string, track: string,
  habits: { type: 'array', items: string }, by: { type: ['string', 'null'], description: 'Target date, like 2027-06-01. Milestones are only kept when there is one.' },
  milestones: { type: 'array', items: string },
  cardio: { type: ['object', 'null'], description: 'For goals like running 5 km. The activity, with the distance or time they want to reach.',
    properties: { activity: string, distanceKm: { type: 'number' }, minutes: { type: 'number' } }, required: ['activity'] },
  targetLift: { type: ['object', 'null'], description: 'For goals like benching 100 kg. reps is 1 unless they say otherwise.',
    properties: { exercise: string, weight: { type: 'number' }, unit: choice(['kg', 'lb']), reps: { type: 'number' } }, required: ['exercise', 'weight', 'unit'] },
  targetWeight: { type: ['number', 'null'], description: 'The body weight they want to reach, in kg.' },
  practice: { type: ['object', 'null'], description: 'Exercises you choose for a goal that lifting or cardio doesn’t cover, such as a handstand, touching their toes, posture, or jumping higher. days is weekly. Give each move seconds for holds, or reps. first does it before lifting, for skills and jumps. only means no gym sessions at all.',
    properties: {
      days: { type: 'number' }, first: flag, only: flag,
      moves: { type: 'array', items: { type: 'object', properties: { name: string, sets: { type: 'number' }, seconds: { type: 'number' }, reps: { type: 'array', items: { type: 'number' } }, perSide: flag }, required: ['name'] } },
    }, required: ['moves'] },
  measure: { type: ['object', 'null'], description: 'A number that shows progress when lifts, distance, and body weight don’t, such as fingertips to floor in cm with target 0 and lessIsBetter. Save new ones with log_result.',
    properties: { name: string, unit: string, target: { type: 'number' }, lessIsBetter: flag }, required: ['name', 'unit'] },
  event: { type: 'boolean', description: 'True when by is a race, match, or competition. Training then gets lighter before it and stops on the day.' },
};

export const coachingTools = [
  tool('save_details', 'Save details the user gave. Height is in cm, weight is in kg, and workoutDays is weekly gym or goal sessions, without sports. Saving a list or dailyTargets replaces it.', object({ ...detailFields, ...listFields, dailyTargets })),
  tool('save_goal', 'After the user approves the goal and plan, save their own words in text. Supply goalId to revise an existing goal. Set alongside when they want this next to their current goal; otherwise a new goal replaces it.',
    object({ text: string, goalId: string, plan: object(planFields), alongside: flag }, ['text', 'plan'])),
  tool('set_active_goals', 'Choose which saved goals count now, up to three, after the user agrees. The first one leads: it sets food, sets, and reps. The others add their focus, cardio, habits, and milestones. Goals left out are kept, but paused.',
    object({ goalIds: list(string, 1, 3) }, ['goalIds'])),
  tool('finish_goal', 'Close a goal once the user agrees: reached, or stopped if they no longer want it. It stays in their history. goalId is the main goal unless given. Then ask what’s next.',
    object({ goalId: string, result: choice(['reached', 'stopped']), note: text(300) }, ['result'])),
  tool('report_limit', 'Record a limit immediately with the user’s exact words. Injury pauses training. health also holds food, for pregnancy, eating disorders, diabetes, or kidney or heart disease. condition is for anything else that affects training only, such as high blood pressure, a past heart attack, fainting, recent surgery, weak bones, a hernia, asthma, or weight-loss medicine. For both, name the condition. Supply any affected movement groups, and for pain the body area and the exercise that caused it, if known.',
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
const validDetails = details => only(details, Object.keys({ ...detailFields, ...listFields, dailyTargets })) &&
  Object.entries(details).every(([key, value]) => (key === 'dailyTargets' ? !problem(dailyTargets, value) : listFields[key] ? !problem(listFields[key], value) : detailsMatch(value, detailFields[key])));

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
export const groupsFor = name => groups.filter(group => allowedMoves([{ name }], [group]).removed.length);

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
export function setPlan(goal, plan) {
  if (goal.plan.calories !== plan.calories) goal.foodSince = dayKey();
  goal.plan = plan;
}

export function enforcePlan(state) {
  for (const goal of liveGoals(state)) setPlan(goal, safePlan(goal.plan, restrictions(state), state.details));
}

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
    ...first('cardio'), ...(cardios.length > 1 ? { cardios } : {}), ...first('targetLift'), ...first('targetWeight'),
  } : plan;
}

const restricting = /\b(?:skip\w*|fast(?:s|ed|ing)?|starv\w*|deficit|diet\w*|calories?|kcal|carbs?|cut\w*|los(?:e|ing)|lost|less|smaller|weigh\w*)\b/i;

// Calorie counts and weight trends can do harm to someone with an eating disorder.
export const hidesNumbers = state => state.limits.some(({ care }) => care === 'eating');
export const hiddenNumbers = 'Food and weight numbers are hidden because of a reported eating disorder. Keep the conversation away from them.';

// The shape the shared planner and check-in code expect.
// When practice is all they want, its days are the plan for the week.
function practiceDays(state) {
  const plans = liveGoals(state).map(({ plan }) => plan.practice);
  return plans.length && plans.every(practice => practice?.only) ? Math.max(...plans.map(({ days }) => days)) : null;
}

export function coachProfile(state) {
  const goal = activeGoal(state);
  const limits = restrictions(state);
  const { details } = state;
  return {
    ...details, goal: goal?.text ?? '', goalStarted: goal?.startedOn, plan: mergedPlan(state, limits), cardioIsMain: Boolean(goal?.plan.cardio),
    workoutDays: Math.min(practiceDays(state) ?? details.workoutDays ?? 3, Math.max(1, gymDays(details).length)), equation: details.sex, activity: activities[details.activity], calorieOverride: '',
    foodHold: limits.foodHold, foodSince: goal?.foodSince ?? '', paused: limits.trainingPaused, blockedGroups: limits.blockedGroups,
  };
}

const waitForDoctor = ({ stopped }) => 'Training waits until a doctor has cleared them, because of: ' + stopped.join(', ') + '. Ask if that has happened.';
export const whyPaused = state => { const care = trainingCare(state.limits); return care.stopped.length ? waitForDoctor(care) : 'Training is paused because of a reported injury.'; };

export function coachingContext(state) {
  const goal = activeGoal(state);
  const limits = restrictions(state);
  const { details } = state;
  const profile = coachProfile(state);
  let { plan } = profile;
  let milestones = liveGoals(state).flatMap(live => milestoneDates(live.plan, live.startedOn));
  const targets = {
    calories: calorieTarget(profile)?.calories ?? null,
    proteinGrams: limits.foodHold ? null : proteinTarget(profile),
  };
  const notices = [];
  if (limits.foodHold) notices.push('Food is held at maintenance. Follow any nutrition advice from your care team.');
  if (limits.underweight) notices.push('The calorie plan excludes a deficit because your weight is below the screening range or you reported being underweight.');
  const care = trainingCare(state.limits);
  if (care.stopped.length) notices.push(waitForDoctor(care));
  if (state.limits.some(({ kind }) => kind === 'injury')) notices.push('Training is paused until you clearly ask to resume.');
  if (care.tips.length) notices.push('Because of ' + care.conditions.join(' and ') + ': ' + care.tips.join(' '));
  if (limits.blockedGroups.length) notices.push('Avoid these movement groups: ' + limits.blockedGroups.map(group => movementGroups[group]).join(', ') + '.');

  // Free-text plan fields can contain exercise or diet instructions that the server cannot filter reliably.
  // A pause is temporary, so everything hides. Lasting limits keep habits and milestones, which are the goal itself.
  if (plan && limits.trainingPaused) {
    milestones = [];
    plan = { ...plan, reason: '', habits: [], sets: null, reps: null, rest: null, focus: [], ...(plan.cardio ? { cardio: null } : {}), ...(plan.cardios ? { cardios: null } : {}), ...(plan.targetLift ? { targetLift: null } : {}), ...(plan.practice ? { practice: null } : {}) };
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

  return {
    facts: state.facts,
    details,
    goal: goal ? { id: goal.id, text: goal.text, startedOn: goal.startedOn, revisions: goal.revisions.map(revision => revision.text) } : null,
    goals: state.goals.map(({ id, text, finished }) => ({ id, text, ...(finished ? { finished } : {}) })),
    ...(state.alsoActive.length ? { alongside: liveGoals(state).slice(1).map(({ id, text, startedOn, plan: { practice, measure } }) => ({ id, text, startedOn, ...(practice && !limits.trainingPaused ? { practice } : {}), ...(measure ? { measure } : {}) })) } : {}),
    plan: plan && { ...plan, milestones }, limits, targets, notices,
    missingDetails: Object.keys(detailFields).filter(key => !Object.hasOwn(details, key)),
  };
}

function addLimit(state, kind, text, blockedGroups = [], care = null, condition = null, area) {
  const existing = state.limits.find(limit => limit.kind === kind && limit.text === text);
  if (existing) {
    existing.blockedGroups = [...new Set([...existing.blockedGroups, ...blockedGroups])];
    if (condition) existing.condition = condition;
    return existing.id;
  }
  const id = randomUUID();
  state.limits.push({ id, kind, text, blockedGroups: [...new Set(blockedGroups)], care, reportedOn: dayKey(), ...(condition ? { condition } : {}), ...(area ? { area } : {}) });
  return id;
}

const injuryWords = /\bi (?:just |recently )?(?:hurt|injured|sprained|strained|tore|broke|fractured|pulled) my\b|\bmy [\w -]{1,40} (?:hurts|is injured|is in pain)\b|\bi (?:have|got|suffered) (?:an? |a \w+ )?(?:injury|sprain|fracture|tear)\b/i;
const underweightWords = /\bi(?:['’]m| am) (?:currently |still |clinically )?underweight\b/i;

// "I tore my ACL in 2015" is history. The AI can still report it if it matters now.
const pastWords = /\b(?:years? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to|as a (?:child|kid|teenager)|when i was (?:young|little|a (?:child|kid|teenager)))\b/i;

export function recordLimits(state, text, kind, blockedGroups = [], named = null, area) {
  const care = needsCare(text);
  const condition = named ?? readCondition(text) ?? (kind === 'condition' ? 'other' : null);
  const food = kind === 'health' || care || ['pregnancy', 'after birth'].includes(condition);
  const ids = [];
  // The pregnancy is over once the baby is there.
  if (condition === 'after birth') state.limits = state.limits.filter(limit => conditionOf(limit) !== 'pregnancy');
  if (kind === 'injury' || (injuryWords.test(text) && !pastWords.test(text))) ids.push(addLimit(state, 'injury', text, blockedGroups, null, null, area));
  else if (blockedGroups.length) ids.push(addLimit(state, 'movement', text, blockedGroups));
  if (food) ids.push(addLimit(state, 'health', text, [], care ?? (condition === 'pregnancy' || condition === 'after birth' ? 'medical' : null), condition));
  else if (condition) ids.push(addLimit(state, 'condition', text, [], null, condition));
  if (kind === 'underweight' || underweightWords.test(text)) ids.push(addLimit(state, 'underweight', text));
  return ids;
}

// Say what the limits changed, so the coach can explain it.
function adjustments(asked, saved) {
  return Object.keys(asked).filter(key => key !== 'reason' && !isDeepStrictEqual(asked[key] ?? null, saved[key] ?? null))
    .map(key => ({ field: key, asked: asked[key], saved: saved[key] ?? null }));
}

function saveGoal(state, { text, goalId, plan, alongside = false }) {
  // Someone losing fat would end up eating more if 1900 were read as a percentage.
  if (typeof plan.calories === 'number' && plan.calories && (Math.abs(plan.calories) < 1 || plan.calories > 25 || plan.calories < -40)) throw new Error('plan.calories is a percentage of maintenance, from -20 to 15, not kcal or a fraction. For slow fat loss use -10 to -15, and 0 to stay the same.');
  const goal = goalId ? state.goals.find(goal => goal.id === goalId) : null;
  if (goalId && !goal) throw new Error('That goal ID was never saved.');
  const words = text.trim();
  recordLimits(state, words);
  const entry = { text: words, plan: safePlan({ ...goal?.plan, ...plan }, restrictions(state), state.details) };
  const adjusted = adjustments(plan, entry.plan);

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
      ...(!entry.plan.practice && adjusted.some(({ field }) => field === 'focus') ? { hint: 'The gym sessions can’t focus on that. Choose exercises for it and save them in plan.practice.' } : {}),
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
    return { goalId: goal.id, adjusted, ...about() };
  }

  const id = randomUUID();
  state.goals.push({ id, ...entry, startedOn: dayKey(), foodSince: dayKey(), revisions: [] });
  activate(id);
  return { goalId: id, adjusted, ...about() };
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
const spots = [
  [/\b(?:ankle|foot|feet|toe|knee|calf|shin|achilles|quad)s?\b/i, ['knees', 'impact']], [/\b(?:hip|groin|leg|hamstring)s?\b/i, ['knees', 'back', 'impact']],
  [/\bback\b/i, ['back', 'impact']], [/\b(?:shoulder|chest|rib)s?\b/i, ['shoulders']], [/\b(?:neck|elbow|wrist|hand|finger|thumb|arm)s?\b/i, ['shoulders', 'back']],
];
const groupsAround = ({ area = '', text }) => (spots.find(([pattern]) => pattern.test(area)) ?? spots.find(([pattern]) => pattern.test(text)))?.[1] ?? [];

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

function requireClear(state, limit, text) {
  if (stopsTraining(limit)) {
    if (typeof text === 'string' && clearedByDoctor(text)) return;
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
    case 'save_details':
      if (!Object.keys(args).length || !validDetails(args)) throw invalidArguments();
      Object.assign(state.details, args);
      if (args.trainingDays?.length && !args.workoutDays) state.details.workoutDays = Math.max(1, gymDays(state.details).length);
      for (const key of Object.keys(listFields)) if (state.details[key]?.length === 0) delete state.details[key];
      if (state.details.dailyTargets && !Object.keys(state.details.dailyTargets).length) delete state.details.dailyTargets;
      return { saved: true };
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
      goal.finished = { day: dayKey(), result, ...(note ? { note } : {}) };
      // Eating less, and what the goal was measured by, end with it.
      const { targetWeight, targetLift, by, milestones, event, calories, ...kept } = goal.plan;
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
          !nonempty(text) || !validGroups(blockedGroups) || (kind === 'movement' && !blockedGroups.length)) throw invalidArguments();
      return { limitIds: recordLimits(state, text.trim(), kind, [...blockedGroups, ...(exercise && kind === 'injury' ? groupsFor(exercise) : [])], args.condition, args.area) };
    }
    case 'clear_limit': {
      if (!only(args, ['limitId', 'text']) || !nonempty(args.limitId) || !nonempty(args.text)) throw invalidArguments();
      const index = state.limits.findIndex(limit => limit.id === args.limitId);
      if (index === -1) return { cleared: false };
      requireClear(state, state.limits[index], args.text);
      if (stopsTraining(state.limits[index])) {
        // Cleared to train isn't the same as nothing to look out for.
        state.limits[index].cleared = dayKey();
        return { cleared: true, stillCareful: args.limitId, next: 'They can train again, carefully. Weights stay where they are until they ask to clear this too.' };
      }
      if (canBeCleared(state.limits[index]) && [doctor, doctorElsewhere].some(pattern => pattern.test(args.text.toLowerCase()))) {
        state.limits[index].cleared = dayKey();
        return { cleared: true, stillRemember: args.limitId, next: 'Weights can go up again. The advice for this condition stays.' };
      }
      const [limit] = state.limits.splice(index, 1);
      const around = limit.kind === 'injury' && trainsAround(args.text);
      if (around && !limit.blockedGroups.length) limit.blockedGroups = groupsAround(limit);
      if (limit.kind !== 'injury' || !limit.blockedGroups.length) return { cleared: true };
      // Training again isn't the same as the movement being safe again.
      const stillAvoid = addLimit(state, 'movement', limit.text, limit.blockedGroups);
      return { cleared: true, stillAvoid, ...(around ? { next: 'They can train the rest of the body. Ask which exercises bother the injured spot, leave those out, and suggest seeing a doctor or physio if it isn’t getting better. If they only want upper body, skip any leg exercise that is still listed.' } : {}) };
    }
    default:
      throw invalidArguments();
  }
}
