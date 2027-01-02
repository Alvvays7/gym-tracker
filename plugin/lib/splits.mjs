// Which muscles come on which day, for people who train often or who like it that way.
import { areaOf } from './balance.mjs';
import { currentKit, withGear } from './equipment.mjs';
import { allowedMoves } from './planner.js';
import { isAvoided, legsRest } from './schedule.mjs';
import { isSore, soreOn } from './soreness.mjs';
import { bodyOf, unfit } from './conditions.mjs';
import { focusMoves, inOrder, smallRange } from './full-body.mjs';
import { dayNumber } from './progress.js';

const legs = name => areaOf(name).some(area => /legs/.test(area)) || /\b(?:calf|calves|legs?|hips?|glutes?|adduct\w*|abduct\w*|squats?|lunges?)\b/i.test(name);
const back = name => !legs(name) && (areaOf(name).includes('back') || /\bface pulls?\b|\brear delts?\b|\breverse fl|\bshrugs?\b|\bsupermans?\b|\bsnow angels?\b/i.test(name));
const chest = name => !legs(name) && !back(name) && areaOf(name).includes('chest') && !/\bpike\b/i.test(name);
const triceps = name => /\btriceps?\b|\bpush ?-?downs?\b|\bskull ?crushers?\b|\bkickbacks?\b/i.test(name);
const biceps = name => !legs(name) && !/\bneck\b/i.test(name) && /\bcurls?\b/i.test(name);
const shoulders = name => !legs(name) && !back(name) && !chest(name) && /\braises?\b|\b(?:overhead|shoulder|military|arnold|push|kettlebell) press\b|\bpike\b|\bshoulder taps?\b/i.test(name);
const push = name => chest(name) || shoulders(name) || (!legs(name) && triceps(name));
const pull = name => back(name) || biceps(name);
const belongs = { push, pull, legs, upper: name => push(name) || pull(name), lower: legs, chest, back, shoulders, arms: name => biceps(name) || (!legs(name) && triceps(name)) };
const titles = { push: 'Push session', pull: 'Pull session', legs: 'Leg session', upper: 'Upper-body session', lower: 'Lower-body session', chest: 'Chest session', back: 'Back session', shoulders: 'Shoulder session', arms: 'Arm session' };
const orders = { 'push pull legs': ['push', 'pull', 'legs'], 'upper lower': ['upper', 'lower'], 'body parts': ['chest', 'back', 'legs', 'shoulders', 'arms'] };

