// Muscles that ache a day or two after training are normal. They need another session that day, not a pause.
import { cardioKind, dayKey } from './planner.js';
import { dayFromNumber, dayNumber } from './progress.js';

const parts = {
  legs: { said: /\b(?:legs?|thighs?|quads?|quadriceps|hamstrings?|hams)\b/, trains: /\b(?:squats?|leg|legs|lunges?|step[- ]?ups?|dead ?lifts?|rdls?|romanian|hamstring|swings?|thrusters?|hip thrusts?)\b/i },
  glutes: { said: /\b(?:glutes?|butt|bum|backside)\b/, trains: /\b(?:glutes?|hip thrusts?|squats?|lunges?|step[- ]?ups?|dead ?lifts?|rdls?|romanian|leg press|leg raise|swings?)\b/i },
  calves: { said: /\b(?:calf|calves)\b/, trains: /\b(?:calf|calves|jump\w*|skipping)\b/i },
  chest: { said: /\b(?:chest|pecs?)\b/, trains: /\b(?:bench|chest|push[- ]?ups?|floor press|incline|decline|dips?|fly|flyes?|flies)\b/i },
  back: { said: /\b(?:lats?|upper back|mid(?:dle)? back|back muscles?|traps?)\b/, trains: /\b(?:rows?|pull[- ]?ups?|chin[- ]?ups?|pull ?-?downs?|dead ?lifts?|pull[- ]?overs?|shrugs?)\b/i },
  shoulders: { said: /\b(?:delts?|shoulder muscles?)\b/, trains: /\b(?:shoulder|overhead|military|lateral|raises?|pike|handstand)\b/i },
  arms: { said: /\b(?:arms?|biceps?|triceps?|forearms?)\b/, trains: /\b(?:curls?|triceps?|push ?-?downs?|skull ?crushers?|kickbacks?|chin[- ]?ups?|dips?)\b/i, not: /\b(?:leg|hamstring) curls?\b/i },
  core: { said: /\b(?:core|abs?|abdominals?|stomach muscles?|obliques?)\b/, trains: /\b(?:planks?|crunch\w*|sit[- ]?ups?|dead bugs?|bird dogs?|leg raises?|hollow|core|abs?|side bends?)\b/i },
};
export const soreParts = [...Object.keys(parts), 'everything'];

const aching = /\b(?:sore|soreness|doms|achy|aching|stiff(?:ness)?)\b/;
const afterTraining = /\b(?:from|after|since|because of|due to) (?:the |my |our |last |yesterday'?s? |friday'?s? |monday'?s? |tuesday'?s? |wednesday'?s? |thursday'?s? |saturday'?s? |sunday'?s? |doing |all the |heavy )*(?:leg day|gym|training|workouts?|sessions?|lifting|squats?|squatting|dead ?lifts?|lunges?|bench\w*|push[- ]?ups?|pull[- ]?ups?|rows?|running|run|hike|class|match|game|exercis\w*)\b/;
const joints = /\b(?:knees?|ankles?|hips?|elbows?|wrists?|neck|shoulders?|lower back|spine|joints?|tendons?|achilles|shins?|groin|foot|feet|ribs?)\b/;
// Any of these is more than tired muscles.
const alarm = /\b(?:sharp|stabbing|shooting|burning|numb\w*|tingl\w*|swoll?en|swelling|bruis\w*|popp?(?:ed|ing)?|snapp?ed|tore|torn|tear|strain\w*|sprain\w*|injur\w*|pulled|weeks?|months?|worse|worst|severe|excruciating|unbearable|can(?:'t|not) (?:walk|move|bend|straighten|lift|stand)|one[- ]sided|only (?:my |the )?(?:left|right)|(?:left|right) (?:leg|calf|thigh|quad|hamstring|arm)|dark|brown|cola|urine|pee|fever|breath\w*|pressure|tight chest|dizzy|heart)\b/;
const notSore = /\b(?:not|no longer|isn't|aren't|never) (?:\w+ )?(?:sore|stiff|achy)\b/;

// The sore muscles in someone's own words, or null when it could be anything more than that.
export function soreMuscles(text, area) {
  const words = text.toLowerCase().replace(/’/g, "'");
  const after = afterTraining.test(words) || /\bdoms\b|\bmuscle soreness\b/.test(words);
  if (alarm.test(words) || notSore.test(words) || (area && !['chest', 'upper back', 'other'].includes(area))) return null;
  // “My legs hurt from leg day” is the same thing. Without a workout behind it, hurting is pain.
  if (!(aching.test(words) || (after && /\b(?:hurts?|hurting|ache?s?)\b/.test(words)))) return null;
  if (joints.test(words.replace(/\bshoulder muscles?\b/g, ''))) return null;
  const found = Object.keys(parts).filter(part => parts[part].said.test(words));
  // Pain in the chest is only muscle when they say sore and know which exercise did it.
  if (found.includes('chest') && !(aching.test(words) && afterTraining.test(words))) return null;
  if (found.length) return found;
  return /\b(?:whole body|everything|everywhere|all over|entire body)\b/.test(words) || (after && !/\bback\b/.test(words)) ? ['everything'] : null;
}

// Saved for the day they say it. It counts for the next day too.
export function soreOn(state, day) {
  const yesterday = dayFromNumber(dayNumber(day) - 1);
  return [...new Set(state.log.days.filter(entry => entry.sore && (entry.day === day || entry.day === yesterday)).sort((first, second) => second.day.localeCompare(first.day)).slice(0, 1).flatMap(({ sore = [] }) => sore))];
}

export function isSore(sore, name) {
  if (sore.includes('legs') && ['running', 'cycling', 'rowing machine', 'elliptical'].includes(cardioKind(name))) return true;
  return !cardioKind(name) && sore.some(part => parts[part]?.trains.test(name) && !parts[part].not?.test(name));
}

const soreAdvice = 'Normal after training, and usually gone in two to four days. Easy walking helps. If it’s sharp, in a joint, on one side only, swollen, or not better after a few days, use report_limit. Dark urine or severe weakness needs a doctor today.';
export const soreNote = sore => ({ areas: sore, why: soreAdvice });

export function saveSore(state, sore, day, id) {
  const same = state.log.days.find(entry => entry.day === day);
  const entry = { ...(same ?? { id, day }), sore: [...new Set([...(same?.sore ?? []), ...sore])] };
  state.log.days = [...state.log.days.filter(item => item !== same), entry].sort((first, second) => first.day.localeCompare(second.day));
}
