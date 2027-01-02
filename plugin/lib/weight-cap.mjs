import { needs } from './equipment.mjs';
import { convert } from './progress.js';

// “My doctor says nothing over 10 kg.” A number from a doctor counts for every exercise, whatever they lifted before.
const words = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const amount = '(?:about |around )?(\\d+(?:[.,]\\d+)?|' + Object.keys(words).filter(word => word.length > 2).join('|') + ')[ -]?(kgs?|kilos?|kilograms?|lbs?|pounds?)\\b';
const numbers = [
  new RegExp("\\b(?:not?|nothing|never|avoid|without|n't|cannot|neither|stop)\\b[^.;]{0,45}?\\b(?:over|more than|heavier than|above|beyond|exceed(?:ing)?|bigger than)\\s+" + amount),
  new RegExp("(?:ca|should|do|must|could|wo|am|is)n't\\b[^.;]{0,45}?\\b(?:over|more than|heavier than|above|beyond|exceed(?:ing)?)\\s+" + amount),
  new RegExp('\\b(?:allow(?:s|ed)?(?: me)?(?: to lift)?(?: up to)?|max(?:imum)?(?: weight)?(?: of| is)?|up to|at most|limit(?:ed)?(?: weight)?(?: of| is| to)?|(?:stay|keep(?: it)?|lift(?:ing)?|carry(?:ing)?|weights?) (?:under|below|less than)|only (?:lift |carry |allowed (?:to lift )?)?(?:up to )?)\\s*' + amount),
  new RegExp(amount + '(?: is)?(?: the| my)? (?:max(?:imum)?|limit|lifting (?:limit|restriction))\\b'),
];
const noHeavy = /\b(?:no|not?|avoid|without|never|nothing|stop|can't|cannot|don't|shouldn't|mustn't)\b[^.;]{0,25}\bheavy (?:lifting|weights?|loads?|objects?|things?|stuff|training|exercises?)\b|\b(?:not|don't|can't|cannot|never|avoid|shouldn't|mustn't|no)\b (?:to |allowed to |supposed to )?(?:lift\w*|carry\w*)[^.;]{0,20}\bheavy\b|\bnothing (?:too )?heavy\b|\bonly (?:lift )?light weights?\b|\blight weights? only\b/;
const aboutLifting = /\b(?:lift\w*|carry\w*|weights?|loads?|heavier|heavy|press\w*|squat\w*|dead ?lift\w*|doctors?|dr|gp|surgeon|physio\w*|midwife|nurse|hospital|specialist|consultant|cardiologist|limit\w*|max\w*|allowed)\b/;
// “I can't gain more than 5 kg” is about the scale.
const aboutScale = /\b(?:los(?:e|ing|t)|gain\w*|weigh(?:ed|s|ing)?|body ?weight|put on|eat\w*)\b/;
const lifts = /\b(squat|dead ?lift|bench|overhead press|row|curl|leg press|lunge)(?:s|es|ing|ed)?\b/g;
const arms = /\b(?:arms?|hands?|wrists?|elbows?|shoulders?|fingers?|thumbs?)\b/;
const legs = /\b(?:legs?|knees?|ankles?|foot|feet|hips?)\b/;
const legMoves = /\b(?:leg|squats?|lunges?|step[- ]?ups?|calf|calves|hips?|glutes?|dead ?lifts?|rdls?|romanian|good mornings?)\b/i;
const seatedLegs = /\bleg (?:press|curls?|extensions?)\b|\bcalf\b|\bhip (?:ab|ad)duct\w*|\bglute (?:bridges?|kickbacks?)\b|\bbodyweight\b/i;

