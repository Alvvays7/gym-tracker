// Hyrox: eight 1 km runs with a station after each. Half of the gym days practise the stations, and the others build strength.
import { liftingDays } from './full-body.mjs';

export const stationOrder = ['SkiErg 1000 m', 'sled push 50 m', 'sled pull 50 m', 'burpee broad jumps 80 m', 'rowing 1000 m', 'farmer’s carry 200 m', 'sandbag lunges 100 m', 'wall balls 100'];
const days = [
  [['Sled push', 4, '12–25 m', 'Legs'], ['SkiErg', 3, '500 m', 'Back'], ['Sandbag lunges', 3, null, 'Legs', [10, 20]], ['Farmer’s carry', 3, '40–50 m', 'Grip'], ['Wall balls', 3, null, 'Legs', [15, 25]]],
  [['Sled pull', 4, '12–25 m', 'Back'], ['Burpee broad jumps', 3, '10–20 m', 'Legs'], ['Dumbbell step-up', 3, null, 'Legs', [10, 15]], ['Farmer’s carry', 3, '40–50 m', 'Grip'], ['Wall balls', 3, null, 'Legs', [15, 25]]],
];

// Null on the days that are for strength.
export function hyroxSession(plan, before, sessionsLeftOut) {
  if (!plan?.hyrox || liftingDays(before) % 2 === 0) return null;
  const turn = Math.floor(liftingDays(before) / 2) % 2;
  return days[turn].map(([name, sets, each, area, range]) => ({ name, sets, area, ...(each ? { each } : {}), ...(range ? { range } : {}) })).filter(({ name }) => !sessionsLeftOut(name));
}
export const hyroxNote = {
  raceOrder: stationOrder,
  how: 'Run about 1 km easy to steady between the exercises when there’s a place to run or a treadmill, because running on tired legs is what the race is about. Start with about half the race weight and good form. The race weights depend on the division and change between seasons, so look up the current rulebook together.',
};
