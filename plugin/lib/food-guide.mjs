// Eating by hand sizes, for people who don't want to count. The calorie estimate stays behind it, so it still fits the goal.
import { hidesNumbers } from './coaching.mjs';
import { calorieTarget } from './planner.js';
import { number, object } from './schema.mjs';

const hand = number(0, 20);
export const portionFields = { protein: hand, vegetables: hand, carbs: hand, fat: hand };
export const portionsInput = {
  ...object(portionFields),
  description: 'For someone who doesn’t count calories: roughly how many palms of protein, fists of vegetables, cupped hands of carbs, and thumbs of fat it was.',
};
export const countsFood = state => state.details.countsFood !== false;
const half = value => Math.round(value * 2) / 2;

// A palm is about 25 g of protein, a cupped hand about 25 g of carbs, and a thumb about 10 g of fat.
export function foodGuide(state, profile, proteinGrams) {
  if (countsFood(state)) return null;
  const plate = 'Half the plate vegetables or fruit, a quarter protein, a quarter carbs, and a little fat. Eat slowly, and stop when comfortably full.';
  const calories = hidesNumbers(state) || profile.foodHold ? null : calorieTarget(profile)?.calories;
  if (!calories) return { how: plate };
  const palms = Math.max(3, half((proteinGrams ?? 100) / 27));
  const fists = 5;
  const left = Math.max(400, calories - palms * 160 - fists * 30);
  return {
    aDay: { palmsOfProtein: palms, fistsOfVegetables: fists, handfulsOfCarbs: Math.max(2, half(left * 0.58 / 115)), thumbsOfFat: Math.max(2, half(left * 0.42 / 95)) },
    how: 'Rough amounts for the whole day, measured with their own hand. ' + plate + ' Never mention calories unless they ask.',
  };
}

export function portionsOn(state, day) {
  const meals = state.log.meals.filter(meal => meal.day === day && meal.portions);
  if (!meals.length) return null;
  return Object.fromEntries(Object.keys(portionFields).map(key => [key, meals.reduce((sum, { portions }) => sum + (portions[key] ?? 0), 0)]));
}
