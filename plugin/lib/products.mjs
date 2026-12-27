import { coachNow } from './clock.mjs';
import { randomUUID } from 'node:crypto';
import { readCode } from './barcode-number.js';
import { allergensIn } from './allergies.mjs';
import { hiddenNumbers, hidesNumbers } from './coaching.mjs';
import { nutrients } from './meal-foods.js';
import { dayKey } from './planner.js';
import { findProduct } from './product-lookup.js';
import { choice, date, list, number, object, orNull, problem, string, text, tool } from './schema.mjs';

const grams = orNull(number(0, 1500));
const nutrition = { protein: grams, carbs: grams, fat: grams };
const basis = { amount: number(0.01, 5000), unit: choice(['g', 'ml', 'serving']) };

export const productTools = [
  tool('find_product', 'Look up packaged food by the number under its barcode, or by the name of a product saved earlier. New barcodes are checked in Open Food Facts; only the number is sent.',
    object({ barcode: text(40), name: text(120) })),
  tool('save_product', 'Save a packaged food from its nutrition label after the user confirms the numbers, so it can be logged again by barcode or name. Copy one column of the label, and give the amount it is for. '
    + 'Use kj only when kcal isn’t printed. Saving the same barcode or name again corrects it.',
  object({ name: text(120), barcode: text(40), ...basis, calories: orNull(number(0, 10_000)), kj: number(0, 42_000), ...nutrition, serving: number(0.1, 2000) }, ['name', 'amount', 'unit'])),
];
Object.assign(productTools[0].annotations, { readOnlyHint: true, openWorldHint: true });

export const storedProducts = list(object({
  id: string, name: text(120), barcode: string, ...basis, calories: orNull(number(0, 10_000)), ...nutrition,
  serving: number(0.1, 2000), source: choice(['label', 'database']), day: date,
}, ['id', 'name', 'amount', 'unit', ...nutrients, 'source', 'day']), 0, Infinity);

// Products looked up in this session. One is saved for good the first time it is logged.
const lookedUp = new Map();

function readBarcode(value) {
  const code = readCode(value);
  if (!code) throw new Error('That isn’t a complete food barcode. Read the 8, 12, or 13 digits under the bars again; one is probably wrong or missing.');
  return code;
}

function productChecks({ barcode, amount, unit, calories, protein, carbs, fat }) {
  const known = [protein, carbs, fat].every(value => value !== null);
  const estimate = known ? 4 * protein + 4 * carbs + 9 * fat : null;
  return [
    /^0?2/.test(barcode ?? '') && barcode.length === 13 && 'This number is a shop’s own label, so another shop may use it for a different food. Make sure the name is right.',
    calories === null && 'No calories are listed. Ask for a photo of the nutrition label and save it with save_product.',
    calories !== null && known && (calories > estimate * 1.5 + 0.4 * amount || calories < estimate * 0.5 - 0.2 * amount) && unit !== 'serving'
      && 'The calories don’t fit the protein, carbs, and fat. Compare them with the label before logging.',
  ].filter(Boolean);
}

function show(state, { id, ...product }, saved) {
  const risky = allergensIn(state, [product.name]);
  const danger = risky.length ? ['This may contain ' + risky.join(' and ') + ', and they’re allergic to that. Ask them to read the ingredients.'] : [];
  if (hidesNumbers(state)) return { found: true, product: { ...(saved ? { productId: id } : {}), name: product.name, barcode: product.barcode }, check: danger, notices: [hiddenNumbers] };
  return { found: true, product: { ...(saved ? { productId: id } : {}), ...product }, check: [...danger, ...productChecks(product)] };
}

const plain = value => value.trim().toLowerCase().replace(/\s+/g, ' ');

