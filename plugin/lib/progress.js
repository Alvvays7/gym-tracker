import { calorieTarget, dayKey, exerciseKey, startOfWeek } from './planner.js';

const kgPerLb = 0.45359237;
const dayLength = 24 * 60 * 60 * 1000;
const sum = (values) => values.reduce((total, value) => total + value, 0);
const average = (values) => (values.length ? sum(values) / values.length : null);
const round = (value, step = 0.1) => Math.round(value / step) * step;
const tidy = (value) => Number(round(value).toFixed(1));

export const ranges = { month: 28, quarter: 91, year: 365, all: null };

export const convert = (value, from, to) => (from === to ? value : from === 'lb' ? value * kgPerLb : value / kgPerLb);

// Whole-day numbers keep daylight-saving changes out of the charts.
function countDays(day) {
  const [year, month, date] = day.split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, date) / dayLength);
}

// A long log asks for the same days thousands of times.
const counted = new Map();
export function dayNumber(key) {
  if (!counted.has(key)) counted.set(key, countDays(key));
  return counted.get(key);
}

export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const weekdayOf = (day) => weekdays[(dayNumber(day) + 3) % 7];

export const dayFromNumber = (number) => new Date(number * dayLength).toISOString().slice(0, 10);

export function localDate(day) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

const loggedDay = (set) => dayKey(new Date(set.loggedAt));

// Epley estimate, so 60 kg x 10 and 65 kg x 6 can share one line.
// On an assisted machine the weight is help, so less of it is harder.
export const isAssisted = name => /\bassist/i.test(name);

// In a pull-up or a dip, their own body is most of the load. carried is that part, in the unit of the set.
export const bodyShare = name => (isAssisted(name) || /\b(?:machine|bench dips?|bands?|banded)\b/i.test(name) ? 0
  : /\b(?:pull|chin|muscle)[- ]?ups?\b/i.test(name) ? 1 : /\bdips?\b/i.test(name) ? 0.95 : /\bpush[- ]?ups?\b/i.test(name) ? 0.65 : 0);
export const estimatedMax = ({ weight, reps, carried = 0 }) => (reps === 1 ? weight : (weight + carried) * (1 + reps / 30) - carried);

export function strengthHistory(sets) {
  const groups = new Map();
  for (const set of sets) {
    const key = exerciseKey(set.exercise);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(set);
  }
  return [...groups].map(([key, logged]) => {
    const latest = logged.reduce((last, set) => (set.loggedAt >= last.loggedAt ? set : last));
    const weighted = logged.filter((set) => set.weight > 0);
    const unweighted = logged.filter((set) => !(set.weight > 0));
    const days = (group) => new Set(group.map(loggedDay)).size;
    // Moves done mostly without added weight are tracked by reps.
    const byLoad = days(weighted) > 0 && days(weighted) >= days(unweighted);
    const unit = byLoad ? weighted.reduce((last, set) => (set.loggedAt >= last.loggedAt ? set : last)).unit : 'reps';
    const value = (set) => (byLoad ? convert(estimatedMax(set), set.unit, unit) : set.reps);
    const best = new Map();
    for (const set of byLoad ? weighted : unweighted) {
      const day = loggedDay(set);
      if (!best.has(day) || value(set) > best.get(day).value) best.set(day, { day, value: value(set), set });
    }
    return {
      key, name: latest.exercise, unit,
      points: [...best.values()].sort((first, second) => first.day.localeCompare(second.day)),
    };
  }).sort((first, second) => second.points.at(-1).day.localeCompare(first.points.at(-1).day)
    || second.points.length - first.points.length || first.name.localeCompare(second.name));
}

export const between = (points, start, end) => points.filter(({ day }) => day >= start && day <= end);

export function change(points) {
  return points.length < 2 ? null : { from: points[0], to: points.at(-1), value: points.at(-1).value - points[0].value };
}

export const emptyWeights = { unit: 'kg', entries: [] };

// One weigh-in per day, stored in kg. A second one replaces the first.
export function withWeight(entries, day, kg) {
  return [...entries.filter((entry) => entry.day !== day), { day, kg: Number(kg.toFixed(2)) }]
    .sort((first, second) => first.day.localeCompare(second.day));
}

export const withoutWeight = (entries, day) => entries.filter((entry) => entry.day !== day);

export const isBodyWeight = (kg) => Number.isFinite(kg) && kg >= 40 && kg <= 250;

// Daily weight jumps around with water and food, so the trend is a seven-day average.
// A straight line through every weigh-in, and how far off it could be just from water going up and down from day to day.
// Weigh-ins that can't be right, such as pounds typed as kilos: far from the ones before, and no other one near that day agrees.
// sure is there when the person confirmed it.
export function believable(entries) {
  return entries.filter(({ kg, sure, day }, index) => {
    if (sure) return true;
    const near = list => list.filter(other => Math.abs(dayNumber(other.day) - dayNumber(day)) <= 14);
    const [before, after] = [near(entries.slice(Math.max(0, index - 5), index)), near(entries.slice(index + 1, index + 6))];
    return !(before.length || after.length > 1) || [...before, ...after].some(other => Math.abs(other.kg - kg) / other.kg <= 0.05);
  });
}

