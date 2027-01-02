import { coachNow } from './clock.mjs';
import { cardioKind, dayKey, exerciseKey } from './planner.js';
import { weekdayOf, weekdays } from './progress.js';
import { choice, date, list, number, object, problem, text, tool } from './schema.mjs';

export const kinds = ['barbell', 'dumbbells', 'kettlebells', 'cables', 'machines', 'bench', 'pull-up bar', 'dip bars', 'bands', 'smith machine', 'suspension trainer', 'sandbag', 'medicine ball', 'weight vest', 'sled'];
const units = ['kg', 'lb'];
const sizes = list(number(0.5, 200), 1, 40);
const fields = { place: text(60), have: list(choice(kinds), 0, kinds.length), heaviestDumbbell: number(1, 200), dumbbells: sizes, kettlebells: sizes, barWeight: number(2, 40), plates: list(number(0.25, 50), 1, 12), unit: choice(units), weekdays: list(choice(weekdays), 1, 7), until: date };

export const equipmentTools = [
  tool('save_equipment', 'Save the equipment they have, after they confirm it. Add until for a temporary place such as a hotel. When they train in different places on fixed days, save each place with its weekdays. Otherwise leave both out: places without days all stay, the last one saved is the usual one, and place in get_today and log_workout picks another. When they’ve left a place for good, name it in insteadOf. An empty list means bodyweight only. machines includes a Smith machine; name smith machine by itself when that’s all they have. A suspension trainer is a TRX or rings. For a home barbell, plates lists the sizes they have, one of each, and barWeight is the empty bar. When they own only a few dumbbells or kettlebells, list every size they have, so the plan uses only those. unit is what’s written on the weights there; plans use it. '
    + 'From a photo of a gym, list only what you can clearly see and ask about the rest.', object({ ...fields, insteadOf: { ...text(60), description: 'A saved place they don’t use any more, which goes away.' } }, ['place', 'have'])),
];
export const storedEquipment = list(object(fields, ['place', 'have']), 0, 9);

export function saveEquipment(state, args, now = coachNow()) {
  const found = problem(equipmentTools[0].inputSchema, args);
  if (found) throw new Error(found);
  // Someone who logs in pounds has pounds on the dumbbells too, unless they say otherwise.
  const { insteadOf, ...sent } = args;
  args = sent;
  const gone = insteadOf && state.log.equipment.find(entry => samePlace(entry, insteadOf));
  if (insteadOf && !gone) throw new Error('No saved place is called ' + insteadOf.trim() + '. Saved: ' + (state.log.equipment.map(entry => entry.place).join(', ') || 'none') + '.');
  const { unit = state.log.workouts.at(-1)?.exercises.at(-1)?.unit ?? 'kg', ...entry } = args;
  for (const kind of ['dumbbells', 'kettlebells']) {
    if (!entry[kind]) continue;
    entry[kind] = [...new Set(entry[kind])].sort((first, second) => first - second);
    entry.have = [...entry.have, kind];
  }
  if (entry.dumbbells) entry.heaviestDumbbell = entry.dumbbells.at(-1);
  if (entry.until && entry.until < dayKey(now)) throw new Error('That end date has already passed.');
  const kit = { ...entry, have: [...new Set(entry.have)], ...(args.unit || entry.heaviestDumbbell || entry.kettlebells || entry.barWeight || entry.plates ? { unit } : {}) };
  if (entry.until && entry.weekdays) throw new Error('Use until for a temporary place or weekdays for a regular one, not both.');
  if (kit.weekdays) kit.weekdays = weekdays.filter(name => entry.weekdays.includes(name));
  // One temporary place, a few for any day with the newest as the usual one, and others for their own weekdays.
  const kindOf = ({ until, weekdays: on }) => (until ? 'until' : on ? 'days' : 'usual');
  const beside = [];
  const kept = state.log.equipment.flatMap(other => {
    if (kindOf(kit) === 'until' || kindOf(other) === 'until') return kindOf(kit) === kindOf(other) ? [] : [other];
    if (samePlace(other, kit.place) || other === gone) return [];
    if (kindOf(kit) === 'usual' && kindOf(other) === 'usual') beside.push(other);
    if (kindOf(kit) === 'usual' || kindOf(other) === 'usual') return [other];
    const left = other.weekdays.filter(name => !kit.weekdays.includes(name));
    return left.length ? [{ ...other, weekdays: left }] : [];
  });
  // Until now there was one place, so that's where they trained. Machines are compared per place from here on.
  if (state.log.equipment.length === 1 && kept.length === 1 && !kept[0].until) {
    for (const workout of state.log.workouts) workout.place ??= kept[0].place;
  }
  // Nobody trains in five gyms. The oldest makes room.
  while (beside.length > 3) kept.splice(kept.indexOf(beside.shift()), 1);
  state.log.equipment = [...kept, kit];
  return { saved: true, equipment: kit, ...(beside.length ? { alsoSaved: beside.map(({ place }) => place), hint: 'Plans now go by ' + kit.place + ' unless you pass place. Ask if they still use ' + beside.map(({ place }) => place).join(' and ') + '. If they do, ask where they are before planning and logging, and pass it as place, because the same machine can weigh differently there. With fixed days, save each place with its weekdays. If they’ve left it, save ' + kit.place + ' again with insteadOf.' } : {}) };
}

