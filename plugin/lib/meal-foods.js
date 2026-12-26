export const nutrients = ['calories', 'protein', 'carbs', 'fat'];
export const portions = [0.5, 1, 1.5, 2];

const round = (key, value) => (key === 'calories' ? Math.round(value) : Math.round(value * 10) / 10);

// Nutrition stays tied to the amount it was estimated for, so repeated scaling does not drift.
export function createFood({ name = '', amount, unit, ...values } = {}) {
  const known = amount > 0;
  const size = known ? amount : 1;
  return {
    name,
    amount: size,
    unit: known && unit ? unit : 'serving',
    reference: {
      amount: size,
      ...Object.fromEntries(nutrients.map((key) => [key, values[key] ?? null])),
    },
  };
}

export function foodValue(food, key) {
  const value = food.reference[key];
  return value == null ? null : round(key, value * food.amount / food.reference.amount);
}

export function setFoodValue(food, key, value) {
  food.reference[key] = value == null ? null : value * food.reference.amount / food.amount;
}

export function scaleFoods(foods, factor) {
  for (const food of foods) food.amount *= factor;
}

export function foodTotals(foods) {
  return Object.fromEntries(nutrients.map((key) => {
    const values = foods.map((food) => foodValue(food, key)).filter((value) => value != null);
    return [key, values.length ? round(key, values.reduce((sum, value) => sum + value, 0)) : null];
  }));
}

export function plainFoods(foods) {
  return foods.map((food) => ({
    name: food.name.trim(),
    amount: Math.round(food.amount * 100) / 100,
    unit: food.unit,
    ...Object.fromEntries(nutrients.map((key) => [key, foodValue(food, key)])),
  }));
}

// A saved meal keeps what was eaten, without the day or id of the entry it came from.
export function reusableMeal(meal) {
  return {
    label: meal.label,
    ...Object.fromEntries(nutrients.map((key) => [key, meal[key] ?? null])),
    ...(meal.items?.length ? { items: structuredClone(meal.items) } : {}),
    estimated: Boolean(meal.estimated),
    assumption: meal.assumption ?? '',
  };
}

const sameName = (first, second) => first.localeCompare(second, undefined, { sensitivity: 'accent' }) === 0;

export function hasSavedMeal(meals, label) {
  return meals.some((meal) => sameName(meal.label, label));
}

export function withoutSavedMeal(meals, label) {
  return meals.filter((meal) => !sameName(meal.label, label));
}

// Saving a name again replaces the old version. Alphabetical order keeps buttons in place.
export function withSavedMeal(meals, meal) {
  return [...withoutSavedMeal(meals, meal.label), reusableMeal(meal)]
    .sort((first, second) => first.label.localeCompare(second.label));
}
