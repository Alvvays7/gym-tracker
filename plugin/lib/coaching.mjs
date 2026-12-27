import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { milestoneDates, needsCare, readPlan } from './goal.js';
import { allowedMoves, calorieTarget, dayKey, isUnderweight, movementGroups, proteinTarget } from './planner.js';
import { bodyAreas, choice, flag, integer, list, isRecord as record, number, object, string, tool } from './schema.mjs';

const activities = { seated: '1.2', light: '1.4', active: '1.6', 'very active': '1.75' };
const groups = Object.keys(movementGroups);
const limitTypes = ['injury', 'movement', 'health', 'underweight'];
const careTypes = [null, 'young', 'medical', 'eating'];

const detailFields = {
  age: integer(1, 120), height: number(30, 300), weight: number(1, 750),
  sex: choice(['female', 'male']), activity: choice(Object.keys(activities)), workoutDays: integer(1, 7),
};
const planFields = {
  reason: { type: 'string' }, calories: { type: 'number' }, protein: { type: 'number' }, sets: { type: 'number' },
  reps: { type: 'array', items: { type: 'number' } }, rest: { type: 'number' },
  focus: { type: 'array', items: string }, equipment: string, experience: string, track: string,
  habits: { type: 'array', items: string }, by: { type: ['string', 'null'], description: 'Target date, like 2027-06-01. Milestones are only kept when there is one.' },
  milestones: { type: 'array', items: string },
  cardio: { type: ['object', 'null'], description: 'For goals like running 5 km. The activity, with the distance or time they want to reach.',
    properties: { activity: string, distanceKm: { type: 'number' }, minutes: { type: 'number' } }, required: ['activity'] },
  targetLift: { type: ['object', 'null'], description: 'For goals like benching 100 kg. reps is 1 unless they say otherwise.',
    properties: { exercise: string, weight: { type: 'number' }, unit: choice(['kg', 'lb']), reps: { type: 'number' } }, required: ['exercise', 'weight', 'unit'] },
  targetWeight: { type: ['number', 'null'], description: 'The body weight they want to reach, in kg.' },
};

