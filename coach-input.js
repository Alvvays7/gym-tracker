import { wantsGoal } from './plugin/lib/goal.js';

const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const limitPatterns = {
  back: /\b(?:back|rows?|pulldowns?|pull-ups?|deadlifts?)\b/i,
  knees: /\b(?:knees?|squats?|lunges?|leg press)\b/i,
  shoulders: /\b(?:shoulders?|overhead|bench press|pressing)\b/i,
  impact: /\b(?:impact|running|jumping|jumps?)\b/i,
};

export function workoutSets(text) {
  const sets = [];
  for (const exerciseLine of text.split(/[;\n]+/)) {
    const line = exerciseLine.trim().replace(/^[-•]\s*/, '');
    const groups = [...line.matchAll(
      /(?:(\d{1,2})\s*[x×]\s*(\d{1,3})\s*(?:reps?\s*)?(?:at|@)\s*(\d+(?:\.\d+)?)\s*(kg|lbs?)|(\d+(?:\.\d+)?)\s*(kg|lbs?)\s*(?:[x×]|for)\s*(\d{1,3})|\b(bodyweight|bw)\s*[x×]\s*(\d{1,3}))/gi,
    )];
    if (!groups.length) continue;

    const name = line.slice(0, groups[0].index).replace(
      /^(?:today\s+i\s+)?(?:i\s+)?(?:did|logged|log|performed|lifted|worked on)\s+/i, '',
    ).replace(/^\d+[.)]\s*/, '').replace(/[,:\-–]+\s*$/, '').trim().slice(0, 80);
    if (!name) continue;

    for (const [, repeat, repeatReps, repeatWeight, repeatUnit, weight, unit, reps, bodyweight, bodyweightReps] of groups) {
      const amount = Number(bodyweight ? 0 : repeatWeight ?? weight);
      const count = Number(repeatReps ?? reps ?? bodyweightReps);
      if (amount > 9999 || count < 1 || count > 999) continue;
      for (let index = 0; index < Math.min(Number(repeat ?? 1), 12) && sets.length < 40; index += 1) {
        sets.push({
          exercise: name[0].toUpperCase() + name.slice(1),
          weight: amount,
          reps: count,
          unit: (repeatUnit ?? unit ?? 'kg').toLowerCase().startsWith('lb') ? 'lb' : 'kg',
        });
      }
    }
  }
  return sets;
}

export function nutritionLookups(text) {
  const quantity = (term) => {
    const match = text.match(term);
    return match ? Number(match[1].replaceAll(',', '')) : null;
  };
  return {
    calories: quantity(/(\d[\d,]*(?:\.\d+)?)\s*(?:kcal|calories|cals?)\b/i),
    protein: quantity(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\s*(?:of\s+)?protein\b/i),
    carbs: quantity(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\s*(?:of\s+)?(?:carbs?|carbohydrates)\b/i),
    fat: quantity(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\s*(?:of\s+)?fat\b/i),
  };
}

const foodWords = /\b(?:eggs?|omelette?|toast|bread|bagel|sandwich(?:es)?|wrap|burger|pizza|pasta|noodles?|rice|oats|oatmeal|porridge|cereal|granola|pancakes?|chicken|beef|steak|pork|bacon|ham|turkey|lamb|fish|salmon|tuna|shrimp|prawns?|tofu|beans|lentils|dal|daal|roti|chapati|naan|paratha|paneer|idlis?|dosas?|sambar|curry|biryani|samosas?|salad|soup|fries|potato(?:es)?|avocado|bananas?|apples?|oranges?|berries|mango(?:es)?|nuts|almonds?|peanut|yogh?urt|curd|cheese|milk|coffee|latte|tea|juice|smoothie|cola|beer|wine|chocolate|cookies?|cake|ice cream)\b/;
const notFood = /\b(?:min(?:ute)?s?|hours?|days?|weeks?|months?|years?|times?|km|kms|miles?|steps?|reps?|sets?|laps?|push|pull|sit|squats?|lunges?|planks?|burpees?|crunch(?:es)?|curls?|press(?:es)?|run(?:ning)?|walk(?:ing)?|cycl(?:e|ing)|swim(?:ming)?|cm|kg|lbs?|calories|kcal)\b/;

export function isQuestion(text) {
  return /\?\s*$|^\s*(?:what|how|why|when|which|should|can|could|is|are|do|does)\b/i.test(text);
}

