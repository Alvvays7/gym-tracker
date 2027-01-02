import { coachNow } from './clock.mjs';
import { randomUUID } from 'node:crypto';
import { foodNotes, mealNames, notForThem } from './allergies.mjs';
import { coachingContext, hiddenNumbers, hidesNumbers } from './coaching.mjs';
import { createFood, impossible, mealTotals, nutrients, plainFoods, scaleFoods } from './meal-foods.js';
import { dayKey, nameWords } from './planner.js';
import { productFood } from './products.mjs';
import { dayFromNumber, dayNumber, weekdayOf } from './progress.js';
import { date, flag, integer, list, number, object, orNull, problem, string, text, tool } from './schema.mjs';

const ahead = 28;
const nutrition = { calories: orNull(number(0, 10_000)), protein: orNull(number(0, 1500)), carbs: orNull(number(0, 1500)), fat: orNull(number(0, 1500)) };
const itemFields = { name: text(120), amount: number(0.01, 100_000), unit: text(20), ...nutrition };
const mealFields = { slot: text(30), label: text(120), ...nutrition, estimated: flag, cooksFor: integer(1, 20) };
const names = list(text(120), 1, 60);

export const mealPlanTools = [
  tool('save_meal_plan', 'Save planned meals, after the user agrees to them. List a meal once with all the days it’s eaten. Give items with one person’s raw, shop-bought amounts, so the shopping list adds up, and use the same name and unit for the same ingredient everywhere. '
    + 'cooksFor is how many people eat it. copyOf reuses a logged meal by its mealId. Set allergyChecked only when the user said a meal it refused is fine for them, such as with gluten-free bread or veggie mince. It replaces everything planned on those days unless add is set. Use remove with plannedIds to take meals out.',
  object({
    meals: list(object({ days: list(date, 1, ahead), ...mealFields, items: list(object({ ...itemFields, product: text(60) }), 1), copyOf: string, portion: number(0.1, 10), allergyChecked: flag }, ['days']), 1, 60),
    add: flag, remove: list(string, 1, 200),
  })),
  tool('get_meal_plan', 'Read the planned meals by day, with totals and what’s been eaten. Set shopping for the shopping list, and items for ingredients. It starts today unless from is given.', object({ from: date, to: date, items: flag, shopping: flag })),
  tool('update_shopping', 'Change the shopping list. got ticks off things they bought or have for this plan, and notGot brings them back. staples are things always at home, such as oil or salt, and are left off every list. add is for other things to buy. remove takes away staples or added things.',
    object({ got: names, notGot: names, staples: names, add: names, remove: names })),
];
mealPlanTools[1].annotations.readOnlyHint = true;

export const storedMealPlan = list(object({ id: string, day: date, ...mealFields, partial: flag, allergyChecked: flag, got: list(string), items: list(object(itemFields, ['name', 'amount', 'unit']), 1) }, ['id', 'day', 'label', ...nutrients]), 0, Infinity);
export const storedNames = list(text(120), 0, Infinity);

const same = { gram: ['g', 1], g: ['g', 1], gr: ['g', 1], gm: ['g', 1], kg: ['g', 1000], kilo: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], liter: ['ml', 1000], litre: ['ml', 1000], oz: ['oz', 1], ounce: ['oz', 1], lb: ['oz', 16], pound: ['oz', 16] };
const unitOf = unit => { const word = nameWords(unit).join(' ') || unit.trim().toLowerCase(); return same[word] ?? same[unit.trim().toLowerCase()] ?? [word, 1]; };
// Marks belong to the word in scripts such as Hindi, and only plain Latin words lose their plural.
const keyOf = name => (name.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [name.trim()])
  .map(word => (/^[a-z]+$/.test(word) ? nameWords(word).join(' ') || word : word)).sort().join(' ');
const tidy = value => Math.round(value * 100) / 100;

function amountText(unit, amount) {
  if (unit === 'g' || unit === 'ml') return amount >= 1000 ? tidy(amount / 1000) + (unit === 'g' ? ' kg' : ' l') : Math.ceil(amount) + ' ' + unit;
  if (unit === 'oz' && amount >= 16) return tidy(amount / 16) + ' lb';
  return tidy(amount) + ' ' + unit;
}

export const isEaten = (state, { id }) => state.log.meals.some(({ planned }) => planned === id);
const bySlot = (first, second) => first.day.localeCompare(second.day);
const needed = (item, { cooksFor = 1 }) => item.amount * unitOf(item.unit)[1] * cooksFor;