// The same in German, Spanish, French, Italian, Portuguese, Dutch, Polish, and Hindi, where the number decides and the rest only has to fit.
const kilosElsewhere = /(\d+(?:[.,]\d+)?) ?(?:kgs?\b|kilos?\b|kilogram\S*|किलो\S*|किग्रा)/;
const atMostElsewhere = /maximal|höchstens|nichts (?:über|schwerer)|nicht (?:mehr|schwerer|über)|nicht .{0,25}(?:über|mehr als)|bis zu|más de|m[aá]ximo|hasta|plus de|pas plus|maximum|au-delà|massimo|non più|più di|oltre|mais (?:de|do que)|até|niet (?:meer|zwaarder)|meer dan|hooguit|zwaarder dan|powyżej|więcej niż|maksymalnie|najwyżej|(?:se|से) (?:zyada|jyada|upar|ज़्यादा|ज्यादा|ऊपर|अधिक)/;
const liftingElsewhere = /\bheb|\btrag|gewicht|\barzt|ärztin|levant|cargar|\bpesas?\b|m[eé]dic[oa]|doctora?\b|médecin|docteur|port(?:er|are|ar)\b|soulev|sollev|alzare|dottor|carregar|tillen|\bdokter|huisarts|dźwig|podnos|lekar|utha|daktar|उठा|डॉक्टर|डाक्टर|वज़न|वजन/;
const scaleElsewhere = /abnehm|zunehm|abgenommen|zugenommen|adelgaz|perder|engordar|bajar|maigrir|perdre|grossir|dimagr|ingrass|emagrec|afvallen|aankomen|schudn|przyty|ghata|badha|घटा|बढ़ा/;
const heavyElsewhere = /\b(?:nichts?|keine?n?) (?:\S+ )?schwer\S*|\bnada (?:muy )?pesado|\bsin (?:cargar|levantar) peso|\brien de (?:trop )?lourd|\b(?:pas|sans) (?:de )?charges? lourdes?|\bniente di pesante|\b(?:niente|non) .{0,15}pes(?:i|o|ante) ?(?:pesanti)?\b|\bniets? zwaars?|\bniet zwaar|\bnic ciężkiego|\b(?:bhaari|bhari|heavy) .{0,15}\b(?:mat|nahi|nahin|mana)\b|भारी.{0,20}(?:मत|नहीं|मना)/;

// The most a sentence allows, or null. Without a number it's 10 kg, which is what doctors usually mean, until they've asked.
export function capIn(text) {
  const said = text.toLowerCase().replace(/’/g, "'");
  const found = numbers.map(pattern => said.match(pattern)).find(Boolean);
  if (found && (aboutLifting.test(said) || /^(?:nothing|not|no more than|max\w*)\b/.test(said.trim())) && !(aboutScale.test(said) && !/\b(?:lift\w*|carry\w*|heavier)\b/.test(said))) {
    const number = Number(found[1].replace(',', '.')) || words[found[1]];
    if (number) return { number, unit: /^(?:l|p)/.test(found[2]) ? 'lb' : 'kg', told: true, perHand: /\b(?:per|each|in (?:one|each)) (?:hand|arm|side)\b/.test(said) };
  }
  if (noHeavy.test(said)) return { number: 10, unit: 'kg', told: false, perHand: false };
  const amountSaid = said.match(kilosElsewhere);
  if (amountSaid && atMostElsewhere.test(said) && liftingElsewhere.test(said) && !scaleElsewhere.test(said)) return { number: Number(amountSaid[1].replace(',', '.')), unit: 'kg', told: true, perHand: false };
  return !amountSaid && heavyElsewhere.test(said) ? { number: 10, unit: 'kg', told: false, perHand: false } : null;
}
// Whether it's about one lift or a part of the body, or about everything.
export const capForAll = text => !(text.toLowerCase().match(lifts) || arms.test(text.toLowerCase()) || legs.test(text.toLowerCase()));

// Everything they reported counts, until a doctor has cleared it.
const caps = limits => limits.flatMap(limit => {
  if (limit.cleared || ['injury', 'underweight'].includes(limit.kind)) return [];
  const cap = capIn(limit.text);
  return cap ? [{ ...cap, text: limit.text.toLowerCase().replace(/’/g, "'"), limitId: limit.id, reportedOn: limit.reportedOn }] : [];
});

// “Not over 60 kg on squats” is about squats, and a limit for one arm isn't about the leg press.
const counts = ({ text }, name) => {
  const named = [...text.matchAll(lifts)].map(([, lift]) => lift.replace(' ', ''));
  if (named.length) return named.some(lift => name.toLowerCase().replace(/dead lift/g, 'deadlift').includes(lift));
  if (arms.test(text) && !legs.test(text)) return !seatedLegs.test(name);
  return !(legs.test(text) && !arms.test(text)) || legMoves.test(name);
};
export const capFor = (limits, name) => caps(limits).filter(cap => counts(cap, name)).sort((first, second) => convert(first.number, first.unit, 'kg') - convert(second.number, second.unit, 'kg'))[0] ?? null;

const said = ({ number, unit, told }) => (told ? 'no more than ' + number + ' ' + unit : 'no heavy lifting');
const wholeBody = /\b(?:pull|chin|muscle)[- ]?ups?\b|\bchins\b|\bdips?\b|\bhandstand\b|\brope climbs?\b|\bnordic\b|\binverted rows?\b/i;
// The empty bar and their own body can already be too much.
export function overCap(limits, name) {
  const cap = capFor(limits, name);
  if (!cap) return null;
  const kilos = convert(cap.number, cap.unit, 'kg');
  if (wholeBody.test(name) && !/\b(?:machine|assisted|band)\b/i.test(name) && kilos < 40) return 'it lifts their whole body, and they were told ' + said(cap);
  return kilos < 20 && (needs(name) ?? []).includes('barbell') && !/\bez\b/i.test(name) ? 'the empty bar is already 20 kg, and they were told ' + said(cap) : null;
}

