// Balance practice. From 65 it belongs in every week, because it's what prevents falls.
import { bodyOf } from './conditions.mjs';
import { liveGoals } from './coaching.mjs';
import { exerciseKey } from './planner.js';

const ladder = [
  { exercise: 'Feet-together stand', seconds: 30 }, { exercise: 'Heel-to-toe stand', seconds: 30, perSide: true },
  { exercise: 'Single-leg stand', seconds: 20, perSide: true }, { exercise: 'Single-leg stand with head turns', seconds: 20, perSide: true },
];
const walks = ['Heel-to-toe walk', 'Backward heel-to-toe walk'];
const wants = /\bfall(?:s|ing)?\b|\bbalance\b|\bsteady|\bsteadier\b/i;

export function balanceWork(state, day) {
  const { age } = state.details;
  const goals = liveGoals(state);
  if (!(age >= 65) && !(age >= 50 && goals.some(({ text }) => wants.test(text)))) return null;
  if (bodyOf(state).some(part => part !== 'one arm') || goals.some(({ plan }) => plan.practice?.moves.some(({ name }) => /\bstand\b|\bbalance\b/i.test(name)))) return null;
  const done = name => state.log.workouts.filter(workout => workout.day < day).flatMap(({ exercises }) => exercises).filter(entry => exerciseKey(entry.name) === exerciseKey(name))
    .map(({ sets }) => Math.max(0, ...sets.map(set => set.seconds ?? 0)));
  // Two good days in a row at one step open the next one.
  const passed = ({ exercise, seconds }) => { const last = done(exercise).slice(-2); return last.length === 2 && last.every(best => best >= seconds); };
  const step = ladder.findLastIndex(passed) + 1;
  const stand = ladder[Math.min(step, ladder.length - 1)];
  const best = done(stand.exercise).at(-1);
  return {
    minutes: 4, when: 'after the warm-up, while they’re fresh',
    moves: [{ sets: 2, ...stand, ...(best ? { lastTime: best + ' s' } : {}) }, { exercise: walks[step > 2 ? 1 : 0], sets: 2, reps: '10 steps' }],
    how: 'Next to a wall, a counter, or a sturdy chair they can hold at any moment. Save the seconds. Never alone if they’ve fallen lately, and then a doctor or physio should look at it first.',
  };
}
