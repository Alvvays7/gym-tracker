import { coachNow } from './clock.mjs';
import { coachingContext, hiddenNumbers, hidesNumbers } from './coaching.mjs';
import { foodNotes, mealNames, notForThem } from './allergies.mjs';
import { canEat, fastingOn } from './fasting.mjs';
import { countsFood, portionsOn } from './food-guide.mjs';
import { planSummary } from './meal-plan.mjs';
import { dayKey } from './planner.js';
import { dayNumber } from './progress.js';
import { integer, object, problem, tool } from './schema.mjs';

export const mealIdeaTools = [
  tool('get_meal_ideas', 'Find what fits the calories and protein left today, from meals and packaged foods they already eat, with portions. Use it for “what should I eat now?”. Pass mealsLeft when they say how many more times they’ll eat today.', object({ mealsLeft: integer(1, 5) })),
];
mealIdeaTools[0].annotations.readOnlyHint = true;

const plain = label => label.trim().toLowerCase().replace(/\s+/g, ' ');
const round = value => Math.round(value);
const times = (value, portion) => (value === null ? null : round(value * portion));

// How far a portion is from what's wanted. Going over on calories or short on protein costs the most.
function distance(calories, protein, want) {
  const food = calories === null ? 0.5 : calories > want.calories ? (calories - want.calories) / want.calories * 1.5 : (want.calories - calories) / want.calories * 0.6;
  const short = want.protein > 0 && protein !== null ? Math.max(0, want.protein - protein) / want.protein : want.protein > 0 ? 0.6 : 0;
  return food + short;
}

export function getMealIdeas(state, args, now = new Date()) {
  // The real time, because it decides whether they’re fasting.
  const found = problem(mealIdeaTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { targets, limits, notices } = coachingContext(state);
  const today = dayKey(coachNow(now));
  const planned = planSummary(state, today)?.today ?? [];
  const recent = state.log.meals.filter(({ day }) => day <= today && dayNumber(today) - dayNumber(day) <= 120);
  const unsafe = new Set();
  const known = new Map();
  for (const meal of recent) {
    if (notForThem(state, mealNames(meal)).length) { unsafe.add(meal.label); continue; }
    const key = plain(meal.label);
    known.set(key, { meal, times: (known.get(key)?.times ?? 0) + 1, today: meal.day === today });
  }
  const usual = [...known.values()].sort((first, second) => second.times - first.times);
  notices.push(...foodNotes(state), ...(unsafe.size ? ['Left out because of what they can’t or don’t eat: ' + [...unsafe].slice(0, 5).join(', ') + '.'] : []));
  if (hidesNumbers(state)) return { ...(planned.length ? { planned } : {}), meals: usual.slice(0, 5).map(({ meal }) => ({ mealId: meal.id, label: meal.label })), notices: [...notices, hiddenNumbers], hint: 'Suggest regular, enjoyable meals without any numbers.' };

  const eaten = recent.filter(({ day }) => day === today);
  const sum = key => eaten.reduce((all, meal) => all + (meal[key] ?? 0), 0);
  const unknown = eaten.filter(meal => meal.calories === null || meal.partial).length;
  const left = {
    calories: (limits.foodHold && !targets.from) || targets.calories === null ? null : targets.calories - round(sum('calories')),
    protein: (limits.foodHold && !targets.from) || targets.proteinGrams === null ? null : targets.proteinGrams - round(sum('protein')),
  };
  const fast = fastingOn(state, today);
  const waiting = fast && !canEat(fast, now);
  const base = { ...(fast ? { fasting: waiting ? 'They’re fasting until ' + fast.eatFrom + ', so nothing now. These are for then. Never tempt them to eat earlier.' : 'They can eat until ' + fast.eatUntil + '. Something with protein, slow carbs, and plenty to drink before then helps the next day.' } : {}), left, ...(planned.length ? { planned } : {}), ...(unknown ? { unknownMealsToday: unknown } : {}), notices };
  if (!countsFood(state)) {
    const { left: _, ...rest } = base;
    return { ...rest, foodGuide: coachingContext(state).foodGuide, portionsToday: portionsOn(state, today), meals: usual.slice(0, 6).map(({ meal }) => ({ mealId: meal.id, label: meal.label })), hint: 'They don’t count food. Offer two or three meals in portions, such as a palm of chicken and a cupped hand of rice, and fill what today still lacks. No calories or grams.' };
  }
  if (left.calories === null) {
    return { ...base, meals: usual.slice(0, 5).map(({ meal }) => ({ mealId: meal.id, label: meal.label, calories: meal.calories, protein: meal.protein })), hint: 'There’s no calorie number to fit, so suggest a balanced meal with a good protein source, and ask what they feel like.' };
  }
  const { mealsLeft = waiting ? 2 : 1 } = args;
  // Nobody should end the day on a crumb because lunch was big.
  const want = { calories: Math.max(250, left.calories / mealsLeft), protein: Math.max(0, (left.protein ?? 0) / mealsLeft) };
  const meals = usual.filter(({ meal }) => meal.calories > 0 && !meal.partial).map(({ meal, times: count, today: had }) => {
    const best = [0.5, 0.75, 1, 1.25, 1.5].map(portion => ({ portion, calories: times(meal.calories, portion), protein: times(meal.protein, portion) }))
      .reduce((top, option) => (distance(option.calories, option.protein, want) + Math.abs(option.portion - 1) * 0.1 < distance(top.calories, top.protein, want) + Math.abs(top.portion - 1) * 0.1 ? option : top));
    return { mealId: meal.id, label: meal.label, ...best, score: distance(best.calories, best.protein, want) - Math.min(count, 5) * 0.02 + (had ? 0.15 : 0) };
  }).filter(({ calories, score }) => score < 0.9 && calories <= want.calories * 1.25).sort((first, second) => first.score - second.score).slice(0, 4).map(({ score, ...idea }) => idea);
  const products = state.log.products.filter(({ name }) => !notForThem(state, [name]).length).filter(({ calories, protein, unit, serving }) => calories > 0 && protein !== null && (unit === 'serving' || serving)).map(product => {
    const share = product.unit === 'serving' ? 1 : product.serving / product.amount;
    return { productId: product.id, name: product.name, ...(product.unit === 'serving' ? { servings: 1 } : { amount: product.serving, unit: product.unit }), calories: round(product.calories * share), protein: round(product.protein * share) };
  }).filter(({ calories, protein }) => calories <= want.calories * 1.1 && protein * 4 >= calories * 0.2).sort((first, second) => second.protein / second.calories - first.protein / first.calories).slice(0, 3);
  return {
    ...base, thisMeal: { calories: round(want.calories), protein: round(want.protein) }, meals, products,
    hint: left.calories < 250 ? 'The day’s calories are about used up. Something light with protein is fine, and going a little over once doesn’t matter. Never suggest skipping a meal to make up for it.'
      : (meals.length ? 'These are foods they already eat.' : 'Nothing they’ve logged fits well.') + ' Add one or two ideas of your own that suit their saved likes, diet, and country, with estimated numbers called estimates.',
  };
}
