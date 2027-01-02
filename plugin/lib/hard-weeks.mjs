// What to do when training keeps feeling too hard. Fewer sets and longer breaks help once. After that, the weights are the problem.
import { dayNumber } from './progress.js';

// Check-ins before this day that said it was too hard, one after the other, without weeks between them.
export function hardInARow(checkIns, day) {
  let count = 0;
  let next = dayNumber(day);
  for (const entry of checkIns.filter(({ day: on }) => on < day).toReversed()) {
    const gap = next - dayNumber(entry.day);
    if (entry.feeling !== 'hard' || gap > 21) break;
    // Two check-ins in the same week are about the same week.
    if (gap >= 5) { count += 1; next = dayNumber(entry.day); }
  }
  return count;
}

// The second and the fourth time, the weights come down. Beyond that it isn't the weights any more.
export const comesDown = count => count === 2 || count === 4;

// The day weights were last lowered for that reason, or null. Only for three weeks: after that, time away says more.
export function easedOn(checkIns, today) {
  const last = checkIns.findLast(({ day }) => day <= today);
  return last?.feeling === 'hard' && dayNumber(today) - dayNumber(last.day) <= 21 && comesDown(hardInARow(checkIns, last.day) + 1) ? last.day : null;
}