export async function searchProduct(state, args) {
  const wrong = problem(productTools[0].inputSchema, args);
  if (wrong) throw new Error(wrong);
  const { barcode, name } = args;
  if (Boolean(barcode) === Boolean(name)) throw new Error('Give a barcode or a saved product’s name.');
  const { products } = state.log;
  if (name) {
    const words = plain(name).split(' ');
    const matches = products.filter(product => words.every(word => plain(product.name).includes(word))).slice(0, 5);
    return matches.length ? { matches: matches.map(product => show(state, product, true)) }
      : { found: false, next: 'No saved product has that name. Ask for the number under the barcode or a photo of the nutrition label, or estimate it.' };
  }
  const code = readBarcode(barcode);
  const saved = products.find(product => product.barcode === code);
  if (saved) return show(state, saved, true);
  const result = await findProduct(code, { 'User-Agent': 'nutrition-lookup/1.0' });
  if (!result) {
    return { found: false, barcode: code, next: 'It isn’t in the database yet. Ask for a photo of the nutrition label, then use save_product with this barcode. Or estimate it.' };
  }
  const { amount, unit, reference } = { ...result.food, amount: result.food.reference.amount };
  const round = value => (value === null ? null : Math.round(value * 10) / 10);
  const product = {
    id: randomUUID(), name: result.name, barcode: code, amount, unit, ...Object.fromEntries(nutrients.map(key => [key, round(reference[key])])),
    ...(result.food.amount !== amount ? { serving: result.food.amount } : {}), source: 'database', day: dayKey(coachNow()),
  };
  lookedUp.set(code, product);
  return { ...show(state, product, false), link: result.link, credit: 'Open Food Facts, which anyone can edit.' };
}

export function saveProduct(state, { name, barcode, amount, unit, calories = null, kj, protein = null, carbs = null, fat = null, serving }, now = coachNow()) {
  const { products } = state.log;
  const code = barcode && readBarcode(barcode);
  const energy = calories ?? (kj === undefined ? null : Math.round(kj / 4.184 * 10) / 10);
  if (energy === null) throw new Error('A product needs its calories. Ask for a clearer photo of the energy line, in kcal or kJ.');
  if (unit !== 'serving') {
    if (energy / amount > 9.5) throw new Error('That’s more energy than any food has. Check that kJ wasn’t used as kcal, and that the amount matches the column.');
    if ((protein ?? 0) + (carbs ?? 0) + (fat ?? 0) > amount * 1.05) throw new Error('Protein, carbs, and fat add up to more than the food weighs. Check that every number comes from the same column.');
  }
  const same = products.find(product => (code ? product.barcode === code : plain(product.name) === plain(name)));
  const product = {
    id: same?.id ?? randomUUID(), name: name.trim(), ...(code ?? same?.barcode ? { barcode: code ?? same.barcode } : {}), amount, unit,
    calories: energy, protein, carbs, fat, ...(serving && unit !== 'serving' ? { serving } : {}), source: 'label', day: dayKey(now),
  };
  state.log.products = [...products.filter(entry => entry !== same), product];
  if (code) lookedUp.delete(code);
  return { saved: true, ...show(state, product, true) };
}

// Works out the numbers for how much they had, so nobody has to do the sums.
export function productFood(state, { product: wanted, name, amount, unit, ...numbers }) {
  if (nutrients.some(key => Object.hasOwn(numbers, key))) throw new Error('A product already brings its numbers. Give only the amount and unit.');
  const { products } = state.log;
  const code = readCode(wanted);
  let product = products.find(entry => entry.id === wanted || (code && entry.barcode === code));
  if (!product && code && lookedUp.has(code)) {
    product = lookedUp.get(code);
    state.log.products = [...products, product];
  }
  if (!product) throw new Error('That product isn’t saved. Use find_product with its barcode or name first.');

  const servings = unit === 'serving' && product.unit !== 'serving';
  if (servings && !product.serving) throw new Error(product.name + ' has no saved serving size. Give the amount in ' + product.unit + '.');
  if (unit && !servings && unit !== product.unit) throw new Error(product.name + ' is measured in ' + product.unit + '. Give the amount in ' + product.unit + (product.serving ? ' or servings.' : '.'));
  const eaten = servings ? (amount ?? 1) * product.serving : amount ?? product.serving ?? product.amount;
  return {
    name: name ?? product.name, amount: eaten, unit: product.unit,
    ...Object.fromEntries(nutrients.map(key => [key, product[key] === null ? null : product[key] * eaten / product.amount])),
  };
}
