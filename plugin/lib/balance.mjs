import { coachNow } from './clock.mjs';
import { unfit } from './conditions.mjs';
import { cardioKind, dayKey } from './planner.js';
import { dayNumber } from './progress.js';
import { gymOnly, sportNamed } from './schedule.mjs';

// The parts that need direct work. Shoulders and arms get plenty from pressing and pulling.
const areas = {
  chest: { pattern: /\b(?:bench|chest|push[- ]?ups?|pec|floor press|incline|decline|dips?)\b|(?<!reverse )(?<!rear delt )\bfl(?:y|ye|yes|ies)\b/i, blockedBy: 'shoulders', ideas: ['Dumbbell bench press', 'Push-ups'] },
  back: { pattern: /\b(?:rows?|rowing|pull[- ]?downs?|pull[- ]?ups?|chin[- ]?ups?|lats?|pull[- ]?overs?)\b/i, blockedBy: 'back', ideas: ['Seated cable row', 'One-arm dumbbell row'] },
  'front of the legs': { pattern: /\b(?:squats?|leg press|lunges?|leg extensions?|step[- ]?ups?|pistols?|wall sits?)\b/i, blockedBy: 'knees', ideas: ['Leg press', 'Goblet squat'] },
  'back of the legs': { pattern: /\b(?:dead ?lifts?|rdls?|romanian|(?:leg|hamstring) curls?|hip thrusts?|glutes?|good mornings?|back extensions?|swings?)\b/i, blockedBy: 'back', ideas: ['Dumbbell Romanian deadlift', 'Seated leg curl', 'Glute bridge'] },
};
const others = /\b(?:curls?|triceps?|push ?downs?|raises?|press|shrugs?|planks?|crunch\w*|sit[- ]?ups?|core|abs?|calf|calves|face pulls?|delts?|dead bugs?|bird dogs?|skull ?crushers?|kickbacks?|extensions?|carry|carries|walks?)\b/i;

// A chest-supported or incline row is for the back. The chest only leans on the bench.
export const areaOf = name => Object.keys(areas).filter(area => areas[area].pattern.test(name) && !(area === 'chest' && areas.back.pattern.test(name)));
export const ideasFor = area => areas[area].ideas;

// Areas with next to no work in four weeks, while others got plenty.
export function neglectedAreas(state, blockedGroups, now = coachNow()) {
  const today = dayNumber(dayKey(now));
  const workouts = gymOnly(state, { small: true }).log.workouts.filter(({ day }) => today - dayNumber(day) < 28 && today >= dayNumber(day));
  const days = [...new Set(workouts.map(({ day }) => day))];
  if (days.length < 6 || today - dayNumber(days[0]) < 20) return [];
  const sets = Object.fromEntries(Object.keys(areas).map(area => [area, 0]));
  let known = 0;
  let all = 0;
  for (const { name, sets: done } of workouts.flatMap(({ exercises }) => exercises)) {
    const kind = cardioKind(name);
    if (kind) {
      // Running and cycling are leg work too.
      if (['running', 'cycling', 'rowing machine'].includes(kind)) { sets['front of the legs'] += 2; sets['back of the legs'] += 2; }
      if (kind === 'rowing machine' || kind === 'swimming') sets.back += 2;
      continue;
    }
    const found = areaOf(name);
    all += done.length;
    if (found.length || others.test(name)) known += done.length;
    for (const area of found) sets[area] += done.length;
  }
  // A match works the legs as well.
  const played = state.log.workouts.filter(({ day }) => today - dayNumber(day) < 28).flatMap(({ exercises }) => exercises).filter(({ name }) => sportNamed(state, name)?.legs).length;
  sets['front of the legs'] += played * 3;
  sets['back of the legs'] += played * 3;
  // With many names in another language, a missing area may just be one it can't read.
  if (all < 24 || known < all * 0.8) return [];
  const most = Math.max(...Object.values(sets), all / 4);
  return Object.keys(areas).filter(area => sets[area] <= Math.min(4, most * 0.15) && !blockedGroups.includes(areas[area].blockedBy) && areas[area].ideas.some(name => !unfit(state, name)))
    .map(area => ({ area, setsIn4Weeks: sets[area] }));
}
