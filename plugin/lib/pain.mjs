import { coachNow } from './clock.mjs';
import { groupsFor } from './coaching.mjs';
import { dayKey, exerciseKey } from './planner.js';
import { dayNumber } from './progress.js';

// Movement groups that commonly load each area, the main one first. They help pick between exercises from the same sessions.
const loads = {
  neck: ['shoulders', 'back'], shoulder: ['shoulders', 'back'], elbow: ['shoulders', 'back'], wrist: ['shoulders', 'back'], chest: ['shoulders'],
  'upper back': ['back', 'shoulders'], 'lower back': ['back', 'knees'], hip: ['knees', 'back', 'impact'], knee: ['knees', 'impact'], ankle: ['knees', 'impact'], foot: ['impact', 'knees'],
};
const cautionFor = area => (area === 'chest'
  ? 'Repeated chest pain needs a doctor before more training. With breathlessness, sweating, or pain in the arm or jaw, it needs emergency care now.'
  : 'This is a pattern in the log, not a diagnosis. Suggest seeing a physiotherapist or doctor.');

// "Still sore" reports with no training in between are one episode, not several.
function episodesOf(reports, trainedDays) {
  const episodes = [];
  for (const report of reports) {
    const last = episodes.at(-1);
    if (last && (report.day === last.until || !trainedDays.some(day => day > last.until && day <= report.day))) {
      last.until = report.day;
      if (report.exercise) last.named.add(exerciseKey(report.exercise));
    } else episodes.push({ day: report.day, until: report.day, named: new Set(report.exercise ? [exerciseKey(report.exercise)] : []) });
  }
  return episodes;
}

// Looks for an area that hurt at least three separate times, and for what was trained that day or the day before.
export function painPatterns(state, now = coachNow()) {
  const today = dayNumber(dayKey(now));
  const recent = ({ day }) => today - dayNumber(day) <= 120;
  const names = new Map();
  const doneOn = new Map();
  for (const { day, exercises } of state.log.workouts.filter(recent)) {
    for (const { name } of exercises) {
      const key = exerciseKey(name);
      names.set(key, name);
      if (!doneOn.has(key)) doneOn.set(key, new Set());
      doneOn.get(key).add(day);
    }
  }
  const trainedDays = [...new Set([...doneOn.values()].flatMap(days => [...days]))].sort();
  const pain = state.log.pain.filter(recent);
  return Object.keys(loads).flatMap(area => {
    const reports = pain.filter(entry => entry.area === area);
    const episodes = episodesOf(reports, trainedDays);
    if (episodes.length < 3 || today - dayNumber(episodes.at(-1).until) > 60) return [];
    for (const { exercise } of reports) if (exercise && !names.has(exerciseKey(exercise))) names.set(exerciseKey(exercise), exercise);

    const links = [...names].flatMap(([key, name]) => {
      const days = doneOn.get(key) ?? new Set();
      const matches = episodes.map(({ day, named }) => {
        const gaps = [...days].map(done => dayNumber(day) - dayNumber(done)).filter(gap => gap === 0 || gap === 1);
        return gaps.length ? Math.min(...gaps) : named.has(key) ? 0 : null;
      }).filter(gap => gap !== null);
      if (matches.length < 3 || matches.length < episodes.length * 0.75) return [];
      const times = Math.max(days.size, matches.length);
      const share = matches.length / times;
      const otherDays = trainedDays.filter(day => !days.has(day)).length;
      const otherShare = otherDays ? (episodes.length - matches.length) / otherDays : 0;
      // An exercise done all the time without trouble, or no worse than other days, isn't a pattern.
      if (share < 1 / 3 || otherShare > share / 2) return [];
      return [{ key, name, matches, times }];
    });
    const linked = loads[area].map(group => links.filter(({ name }) => groupsFor(name).includes(group))).find(found => found.length) ?? links;
    const base = { area, times: episodes.length, days: episodes.map(({ day }) => day), caution: cautionFor(area) };
    if (!linked.length) {
      return [{ ...base, exercises: [], summary: 'The ' + area + ' has hurt ' + episodes.length + ' separate times, with no single exercise clearly behind it.' }];
    }
    const hits = Math.min(...linked.map(({ matches }) => matches.length));
    const gaps = linked[0].matches;
    const when = gaps.every(gap => gap === 1) ? 'the day after' : gaps.every(gap => gap === 0) ? 'on the same day as' : 'within a day of';
    return [{
      ...base, exercises: linked.map(({ name }) => name), painFreeTimes: Math.min(...linked.map(({ times, matches }) => times - matches.length)),
      summary: 'The ' + area + ' has hurt ' + episodes.length + ' separate times, ' + (hits === episodes.length ? 'each time ' : hits + ' of them ') + when + ' ' + linked.map(({ name }) => name).join(' and ') + '.'
        + (linked.length > 1 ? ' They were done together, so the log can’t tell which one it is.' : ''),
    }];
  });
}

export function patternFor(patterns, name) {
  const key = exerciseKey(name);
  return patterns.find(({ exercises }) => exercises.some(exercise => exerciseKey(exercise) === key));
}