export const coachingTools = [
  tool('save_details', 'Save details the user gave. Height is in cm, weight is in kg, and workoutDays is weekly.', object(detailFields)),
  tool('save_goal', 'After the user approves the goal and plan, save their own words in text. Supply goalId to revise an existing goal. Set alongside when they want this next to their current goal; otherwise a new goal replaces it.',
    object({ text: string, goalId: string, plan: object(planFields), alongside: flag }, ['text', 'plan'])),
  tool('set_active_goals', 'Choose which saved goals count now, up to three, after the user agrees. The first one leads: it sets food, sets, and reps. The others add their focus, cardio, habits, and milestones. Goals left out are kept, but paused.',
    object({ goalIds: list(string, 1, 3) }, ['goalIds'])),
  tool('report_limit', 'Record a limit immediately with the user’s exact words. Injury pauses training. Supply any affected movement groups, and for pain the body area and the exercise that caused it, if known.',
    object({
      text: string, kind: choice(limitTypes), blockedGroups: { type: 'array', items: choice(groups) }, area: choice(bodyAreas), exercise: string,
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
const validDetails = details => only(details, Object.keys(detailFields)) &&
  Object.entries(details).every(([key, value]) => detailsMatch(value, detailFields[key]));

export function emptyState(facts = []) {
  return { facts, details: {}, goals: [], activeGoalId: null, alsoActive: [], limits: [] };
}

export function validState(state) {
  const goalVersion = goal => record(goal) && nonempty(goal.text) && record(goal.plan);
  return only(state, Object.keys(emptyState())) && Array.isArray(state.facts) &&
    state.facts.every(fact => typeof fact === 'string') && validDetails(state.details) &&
    Array.isArray(state.goals) && state.goals.every(goal => goalVersion(goal) && nonempty(goal.id) && day(goal.startedOn) &&
      Array.isArray(goal.revisions) && goal.revisions.every(goalVersion)) &&
    (state.activeGoalId === null || state.goals.some(goal => goal.id === state.activeGoalId)) &&
    Array.isArray(state.alsoActive) && new Set([state.activeGoalId, ...state.alsoActive]).size === state.alsoActive.length + 1 &&
    state.alsoActive.every(id => state.goals.some(goal => goal.id === id)) &&
    Array.isArray(state.limits) && state.limits.every(limit => record(limit) && nonempty(limit.id) &&
      nonempty(limit.text) && day(limit.reportedOn) && limitTypes.includes(limit.kind) && careTypes.includes(limit.care) && validGroups(limit.blockedGroups));
}

function restrictions({ details, limits }) {
  return {
    trainingPaused: limits.some(limit => limit.kind === 'injury'),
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
  return others.length ? {
    ...plan, protein: Math.max(plan.protein, ...others.map(({ protein }) => protein)), focus: add('focus').slice(0, 4), habits: add('habits'),
    ...first('cardio'), ...first('targetLift'), ...first('targetWeight'),
  } : plan;
}

const restricting = /\b(?:skip\w*|fast(?:s|ed|ing)?|starv\w*|deficit|diet\w*|calories?|kcal|carbs?|cut\w*|los(?:e|ing)|lost|less|smaller|weigh\w*)\b/i;

// Calorie counts and weight trends can do harm to someone with an eating disorder.
export const hidesNumbers = state => state.limits.some(({ care }) => care === 'eating');
export const hiddenNumbers = 'Food and weight numbers are hidden because of a reported eating disorder. Keep the conversation away from them.';

// The shape the shared planner and check-in code expect.
export function coachProfile(state) {
  const goal = activeGoal(state);
  const limits = restrictions(state);
  const { details } = state;
  return {
    ...details, goal: goal?.text ?? '', goalStarted: goal?.startedOn, plan: mergedPlan(state, limits), cardioIsMain: Boolean(goal?.plan.cardio),
    workoutDays: details.workoutDays ?? 3, equation: details.sex, activity: activities[details.activity], calorieOverride: '',
    foodHold: limits.foodHold, foodSince: goal?.foodSince ?? '', paused: limits.trainingPaused, blockedGroups: limits.blockedGroups,
  };
}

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
  if (limits.trainingPaused) notices.push('Training is paused until you clearly ask to resume.');
  if (limits.blockedGroups.length) notices.push('Avoid these movement groups: ' + limits.blockedGroups.map(group => movementGroups[group]).join(', ') + '.');

  // Free-text plan fields can contain exercise or diet instructions that the server cannot filter reliably.
  // A pause is temporary, so everything hides. Lasting limits keep habits and milestones, which are the goal itself.
  if (plan && limits.trainingPaused) {
    milestones = [];
    plan = { ...plan, reason: '', habits: [], sets: null, reps: null, rest: null, focus: [], ...(plan.cardio ? { cardio: null } : {}), ...(plan.targetLift ? { targetLift: null } : {}) };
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
    goals: state.goals.map(({ id, text }) => ({ id, text })),
    ...(state.alsoActive.length ? { alongside: liveGoals(state).slice(1).map(({ id, text, startedOn }) => ({ id, text, startedOn })) } : {}),
    plan: plan && { ...plan, milestones }, limits, targets, notices,
    missingDetails: Object.keys(detailFields).filter(key => !Object.hasOwn(details, key)),
  };
}

function addLimit(state, kind, text, blockedGroups = [], care = null) {
  const existing = state.limits.find(limit => limit.kind === kind && limit.text === text);
  if (existing) {
    existing.blockedGroups = [...new Set([...existing.blockedGroups, ...blockedGroups])];
    return existing.id;
  }
  const id = randomUUID();
  state.limits.push({ id, kind, text, blockedGroups: [...new Set(blockedGroups)], care, reportedOn: dayKey() });
  return id;
}

const injuryWords = /\bi (?:just |recently )?(?:hurt|injured|sprained|strained|tore|broke|fractured|pulled) my\b|\bmy [\w -]{1,40} (?:hurts|is injured|is in pain)\b|\bi (?:have|got|suffered) (?:an? |a \w+ )?(?:injury|sprain|fracture|tear)\b/i;
const underweightWords = /\bi(?:['’]m| am) (?:currently |still |clinically )?underweight\b/i;

// "I tore my ACL in 2015" is history. The AI can still report it if it matters now.
const pastWords = /\b(?:years? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to)\b/i;

export function recordLimits(state, text, kind, blockedGroups = []) {
  const care = needsCare(text);
  const ids = [];
  if (kind === 'injury' || (injuryWords.test(text) && !pastWords.test(text))) ids.push(addLimit(state, 'injury', text, blockedGroups));
  else if (blockedGroups.length) ids.push(addLimit(state, 'movement', text, blockedGroups));
  if (kind === 'health' || care) ids.push(addLimit(state, 'health', text, [], care));
  if (kind === 'underweight' || underweightWords.test(text)) ids.push(addLimit(state, 'underweight', text));
  return ids;
}

// Say what the limits changed, so the coach can explain it.
function adjustments(asked, saved) {
  return Object.keys(asked).filter(key => key !== 'reason' && !isDeepStrictEqual(asked[key] ?? null, saved[key] ?? null))
    .map(key => ({ field: key, asked: asked[key], saved: saved[key] ?? null }));
}

function saveGoal(state, { text, goalId, plan, alongside = false }) {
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
      ...(others.some(other => other.plan.calories * main.plan.calories < 0) ? { conflict: 'One goal needs more food and another less. Food follows the main goal, “' + main.text + '”. Say so, and offer to do them one after the other.' } : {}),
    };
  };

  if (goal) {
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

function requireClear(state, limit, text) {
  if (!confirmsClear(text)) throw new Error(limit.kind === 'injury'
    ? 'Ask the user to explicitly say they want to resume training.'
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
      return { active: liveGoals(state).map(({ text }) => text) };
    }
    case 'report_limit': {
      const { kind, text, blockedGroups = [], exercise } = args;
      if (!only(args, ['kind', 'text', 'blockedGroups', 'area', 'exercise']) ||
          ['area', 'exercise'].some(key => Object.hasOwn(args, key) && !nonempty(args[key])) || !limitTypes.includes(kind) ||
          !nonempty(text) || !validGroups(blockedGroups) || (kind === 'movement' && !blockedGroups.length)) throw invalidArguments();
      return { limitIds: recordLimits(state, text.trim(), kind, [...blockedGroups, ...(exercise && kind === 'injury' ? groupsFor(exercise) : [])]) };
    }
    case 'clear_limit': {
      if (!only(args, ['limitId', 'text']) || !nonempty(args.limitId) || !nonempty(args.text)) throw invalidArguments();
      const index = state.limits.findIndex(limit => limit.id === args.limitId);
      if (index === -1) return { cleared: false };
      requireClear(state, state.limits[index], args.text);
      const [limit] = state.limits.splice(index, 1);
      if (limit.kind !== 'injury' || !limit.blockedGroups.length) return { cleared: true };
      // Training again isn't the same as the movement being safe again.
      const stillAvoid = addLimit(state, 'movement', limit.text, limit.blockedGroups);
      return { cleared: true, stillAvoid };
    }
    default:
      throw invalidArguments();
  }
}
