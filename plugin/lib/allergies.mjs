import { aboutOthers, denied } from './goal.js';

// Names a food can go by, including ones that don't mention it. It can't know every dish, so the coach still checks.
const families = [
  { is: /\b(?:peanuts?|groundnuts?)\b/, foods: /\b(?:peanuts?|groundnuts?|satay|moong ?phali|chikki|erdn[uü]ss\w*|cacahu\w+)\b/ },
  { is: /\b(?:tree nuts?|nuts?|almonds?|cashews?|walnuts?|hazelnuts?|pistachios?|pecans?)\b/, foods: /\b(?:(?:mixed |tree )?nuts?|almonds?|badam|cashews?|kaju|walnuts?|akhrot|hazelnuts?|pistachios?|pista|pecans?|macadamias?|brazil nuts?|nutella|praline|marzipan|pesto|baklava|frangipane)\b/ },
  { is: /\b(?:milk|dairy|lactose|casein|whey)\b/, foods: /\b(?:milk|milkshake|cheese\w*|butter|buttermilk|yogh?urts?|curd|dahi|raita|lassi|chaas|paneer|ghee|cream|whey|casein|kheer|kulfi|khoya|gulab jamun|latte|cappuccino|custard|quark|skyr|kefir|mozzarella|parmesan|cheddar|feta|ricotta|pizza|lasagn\w+|ice cream)\b/, free: /\b(?:oat|almond|soya?|coconut|rice|cashew|peanut|cocoa|shea|vegan|plant[- ]based|dairy[- ]free|milk[- ]free)\b/ },
  { is: /\beggs?\b/, foods: /\b(?:eggs?|omelett?es?|frittata|mayo(?:nnaise)?|meringues?|quiche|bhurji|shakshuka|carbonara|custard)\b/, free: /\b(?:vegan|eggless|egg[- ]free)\b/ },
  { is: /\b(?:gluten|wheat|coeliac|celiac)\b/, foods: /\b(?:wheat|bread|toast|rotis?|chapp?atis?|naan|parathas?|puris?|atta|maida|sem?olina|sooji|suji|rava|pasta|spaghetti|noodles?|ramen|couscous|bulgu?r|barley|rye|seitan|biscuits?|cookies?|cakes?|croissants?|bagels?|pizza|burger|sandwich(?:es)?|wraps?|samosas?|muesli|beer|soy sauce|lasagn\w+)\b/, free: /\b(?:gluten[- ]free|rice|corn|besan|chickpea|buckwheat|millet|jowar|bajra|ragi)\b/ },
  { is: /\bsoya?\b/, foods: /\b(?:soya?|soybeans?|tofu|tempeh|edamame|miso|natto|tvp)\b/ },
  { is: /\bfish\b/, foods: /\b(?:fish|salmon|tuna|cod|haddock|mackerel|sardines?|anchov(?:y|ies)|trout|tilapia|herring|sea ?bass|hilsa|rohu|pomfret|surmai|worcestershire|sushi)\b/ },
  { is: /\b(?:shell ?fish|seafood|crustaceans?|shrimps?|prawns?|crabs?)\b/, foods: /\b(?:shell ?fish|seafood|shrimps?|prawns?|crabs?|lobsters?|crayfish|scampi|mussels?|clams?|oysters?|scallops?|squid|calamari|paella)\b/ },
  { is: /\bsesame\b/, foods: /\b(?:sesame|tahini|hummus|houmous|til|gingelly|halva|za'?atar)\b/ },
  { is: /\bmustard\b/, foods: /\b(?:mustard|sarson|kasundi)\b/ },
];

const tidy = words => words.normalize('NFC').toLowerCase().replace(/’/g, "'").trim();

// Allergies they mentioned in passing count too, so a remembered fact is enough.
function fromFact(fact) {
  return tidy(fact).split(/[.!?;\n]|\bbut\b/).flatMap(part => {
    if (aboutOthers.test(part)) return [];
    const match = part.match(/\b(?:allerg(?:ic|y|ies) to|intolerant (?:to|of)|anaphyla\w+ (?:to|from))\s+(.+)/) ?? part.match(/\b([\p{L}]+(?: nuts?)?) (?:allerg(?:y|ies)|intoleran(?:t|ce))\b/u) ?? part.match(/\b(coeliac|celiac)\b/);
    if (!match || denied.test(part.slice(0, match.index)) || /\bnot (?:really |actually )?$/.test(part.slice(0, match.index))) return [];
    return match[1].split(/,|\band\b|\bor\b|\/|&/).map(word => word.replace(/^\s*(?:all|any|most|some|raw|eating)\s+/, '').replace(/\s+(?:since|because|so|which|when|that)\b.*$/, '').trim()).filter(word => word && word.length <= 40);
  });
}

export const allergiesOf = state => [...new Set([...(state.details.allergies ?? []).map(tidy), ...state.facts.flatMap(fromFact)])];

// The allergies a food may set off, from its name and what's in it.
export function allergensIn(state, names) {
  const allergies = allergiesOf(state);
  if (!allergies.length) return [];
  return allergies.filter(allergy => names.some(name => {
    const food = tidy(name);
    const known = families.filter(({ is }) => is.test(allergy));
    if (known.some(({ foods, free }) => foods.test(food) && !free?.test(food))) return true;
    // Anything else, in any language, is looked for by its own name.
    const stem = allergy.replace(/(?<=[a-z]{3})e?s$/, '');
    const own = food.match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
    return stem.split(/\s+/).every(word => own.some(other => other === word || other.replace(/(?<=[a-z]{3})e?s$/, '') === word)) && !known.some(({ free }) => free?.test(food));
  }));
}

export const mealNames = ({ label, items = [] }) => [label, ...items.map(({ name }) => name)].filter(Boolean);
export const allergyNote = allergies => 'They’re allergic to ' + allergies.join(', ') + '. The check here only knows common names, so look at every ingredient yourself.';
