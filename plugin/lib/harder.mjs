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

// The same for weights that stop too early at home. When there's no better version, doing it slowly is one.
const loaded = [
  ['Goblet squat', 'Dumbbell split squat', 'Dumbbell Bulgarian split squat'], ['Kettlebell goblet squat', 'Kettlebell split squat', 'Kettlebell Bulgarian split squat'],
  ['Dumbbell Romanian deadlift', 'Single-leg dumbbell Romanian deadlift'], ['Kettlebell deadlift', 'Single-leg kettlebell deadlift'],
  ['Dumbbell glute bridge', 'Single-leg dumbbell glute bridge'], ['Dumbbell calf raise', 'Single-leg dumbbell calf raise'], ['Dumbbell bench press', 'One-arm dumbbell bench press'], ['Dumbbell floor press', 'One-arm dumbbell floor press'],
  // A machine at its last plate still has plenty for one leg or arm at a time.
  ...['leg extension', 'leg press', 'lying leg curl', 'seated leg curl', 'leg curl', 'seated calf raise', 'hack squat'].map(name => [name, 'One-leg ' + name]), ...['machine chest press', 'machine shoulder press', 'machine row', 'seated cable row', 'lat pulldown', 'cable curl', 'cable triceps pushdown'].map(name => [name, 'One-arm ' + name]),
];
export function harderLoaded(name) {
  const key = exerciseKey(name);
  const steps = loaded.find(list => list.slice(0, -1).some(step => exerciseKey(step) === key));
  if (steps) return steps[steps.findIndex(step => exerciseKey(step) === key) + 1];
  return /^slow\b/i.test(name) ? 'Pause ' + name.replace(/^slow\s+/i, '').toLowerCase() : /^pause\b/i.test(name) ? name : 'Slow ' + name[0].toLowerCase() + name.slice(1);
}

// Bands and machines without kilos are saved by what they say on them, such as “red band” or “pin 7”.
export function nextSetting(setting, up = true) {
  const found = setting?.match(/^(.*?)(\d+)(\D*)$/);
  if (!found || /\bband\b|kg|lb/i.test(setting)) return null;
  const number = Number(found[2]) + (up ? 1 : -1);
  return number > 0 ? found[1] + number + found[3] : null;
}