const m = (name, area, light = false) => ({ name, area, light });
// Two versions of each day. The first ones are the big lifts.
const gym = {
  push: [
    [m('Dumbbell bench press', 'Chest'), m('Seated dumbbell shoulder press', 'Shoulders'), m('Machine chest fly', 'Chest', true), m('Lateral raise', 'Shoulders', true), m('Cable triceps pushdown', 'Arms', true)],
    [m('Incline dumbbell press', 'Chest'), m('Machine chest press', 'Chest'), m('Lateral raise', 'Shoulders', true), m('Rope triceps pushdown', 'Arms', true)],
  ],
  pull: [
    [m('Chest-supported row', 'Back'), m('Neutral-grip lat pulldown', 'Back'), m('Face pull', 'Back', true), m('Cable curl', 'Arms', true)],
    [m('Seated cable row', 'Back'), m('Wide-grip lat pulldown', 'Back'), m('Face pull', 'Back', true), m('Dumbbell curl', 'Arms', true)],
  ],
  legs: [
    [m('Leg press', 'Legs'), m('Dumbbell Romanian deadlift', 'Hamstrings'), m('Leg extension', 'Legs', true), m('Lying leg curl', 'Hamstrings', true), m('Standing calf raise', 'Calves', true)],
    [m('Supported split squat', 'Legs'), m('Hip thrust', 'Glutes'), m('Seated leg curl', 'Hamstrings', true), m('Leg extension', 'Legs', true), m('Seated calf raise', 'Calves', true)],
  ],
  upper: [
    [m('Dumbbell bench press', 'Chest'), m('Chest-supported row', 'Back'), m('Seated dumbbell shoulder press', 'Shoulders'), m('Neutral-grip lat pulldown', 'Back'), m('Cable curl', 'Arms', true), m('Cable triceps pushdown', 'Arms', true)],
    [m('Incline dumbbell press', 'Chest'), m('Seated cable row', 'Back'), m('Machine chest press', 'Chest'), m('Lateral raise', 'Shoulders', true), m('Dumbbell curl', 'Arms', true), m('Rope triceps pushdown', 'Arms', true)],
  ],
  chest: [[m('Dumbbell bench press', 'Chest'), m('Machine chest press', 'Chest'), m('Machine chest fly', 'Chest', true), m('Push-ups', 'Chest', true)], [m('Incline dumbbell press', 'Chest'), m('Dumbbell bench press', 'Chest'), m('Machine chest fly', 'Chest', true), m('Push-ups', 'Chest', true)]],
  back: [[m('Neutral-grip lat pulldown', 'Back'), m('Chest-supported row', 'Back'), m('Seated cable row', 'Back'), m('Face pull', 'Back', true)]],
  shoulders: [[m('Seated dumbbell shoulder press', 'Shoulders'), m('Lateral raise', 'Shoulders', true), m('Dumbbell front raise', 'Shoulders', true), m('Face pull', 'Back', true)]],
  arms: [[m('Cable curl', 'Arms', true), m('Cable triceps pushdown', 'Arms', true), m('Dumbbell curl', 'Arms', true), m('Rope triceps pushdown', 'Arms', true)]],
};
const dumbbells = {
  push: [
    [m('Dumbbell bench press', 'Chest'), m('Dumbbell shoulder press', 'Shoulders'), m('Dumbbell fly', 'Chest', true), m('Dumbbell lateral raise', 'Shoulders', true), m('Dumbbell triceps extension', 'Arms', true)],
    [m('Dumbbell floor press', 'Chest'), m('Dumbbell shoulder press', 'Shoulders'), m('Push-ups', 'Chest', true), m('Dumbbell lateral raise', 'Shoulders', true)],
  ],
  pull: [[m('One-arm dumbbell row', 'Back'), m('Chest-supported dumbbell row', 'Back'), m('Dumbbell reverse fly', 'Back', true), m('Dumbbell curl', 'Arms', true)], [m('Chest-supported dumbbell row', 'Back'), m('One-arm dumbbell row', 'Back'), m('Dumbbell reverse fly', 'Back', true), m('Hammer curl', 'Arms', true)]],
  legs: [
    [m('Goblet squat', 'Legs'), m('Dumbbell Romanian deadlift', 'Hamstrings'), m('Dumbbell split squat', 'Legs'), m('Dumbbell calf raise', 'Calves', true)],
    [m('Dumbbell split squat', 'Legs'), m('Dumbbell Romanian deadlift', 'Hamstrings'), m('Dumbbell glute bridge', 'Glutes', true), m('Dumbbell calf raise', 'Calves', true)],
  ],
  upper: [[m('Dumbbell bench press', 'Chest'), m('One-arm dumbbell row', 'Back'), m('Dumbbell shoulder press', 'Shoulders'), m('Chest-supported dumbbell row', 'Back'), m('Dumbbell curl', 'Arms', true), m('Dumbbell triceps extension', 'Arms', true)]],
  chest: [[m('Dumbbell bench press', 'Chest'), m('Dumbbell floor press', 'Chest'), m('Dumbbell fly', 'Chest', true), m('Push-ups', 'Chest', true)]],
  back: [[m('One-arm dumbbell row', 'Back'), m('Chest-supported dumbbell row', 'Back'), m('Dumbbell reverse fly', 'Back', true)]],
  shoulders: [[m('Dumbbell shoulder press', 'Shoulders'), m('Dumbbell lateral raise', 'Shoulders', true), m('Dumbbell front raise', 'Shoulders', true), m('Dumbbell reverse fly', 'Back', true)]],
  arms: [[m('Dumbbell curl', 'Arms', true), m('Dumbbell triceps extension', 'Arms', true), m('Hammer curl', 'Arms', true)]],
};
// Nothing but a floor, a chair, and a towel. The harder versions take over as these get easy.
const bodyweight = {
  push: [[m('Push-ups', 'Chest'), m('Pike push-ups', 'Shoulders'), m('Close-grip push-ups', 'Arms', true), m('Bench dips', 'Arms', true)]],
  pull: [[m('Doorway towel row', 'Back'), m('Towel biceps curl', 'Arms', true), m('Superman', 'Back', true), m('Reverse snow angel', 'Back', true)]],
  legs: [
    [m('Bodyweight squat', 'Legs'), m('Reverse lunge', 'Legs'), m('Single-leg glute bridge', 'Glutes', true), m('Side-lying leg raise', 'Glutes', true), m('Standing calf raise', 'Calves', true)],
    [m('Bodyweight split squat', 'Legs'), m('Walking lunge', 'Legs'), m('Glute bridge', 'Glutes', true), m('Side-lying leg raise', 'Glutes', true), m('Standing calf raise', 'Calves', true)],
  ],
  upper: [[m('Push-ups', 'Chest'), m('Doorway towel row', 'Back'), m('Pike push-ups', 'Shoulders'), m('Close-grip push-ups', 'Arms', true), m('Superman', 'Back', true), m('Dead bug', 'Core', true)]],
  chest: [[m('Push-ups', 'Chest'), m('Incline push-ups', 'Chest'), m('Close-grip push-ups', 'Arms', true)]],
  back: [[m('Doorway towel row', 'Back'), m('Superman', 'Back', true), m('Reverse snow angel', 'Back', true)]],
  shoulders: [[m('Pike push-ups', 'Shoulders'), m('Shoulder taps', 'Shoulders', true), m('Reverse snow angel', 'Back', true)]],
  arms: [[m('Close-grip push-ups', 'Arms', true), m('Towel biceps curl', 'Arms', true), m('Bench dips', 'Arms', true)]],
};
for (const lists of [gym, dumbbells, bodyweight]) lists.lower = lists.legs;
// Heavy sets are easier to load on a bar, for people who already lift.
const onBar = { push: ['Bench press', 'Overhead press'], pull: ['Barbell row'], legs: ['Squat', 'Barbell Romanian deadlift'], lower: ['Squat', 'Barbell Romanian deadlift'], upper: ['Bench press', 'Barbell row', 'Overhead press'], chest: ['Bench press'], back: ['Barbell row'], shoulders: ['Overhead press'] };