// Things already bought for a meal that's being replaced still count for the new ones.
function carryOver(removed, added) {
  const have = new Map();
  for (const meal of removed) for (const item of meal.items ?? []) {
    const key = keyOf(item.name);
    if (!meal.got?.includes(key)) continue;
    const pool = key + '|' + unitOf(item.unit)[0];
    have.set(pool, (have.get(pool) ?? 0) + needed(item, meal));
  }
  for (const meal of [...added].sort(bySlot)) for (const item of meal.items ?? []) {
    const key = keyOf(item.name);
    const pool = key + '|' + unitOf(item.unit)[0];
    const want = needed(item, meal);
    if ((have.get(pool) ?? 0) < want * 0.95) continue;
    have.set(pool, have.get(pool) - want);
    meal.got = [...new Set([...meal.got ?? [], key])];
  }
}

function planned(state, { days, copyOf, portion = 1, items, allergyChecked, ...fields }) {
  if (copyOf && (items || nutrients.some(key => Object.hasOwn(fields, key)))) throw new Error('copyOf already brings the food. Use portion to change the size.');
  if (portion !== 1 && !copyOf) throw new Error('portion only works with copyOf. Otherwise give the amounts.');
  const source = copyOf && state.log.meals.find(({ id }) => id === copyOf);
  if (copyOf && !source) throw new Error('No saved meal has that ID. Use get_log to find it.');
  if (!source && !fields.label) throw new Error('Give every meal a short label.');
  const foods = source ? (source.items ?? [source]).map(createFood) : items?.map(item => {
    if (!item.product && !item.name) throw new Error('Every item needs a name or a product.');
    if (!item.product && !(item.amount && item.unit)) throw new Error(item.name + ' needs an amount and a unit, so it can go on the shopping list.');
    return createFood(item.product ? productFood(state, item) : item);
  });
  if (source) scaleFoods(foods, portion);
  const meal = { label: source?.label, ...(source?.estimated ? { estimated: true } : {}), ...Object.fromEntries(nutrients.map(key => [key, null])), ...fields };
  const { totals, whole } = foods ? mealTotals(foods, source ? (source.partial ? { ...source, calories: null } : source) : fields, portion) : {};
  Object.assign(meal, totals);
  if (foods && (!source || source.items)) {
    meal.items = plainFoods(foods);
    if (meal.calories !== null && !whole) meal.partial = true;
  }
  if (source?.partial) meal.partial = true;
  const risky = allergyChecked ? [] : notForThem(state, mealNames(meal));
  if (risky.length) throw new Error('Nothing was saved. “' + meal.label + '” ' + risky.join(', and it ') + '. Choose something else. Only if they say it’s fine for them, set allergyChecked on that meal.');
  if (allergyChecked) meal.allergyChecked = true;
  return [...new Set(days)].map(day => ({ id: randomUUID(), day, ...structuredClone(meal) }));
}

function dayTotals(meals) {
  const totals = Object.fromEntries(['calories', 'protein'].map(key => {
    const values = meals.map(meal => meal[key]).filter(value => value !== null);
    return [key, values.length ? Math.round(values.reduce((sum, value) => sum + value, 0)) : null];
  }));
  return { ...totals, ...(meals.some(({ calories, partial }) => calories === null || partial) ? { incomplete: true } : {}) };
}

// A day is only compared with the targets when all of it seems to be planned.
function dayCheck(state, day, meals) {
  if (hidesNumbers(state) || meals.length < 3) return [];
  const { targets, limits } = coachingContext(state);
  const { calories, protein, incomplete } = dayTotals(meals);
  if (incomplete || calories === null) return [];
  const held = limits.foodHold && !targets.from;
  // With more food on training days, a plan is right when it fits either number.
  const wanted = held ? null : [targets.onTrainingDays, targets.onRestDays].filter(Boolean).sort((first, second) => Math.abs(first - calories) - Math.abs(second - calories))[0] ?? targets.calories;
  return [
    calories < 1200 && !(targets.from && wanted <= 1300) && day + ' has only ' + calories + ' kcal, which is too little for anyone. Add food.',
    (calories >= 1200 || wanted <= 1300) && wanted && Math.abs(calories - wanted) > wanted * 0.12 && day + ' has ' + calories + ' kcal and the target is ' + wanted + '. Change the portions.',
    !held && targets.proteinGrams && protein !== null && protein < targets.proteinGrams * 0.85 && day + ' has ' + protein + ' g protein and the target is ' + targets.proteinGrams + ' g.',
  ].filter(Boolean);
}

const grouped = meals => [...new Set(meals.map(({ day }) => day))].sort().map(day => [day, meals.filter(meal => meal.day === day)]);

