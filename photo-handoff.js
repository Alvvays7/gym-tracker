export function mealPhotoPrompt(note = '') {
  const context = note.trim().slice(0, 1600);
  return [
    'Estimate the meal in the photo I attach. Use visible portions and my meal note if provided.',
    'Return one JSON object with label, calories, protein, carbs, fat, and assumption.',
    'Use numbers for kcal and grams, or null if they cannot be estimated. Use a short label for the meal and explain any portion assumptions.',
    'Use this shape: {"label":"Meal name","calories":null,"protein":null,"carbs":null,"fat":null,"assumption":"Portion assumption"}',
    context && 'Meal note: ' + context,
  ].filter(Boolean).join('\n\n');
}

function nutrient(value, maximum) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maximum
    ? Math.round(value * 10) / 10
    : null;
}

export function readMealEstimate(reply) {
  const text = reply.trim();
  const block = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i);
  let result;
  try {
    result = JSON.parse(block?.[1] ?? text);
  } catch {
    throw new Error('Paste the JSON estimate from your chat, including its braces.');
  }
  if (!result || Array.isArray(result) || typeof result !== 'object') {
    throw new Error('Paste one JSON meal estimate.');
  }
  const calories = nutrient(result.calories, 10000);
  if (calories == null) {
    throw new Error('The estimate needs a calorie number. Ask your chat for one or enter it manually.');
  }
  return {
    label: typeof result.label === 'string' ? result.label.trim().slice(0, 120) : '',
    calories,
    protein: nutrient(result.protein, 1500),
    carbs: nutrient(result.carbs, 1500),
    fat: nutrient(result.fat, 1500),
    assumption: typeof result.assumption === 'string' ? result.assumption.trim().slice(0, 350) : '',
  };
}