// Their wish first. Five or six gym days a week need one, because full-body sessions leave no day to recover.
export function splitFor({ details }, gymDays) {
  if (details.split) return details.split === 'full body' ? null : details.split;
  return details.age < 16 ? null : gymDays >= 6 ? 'push pull legs' : gymDays >= 4 ? 'upper lower' : null;
}

// What a finished workout was, from its exercises, so swaps and missing titles don't matter.
function dayOf(order, { exercises }) {
  const known = exercises.map(({ name }) => order.filter(day => belongs[day](name))).filter(days => days.length);
  const share = order.map(day => known.filter(days => days.includes(day)).length / (known.length || 1));
  const best = share.indexOf(Math.max(...share));
  return known.length && share[best] >= 0.6 ? order[best] : null;
}

// Null when a split doesn't work here, such as without equipment, and then it's a full-body session.
export function splitSession(state, plan, before, day, gymDays, blockedGroups) {
  const split = splitFor(state, gymDays);
  const kit = currentKit(state, day);
  const loads = !kit || kit.have.some(item => ['barbell', 'dumbbells', 'kettlebells', 'cables', 'machines', 'smith machine', 'bands', 'suspension trainer', 'sandbag'].includes(item));
  const kind = loads ? plan?.equipment ?? 'gym' : 'bodyweight';
  const lists = { gym, dumbbells, bodyweight }[kind];
  if (!split || !lists || bodyOf(state).length) return null;
  const sore = soreOn(state, day);
  const allowed = ({ name }) => allowedMoves([{ name }], blockedGroups).allowed.length > 0 && !unfit(state, name) && !isAvoided(state, name);
  const possible = move => allowed(move) && !isSore(sore, move.name);
  const order = orders[split];
  // When a limit takes most of a day away, full-body sessions around it work better.
  if (order.some(kind => !lists[kind].some(moves => moves.filter(allowed).length >= 3))) return null;
  const done = before.filter(entry => dayNumber(day) - dayNumber(entry.day) <= 56).map(entry => ({ day: entry.day, kind: dayOf(order, entry) }));
  const ready = order.filter(kind => lists[kind].some(moves => moves.filter(possible).length >= 2) && !(['legs', 'lower'].includes(kind) && legsRest(state, day) && !legsRest(state, day).missed));
  if (!ready.length) return null;
  const last = kind => done.findLast(entry => entry.kind === kind)?.day ?? '';
  const next = ready.reduce((best, kind) => (last(kind) < last(best) ? kind : best));
  const versions = lists[next];
  const heavy = plan && plan.reps[0] <= 6 && plan.experience !== 'new' && (plan.equipment ?? 'gym') === 'gym' && (!kit || kit.have.includes('barbell')) ? onBar[next] ?? [] : [];
  const moves = versions[done.filter(({ kind }) => kind === next).length % versions.length].map(move => (kind === 'bodyweight' ? { ...move, name: withGear(kit, move.name) } : move)).filter(possible);
  const bars = heavy.filter(name => possible({ name }));
  const big = moves.filter(({ light }) => !light);
  const { sets = 3, reps = [8, 12], focus = [] } = plan ?? {};
  const inFocus = area => focus.includes(area.toLowerCase()) || (focus.includes('arms') && area === 'Arms') || (focus.includes('glutes') && area === 'Glutes');
  const turn = done.filter(({ kind }) => kind === next).length;
  // What they care about gets more than an extra set, on the day it belongs to. Core work fits any day.
  const more = focusMoves(focus, kind, turn, [...moves.map(({ name }) => name), ...bars], plan?.experience === 'new').filter(move => possible(move) && (belongs[next](move.name) || move.area === 'Core' || (move.area === 'Neck' && ['upper', 'pull', 'back', 'shoulders'].includes(next))));
  const exercises = inOrder([
    ...bars.map(name => ({ name, area: /squat/i.test(name) ? 'Legs' : /romanian/i.test(name) ? 'Hamstrings' : /row/i.test(name) ? 'Back' : /bench/i.test(name) ? 'Chest' : 'Shoulders', heavy: true })),
    ...big.slice(bars.length), ...more, ...moves.filter(({ light }) => light),
  ].slice(0, 7), focus, ({ light }) => !light).map(({ name, area, light, heavy: onTheBar }) => ({
    name, area, sets: Math.min(5, (light ? Math.min(3, sets) : sets) + (inFocus(area) && area !== 'Neck' ? 1 : 0)),
    range: light ? (area !== 'Calves' && smallRange[area]) || [Math.max(8, reps[0]), Math.max(area === 'Calves' ? 15 : 12, reps[1])] : reps, ...(onTheBar ? { heavy: true } : {}),
  }));
  return { title: titles[next], split, exercises, belongs: belongs[next], turn, middleDay: next === { 'push pull legs': 'legs', 'upper lower': 'lower', 'body parts': 'shoulders' }[split], pool: lists[next].flat().filter(possible) };
}