const samePlace = ({ place }, name) => place.trim().toLowerCase() === name.trim().toLowerCase();

// A gym with machines nearly always has a Smith machine too.
export function currentKit(state, day) {
  const kit = placeOn(state, day);
  return kit?.have.includes('machines') && !kit.have.includes('smith machine') ? { ...kit, have: [...kit.have, 'smith machine'] } : kit;
}
function placeOn(state, day) {
  const { equipment } = state.log;
  const regular = equipment.filter(({ until }) => !until);
  return equipment.find(({ until }) => until && until >= day) ?? regular.find(({ weekdays: on }) => on?.includes(weekdayOf(day))) ?? regular.findLast(({ weekdays: on }) => !on)
    // On a day without a place, a session for the simpler one works anywhere.
    ?? regular.sort((first, second) => first.have.length - second.have.length)[0] ?? null;
}

// Today they're somewhere else than usual, so plan as if they always were.
export function atPlace(state, place, day) {
  if (!place) return state;
  const kit = state.log.equipment.find(entry => samePlace(entry, place));
  if (!kit) throw new Error('No saved place is called ' + place.trim() + '. Saved: ' + (state.log.equipment.map(entry => entry.place).join(', ') || 'none') + '.');
  const { weekdays: _, ...rest } = kit;
  return { ...state, log: { ...state.log, equipment: [{ ...rest, until: day }] } };
}

// With several places, only the best equipped one is trusted to have what its list leaves out.
export const isLimited = (state, kit) => Boolean(kit?.until) || Boolean(kit && state.log.equipment.some(other => !other.until && other.have.length > kit.have.length));

// Kettlebells come in fixed sizes everywhere, so these are used when nobody listed theirs.
const usualKettlebells = { kg: [4, 6, 8, 10, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48], lb: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100] };

// The weights that exist for an exercise, lightest first. Null means small steps are fine. theirs says they listed them.
export function sizesFor(kit, name, unit) {
  const goblet = /\bgoblet\b/i.test(name) && !/\b(?:dumbbells?|db)\b/i.test(name);
  const kind = /\b(?:kettlebells?|kb)\b/i.test(name) || (goblet && kit?.have.includes('kettlebells') && !kit.have.includes('dumbbells')) ? 'kettlebells'
    : /\b(?:dumbbells?|db)\b/i.test(name) || needs(name)?.includes('dumbbells') ? 'dumbbells'
      // Lunges and calf raises take whatever they have, when there's nothing else to load them with.
      : /\b(?:lunges?|step[- ]?ups?|split squats?|calf|glute bridges?)\b/i.test(name) && !needs(name)?.length && !kit?.have.some(item => ['barbell', 'machines', 'cables'].includes(item)) ? ['dumbbells', 'kettlebells'].find(item => kit?.[item]) ?? null : null;
  if (!kind) return null;
  if (!kit?.[kind]) return kind === 'kettlebells' ? { theirs: false, list: usualKettlebells[unit] } : null;
  const factor = kit.unit === unit ? 1 : unit === 'kg' ? 0.45359237 : 1 / 0.45359237;
  return { theirs: true, list: kit[kind].map(size => (factor === 1 ? size : Math.round(size * factor * 10) / 10)) };
}

