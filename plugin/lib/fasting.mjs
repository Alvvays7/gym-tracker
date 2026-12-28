// Ramadan, other religious fasts, or an eating window. The times decide what to eat when, and going without water makes training lighter.
import { conditionOf } from './conditions.mjs';
import { flag, date, object, text } from './schema.mjs';

const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const fastingField = {
  ...object({ eatFrom: text(5), eatUntil: text(5), noWater: flag, until: date }),
  description: 'When they eat on fasting days, as 24-hour times, such as eatFrom 18:40 and eatUntil 04:50 for Ramadan. noWater when they don’t drink either. until is the last day. An empty object ends it.',
};
export const validFasting = ({ eatFrom, eatUntil }) => clock.test(eatFrom ?? '') && clock.test(eatUntil ?? '') && eatFrom !== eatUntil;

export const fastingOn = (state, day) => {
  const { fasting } = state.details;
  return fasting?.eatFrom && (!fasting.until || day <= fasting.until) ? fasting : null;
};
const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function canEat({ eatFrom, eatUntil }, now) {
  const [at, from, until] = [now.getHours() * 60 + now.getMinutes(), minutes(eatFrom), minutes(eatUntil)];
  return from < until ? at >= from && at < until : at >= from || at < until;
}

const risky = ['diabetes', 'pregnancy', 'after birth', 'pregnancy loss', 'fertility treatment', 'heart condition', 'heart attack or stroke', 'weight-loss medicine'];
export function fastingNotices(state, day) {
  if (!fastingOn(state, day)) return [];
  const found = [...new Set(state.limits.map(limit => conditionOf(limit) ?? (limit.kind === 'health' ? 'a health condition' : null)).filter(name => name && (risky.includes(name) || name === 'a health condition')))];
  return [
    ...(found.length ? ['Fasting with ' + found.join(' and ') + ' can be dangerous. Ask whether their doctor knows and agreed. Many faiths excuse people who are ill, pregnant, or breastfeeding.'] : []),
    ...(state.details.age < 18 ? ['They’re under 18, so a parent or doctor should know about the fasting.'] : []),
  ];
}

export function fastingForTraining(state, day) {
  const fast = fastingOn(state, day);
  if (!fast?.noWater) return null;
  return {
    eatFrom: fast.eatFrom,
    why: 'They don’t eat or drink until ' + fast.eatFrom + ', so there’s one set less. An hour or two after that meal is the best time to train. If only before works, keep it easy and make it the last hour before eating. Stop with dizziness or a headache, and break the fast if they feel faint.',
  };
}
