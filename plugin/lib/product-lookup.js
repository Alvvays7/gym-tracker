import { createFood } from './meal-foods.js';

const site = 'https://world.openfoodfacts.org';
const fields = [
  'code', 'product_name', 'product_name_en', 'brands', 'nutriments',
  'serving_quantity', 'serving_quantity_unit', 'product_quantity_unit',
].join();

const amount = (value, most) => {
  const number = Number(value);
  return value != null && value !== '' && Number.isFinite(number) && number >= 0 && number <= most ? number : null;
};

function productName({ product_name: name, product_name_en: english, brands }) {
  const title = (english || name || '').trim();
  const makers = (brands ?? '').split(',').map((brand) => brand.trim()).filter(Boolean);
  const named = makers.some((brand) => title.toLowerCase().includes(brand.toLowerCase().split(' ')[0]));
  return [title, named && title ? '' : makers[0]].filter(Boolean).join(', ').slice(0, 80);
}

function nutrition(nutriments, basis) {
  // Nothing edible has more than about 900 kcal in 100 g, so a higher number is a typing mistake.
  const most = basis === '100g' ? { calories: 950, grams: 100 } : { calories: 5000, grams: 500 };
  const joules = nutriments['energy-kj_' + basis] ?? nutriments['energy_' + basis];
  return {
    calories: amount(nutriments['energy-kcal_' + basis] ?? (joules == null ? null : joules / 4.184), most.calories),
    protein: amount(nutriments['proteins_' + basis], most.grams),
    carbs: amount(nutriments['carbohydrates_' + basis], most.grams),
    fat: amount(nutriments['fat_' + basis], most.grams),
  };
}

const known = (values) => Object.values(values).some((value) => value != null);

// Turns a database entry into one food, set to a serving when the pack gives one.
export function readProduct(payload) {
  const { product } = payload ?? {};
  if (!product || payload.status === 0) return null;
  const nutriments = product.nutriments ?? {};
  const name = productName(product) || 'Product ' + product.code;
  const unit = (product.serving_quantity_unit ?? product.product_quantity_unit) === 'ml' ? 'ml' : 'g';
  const serving = amount(product.serving_quantity, 2000);
  const per100 = nutrition(nutriments, '100g');
  const perServing = nutrition(nutriments, 'serving');
  let food;
  if (known(per100) || !known(perServing)) {
    food = createFood({ name, amount: 100, unit, ...per100 });
    // Labels list 100 g, so stay there when the calories still have to be typed in.
    if (serving && per100.calories != null) food.amount = serving;
  } else {
    food = createFood({ name, amount: serving || 1, unit: serving ? unit : 'serving', ...perServing });
  }

  const { calories, protein, carbs, fat } = food.reference;
  const fromMacros = [protein, carbs, fat].includes(null) ? null : protein * 4 + carbs * 4 + fat * 9;
  return {
    name, food,
    link: site + '/product/' + encodeURIComponent(product.code),
    complete: calories != null,
    // Anyone can edit the database, so point out numbers that can't both be right.
    mismatch: calories != null && fromMacros != null && (calories > fromMacros * 1.5 + 40 || calories < fromMacros * 0.5 - 20),
  };
}

export async function findProduct(code, headers) {
  let response;
  try {
    response = await fetch(site + '/api/v2/product/' + encodeURIComponent(code) + '.json?fields=' + fields, {
      headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error('I couldn’t reach the food database. Check your connection and try again.');
  }
  if (response.status === 404) return null;
  if (response.status === 429) throw new Error('The food database needs a short break. Try again in a minute.');
  if (!response.ok) throw new Error('The food database isn’t working right now. Try again later.');
  try {
    return readProduct(await response.json());
  } catch {
    throw new Error('The food database sent an answer I couldn’t read. Try again later.');
  }
}