// An allergy or diet they mention later still counts for meals that were already planned.
const nowRisky = (state, meals) => meals.filter(meal => !meal.allergyChecked && !isEaten(state, meal)).flatMap(meal => { const risky = notForThem(state, mealNames(meal)); return risky.length ? [meal.day + ': “' + meal.label + '” ' + risky.join(', and it ') + '. Replace it.'] : []; });

export function saveMealPlan(state, args, now = coachNow()) {
  const found = problem(mealPlanTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { meals = [], add, remove = [] } = args;
  if (!meals.length && !remove.length) throw new Error('Give meals to plan or plannedIds to remove.');
  const today = dayKey(now);
  const last = dayFromNumber(dayNumber(today) + ahead - 1);
  const wrong = meals.flatMap(({ days }) => days).find(day => day < today || day > last);
  if (wrong) throw new Error('Plan days from ' + today + ' to ' + last + '. ' + wrong + ' isn’t one of them.');
  const missing = remove.find(id => !state.log.mealPlan.some(meal => meal.id === id));
  if (missing) throw new Error('No planned meal has the ID ' + missing + '. Use get_meal_plan to find it.');
  const added = meals.flatMap(meal => planned(state, meal));
  const days = new Set(added.map(({ day }) => day));
  const removed = state.log.mealPlan.filter(({ id, day }) => remove.includes(id) || (!add && days.has(day)));
  carryOver(removed.filter(meal => !isEaten(state, meal)), added);
  // Old plans are only useful for a while.
  const old = dayFromNumber(dayNumber(today) - 30);
  state.log.mealPlan = [...state.log.mealPlan.filter(meal => !removed.includes(meal) && meal.day >= old), ...added].sort(bySlot);
  const touched = new Set([...days, ...removed.map(({ day }) => day)]);
  const planDays = grouped(state.log.mealPlan.filter(({ day }) => touched.has(day)));
  const quiet = hidesNumbers(state);
  return {
    saved: true, plannedMeals: added.length, ...(removed.length ? { replaced: removed.length } : {}),
    days: planDays.map(([day, entries]) => ({ day, meals: entries.map(({ id, label }) => ({ plannedId: id, label })), ...(quiet ? {} : dayTotals(entries)) })),
    check: [...(quiet ? [] : new Set(added.flatMap(meal => impossible(meal).map(problem => '“' + meal.label + '”: ' + problem)))), ...planDays.flatMap(([day, entries]) => dayCheck(state, day, entries))], notices: [...coachingContext(state).notices, ...foodNotes(state), ...(quiet ? [hiddenNumbers] : [])],
  };
}

function toBuy(state, from, to) {
  const items = new Map();
  const noIngredients = new Set();
  const staples = new Set(state.log.staples.map(keyOf));
  const atHome = new Set();
  const got = new Set();
  for (const meal of state.log.mealPlan.filter(({ day }) => day >= from && day <= to)) {
    if (isEaten(state, meal)) continue;
    if (!meal.items) noIngredients.add(meal.label);
    for (const item of meal.items ?? []) {
      const key = keyOf(item.name);
      if (staples.has(key)) { atHome.add(item.name); continue; }
      if (meal.got?.includes(key)) { got.add(item.name); continue; }
      const entry = items.get(key) ?? { item: item.name, amounts: new Map(), meals: new Set() };
      const [unit] = unitOf(item.unit);
      entry.amounts.set(unit, (entry.amounts.get(unit) ?? 0) + needed(item, meal));
      entry.meals.add(meal.label);
      items.set(key, entry);
    }
  }
  return { items, noIngredients, atHome, got };
}

export function shoppingList(state, from, to) {
  const { items, noIngredients, atHome, got } = toBuy(state, from, to);
  return {
    from, to, buy: [...items.values()].map(({ item, amounts, meals }) => ({ item, amount: [...amounts].map(([unit, amount]) => amountText(unit, amount)).join(' + '), for: [...meals].slice(0, 3) })),
    ...(state.log.extras.length ? { alsoBuy: state.log.extras } : {}), ...(got.size ? { got: [...got] } : {}), ...(atHome.size ? { atHome: [...atHome] } : {}),
    ...(noIngredients.size ? { noIngredients: [...noIngredients] } : {}),
  };
}

const lastPlanned = (state, today) => [state.log.mealPlan.at(-1)?.day ?? today, today].sort().at(-1);

export function getMealPlan(state, args, now = coachNow()) {
  const found = problem(mealPlanTools[1].inputSchema, args);
  if (found) throw new Error(found);
  const today = dayKey(now);
  const from = args.from ?? today;
  const to = args.to ?? [lastPlanned(state, today), from].sort().at(-1);
  if (to < from) throw new Error('to must be on or after from.');
  const quiet = hidesNumbers(state);
  const days = grouped(state.log.mealPlan.filter(({ day }) => day >= from && day <= to));
  const { targets, limits, notices } = coachingContext(state);
  return {
    today, days: days.map(([day, meals]) => ({
      day, weekday: weekdayOf(day), ...(quiet ? {} : dayTotals(meals)),
      meals: meals.map(meal => ({
        plannedId: meal.id, ...(meal.slot ? { slot: meal.slot } : {}), label: meal.label, ...(quiet ? {} : { calories: meal.calories, protein: meal.protein }), ...(meal.cooksFor > 1 ? { cooksFor: meal.cooksFor } : {}),
        ...(isEaten(state, meal) ? { eaten: true } : {}), ...(args.items && meal.items ? { items: meal.items.map(({ name, amount, unit }) => name + ' ' + amount + ' ' + unit) } : {}),
      })),
    })),
    ...(quiet || (limits.foodHold && !targets.from) ? {} : { targets }), check: days.flatMap(([day, meals]) => (day < today ? [] : [...nowRisky(state, meals), ...dayCheck(state, day, meals)])),
    ...(args.shopping ? { shopping: shoppingList(state, [from, today].sort().at(-1), to) } : {}), notices: [...notices, ...foodNotes(state), ...(quiet ? [hiddenNumbers] : [])],
  };
}

export function updateShopping(state, args, now = coachNow()) {
  const found = problem(mealPlanTools[2].inputSchema, args);
  if (found) throw new Error(found);
  const { got = [], notGot = [], staples = [], add = [], remove = [] } = args;
  if (![got, notGot, staples, add, remove].some(entries => entries.length)) throw new Error('Say what changed on the list.');
  const { log } = state;
  const today = dayKey(now);
  const to = lastPlanned(state, today);
  const unknown = [];
  const without = (entries, name) => entries.filter(entry => keyOf(entry) !== keyOf(name));
  // “chicken” finds “Chicken breast” when nothing else on the list has chicken in it.
  const match = (name, keys) => {
    const key = keyOf(name);
    if (keys.includes(key)) return key;
    const near = keys.filter(other => key.split(' ').every(word => other.split(' ').includes(word)));
    return near.length === 1 ? near[0] : null;
  };
  for (const name of add) if (!log.extras.some(entry => keyOf(entry) === keyOf(name))) log.extras.push(name.trim());
  for (const name of staples) if (!log.staples.some(entry => keyOf(entry) === keyOf(name))) log.staples.push(name.trim());
  for (const name of remove) {
    if (![...log.staples, ...log.extras].some(entry => keyOf(entry) === keyOf(name))) unknown.push(name);
    log.staples = without(log.staples, name);
    log.extras = without(log.extras, name);
  }
  const open = log.mealPlan.filter(meal => meal.day >= today && meal.items && !isEaten(state, meal));
  for (const [entries, bought] of [[got, true], [notGot, false]]) for (const name of entries) {
    const extra = bought && match(name, log.extras.map(keyOf));
    const key = match(name, [...new Set(open.flatMap(({ items }) => items.map(item => keyOf(item.name))))]);
    if (!key && !extra) { unknown.push(name); continue; }
    if (extra && (!key || extra === keyOf(name))) log.extras = log.extras.filter(entry => keyOf(entry) !== extra);
    if (key) for (const meal of open.filter(({ items }) => items.some(item => keyOf(item.name) === key))) {
      const marks = new Set(meal.got ?? []);
      if (bought) marks.add(key); else marks.delete(key);
      meal.got = [...marks];
      if (!meal.got.length) delete meal.got;
    }
  }
  return { saved: true, ...(unknown.length ? { notOnTheList: unknown } : {}), shopping: shoppingList(state, today, to), staples: log.staples };
}

// What's planned and not eaten yet today, and how far the plan reaches.
export function planSummary(state, today) {
  const ahead = state.log.mealPlan.filter(({ day }) => day >= today);
  if (!ahead.length) return null;
  const quiet = hidesNumbers(state);
  return {
    today: ahead.filter(meal => meal.day === today && !isEaten(state, meal)).map(({ id, slot, label, calories, protein }) => ({ plannedId: id, ...(slot ? { slot } : {}), label, ...(quiet ? {} : { calories, protein }) })),
    until: ahead.at(-1).day,
  };
}