function describesFood(text) {
  const message = text.trim().toLowerCase();
  if (isQuestion(message)) return false;
  return foodWords.test(message) || (/^\d+(?:[./]\d+)?\s*[a-z]/.test(message) && !notFood.test(message.replace(/-/g, ' ')));
}

export function classify(text) {
  const message = text.trim().toLowerCase();
  const numeric = nutritionLookups(text);
  if (workoutSets(text).length) return 'workout';
  if (/\b(?:what.*(?:eat|eaten)|how many calories|how much protein|calories left|macros today|nutrition today)\b/.test(message)) return 'nutrition';
  if (/\b(?:last workout|last session|what did i train|workout history)\b/.test(message)) return 'workout-summary';
  if (/\b(?:injur\w*|doctor|physio\w*|pain|restriction|no back|avoid)\b/.test(message)) return 'restriction';
  if (/\b(?:my progress|making progress|(?:am i|i.m) (?:getting )?(?:stronger|progressing)|(?:my|body) ?weight (?:trend\w*|chang\w*|progress))\b|\bprogress\s*\?/.test(message)) return 'progress';
  if (numeric.calories === null && wantsGoal(text)) return 'goal';
  if (/\b(?:ate|eating|i had|i drank|breakfast|lunch|dinner|meal|snack|protein shake|food)\b/.test(message)) return 'meal';
  if (numeric.calories !== null) {
    if (/\b(?:target|goal|aim|a day|per day|daily)\b/.test(message)) return 'calorie-target';
    return describesFood(text) ? 'meal' : 'ambiguous-calories';
  }
  if (/\b(?:rest day|skip|no gym|not going|can.t train)\b/.test(message)) return 'rest';
  if (/\b(?:i did|worked out|finished|done|completed|trained|log my workout)\b/.test(message)) return 'workout';
  if (Object.keys(profileFromMessage(text)).length) return 'profile';
  if (/\bgoal\b/.test(message)) return 'goal';
  if (/\bcalorie target\b/.test(message)) return 'nutrition';
  if (/\b(?:gym|today.s workout|train today|workout today|what.*do today|training today)\b/.test(message)) return 'today';
  if (describesFood(text)) return 'meal';
  return 'help';
}

export function profileFromMessage(text) {
  const update = {};
  const message = text.toLowerCase();
  const days = message.match(/\b([1-7]|one|two|three|four|five|six|seven)\s*(?:(?:times?|days?|workouts?)\s*(?:a|per|each)\s*week|x\s*\/?\s*(?:wk|week))\b/);
  if (days) update.workoutDays = numbers[days[1]] ?? Number(days[1]);

  const age = Number(message.match(/\b(\d{2})\s*(?:years? old|yo)\b/)?.[1]);
  if (age >= 19 && age <= 78) update.age = age;
  const height = Number(message.match(/\b(\d{3}(?:\.\d+)?)\s*cm\b/)?.[1]);
  if (height >= 120 && height <= 230) update.height = height;
  // A goal weight or a loaded bar is not a weigh-in.
  const otherWeight = /\b(?:(?:goal|target|ideal|dream)\s+(?:body\s*)?weight|(?:want|like|aim\w*|used|hope|hoping) to (?:weigh|be|get)|(?:bench|squat|dead ?lift|press|row|curl|dumbbell|barbell|bar)s?\s+weigh\w*)\b/.test(message);
  const weight = otherWeight ? null : message.match(/\b(?:weigh(?:ed|ing|s)?|weight)(?:\s+(?:is|was|in|at|now|today|about|around))*\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(kg|lbs?)\b/)
    ?? (height ? message.match(/\b(\d+(?:\.\d+)?)\s*(kg|lbs?)\b/) : null);
  if (weight) {
    const kg = Number(weight[1]) * (weight[2] === 'kg' ? 1 : 0.45359237);
    if (kg >= 40 && kg <= 250) update.weight = Number(kg.toFixed(1));
  }
  const equation = message.match(/\b(female|male)\b/)?.[1];
  if (equation) update.equation = equation;
  return update;
}

export function restrictionsFromMessage(text, existing) {
  const specific = /\b(?:avoid|skip|no|not|don.t|shouldn.t|cannot|can.t)\b/i.test(text);
  const blocked = specific ? Object.keys(limitPatterns).filter((group) => limitPatterns[group].test(text)) : [];
  return {
    restrictionNotes: [existing.restrictionNotes, text.slice(0, 600)].filter(Boolean).join('\n').slice(-1200),
    blockedGroups: [...new Set([...existing.blockedGroups, ...blocked])],
    paused: true,
  };
}
