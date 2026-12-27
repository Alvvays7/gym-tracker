import { dayKey } from './planner.js';

// Someone training at half past midnight is still on yesterday’s day, so a day starts at four in the morning,
// or later for someone who works nights.
export const usualStart = 4;
let start = usualStart;
// Set for the person being helped, right before their request is handled.
export const dayStartsAt = hour => { start = hour ?? usualStart; };

// The moment to plan with: late at night it’s the end of the day before.
export function coachNow(real = new Date()) {
  if (real.getHours() >= start) return real;
  return new Date(real.getFullYear(), real.getMonth(), real.getDate() - 1, 23, 59, 59);
}

// Between midnight and the start of their day, the calendar is already one day ahead.
const isLate = (real = new Date()) => real.getHours() < start;
export const stillYesterday = today => isLate() && today < dayKey(new Date());
export const lateNote = () => 'still, until ' + String(start).padStart(2, '0') + ':00, because their day isn’t over. Log tonight’s things on it';

// The day an entry belongs to. Tonight's calendar date still means the day that isn't over yet.
export function onDay(day, today) {
  if (!day || (isLate() && day > today && day === dayKey(new Date()))) return today;
  if (day > today) throw new Error('That day hasn’t happened yet. Today is ' + today + '.');
  return day;
}
