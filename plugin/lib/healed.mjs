// What was hurt and has been cleared. The first session back is lighter, because strength returns before the injured part is used to it.
import { allowedMoves, dayKey } from './planner.js';
import { coachNow } from './clock.mjs';
import { dayNumber } from './progress.js';
import { choice, date, list, object } from './schema.mjs';

export const storedHealed = groups => list(object({ day: date, since: date, groups: list(choice(groups), 0, groups.length), all: choice(['weights', 'everything']) }, ['day', 'since', 'groups']), 0, Infinity);

// all is for a doctor's limit on every weight, or for time without any training at all.
export function saveHealed(state, { since, groups = [], all }) {
  if (!state.log?.healed || (!groups.length && !all)) return;
  const day = dayKey(coachNow());
  state.log.healed = [...state.log.healed, { day, since: since > day ? day : since, groups, ...(all ? { all } : {}) }].slice(-30);
}

const keptOff = ({ groups, all }, name, cardio) => (all ? !cardio || all === 'everything' : !allowedMoves([{ name }], groups).allowed.length);
// What they lifted while a doctor's limit held says nothing about how strong they are.
export const heldBack = (state, day) => (state.log.healed ?? []).some(entry => entry.all === 'weights' && day >= entry.since && day < entry.day);

// Still building up after an injury: a step at a time, however easy it feels.
export const stillHealing = (state, name, today) => (state.log.healed ?? []).some(entry => entry.day <= today && dayNumber(today) - dayNumber(entry.day) <= 56 && keptOff(entry, name, false));

// Two limits in a row count as one, from the first of them.
const waited = (state, found) => dayNumber(found.day) - dayNumber(!found.all ? found.since : (state.log.healed ?? []).filter(({ all }) => all).reduceRight((from, entry) => (entry.day >= from && entry.since < from ? entry.since : from), found.since));
const share = days => (days < 3 ? 0.9 : days < 14 ? 0.8 : days < 42 ? 0.7 : 0.6);

// The latest injury or limit that kept them off this exercise, when they haven't done it since.
export function backFrom(state, name, lastDay, today, cardio = false) {
  const found = (state.log.healed ?? []).filter(entry => entry.day > lastDay && entry.day <= today && keptOff(entry, name, cardio)).at(-1);
  // What they kept doing within the limit simply goes on.
  if (!found || (found.all === 'weights' && lastDay >= found.since && dayNumber(today) - dayNumber(lastDay) < 14)) return null;
  const days = waited(state, found);
  return { days, what: found.all === 'weights' ? 'the doctor’s limit' : found.all ? 'the doctor’s yes' : 'the injury', factor: share(days) };
}

// How much of an older weight still counts for the first try at something new.
export function stillThere(state, day, today) {
  const found = (state.log.healed ?? []).filter(entry => entry.all && entry.day > day && entry.day <= today && dayNumber(today) - dayNumber(entry.day) <= 56).at(-1);
  return found ? share(waited(state, found)) : 1;
}