// What an exercise needs. Null means the name doesn't say, so it's left alone.
export function needs(name) {
  if (cardioKind(name)) return [];
  if (/\b(?:trx|suspension|rings?)\b/i.test(name)) return ['suspension trainer'];
  if (/\bsmith\b/i.test(name)) return ['smith machine'];
  if (/\bsandbags?\b/i.test(name)) return ['sandbag'];
  if (/\bwall balls?\b|\bmedicine balls?\b|\bmed ball\b|\bslam balls?\b/i.test(name)) return ['medicine ball'];
  if (/\b(?:sled|prowler)\b/i.test(name)) return ['sled'];
  if (/\btowels?\b|\bsupermans?\b|\bsnow angels?\b|\bshoulder taps?\b|\bburpee\b/i.test(name)) return [];
  if (/\b(?:farmer\S*|suitcase) (?:carry|carries|walks?)\b/i.test(name) && !/\bkettlebells?\b/i.test(name)) return ['dumbbells'];
  // Lying on a bench or bed with the head free. A small plate comes much later.
  if (/\bneck (?:curls?|extensions?)\b/i.test(name) && !/\b(?:machine|harness|cable|band)\b/i.test(name)) return [];
  const found = [];
  if (/\b(?:dumbbells?|db|hammer curls?)\b/i.test(name)) found.push('dumbbells');
  if (/\bkettlebells?\b/i.test(name)) found.push('kettlebells');
  if (/\bgoblet\b/i.test(name) && !found.length) found.push('dumbbells');
  if (/\bbands?(?:ed)?\b/i.test(name)) found.push('bands');
  if (/\b(?:cables?|pull ?-?downs?|push ?-?downs?|face pulls?)\b|\brope (?:push|triceps|curls?|hammer)/i.test(name) && !found.length) found.push('cables');
  if (/\b(?:machine|leg press|hack squat|pec deck|assisted)\b|\b(?:leg|hamstring) (?:curl|extension)s?\b|\bseated calf\b/i.test(name) && !found.length) found.push('machines');
  if (/\bbarbell|\bbb\b/i.test(name)) found.push('barbell');
  if (!found.length && /\b(?:pull|chin|muscle)[- ]?ups?\b|\bhanging\b/i.test(name)) return ['pull-up bar'];
  if (!found.length && /\bstraight[- ]bar dips?\b/i.test(name)) return ['pull-up bar'];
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
  [/\b(?:sled|prowler) pull\b/i, ['Seated cable row', 'One-arm dumbbell row', 'Kettlebell row', 'TRX row', 'Band row', 'Doorway towel row']],
  [/\b(?:sled|prowler)\b/i, ['Leg press', 'Dumbbell split squat', 'Goblet squat', 'Kettlebell goblet squat', 'Walking lunge']],
  [/\bsandbag lunges?\b/i, ['Dumbbell walking lunge', 'Kettlebell walking lunge', 'Walking lunge']],
  [/\bwall balls?\b/i, ['Dumbbell thruster', 'Kettlebell thruster', 'Sandbag thruster', 'Bodyweight squat']],
  [/\bfarmer\S* (?:carry|carries|walks?)\b/i, ['Kettlebell farmer’s carry', 'Sandbag carry']],
  [/\b(?:lateral|side) raises?\b/i, ['Dumbbell lateral raise', 'Band lateral raise']],
  [/\bcal(?:f|ves)\b/i, ['Standing calf raise']],
  [/\b(?:leg|hamstring) curls?\b|\bdead ?lifts?\b|\brdl\b|\bromanian\b|\bhip thrusts?\b|\bglute\b|\bgood mornings?\b|\bback extensions?\b/i, ['Barbell Romanian deadlift', 'Dumbbell Romanian deadlift', 'Kettlebell deadlift', 'Smith machine Romanian deadlift', 'TRX leg curl', 'Sandbag deadlift', 'Single-leg glute bridge', 'Glute bridge']],
  [/\bsquats?\b|\bleg press\b|\blunges?\b|\bleg extensions?\b|\bstep[- ]?ups?\b/i, ['Leg press', 'Dumbbell split squat', 'Goblet squat', 'Kettlebell goblet squat', 'Smith machine squat', 'Sandbag squat', 'Reverse lunge', 'Bodyweight squat']],
  [/\btriceps?\b|\bpush ?-?downs?\b|\bskull ?crushers?\b|\bkickbacks?\b/i, ['Rope triceps pushdown', 'Dumbbell triceps extension', 'Band triceps pushdown', 'TRX triceps press', 'Close-grip push-ups']],
  [/\bwrist curls?\b/i, ['Dumbbell wrist curl', 'Barbell wrist curl', 'Kettlebell wrist curl', 'Band wrist curl']],
  [/\bcurls?\b/i, ['Dumbbell curl', 'Cable curl', 'Band curl', 'TRX biceps curl']],
  [/\b(?:pull|chin)[- ]?ups?\b|\bpull ?-?downs?\b/i, ['Lat pulldown', 'Pull-ups', 'One-arm dumbbell row', 'Kettlebell row', 'Band pulldown', 'TRX row', 'Smith machine row', 'Sandbag row', 'Doorway towel row']],
  [/\brows?\b|\bface pulls?\b/i, ['Seated cable row', 'One-arm dumbbell row', 'Kettlebell row', 'Barbell row', 'Band row', 'TRX row', 'Smith machine row', 'Sandbag row', 'Negative pull-ups', 'Doorway towel row']],
  [/\b(?:overhead|shoulder|military|arnold)\b.*\bpress\b|\bohp\b|\bpike\b/i, ['Dumbbell shoulder press', 'Kettlebell press', 'Band shoulder press', 'Smith machine shoulder press', 'Pike push-ups']],
  [/\bpress\b|\bpush[- ]?ups?\b|\bfl(?:y|ye|yes|ies)\b|\bdips?\b|\bpec deck\b/i, ['Barbell bench press', 'Dumbbell bench press', 'Machine chest press', 'Dumbbell floor press', 'Smith machine bench press', 'Push-ups']],
];

