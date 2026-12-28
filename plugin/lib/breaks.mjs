import { coachNow } from './clock.mjs';
import { liveGoals, ownTargets } from './coaching.mjs';
import { dayKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';
import { choice, date, flag, list, object, problem, text, tool } from './schema.mjs';

const kinds = ['easy', 'sick', 'away', 'diet'];
const fields = { kind: choice(kinds), from: date, until: date };

export const breakTools = [
  tool('plan_break', 'Save an easy week, a break from dieting, being sick, or time away without training, after the user agrees. For a hotel where they will train, use save_equipment instead. from is today unless they say otherwise, and an easy week lasts seven days unless they give until. '
    + 'For sickness without a known end, use a few days and extend it later. diet means one or two weeks of eating at maintenance in the middle of a long diet, with normal training; it lasts 14 days unless they give an end. cancel ends the current or next one.',
  object({ ...fields, cancel: flag })),
];
export const storedBreaks = list(object({ ...fields, reason: text(80) }, ['kind', 'from', 'until']), 0, Infinity);

// A break from the diet doesn't touch the training.
export const breakOn = (state, day) => state.log.breaks.find(({ kind, from, until }) => kind !== 'diet' && from <= day && until >= day) ?? null;
export const dietBreakOn = (state, day) => state.log?.breaks?.find(({ kind, from, until }) => kind === 'diet' && from <= day && until >= day) ?? null;
export const isOff = entry => entry?.kind === 'sick' || entry?.kind === 'away';

// Reported as ill without a date. A few days to start with, and longer once they know.
// A race in the days after being ill. Racing on a virus is the one thing that can harm the heart.
export function raceAfterSick(state, until, today) {
  const race = liveGoals(state).filter(({ plan }) => plan.event && plan.by >= today && dayNumber(plan.by) - dayNumber(until) <= 10).sort((first, second) => first.plan.by.localeCompare(second.plan.by))[0];
  if (!race) return null;
  const after = dayNumber(race.plan.by) - dayNumber(until);
  const rule = 'Starting is only sensible when every sign has been gone for at least a day or two without medicine, a week after a fever or anything in the chest, and one or two easy sessions felt normal.';
  return { goal: race.text, day: race.plan.by, why: after <= 0 ? 'Their race is on ' + race.plan.by + ', while they’re still off sick. Racing ill can harm the heart, so talk now about skipping it, moving to a later one, or a shorter distance.'
    : 'Their race is on ' + race.plan.by + ', ' + (after === 1 ? 'one day' : after + ' days') + ' after they’re due to be well. ' + rule + ' Then without a target time, starting slower than planned. Nobody loses fitness in a week, so there’s nothing to catch up on. A later race is a good choice too.' };
}

export function sickFor(state, days, now = coachNow()) {
  const today = dayKey(now);
  const already = state.log.breaks.find(({ kind, from, until }) => kind === 'sick' && from <= today && until >= today);
  const { break: entry } = already ? { break: already } : planBreak(state, { kind: 'sick', until: dayFromNumber(dayNumber(today) + days - 1) }, now);
  const race = raceAfterSick(state, entry.until, today);
  return { savedAsSick: entry, ...(race ? { race } : {}), next: 'No training until ' + entry.until + '. Rest, drink, and eat what they can. Wait until the fever has been gone for a full day without medicine, and then start with an easy session. Change the end with plan_break when they feel better sooner or need longer.' + (days > 5 ? ' With this one, a doctor should say when training is fine again.' : '') + ' Trouble breathing, chest pain, or confusion needs urgent help.' };
}

// A day or two without training after giving blood or losing a tooth. It isn't being ill, so nothing has to be eased back in.
export function restFor(state, { reason, rest }, now = coachNow()) {
  const today = dayKey(now);
  const until = dayFromNumber(dayNumber(today) + rest - 1);
  const already = breakOn(state, today);
  if (already && (isOff(already) || until === today && already.reason)) return already;
  const { break: entry } = planBreak(state, { kind: 'away', until }, now);
  entry.reason = reason;
  return { ...entry };
}

export function planBreak(state, args, now = coachNow()) {
  const found = problem(breakTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const today = dayKey(now);
  const { breaks } = state.log;
  if (args.cancel) {
    if (args.from || args.until) throw new Error('Use cancel by itself, or with the kind.');
    const ours = args.kind ? breaks.filter(({ kind }) => kind === args.kind) : [...breaks].sort((first, second) => (first.kind === 'diet') - (second.kind === 'diet'));
    const next = ours.find(({ from, until }) => from <= today && until >= today) ?? ours.find(({ from }) => from > today);
    if (!next) return { cancelled: false };
    // The days already taken stay in the history.
    state.log.breaks = breaks.flatMap(entry => (entry !== next ? [entry] : entry.from < today ? [{ ...entry, until: dayFromNumber(dayNumber(today) - 1) }] : []));
    return { cancelled: true, kind: next.kind };
  }
  const { kind, from = today } = args;
  if (!kind) throw new Error('Say which kind: easy, sick, away, or diet.');
  if (kind === 'diet' && !(liveGoals(state)[0]?.plan.calories < 0)) throw new Error('Their main goal isn’t to eat less right now, so there’s no diet to take a break from.');
  if (kind === 'diet' && ownTargets(state)?.prescribed) throw new Error('Their food numbers come from a professional, so a break from the diet is a question for them.');
  if (['sick', 'away'].includes(kind) && !args.until) throw new Error('Ask roughly until when.');
  const until = args.until ?? dayFromNumber(dayNumber(from) + (kind === 'diet' ? 13 : 6));
  const length = dayNumber(until) - dayNumber(from) + 1;
  if (length < 1) throw new Error('It has to end on or after the day it starts.');
  if (kind === 'diet' && (length < 4 || length > 28)) throw new Error('A diet break is usually one or two weeks, and four at most.');
  if (length > (kind === 'easy' ? 10 : 180)) throw new Error(kind === 'easy' ? 'An easy week is up to 10 days.' : 'That’s longer than six months. Check the dates.');
  if (dayNumber(today) - dayNumber(from) > 180) throw new Error('That started more than six months ago. Check the dates.');
  const entry = { kind, from, until };
  // A new one replaces whatever it overlaps, such as a longer sick note or a holiday that moved.
  const kept = breaks.flatMap(old => {
    if (old.until < from || old.from > until || (old.kind === 'diet') !== (kind === 'diet')) return [old];
    return [
      ...(old.from < from ? [{ ...old, until: dayFromNumber(dayNumber(from) - 1) }] : []),
      ...(old.until > until && old.kind !== kind ? [{ ...old, from: dayFromNumber(dayNumber(until) + 1) }] : []),
    ];
  });
  state.log.breaks = [...kept, entry].sort((first, second) => first.from.localeCompare(second.from));
  const race = kind === 'sick' ? raceAfterSick(state, until, today) : null;
  return { saved: true, break: entry, days: length, ...(race ? { race } : {}) };
}

// The first two sessions after three or more sick days are gentler ones.
export function comingBack(state, day) {
  const last = state.log.breaks.filter(({ kind, from, until }) => kind === 'sick' && until < day && dayNumber(until) - dayNumber(from) >= 2).at(-1);
  if (!last || dayNumber(day) - dayNumber(last.until) > 14) return false;
  return new Set(state.log.workouts.filter(workout => workout.day > last.until && workout.day < day).map(workout => workout.day)).size < 2;
}

const off = workout => workout.shortened || workout.energy === 'low' || workout.sleepHours < 5;

// Counts the weeks of steady training since the last easy one. Eight is enough by itself, and four when the signs are there.
export function easyWeekDue(state, stuckLifts, now = coachNow(), feeling = null) {
  const today = dayNumber(dayKey(now));
  const upcoming = state.log.breaks.some(({ kind, from, until }) => kind !== 'diet' && dayNumber(until) >= today - 7 && dayNumber(from) <= today + 14);
  if (upcoming) return null;
  const planned = state.details.workoutDays ?? 3;
  const enough = Math.max(2, Math.ceil(planned * 0.6));
  const days = new Set(state.log.workouts.filter(workout => !off(workout)).map(({ day }) => dayNumber(day)));
  let weeks = 0;
  for (let end = today; weeks < 52; end -= 7, weeks += 1) {
    const trained = Array.from({ length: 7 }, (_, back) => end - back).filter(day => days.has(day)).length;
    const rested = state.log.breaks.some(({ kind, from, until }) => kind !== 'diet' && Math.min(dayNumber(until), end) - Math.max(dayNumber(from), end - 6) >= 3);
    if (trained < enough || rested) break;
  }
  const recent = state.log.workouts.filter(({ day }) => today - dayNumber(day) < 14);
  const hard = recent.filter(({ felt }) => felt === 'hard').length;
  const checkIn = state.log.checkIns.at(-1);
  const signs = [
    hard >= 3 && hard * 2 >= recent.length && 'most sessions lately felt hard',
    stuckLifts >= 2 && stuckLifts + ' lifts are stuck',
    feeling === 'hard' ? 'training feels too hard' : checkIn?.feeling === 'hard' && today - dayNumber(checkIn.day) <= 14 && 'the last check-in said training was too hard',
  ].filter(Boolean);
  if (weeks < 4 || (weeks < 8 && !signs.length)) return null;
  return { weeks, why: weeks + ' weeks of steady training without an easy one' + (signs.length ? ', and ' + signs.join(' and ') : '') + '. An easy week now helps them come back stronger.' };
}
