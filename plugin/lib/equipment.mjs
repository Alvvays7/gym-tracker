import { cardioKind, dayKey, exerciseKey } from './planner.js';
import { choice, date, list, number, object, problem, text, tool } from './schema.mjs';

export const kinds = ['barbell', 'dumbbells', 'kettlebells', 'cables', 'machines', 'bench', 'pull-up bar', 'dip bars', 'bands'];
const units = ['kg', 'lb'];
const fields = { place: text(60), have: list(choice(kinds), 0, kinds.length), heaviestDumbbell: number(1, 200), barWeight: number(2, 40), plates: list(number(0.25, 50), 1, 12), unit: choice(units), until: date };

export const equipmentTools = [
  tool('save_equipment', 'Save the equipment they have, after they confirm it. Add until for a temporary place such as a hotel, and leave it out for where they usually train. An empty list means bodyweight only. For a home barbell, plates lists the sizes they have, one of each, and barWeight is the empty bar. '
    + 'From a photo of a gym, list only what you can clearly see and ask about the rest.', object(fields, ['place', 'have'])),
];
export const storedEquipment = list(object(fields, ['place', 'have']), 0, 2);

export function saveEquipment(state, args, now = new Date()) {
  const found = problem(equipmentTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { unit = 'kg', ...entry } = args;
  if (entry.until && entry.until < dayKey(now)) throw new Error('That end date has already passed.');
  const kit = { ...entry, have: [...new Set(entry.have)], ...(entry.heaviestDumbbell || entry.barWeight || entry.plates ? { unit } : {}) };
  // One usual place, and at most one temporary one.
  state.log.equipment = [...state.log.equipment.filter(({ until }) => Boolean(until) !== Boolean(entry.until)), kit];
  return { saved: true, equipment: kit };
}

export function currentKit(state, day) {
  return state.log.equipment.find(({ until }) => until && until >= day) ?? state.log.equipment.find(({ until }) => !until) ?? null;
}

// What an exercise needs. Null means the name doesn't say, so it's left alone.
export function needs(name) {
  if (cardioKind(name)) return [];
  const found = [];
  if (/\b(?:dumbbells?|db|hammer curls?)\b/i.test(name)) found.push('dumbbells');
  if (/\bkettlebells?\b/i.test(name)) found.push('kettlebells');
  if (/\bgoblet\b/i.test(name) && !found.length) found.push('dumbbells');
  if (/\bbands?(?:ed)?\b/i.test(name)) found.push('bands');
  if (/\b(?:cables?|pull ?-?downs?|push ?-?downs?|face pulls?)\b|\brope (?:push|triceps|curls?|hammer)/i.test(name) && !found.length) found.push('cables');
  if (/\b(?:machine|smith|leg press|hack squat|pec deck|assisted)\b|\b(?:leg|hamstring) (?:curl|extension)s?\b|\bseated calf\b/i.test(name) && !found.length) found.push('machines');
  if (/\bbarbell|\bbb\b/i.test(name)) found.push('barbell');
  if (!found.length && /\b(?:pull|chin|muscle)[- ]?ups?\b|\bhanging\b/i.test(name)) return ['pull-up bar'];
  if (!found.length && /\bdips?\b/i.test(name) && !/\bbench dips?\b/i.test(name)) return ['dip bars'];
  if (/\b(?:push[- ]?ups?|bodyweight|glute bridges?|dead bugs?|bird dogs?|planks?|lunges?|step[- ]?ups?|split squats?|sit[- ]?ups?|crunch(?:es)?|pistol|air squats?|burpees?|(?:standing )?calf|leg raises?|side-lying)\b/i.test(name) && !found.length) return [];
  if (!found.length && /\b(?:bench press|squats?|dead ?lifts?|rdl|romanian|overhead press|military press|hip thrusts?|good mornings?|bent[- ]over rows?|barbell rows?)\b/i.test(name)) found.push('barbell');
  // Small lifts and supported rows are done with dumbbells unless the name says otherwise.
  if (!found.length && /\braises?\b|\bcurls?\b|\btriceps?\b|\bflye?s?\b|\bshrugs?\b|\b(?:one|single)-arm\b|\bsupported row\b/i.test(name)) found.push('dumbbells');
  if (!found.length && /\brows?\b/i.test(name)) found.push('barbell');
  if (/\b(?:bench|incline|decline)\b/i.test(name) && !found.includes('machines') && !found.includes('cables') || /\bchest-supported\b/i.test(name)) found.push('bench');
  return found.length ? found : null;
}

// Similar movements, from the closest to the ones that need nothing. Leg curls come before arm curls.
const movements = [
  [/\b(?:lateral|side) raises?\b/i, ['Dumbbell lateral raise', 'Band lateral raise']],
  [/\bcal(?:f|ves)\b/i, ['Standing calf raise']],
  [/\b(?:leg|hamstring) curls?\b|\bdead ?lifts?\b|\brdl\b|\bromanian\b|\bhip thrusts?\b|\bglute\b|\bgood mornings?\b|\bback extensions?\b/i, ['Barbell Romanian deadlift', 'Dumbbell Romanian deadlift', 'Kettlebell deadlift', 'Single-leg glute bridge', 'Glute bridge']],
  [/\bsquats?\b|\bleg press\b|\blunges?\b|\bleg extensions?\b|\bstep[- ]?ups?\b/i, ['Leg press', 'Dumbbell split squat', 'Goblet squat', 'Kettlebell goblet squat', 'Reverse lunge', 'Bodyweight squat']],
  [/\btriceps?\b|\bpush ?-?downs?\b|\bskull ?crushers?\b|\bkickbacks?\b/i, ['Rope triceps pushdown', 'Dumbbell triceps extension', 'Band triceps pushdown', 'Close-grip push-ups']],
  [/\bcurls?\b/i, ['Dumbbell curl', 'Cable curl', 'Band curl']],
  [/\b(?:pull|chin)[- ]?ups?\b|\bpull ?-?downs?\b/i, ['Lat pulldown', 'Pull-ups', 'One-arm dumbbell row', 'Kettlebell row', 'Band pulldown']],
  [/\brows?\b|\bface pulls?\b/i, ['Seated cable row', 'One-arm dumbbell row', 'Kettlebell row', 'Barbell row', 'Band row']],
  [/\b(?:overhead|shoulder|military|arnold)\b.*\bpress\b|\bohp\b|\bpike\b/i, ['Dumbbell shoulder press', 'Kettlebell press', 'Band shoulder press', 'Pike push-ups']],
  [/\bpress\b|\bpush[- ]?ups?\b|\bfl(?:y|ye|yes|ies)\b|\bdips?\b|\bpec deck\b/i, ['Barbell bench press', 'Dumbbell bench press', 'Machine chest press', 'Dumbbell floor press', 'Push-ups']],
];

const fits = (name, have) => (needs(name) ?? []).every(item => have.includes(item));

// Swaps what the place doesn't have or the person never wants, never repeating an exercise and never using one that allow() rejects.
export function fitEquipment(moves, kit, allow = () => true, unwanted = () => false) {
  if (!kit && !moves.some(({ name }) => unwanted(name))) return { moves, swapped: [], missing: [] };
  const suits = name => !unwanted(name) && (!kit || fits(name, kit.have));
  const used = new Set(moves.filter(({ name }) => suits(name)).map(({ name }) => exerciseKey(name)));
  const swapped = [];
  const missing = [];
  const kept = moves.flatMap(move => {
    if (suits(move.name)) return [move];
    const options = movements.find(([pattern]) => pattern.test(move.name))?.[1] ?? [];
    const name = options.find(option => suits(option) && !used.has(exerciseKey(option)) && allow(option));
    if (!name) { if (!unwanted(move.name)) missing.push(move.name); return []; }
    used.add(exerciseKey(name));
    swapped.push({ from: move.name, to: name, ...(unwanted(move.name) ? { because: 'they never want it' } : {}) });
    return [{ ...move, name }];
  });
  return { moves: kept, swapped, missing };
}