export function weightLine(entries) {
  if (entries.length < 4) return null;
  const days = entries.map(({ day }) => dayNumber(day));
  const [middle, mean] = [average(days), average(entries.map(({ kg }) => kg))];
  const spread = days.reduce((sum, day) => sum + (day - middle) ** 2, 0);
  if (!spread) return null;
  const daily = entries.reduce((sum, { kg }, index) => sum + (days[index] - middle) * (kg - mean), 0) / spread;
  const off = Math.sqrt(entries.reduce((sum, { kg }, index) => sum + (kg - mean - daily * (days[index] - middle)) ** 2, 0) / (entries.length - 2));
  // A few weigh-ins that happen to line up don't prove that a body never holds water.
  return { daily, mean, span: Math.max(...days) - Math.min(...days), wobble: Math.max(off, 0.2 + 1.1 / entries.length) / Math.sqrt(spread) };
}
export function weightTrend(entries, unit = 'kg') {
  return entries.map(({ day, kg }) => {
    const latest = dayNumber(day);
    const week = entries.filter((entry) => dayNumber(entry.day) <= latest && dayNumber(entry.day) > latest - 7);
    return { day, weight: convert(kg, 'kg', unit), value: convert(average(week.map((entry) => entry.kg)), 'kg', unit) };
  });
}

export function calorieDays(meals, today = dayKey()) {
  const days = new Map();
  for (const meal of meals) {
    if (meal.day > today) continue;
    const day = days.get(meal.day) ?? { day: meal.day, calories: 0, meals: 0, unknown: 0 };
    day.meals += 1;
    if (meal.calories == null) day.unknown += 1;
    else day.calories += meal.calories;
    days.set(meal.day, day);
  }
  return [...days.values()].map((day) => ({ ...day, complete: day.unknown === 0 && day.day !== today }))
    .sort((first, second) => first.day.localeCompare(second.day));
}

export function calorieAverage(days) {
  const complete = days.filter((day) => day.complete);
  return { average: average(complete.map((day) => day.calories)), days: complete.length };
}

// Short ranges show every day. Longer ones show the average logged day in each week or month.
export function calorieBars(days, start, end) {
  const shown = between(days, start, end);
  const span = dayNumber(end) - dayNumber(start) + 1;
  if (span <= 31) {
    return {
      period: 'day',
      bars: shown.filter((day) => day.unknown < day.meals)
        .map((day) => ({ ...day, start: day.day, end: day.day, value: day.calories })),
    };
  }
  const period = span <= 366 ? 'week' : 'month';
  const buckets = new Map();
  for (const day of shown.filter((entry) => entry.complete)) {
    const key = period === 'week' ? startOfWeek(localDate(day.day)) : day.day.slice(0, 7) + '-01';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(day);
  }
  return {
    period,
    bars: [...buckets].map(([key, logged]) => {
      const date = localDate(key);
      const last = period === 'week' ? dayFromNumber(dayNumber(key) + 6)
        : dayKey(new Date(date.getFullYear(), date.getMonth() + 1, 0));
      return {
        start: key < start ? start : key, end: last > end ? end : last,
        value: average(logged.map((day) => day.calories)), days: logged.length,
      };
    }),
  };
}

// All charts share these dates, starting no earlier than the first thing logged.
export function chartDates(range, firstDays, today = dayKey()) {
  const end = dayNumber(today);
  const first = Math.min(...firstDays.filter(Boolean).map(dayNumber), end - 13);
  const start = ranges[range] ? Math.max(first, end - ranges[range] + 1) : first;
  return { start: dayFromNumber(start), end: today };
}

export function niceTicks(low, high, count = 4) {
  const span = high - low || Math.abs(high) || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((multiple) => multiple * power).find((size) => size >= rough);
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toFixed(6)));
}

const setText = ({ weight, unit, reps }) => (weight > 0 ? weight + ' ' + unit + ' x ' : '') + reps + (weight > 0 ? '' : ' reps');
const signed = (value) => (value > 0 ? '+' : '') + value;

// A short version of the charts for the coach.
export function progressSummary({ sets, meals, weights = emptyWeights, profile }, now = new Date()) {
  const today = dayKey(now);
  const ago = (days) => dayFromNumber(dayNumber(today) - days);
  const strength = strengthHistory(sets).flatMap(({ name, unit, points }) => {
    const recent = between(points, ago(84), today);
    const difference = change(recent);
    if (!difference) return [];
    const { from, to, value } = difference;
    return [{
      exercise: name, daysLogged: recent.length,
      from: setText(from.set) + ' on ' + from.day, to: setText(to.set) + ' on ' + to.day,
      change: unit === 'reps' ? signed(value) + ' reps' : signed(tidy(value)) + ' ' + unit + ' estimated one-rep max',
    }];
  }).slice(0, 8);

  const { unit } = weights;
  const recentWeights = between(weightTrend(weights.entries, unit), ago(27), today);
  const latest = recentWeights.at(-1);
  const difference = change(recentWeights);
  const spread = difference ? dayNumber(difference.to.day) - dayNumber(difference.from.day) : 0;
  const bodyWeight = latest ? {
    latest: tidy(latest.weight) + ' ' + unit + ' on ' + latest.day,
    sevenDayAverage: tidy(latest.value) + ' ' + unit,
    // Under a week apart is mostly water, not a trend.
    change: spread >= 7 ? signed(tidy(difference.value)) + ' ' + unit + ' over ' + spread + ' days' : null,
  } : null;

  const eaten = calorieAverage(between(calorieDays(meals, today), ago(28), ago(1)));
  const calories = eaten.days ? {
    averagePerLoggedDay: Math.round(eaten.average), daysLogged: eaten.days, outOfDays: 28,
    target: calorieTarget(profile)?.calories ?? null,
  } : null;
  return { strengthLast12Weeks: strength, bodyWeightLast4Weeks: bodyWeight, caloriesLast4Weeks: calories };
}
