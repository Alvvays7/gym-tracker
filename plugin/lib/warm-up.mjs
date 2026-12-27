// A few minutes before and after training that fit the session. The lighter sets of the first big lift come on top.
import { areaOf } from './balance.mjs';
import { cardioKind } from './planner.js';

const legs = name => areaOf(name).some(area => /legs/.test(area)) || /\b(?:calf|calves|legs?|glutes?|hips?)\b/i.test(name);
const before = {
  legs: [['Bodyweight squat', '10 slow bodyweight squats'], ['Leg swings standing', '10 leg swings each side, holding on to something']],
  upper: [['Arm circles', '10 big arm circles each way'], ['Shoulder blade squeezes', '10 slow shoulder blade squeezes']],
  run: [['Leg swings standing', '10 leg swings each side, holding on to something'], ['Standing calf raise', '10 calf raises']],
};
const after = {
  legs: [['Quad stretch standing', 'front of the thigh, standing and holding on'], ['Hamstring stretch', 'back of the thigh']],
  upper: [['Chest stretch', 'chest, with the arm on a door frame'], ['Upper back stretch', 'upper back, hugging yourself']],
  run: [['Calf stretch standing', 'calves, against a wall'], ['Quad stretch standing', 'front of the thigh, standing and holding on']],
};

// possible says whether a move suits their limits and their body.
export function warmUpFor(names, possible, { longer = false, seated = false } = {}) {
  const runs = names.length > 0 && names.every(name => cardioKind(name));
  if (runs && names.every(name => ['walking', 'swimming'].includes(cardioKind(name)))) return {};
  const parts = runs ? ['run'] : [...(names.some(legs) && !seated ? ['legs'] : []), ...(names.some(name => !legs(name) && !cardioKind(name)) ? ['upper'] : [])];
  const pick = list => parts.flatMap(part => list[part].filter(([name]) => possible(name)).map(([, words]) => words));
  const easy = runs ? 'the first ' + (longer ? 10 : 5) + ' minutes very easy' : (longer ? '8 to 10' : '3 to 5') + ' minutes of ' + (seated ? 'easy arm cycling or arm movements' : 'easy cycling, rowing, or brisk walking');
  const stretches = pick(after);
  return {
    startWith: [easy, ...pick(before)],
    ...(stretches.length ? { endWith: { minutes: longer ? 8 : 5, do: [runs ? 'slow down to a walk for the last few minutes' : seated ? 'a few minutes of slow breathing' : 'a few minutes of easy walking or slow breathing', ...stretches.map(words => 'stretch the ' + words + ', 20 to 30 seconds each side')], optional: 'It feels good and helps them wind down, but skipping it costs nothing.' } } : {}),
  };
}