// The weight that keeps to it. Two dumbbells share what's allowed.
export function withinCap(limits, load) {
  const cap = load.exercise && capFor(limits, load.exercise);
  if (!cap) return load;
  const left = overCap(limits, load.exercise);
  if (left) return { exercise: load.exercise, weight: null, change: 'leave out', why: 'Not now: ' + left + '. Offer a light dumbbell, machine, or cable version instead.' };
  const shared = !cap.perHand && /\b(?:dumbbells?|db|hammer curls?|farmer\S*)\b/i.test(load.exercise) && !/\b(?:one|single)[- ]arm\b|\bgoblet\b|\bsuitcase\b/i.test(load.exercise) ? 2 : 1;
  const fits = (weight, unit) => {
    const most = convert(cap.number, cap.unit, unit) / shared;
    return weight > most ? Math.max(unit === 'kg' ? 0.5 : 1, Math.floor(most / (unit === 'kg' ? 0.5 : 1) + 1e-9) * (unit === 'kg' ? 0.5 : 1)) : weight;
  };
  const why = 'They were told ' + said(cap) + ', so that’s the most here' + (shared === 2 ? ', both dumbbells together' : '') + ', whatever they lifted before. Slow, easy reps, breathing out on the way up. It stays until their doctor says more is fine.' + (cap.told ? '' : ' Nobody gave a number, so this goes by 10 kg. Ask what the doctor said.');
  if (load.setPlan?.some(({ weight }) => weight > fits(weight, load.unit))) return { ...load, setPlan: load.setPlan.map(set => ({ ...set, weight: fits(set.weight, load.unit) })), change: 'down', why };
  if (load.tryFirst && load.tryFirst.weight > fits(load.tryFirst.weight, load.tryFirst.unit)) return { ...load, tryFirst: { ...load.tryFirst, weight: fits(load.tryFirst.weight, load.tryFirst.unit) }, why };
  if (!(load.weight > fits(load.weight ?? 0, load.unit))) return load;
  const { stuckSince, harder, towards, ...rest } = load;
  // Far lighter than usual, a few more reps are fine.
  const light = fits(load.weight, load.unit) < load.weight * 0.7 && load.reps;
  return { ...rest, weight: fits(load.weight, load.unit), ...(light ? { reps: '12–15', aim: 12 } : {}), change: 'down', why };
}

// What they did is over what they were told. Nobody celebrates that.
export function overAllowed(limits, { name, unit, sets }) {
  const top = Math.max(0, ...sets.filter(({ reps }) => reps !== 0).map(({ weight }) => weight ?? 0));
  const most = top && withinCap(limits, { exercise: name, weight: top, unit });
  const cap = capFor(limits, name);
  if (!cap || !most || most.weight === top || (most.weight && top <= most.weight * 1.05)) return null;
  return name + ' at ' + top + ' ' + unit + ' is more than they were told (' + said(cap) + '). Don’t praise it. Ask how it felt, then and the day after, and whether the doctor has said more is fine. If so, save the new limit or clear this one with their words.';
}

// What to tell them about it, and when to ask again.
export function capNotes(limits, today, addDays) {
  return caps(limits).map(cap => {
    const time = cap.text.match(/\bfor (?:the next |another |at least |about )?(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve) (?:more )?(day|week|month)s?\b/);
    const only = [...cap.text.matchAll(lifts)].map(([name]) => name);
    const until = time && addDays(cap.reportedOn, (Number(time[1]) || words[time[1]]) * { day: 1, week: 7, month: 30 }[time[2]]);
    return 'They were told ' + said(cap) + '' + (only.length ? ' for ' + only.join(' and ') + ', and the plan keeps to it there.' : ', and every weight here keeps to it: machines, dumbbells, and carrying too.') + ' Never suggest more, even if it feels easy.' + (cap.told ? '' : ' No number was given, so it goes by 10 kg. Ask what the doctor meant.')
      + (until ? today > until ? ' That was until about ' + until + ', so ask what the doctor says now, and clear it with their words.' : ' It holds until about ' + until + '. After that, a doctor’s yes ends it.' : ' Ask how long it holds.');
  });
}
