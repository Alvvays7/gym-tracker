// Something close enough to train the same muscles for a few weeks when a lift is stuck.
import { exerciseKey } from './planner.js';

const variants = [
  ['Dumbbell bench press', 'Incline dumbbell press', 'Machine chest press'], ['Incline dumbbell press', 'Dumbbell bench press', 'Machine chest press'], ['Machine chest press', 'Machine chest fly', 'Dumbbell bench press'],
  ['Bench press', 'Dumbbell bench press', 'Incline bench press'], ['Overhead press', 'Seated dumbbell shoulder press', 'Push press'], ['Squat', 'Front squat', 'Leg press'], ['Deadlift', 'Trap bar deadlift', 'Barbell Romanian deadlift'], ['Barbell row', 'Seated cable row', 'One-arm dumbbell row'],
  ['Leg press', 'Hack squat', 'Goblet squat'], ['Supported split squat', 'Dumbbell step-up', 'Goblet squat'], ['Hip thrust', 'Dumbbell Romanian deadlift', 'Dumbbell glute bridge'], ['Dumbbell Romanian deadlift', 'Barbell Romanian deadlift', 'Hip thrust'],
  ['Chest-supported row', 'Seated cable row', 'One-arm dumbbell row'], ['Seated cable row', 'Chest-supported row', 'One-arm dumbbell row'], ['One-arm dumbbell row', 'Chest-supported dumbbell row'], ['Chest-supported dumbbell row', 'One-arm dumbbell row'],
  ['Neutral-grip lat pulldown', 'Wide-grip lat pulldown', 'Close-grip lat pulldown'], ['Wide-grip lat pulldown', 'Neutral-grip lat pulldown'],
  ['Seated leg curl', 'Lying leg curl'], ['Lying leg curl', 'Seated leg curl'], ['Leg extension', 'Dumbbell split squat'], ['Standing calf raise', 'Seated calf raise', 'Leg press calf raise'], ['Seated calf raise', 'Standing calf raise', 'Leg press calf raise'],
  ['Cable triceps pushdown', 'Rope triceps pushdown', 'Overhead cable triceps extension'], ['Rope triceps pushdown', 'Cable triceps pushdown', 'Overhead cable triceps extension'], ['Dumbbell curl', 'Hammer curl', 'Cable curl'], ['Cable curl', 'Dumbbell curl', 'Hammer curl'],
  ['Seated dumbbell shoulder press', 'Machine shoulder press', 'Overhead press'], ['Dumbbell shoulder press', 'Pike push-ups'], ['Lateral raise', 'Cable lateral raise'], ['Goblet squat', 'Dumbbell split squat'], ['Dumbbell split squat', 'Dumbbell step-up', 'Goblet squat'], ['Dumbbell floor press', 'Dumbbell bench press', 'Push-ups'],
];
const table = new Map(variants.map(([name, ...others]) => [exerciseKey(name), others]));

export const variantOf = (name, possible) => (table.get(exerciseKey(name)) ?? []).find(possible) ?? null;
