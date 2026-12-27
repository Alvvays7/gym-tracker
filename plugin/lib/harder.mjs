// Harder versions of bodyweight exercises, from easy to hard. Thirty push-ups build endurance, not much strength.
import { exerciseKey } from './planner.js';

const ladders = [
  ['Wall push-ups', 'Incline push-ups', 'Push-ups', 'Decline push-ups', 'Archer push-ups', 'One-arm push-ups'],
  ['Close-grip push-ups', 'Diamond push-ups', 'Feet-raised diamond push-ups'],
  ['Pike push-ups', 'Feet-raised pike push-ups', 'Wall handstand push-ups'],
  ['Chair squat', 'Bodyweight squat', 'Bodyweight split squat', 'Bulgarian split squat', 'Assisted pistol squat', 'Pistol squat'],
  ['Reverse lunge', 'Bulgarian split squat'], ['Walking lunge', 'Bulgarian split squat'],
  ['Glute bridge', 'Single-leg glute bridge', 'Feet-raised single-leg glute bridge'],
  ['Standing calf raise', 'Single-leg calf raise'], ['Bodyweight calf raise', 'Single-leg calf raise'],
  ['Inverted row', 'Feet-raised inverted row'], ['Bench dips', 'Feet-raised bench dips', 'Dips'],
  ['Crunch', 'Lying leg raise', 'Hanging knee raise', 'Hanging leg raise'], ['Sit-ups', 'Lying leg raise'], ['Dead bug', 'Hollow body hold'],
];

export function harderThan(name) {
  const key = exerciseKey(name);
  const ladder = ladders.find(steps => steps.slice(0, -1).some(step => exerciseKey(step) === key));
  return ladder ? ladder[ladder.findIndex(step => exerciseKey(step) === key) + 1] : null;
}

// Bands and machines without kilos are saved by what they say on them, such as “red band” or “pin 7”.
export function nextSetting(setting, up = true) {
  const found = setting?.match(/^(.*?)(\d+)(\D*)$/);
  if (!found || /\bband\b|kg|lb/i.test(setting)) return null;
  const number = Number(found[2]) + (up ? 1 : -1);
  return number > 0 ? found[1] + number + found[3] : null;
}
