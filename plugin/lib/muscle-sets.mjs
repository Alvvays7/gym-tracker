// Hard sets per muscle and week, the number many lifters plan by.
import { gymOnly } from './schedule.mjs';
import { dayKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';
import { coachNow } from './clock.mjs';

const legCurl = /\b(?:leg|hamstring|nordic|wrist|neck) curls?\b/i;
// What each exercise trains. A press also works the triceps, but only counts as half a set for them.
const muscles = [
  ['chest', /\b(?:bench press|chest press|floor press|incline\b.*\bpress|decline\b.*\bpress|push[- ]?ups?|pec deck|dips?|muscle[- ]?ups?|(?<!reverse )(?<!rear delt )fl(?:y|ye|yes|ies))\b/i, null, /\b(?:bench|reverse|pike) dips?\b|\bpike\b|\bclose[- ]grip\b/i],
  ['back', /\b(?:rows?|pull ?-?downs?|(?:pull|chin|muscle)[- ]?ups?|pull[- ]?overs?|lat raises?)\b/i, /\bdead ?lifts?\b/i, /\bupright\b/i],
  ['shoulders', /\b(?:(?:overhead|shoulder|military|arnold|kettlebell|push) press|raises?|pike|handstand push[- ]?ups?|upright rows?|face pulls?|reverse fl\w*|rear delt\w*)\b/i, /\b(?:bench press|chest press|floor press|incline\b.*\bpress|push[- ]?ups?|dips?)\b/i, /\b(?:calf|leg|knee|side-lying)\b.*\braises?\b/i],
  ['biceps', /\bcurls?\b/i, /\b(?:rows?|pull ?-?downs?|(?:pull|chin|muscle)[- ]?ups?)\b/i, legCurl],
  ['triceps', /\b(?:triceps?|push ?-?downs?|skull ?crushers?|close[- ]grip (?:bench press|push[- ]?ups?)|diamond push[- ]?ups?|bench dips?)\b/i, /\b(?:press|push[- ]?ups?|dips?|muscle[- ]?ups?)\b/i, /\bleg press\b/i],
  ['quads', /\b(?:squats?|leg press|lunges?|leg extensions?|step[- ]?ups?|pistols?|wall sits?|wall balls?|sled push|thrusters?)\b/i],
  ['hamstrings', /\b(?:dead ?lifts?|rdls?|romanian|good mornings?|(?:leg|hamstring|nordic) curls?|swings?)\b/i, /\b(?:hip thrusts?|glute bridges?|back extensions?)\b/i],
  ['glutes', /\b(?:hip thrusts?|glutes?|hip abduct\w*|side-lying leg raises?|bulgarian)\b/i, /\b(?:squats?|lunges?|step[- ]?ups?|dead ?lifts?|rdls?|romanian|leg press|good mornings?|swings?)\b/i],
  ['calves', /\b(?:calf|calves)\b/i],
  ['forearms', /\b(?:wrist curls?|reverse curls?|wrist rollers?|farmer\S* (?:carry|carries|walks?)|dead hangs?|grip\w*)\b/i, /\bhammer curls?\b/i],
  ['neck', /\bneck (?:curls?|extensions?|raises?)\b/i],
  ['core', /\b(?:planks?|crunch(?:es)?|sit[- ]?ups?|dead bugs?|bird dogs?|(?:hanging|lying) (?:leg|knee) raises?|ab wheel|russian twists?|side bends?|hollow|pallof|v[- ]?ups?|toes to bar)\b/i, /\b(?:carry|carries)\b/i],
];
const share = (name, [, direct, half, not]) => (not?.test(name) ? 0 : direct.test(name) ? 1 : half?.test(name) ? 0.5 : 0);

// Warm-ups are far lighter than the heaviest set, so they don't count.
const hardSets = sets => {
  const top = Math.max(0, ...sets.map(({ weight }) => weight ?? 0));
  const real = sets.filter(({ weight, reps, seconds }) => (reps || seconds) && (!top || (weight ?? 0) >= top * 0.6));
  const sides = ['left', 'right'].map(side => real.filter(set => set.side === side).length);
  return real.length - Math.min(...sides);
};

export function setsPerMuscle(state, now = coachNow(), weeks = 1) {
  const today = dayNumber(dayKey(now));
  const from = dayFromNumber(today - weeks * 7 + 1);
  const done = gymOnly(state, { small: true }).log.workouts.filter(({ day }) => day >= from && day <= dayFromNumber(today)).flatMap(({ exercises }) => exercises);
  if (!done.length) return null;
  const list = muscles.map(entry => ({ muscle: entry[0], sets: Math.round(done.reduce((all, { name, sets }) => all + share(name, entry) * hardSets(sets), 0) / weeks * 2) / 2 }));
  const unknown = [...new Set(done.filter(({ name, sets }) => sets.some(({ reps }) => reps) && !muscles.some(entry => share(name, entry))).map(({ name }) => name))];
  if (list.every(({ sets }) => !sets)) return null;
  return { perWeek: Object.fromEntries(list.filter(({ muscle, sets }) => sets || !['forearms', 'neck'].includes(muscle)).map(({ muscle, sets }) => [muscle, sets])), ...(unknown.length ? { notCounted: unknown } : {}),
    guide: 'About 10 hard sets a week per muscle builds well, 4 to 6 still works, especially for beginners and busy weeks, and much more than 20 is hard to recover from. Helpers in a big lift count as half.' };
}
