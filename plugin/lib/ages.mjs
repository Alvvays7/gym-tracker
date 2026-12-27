// Age goes up by itself. With a date of birth it's exact, and without one it goes up a year after it was saved.
import { dayNumber } from './progress.js';

const yearsBetween = (from, to) => Number(to.slice(0, 4)) - Number(from.slice(0, 4)) - (to.slice(5) < from.slice(5) ? 1 : 0);

export function followAge(state, today) {
  const { details } = state;
  if (details.birthday) {
    const age = yearsBetween(details.birthday, today);
    if (age >= 1 && age <= 120) details.age = age;
    return;
  }
  if (!details.age) return;
  // Saved before this was kept track of, so the year starts now.
  if (!details.ageOn || details.ageOn > today) { details.ageOn = today; return; }
  const years = yearsBetween(details.ageOn, today);
  if (years < 1 || dayNumber(today) - dayNumber(details.ageOn) < 365) return;
  details.age = Math.min(120, details.age + years);
  details.ageOn = Number(details.ageOn.slice(0, 4)) + years + (details.ageOn.slice(5) === '02-29' ? '-03-01' : details.ageOn.slice(4));
}
export const validAge = (birthday, today) => birthday <= today && yearsBetween(birthday, today) >= 1 && yearsBetween(birthday, today) <= 120;