const fits = (name, have) => (needs(name) ?? []).every(item => have.includes(item));

// Swaps what the place doesn't have or the person never wants, never repeating an exercise and never using one that allow() rejects.
// A bodyweight plan still uses what they own, because pulling and heavy legs need something to hold.
const better = [
  ['suspension trainer', { 'Doorway towel row': 'TRX row', 'Towel biceps curl': 'TRX biceps curl', 'Glute bridge': 'TRX leg curl' }],
  ['pull-up bar', { 'Doorway towel row': 'Negative pull-ups' }],
  ['sandbag', { 'Doorway towel row': 'Sandbag row', 'Bodyweight squat': 'Sandbag squat', 'Glute bridge': 'Sandbag deadlift' }],
];
export const withGear = (kit, name) => better.find(([item, names]) => kit?.have.includes(item) && names[name])?.[1][name] ?? name;

export function fitEquipment(moves, kit, allow = () => true, unwanted = () => false) {
  if (!kit && !moves.some(({ name }) => unwanted(name))) return { moves, swapped: [], missing: [], unsafe: [] };
  const suits = name => !unwanted(name) && (!kit || fits(name, kit.have));
  const used = new Set(moves.filter(({ name }) => suits(name)).map(({ name }) => exerciseKey(name)));
  const swapped = [];
  const missing = [];
  const unsafe = [];
  const kept = moves.flatMap(move => {
    if (suits(move.name)) return [move];
    const options = movements.find(([pattern]) => pattern.test(move.name))?.[1] ?? [];
    const name = options.find(option => suits(option) && !used.has(exerciseKey(option)) && allow(option));
    const reason = unwanted(move.name);
    if (!name) { if (!reason) missing.push(move.name); else if (typeof reason === 'string') unsafe.push(move.name); return []; }
    used.add(exerciseKey(name));
    swapped.push({ from: move.name, to: name, ...(reason ? { because: typeof reason === 'string' ? reason : 'they never want it' } : {}) });
    // Distances, and the few reps of a hard step such as lowering from a bar, don't suit what comes instead.
    const { each, range, ...rest } = move;
    return [{ ...rest, name, ...(range && !each && !(move.towards && range[0] < 8) ? { range } : {}) }];
  });
  return { moves: kept, swapped, missing, unsafe };
}
