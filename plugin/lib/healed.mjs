// What was hurt and has been cleared. The first session back is lighter, because strength returns before the injured part is used to it.
import { allowedMoves, dayKey } from './planner.js';
import { coachNow } from './clock.mjs';
import { dayNumber } from './progress.js';
import { choice, date, list, object } from './schema.mjs';

export const storedHealed = groups => list(object({ day: date, since: date, groups: list(choice(groups), 1, groups.length) }, ['day', 'since', 'groups']), 0, Infinity);

export function saveHealed(state, { since, groups }) {
  if (!state.log?.healed || !groups.length) return;
  const day = dayKey(coachNow());
  state.log.healed = [...state.log.healed, { day, since: since > day ? day : since, groups }].slice(-30);
}

// Still building up after an injury: a step at a time, however easy it feels.
export const stillHealing = (state, name, today) => (state.log.healed ?? []).some(({ day, groups }) => day <= today && dayNumber(today) - dayNumber(day) <= 56 && !allowedMoves([{ name }], groups).allowed.length);

// The latest injury that kept them off this exercise, when they haven't done it since.
export function backFrom(state, name, lastDay, today) {
  const found = (state.log.healed ?? []).filter(({ day, groups }) => day > lastDay && day <= today && !allowedMoves([{ name }], groups).allowed.length).at(-1);
  if (!found) return null;
  const days = dayNumber(found.day) - dayNumber(found.since);
  return { days, factor: days < 3 ? 0.9 : days < 14 ? 0.8 : days < 42 ? 0.7 : 0.6 };
}
