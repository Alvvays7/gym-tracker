import { aboutOthers, denied } from './goal.js';

// Whole words, with a star for any letters around them, so Vollmilch and Käsebrot are found too.
const list = names => new RegExp('(?<![\\p{L}\\p{M}])(?:' + names.normalize('NFC').split(', ').map(name => name.replace(/\*/g, '[\\p{L}\\p{M}]*').replace(/ /g, '[ -]')).join('|') + ')(?![\\p{L}\\p{M}])', 'iu');

// Names a food can go by, including ones that don't mention it. more has other languages, mostly Indian and European ones.
// It can't know every dish, so the coach still checks.
const meatless = list('vegan, vegane*, vegano, vegana, végane*, veggie, vegetarian, vegetarisch*, vegetariano, vegetariana, végétarien*, plant based, meat free, meatless, mock, soya chunks, soy mince, quorn, beyond, impossible, veg burger, veg sausage*, veg mince, veg keema, veg kebab*, veg nuggets, veg biryani, eggless, शाकाहारी, वेज');
const families = [
  // “No nuts” nearly always means peanuts too. “Tree nuts” doesn't.
  { is: /\b(?:peanuts?|groundnuts?)\b|^nuts?$/, foods: /\b(?:peanuts?|groundnuts?|satay|moong ?phali|chikki|erdn[uü]ss\w*|cacahu\w+)\b/, more: list('erdnuss*, erdnüsse, cacahuete*, cacahuate*, cacahuète*, arachide*, arachidi, amendoim, amendoins, pinda*, orzech* ziemn*, mungfali, moongfali, singdana, shengdana, मूंगफली, मूँगफली') },
  { is: /\b(?:tree nuts?|nuts?|almonds?|cashews?|walnuts?|hazelnuts?|pistachios?|pecans?)\b/, foods: /\b(?:(?:mixed |tree )?nuts?|almonds?|badam|cashews?|kaju|walnuts?|akhrot|hazelnuts?|pistachios?|pista|pecans?|macadamias?|brazil nuts?|nutella|praline|marzipan|pesto|baklava|frangipane)\b/, more: list('nüsse, nuss, haselnuss*, haselnüsse, walnuss*, walnüsse, mandel*, mandeln, pistazie*, nueces, nuez, almendra*, avellana*, anacardo*, pistacho*, noix, noisette*, amande*, cajou, pistache*, noci, noce, nocciol*, mandorl*, pistacchi*, nozes, avelã*, amêndoa*, caju, castanha*, orzech*, noten, amandel*, बादाम, काजू, अखरोट, पिस्ता') },
  { is: /\b(?:milk|dairy|lactose|casein|whey)\b/, foods: /\b(?:milk|milkshake|cheese\w*|butter|buttermilk|yogh?urts?|curd|dahi|raita|lassi|chaas|paneer|ghee|cream|whey|casein|kheer|kulfi|khoya|gulab jamun|latte|cappuccino|custard|quark|skyr|kefir|mozzarella|parmesan|cheddar|feta|ricotta|pizza|lasagn\w+|ice cream)\b/, free: /\b(?:vegan\w*|plant[- ]based|dairy[- ]free|milk[- ]free|lactose[- ]free|laktosefrei\w*)\b/, fake: /(?:oat|almond|soya?|coconut|rice|cashew|peanut|cocoa|shea|nut|hafer|mandel|soja|kokos|reis|nuss)[- ]?(?:milk|milch|butter|cream|yogh?urts?|joghurt|cheese|drink|creme)|(?:leche|lait|latte|leite) (?:de |d'|di )?(?:avena|almendras?|coco|soja|arroz|avoine|amandes?|riz|mandorla|soia|cocco|avena|riso|aveia|amêndoas?)|butternut|butter beans?|cream crackers?/g, more: list('*milch, milch*, käse*, *käse, kaese*, quark*, sahne*, *sahne, joghurt*, *joghurt, leche, queso*, nata, mantequilla, yogur*, lait, fromage*, beurre, crème, creme, yaourt*, latte, formaggi*, burro, panna cotta, con panna, alla panna, leite, queijo*, manteiga, iogurte*, mleko, ser, serek, masło, śmietan*, jogurt*, melk, kaas*, boter, doodh, dudh, makhan, chhachh, mawa, rabri, rasmalai, rasgulla, दूध, दही, पनीर, घी, मक्खन, मलाई, लस्सी, छाछ, रायता, खीर, चीज़, चीज') },
  { is: /\beggs?\b/, foods: /\b(?:eggs?|omelett?es?|frittata|mayo(?:nnaise)?|meringues?|quiche|bhurji|shakshuka|carbonara|custard)\b/, free: /\b(?:vegan|eggless|egg[- ]free)\b/, more: list('ei, eier*, *eier, rührei, spiegelei, omelett*, huevo*, tortilla española, oeuf*, œuf*, uova, uovo, frittat*, ovo, ovos, jajk*, jajecznic*, eieren, anda, ande, anda bhurji, अंडा, अंडे, अण्डा, ऑमलेट, आमलेट') },
  { is: /\b(?:gluten|wheat|coeliac|celiac)\b/, foods: /\b(?:wheat|bread|toast|rotis?|chapp?atis?|naan|parathas?|puris?|atta|maida|sem?olina|sooji|suji|rava|pasta|spaghetti|noodles?|ramen|couscous|bulgu?r|barley|rye|seitan|biscuits?|cookies?|cakes?|croissants?|bagels?|pizza|burger|sandwich(?:es)?|wraps?|samosas?|muesli|beer|soy sauce|lasagn\w+)\b/, free: /\b(?:gluten[- ]free|glutenfrei\w*|sin gluten|sans gluten|senza glutine|sem glúten)/, fake: /\b(?:rice|corn|besan|chickpea|lentil|buckwheat|millet|jowar|bajra|ragi|makki(?: ki)?|glass|almond|potato|coconut)[- ](?:flour|noodles?|pasta|bread|rotis?|cakes?|wraps?|tortillas?|atta|parathas?|vermicelli)|lettuce wraps?/g, more: list('*brot, brot*, brötchen, *brötchen, weizen*, nudel*, *nudeln, mehl, kuchen, *kuchen, pan de molde, pan integral, pan blanco, pan con *, trigo, harina, fideos, galleta*, pain, pain complet, blé, farine, pâtes, gâteau*, pane, panino, farina, frumento, pão, massa, farinha, bolo, chleb*, bułk*, makaron*, pszen*, ciast*, brood*, tarwe*, bhatura, bhature, kulcha, dosa rava, upma, seviyan, रोटी, रोटियां, चपाती, नान, पराठा, पराठे, पूरी, मैदा, आटा, गेहूं, गेहूँ, सूजी, ब्रेड, समोसा') },
  { is: /\bsoya?\b/, foods: /\b(?:soya?|soybeans?|tofu|tempeh|edamame|miso|natto|tvp)\b/, more: list('soja*, sojabohne*, सोया, सोयाबीन, टोफू') },
  { is: /\bfish\b/, foods: /\b(?:fish|salmon|tuna|cod|haddock|mackerel|sardines?|anchov(?:y|ies)|trout|tilapia|herring|sea ?bass|hilsa|rohu|pomfret|surmai|worcestershire|sushi)\b/, more: list('fisch*, *fisch, lachs*, thunfisch*, forelle*, hering*, kabeljau, pescado*, atún, salmón, bacalao, merluza, poisson*, saumon, thon, cabillaud, pesce, tonno, salmone, merluzzo, peixe*, atum, salmão, bacalhau, ryb*, łosoś*, tuńczyk*, vis, zalm, tonijn, machli, machhli, macchi, macchli, machher, मछली, फिश') },
  { is: /\b(?:shell ?fish|seafood|crustaceans?|shrimps?|prawns?|crabs?)\b/, foods: /\b(?:shell ?fish|seafood|shrimps?|prawns?|crabs?|lobsters?|crayfish|scampi|mussels?|clams?|oysters?|scallops?|squid|calamari|paella)\b/, more: list('garnele*, krabbe*, muschel*, meeresfrüchte, gamba*, camar*n*, marisco*, mejillon*, crevette*, moule*, fruits de mer, gamberi, gamberett*, cozze, frutti di mare, camarão, camarões, krewet*, garnalen, mosselen, jhinga, chingri, झींगा') },
  { is: /\bsesame\b/, foods: /\b(?:sesame|tahini|hummus|houmous|til|gingelly|halva|za'?atar)\b/, more: list('sesam*, sésamo, sésame, sesamo, gergelim, तिल') },
  { is: /\bmustard\b/, foods: /\b(?:mustard|sarson|kasundi)\b/, more: list('senf*, mostaza, moutarde, senape, mostarda, musztard*, mosterd, rai, सरसों, राई') },
];

const tidy = words => words.normalize('NFC').toLowerCase().replace(/’/g, "'").trim();

// “I can't eat before a run” says when, and “I can't eat much” how much.
const notFood = /^(?:before|after|until|till|when|while|at|in|on|during|late|early|so|as|too|that|this|it|them|much|many|a lot|lots|enough|more|less|well|properly|solid|breakfast|lunch|dinner|big|large|heavy|small|another|every|all|as soon|for|with|without|out|alone|anything(?! with)|something|if|because|right|first|again|a (?:big|large|full|whole|normal|third|second)|\d|one|two|three|four|five|six|spicy|hot|cold)\b/;

// Allergies they mentioned in passing count too, so a remembered fact is enough.
function fromFact(fact) {
  return tidy(fact).split(/[.!?;\n]|\bbut\b/).flatMap(part => {
    if (aboutOthers.test(part)) return [];
    const off = part.match(/(?:^\s*|\b(?:i|we) )(?:really )?(?:can't|cannot|can not|mustn't|must not|shouldn't|'?m not allowed to|am not allowed to) (?:eat|have|tolerate|digest|stomach) (?:any |anything with |food with |foods with )?(.+)/);
    const match = (off && !notFood.test(off[1]) ? off : null) ?? part.match(/\b(?:allerg(?:ic|y|ies) to|intolerant (?:to|of)|anaphyla\w+ (?:to|from))\s+(.+)/) ?? part.match(/\b([\p{L}]+(?: nuts?)?) (?:allerg(?:y|ies)|intoleran(?:t|ce))\b/u) ?? part.match(/\b(coeliac|celiac)\b/);
    if (!match || (match !== off && denied.test(part.slice(0, match.index))) || /\bnot (?:really |actually )?$/.test(part.slice(0, match.index))) return [];
    return match[1].split(/,|\band\b|\bor\b|\/|&/).map(word => word.replace(/^\s*(?:all|any|most|some|raw|eating)\s+/, '').replace(/\s+(?:since|because|so|which|when|that)\b.*$/, '').trim()).filter(word => word && word.length <= 40 && !/^(?:it|they|this|these|that|because|so|since|i|my|we|makes?|gives?|otherwise) /.test(word));
  });
}

export const allergiesOf = state => [...new Set([...(state.details.allergies ?? []).map(tidy), ...state.facts.flatMap(fromFact)])];

// Oat milk isn't milk, but rice with cheese still has cheese.
const contains = ({ foods, more, free, fake }, whole) => {
  const food = fake ? whole.replace(fake, ' ') : whole;
  return (foods.test(food) || Boolean(more?.test(food))) && !free?.test(food);
};

// The allergies a food may set off, from its name and what's in it.
export function allergensIn(state, names) {
  const allergies = allergiesOf(state);
  if (!allergies.length) return [];
  return allergies.filter(allergy => names.some(name => {
    const food = tidy(name);
    const known = families.filter(({ is, more }) => is.test(allergy) || more.test(allergy));
    if (known.some(family => contains(family, food))) return true;
    // Anything else, in any language, is looked for by its own name.
    const stem = allergy.replace(/(?<=[a-z]{3})e?s$/, '');
    const own = food.match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
    return stem.split(/\s+/).every(word => own.some(other => other === word || other.replace(/(?<=[a-z]{3})e?s$/, '') === word)) && !known.some(({ free, fake }) => free?.test(food) || (fake && food.replace(fake, '') !== food));
  }));
}

export const mealNames = ({ label, items = [] }) => [label, ...items.map(({ name }) => name)].filter(Boolean);
export const allergyNote = allergies => 'They can’t eat ' + allergies.join(', ') + ', from an allergy or something else. If you don’t know which, ask once: with an allergy, traces count too. The check here only knows common names, so look at every ingredient yourself.';

// What people leave out by choice or faith.
const meats = {
  beef: { foods: list('beef*, steak*, veal, brisket, hamburger*, cheeseburger*, corned beef, pastrami, bresaola, rind*, *rind, kalb*, ternera, vacuno, carne de res, bœuf, boeuf, veau, manzo, vitello, bife, vitela, wołowin*, rundvlees, rundergehakt, biefstuk, gai ka gosht, बीफ'), fake: /\b(?:mushroom|cauliflower|aubergine|cabbage|tuna|salmon|tofu) steaks?/g },
  pork: { foods: list('pork*, ham, gammon, bacon*, pepperoni, salami, chorizo, prosciutto, pancetta, lard, carbonara, schwein*, schinken*, *schinken, speck, bratwurst*, leberkäse, cerdo, jamón, jamon, tocino, porc, jambon, lardons, maiale, guanciale, porco, presunto, wieprzowin*, szynk*, boczek, varkensvlees, spek, सूअर, पोर्क'), free: /\b(?:turkey|chicken|beef) (?:ham|bacon|salami|pepperoni)\b/ },
  other: { foods: list('meat*, chicken, turkey, duck, goose, quail, lamb, mutton, venison, rabbit, kebab*, kabab*, keema, kheema, gyros, doner, döner, shawarma, sausage*, salami, hot dog*, burger*, mince, meatball*, nuggets, bone broth, chicken broth, chicken stock, pâté, liver, wings, drumstick*, schnitzel, bolognese, butter chicken, hähnchen*, huhn, hühnchen*, hühnerbrust, hühnersuppe, pute*, ente, lamm*, fleisch*, *fleisch, wurst*, *wurst, würstchen, hackbraten, frikadelle*, pollo, carne, pavo, cordero, poulet, viande*, dinde, canard, agneau, saucisse*, saucisson, tacchino, agnello, salsiccia, frango, kurczak*, mięs*, kiełbas*, indyk*, kip, kipfilet, vlees, gehakt, lamsvlees, murgh, murg, murgi, gosht, maas, रोगन जोश, चिकन, मटन, मुर्गा, मुर्गी, मुर्ग, गोश्त, मीट, मांस, कीमा, कबाब') },
  gelatine: { foods: list('gelatin*, gummy bears, marshmallow*, gummibärchen, haribo') },
  alcohol: { foods: list('wine, beer, rum, vodka, whisky, whiskey, brandy, gin, cider, champagne, prosecco, liqueur, cocktail*, bier, wein, rotwein, weißwein, cerveza, vino, bière, vin, birra, piwo, wijn, शराब, बीयर'), free: /\b(?:vinegar|alcohol[- ]free|non[- ]alcoholic|0[.,]0|root beer|ginger beer|alkoholfrei\w*)/ },
  honey: { foods: list('honey, honig, miel, miele, mel, miód, honing, shahad, शहद') },
  roots: { foods: list('onion*, garlic, potato*, carrot*, beetroot*, radish*, turnip*, sweet potato*, aloo, pyaz, pyaaz, lehsun, gajar, mooli, आलू, प्याज, प्याज़, लहसुन, गाजर, मूली') },
};
const familyFor = name => families.find(({ is }) => is.test(name));
const [fish, shellfish, eggs, dairy] = ['fish', 'shellfish', 'egg', 'milk'].map(familyFor);
const meat = [meats.beef, meats.pork, meats.other, meats.gelatine];
const diets = {
  vegetarian: [...meat, fish, shellfish], vegan: [...meat, fish, shellfish, eggs, dairy, meats.honey], pescatarian: meat,
  jain: [...meat, fish, shellfish, eggs, meats.honey, meats.roots], halal: [meats.pork, meats.gelatine, meats.alcohol], kosher: [meats.pork, meats.gelatine, shellfish],
  'no meat': meat, 'no beef': [meats.beef], 'no pork': [meats.pork], 'no fish': [fish, shellfish], 'no eggs': [eggs],
};
export const dietTypes = Object.keys(diets);

// “I'm vegetarian” as a remembered fact is enough. Anything with an exception is left to the coach.
function dietFrom(fact) {
  const words = tidy(fact);
  if (/\b(?:used to|was|were|mostly|sometimes|except|unless|weekdays?|days?|times?|week|trying|thinking|want to|might|flexitarian)\b/.test(words)) return [];
  return words.split(/[.!?;\n]|\bbut\b/).flatMap(part => {
    if (aboutOthers.test(part)) return [];
    const said = part.match(/\b(?:i'm|i am|we're|we are|i eat|i only eat|i've been|strict|strictly|pure)\b.*?\b(vegetarian|veggie|vegan|pescatarian|halal|kosher|jain)\b/);
    if (said && !denied.test(part.slice(0, said.index + said[0].length - said[1].length)) && !/\bnot\b/.test(said[0])) return [said[1] === 'veggie' ? 'vegetarian' : said[1]];
    const never = part.match(/\b(?:i|we) (?:don't|do not|never|can't|cannot|won't) eat (?:any )?(.+)/);
    return never ? ['meat', 'beef', 'pork', 'fish', 'eggs'].filter(food => new RegExp('\\b' + food + '\\b').test(never[1])).map(food => 'no ' + food) : [];
  });
}
export const dietOf = state => [...new Set([...(state.details.diet ?? []), ...state.facts.flatMap(dietFrom)])];
export const offDiet = (state, names) => dietOf(state).filter(diet => names.some(name => {
  const food = tidy(name);
  // A veggie burger is no burger, but eggs, milk, onions, and wine in it still count.
  return diets[diet].some(family => contains(family, food) && !((meat.includes(family) || family === fish) && meatless.test(food)) && !(diet === 'vegan' && /\bvegan/.test(food)));
}));

// Why a food isn't for them, or an empty list.
export const notForThem = (state, names) => [...allergensIn(state, names).map(allergy => 'may contain ' + allergy + ', which they can’t eat'), ...offDiet(state, names).map(diet => 'doesn’t fit how they eat (' + diet + ')')];
export const foodNotes = state => [...(allergiesOf(state).length ? [allergyNote(allergiesOf(state))] : []), ...(dietOf(state).length ? ['They eat ' + dietOf(state).join(', ') + '. Look at the ingredients yourself too, such as stock, gelatine, or sauces.'] : [])];
