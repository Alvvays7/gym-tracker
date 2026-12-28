import { convert } from './progress.js';
import { nameWords } from './planner.js';

// About how much of their body weight a new adult lifts for ten easy reps. First match wins. Low on purpose, because the first sets find the real number.
const usual = [
  [/\bsandbag\b.*\blunges?\b/i, 0.15, 'legs'], [/\bthrusters?\b/i, 0.06, 'upper', true], [/\bgoblet\b/i, 0.14, 'legs'], [/\b(?:split squat|lunges?|step[- ]?ups?)\b/i, 0.06, 'legs', true], [/\bleg press\b/i, 0.7, 'legs'], [/\bhack squat\b/i, 0.3, 'legs'],
  [/\b(?:hip )?(?:ab|ad)duct\w*\b/i, 0.3, 'legs'], [/\bglute kick ?backs?\b/i, 0.07, 'legs'], [/\bglute bridges?\b/i, 0.2, 'legs'], [/\bcrunch(?:es)?\b/i, 0.2, 'upper'], [/\bpull[- ]?overs?\b/i, 0.1, 'upper'],
  [/\bleg extensions?\b/i, 0.22, 'legs'], [/\b(?:leg|hamstring) curls?\b/i, 0.18, 'legs'], [/\b(?:calf|calves)\b/i, 0.25, 'legs'],
  [/\b(?:dumbbell|db)\b.*\b(?:romanian|rdl|dead ?lifts?)\b/i, 0.12, 'legs', true], [/\bkettlebell\b.*\b(?:dead ?lifts?|swings?)\b/i, 0.16, 'legs'],
  [/\b(?:romanian|rdl)\b/i, 0.32, 'legs'], [/\bdead ?lifts?\b/i, 0.45, 'legs'], [/\bhip thrusts?\b/i, 0.4, 'legs'], [/\bsquats?\b/i, 0.35, 'legs'],
  [/\b(?:dumbbell|db)\b.*\b(?:bench|chest|floor|incline)\b|\bincline dumbbell\b/i, 0.1, 'upper', true], [/\b(?:dumbbell|db|arnold)\b.*\b(?:shoulder|overhead|press)\b/i, 0.07, 'upper', true],
  [/\b(?:machine|chest)\b.*\b(?:fly|flye|flies|flyes)\b|\bpec deck\b/i, 0.2, 'upper'], [/\bcable\b.*\b(?:fly|flye|flies|flyes)\b/i, 0.06, 'upper', true], [/\b(?:fly|flye|flies|flyes)\b/i, 0.05, 'upper', true],
  [/\bchest press\b/i, 0.25, 'upper'], [/\b(?:pull ?-?downs?)\b/i, 0.32, 'upper'], [/\b(?:cable|machine)\b.*\brows?\b/i, 0.3, 'upper'],
  [/\b(?:one|single)-arm\b.*\brow\b|\b(?:dumbbell|db|supported)\b.*\brow\b/i, 0.1, 'upper', true], [/\brows?\b/i, 0.27, 'upper'],
  [/\braises?\b/i, 0.03, 'upper', true], [/\b(?:cable|rope)\b.*\bcurls?\b/i, 0.12, 'upper'], [/\breverse wrist curls?\b/i, 0.025, 'upper', true], [/\b(?:wrist|reverse) curls?\b/i, 0.04, 'upper', true], [/\bcurls?\b/i, 0.06, 'upper', true],
  [/\bpush ?-?downs?\b/i, 0.13, 'upper'], [/\b(?:cable|rope)\b.*\btriceps?\b/i, 0.1, 'upper'], [/\btriceps?\b/i, 0.05, 'upper', true], [/\bface pulls?\b/i, 0.12, 'upper'],
  [/\b(?:overhead|military|shoulder) press\b/i, 0.2, 'upper'], [/\bbench press\b/i, 0.3, 'upper'],
];

const rowFor = name => usual.find(([pattern]) => pattern.test(name)) ?? null;

function guess(name, { sex, age, height, weight }, experience) {
  const row = rowFor(name);
  if (!row) return null;
  const [, share, half] = row;
  // Extra body weight doesn't come with the same extra strength.
  const body = Math.min(weight ?? (sex === 'female' ? 60 : sex === 'male' ? 70 : 62), height ? 27 * (height / 100) ** 2 : 100, 110);
  const strength = sex === 'male' ? 1 : half === 'legs' ? 0.75 : 0.6;
  return body * share * strength * (age >= 60 ? 0.75 : age < 16 ? 0.5 : age < 18 ? 0.7 : 1) * ({ new: 1, some: 1.15, experienced: 1.35 }[experience] ?? 1);
}

// Ten times what a beginner of their size does is beyond nearly everyone, so it's more likely a typo.
const tooMuch = 10;
export function unlikely(name, kg, details) {
  const usualKg = guess(name, details, 'new');
  return usualKg && kg * 0.75 > usualKg * tooMuch;
}

// A cautious first try for a lift they've never logged. What they already lift elsewhere says more than their body weight.
export function firstTry(name, { details, experience, logged, unit, careful, step, floor, cap, sizes }) {
  const base = guess(name, details, experience);
  if (!base) return null;
  const words = nameWords(name).join(' ');
  const ratios = logged.filter(lift => nameWords(lift.name).join(' ') !== words).map(lift => lift.kg / (guess(lift.name, details, experience) ?? Infinity)).filter(ratio => ratio > 0 && ratio < tooMuch * 0.75).sort((first, second) => first - second);
  const known = ratios.length ? Math.min(3, Math.max(0.6, ratios[Math.floor((ratios.length - 1) / 2)] * 0.8)) : 1;
  const wanted = convert(base * known * (careful ? 0.7 : 1), 'kg', unit);
  const size = step(wanted);
  const weight = sizes ? sizes.findLast(entry => entry <= wanted) ?? sizes[0] : Math.min(cap, Math.max(floor || size, Math.floor(wanted / size) * size));
  const tooHeavy = floor && wanted < floor * 0.9;
  const bigger = sizes?.find(entry => entry > weight);
  const more = sizes ? bigger ? 'take the ' + bigger + ' ' + unit + ' one' : 'do more reps with it, since it’s their heaviest,' : 'add ' + size + ' ' + unit;
  return {
    weight: Math.round(weight * 100) / 100, unit, ...(rowFor(name)[3] ? { perHand: true } : {}), ...(sizes ? {} : { addEachSet: size }),
    ...(sizes && wanted < sizes[0] * 0.8 ? { tooHeavy: true } : {}),
    how: (tooHeavy ? 'That’s the empty bar, and it may still be too heavy, so offer a lighter bar or dumbbells. ' : sizes && wanted < sizes[0] * 0.8 ? 'That’s the lightest they have, and it may still be too heavy, so offer a bodyweight or band version. ' : '')
      + 'A rough first try, not a target. Do one set. If they had more than four reps left, ' + more + ' and go again. When two or three are left, that’s their weight. Save it.',
  };
}
