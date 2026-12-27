import { aboutOthers, denied } from './goal.js';

const recent = '(?:yesterday|recently|last (?:week|month)|(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few|couple of) (?:days?|weeks?) ago|(?:1|2|3|an?|one|two|three) months? ago)';
const operation = '(?:surgery|operation|operated on|c-section|c section|caesarean|cesarean)';

// stop means no training until they say a doctor has cleared it. light only adds advice. The others train carefully,
// with weights staying where they are, until a doctor says they can train normally.
// How to train with each one follows NHS advice and the American Heart Association's 2023 update on resistance training.
const conditions = {
  'heart attack or stroke': { stop: true, words: /\bheart attacks?\b|\bcardiac arrest\b|\b(?:had|have had|survived|after|since) (?:a|my|two) (?:mini[- ]?|small |minor )?strokes?\b|\bstroke survivor\b/, tip: 'heart' },
  'chest pain or fainting': { stop: true, words: /\b(?:pain|tightness|pressure) in my chest\b|\bchest (?:pains?|tightness)\b|\bfaint(?:ed|ing)?\b(?! (?:line|smell|pulse))|\b(?:black(?:ed|ing)? ?out|pass(?:ed|ing)? out)\b[^.]*\b(?:train\w*|exercis\w*|work\w*|squat\w*|gym|lift\w*|run\w*)\b/, tip: 'heart' },
  'recent surgery': { stop: true, words: new RegExp('\\b' + operation + '\\b[^.]{0,25}\\b' + recent + '\\b|\\b(?:just had|recovering from|' + recent + ')\\b[^.]{0,25}\\b' + operation + '\\b'), tip: 'surgery' },
  concussion: { stop: true, words: /\bconcuss\w*\b|\b(?:hit|banged|bumped|knocked) my head\b[^.]*\b(?:dizz\w*|headaches?|nause\w*|sick|vomit\w*|threw up|blurr\w*|foggy|confused|memory|light hurts)\b/, tip: 'concussion' },
  'blood clot': { stop: true, words: /\bblood clots?\b|\bdvt\b|\bthrombosis\b|\bpulmonary embolism\b|\bclot in my (?:leg|lung|arm)s?\b/, tip: 'clot' },
  'cancer treatment': { stop: true, words: /\bchemo(?:therapy)?\b|\bradiotherapy\b|\bradiation (?:therapy|treatment)\b|\b(?:cancer treatment|treatment for \w* ?cancer|immunotherapy)\b|\b(?:have|got|with|fighting) (?:\w+ ){0,2}(?:cancer|leuk(?:a)?emia|lymphoma)\b/, tip: 'cancer' },
  'long covid or ME': { pace: true, words: /\b(?:long|post)[- ]?(?:covid|haul\w*)\b|\bchronic fatigue\b|\bme ?\/ ?cfs\b|\bcfs\b|\bmyalgic\b|\bpost-?exertional\b|\bpostviral fatigue\b|\bpost-viral fatigue\b/, tip: 'pace' },
  pregnancy: { words: /\bpregnan\w*\b/, tip: 'pregnancy' },
  'after birth': { gentle: true, words: /\bpost-?partum\b|\bgave birth\b|\bgiven birth\b|\bhad (?:a|my|our) (?:\w+ )?baby\b/, tip: 'birth' },
  'heart condition': { words: /\bheart (?:disease|condition|problems?|failure|surgery|murmur)\b|\b(?:angina|arrhythmia|a-?fib|atrial fibrillation|cardiomyopathy|aneurysm|pacemaker|heart stents?|beta[- ]?blockers?)\b/, tip: 'heart' },
  'high blood pressure': { words: /\bhigh blood pressure\b|\bblood pressure is (?:too |very |really )?high\b|\bhypertensi(?:on|ve)\b/, tip: 'pressure' },
  'weak bones': { words: /\bosteo(?:porosis|penia)\b/, tip: 'bones' },
  hernia: { words: /\bhernia\b/, tip: 'hernia' },
  asthma: { light: true, words: /\basthma(?:tic)?\b/, tip: 'asthma' },
  diabetes: { light: true, words: /\bdiabet\w*\b/, tip: 'sugar' },
  'weight-loss medicine': { light: true, words: /\b(?:ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|liraglutide|saxenda|glp-?1)\b/, tip: 'medicine' },
  'performance drugs': { light: true, words: /\b(?:anabolic|steroid cycle|on steroids|take steroids|taking steroids|trenbolone|tren|dianabol|dbol|winstrol|anavar|deca|sarms?|clenbuterol|clen|dnp|growth hormone|hgh)\b/, tip: 'drugs' },
  other: { tip: 'other' },
};
export const conditionTypes = Object.keys(conditions);

const breathe = 'Breathe out on the hard part and never hold the breath. Warm up and cool down for longer. Stop for chest pain, dizziness, or unusual breathlessness, and get urgent help if it doesn’t pass.';
const tips = {
  heart: 'Ask what their doctor said about exercise. With beta blockers the pulse stays low, so go by how hard it feels. ' + breathe,
  surgery: 'Follow the surgeon’s limits on lifting. Stop if the wound hurts, pulls, or bleeds.',
  concussion: 'Rest for a day or two, then easy walking and daily life as long as it doesn’t bring symptoms back. No lifting, running, or sport until they feel normal and a doctor has said yes. A headache that gets worse, vomiting, confusion, fits, or being hard to wake is an emergency.',
  clot: 'Exercise can move a clot, so nothing until their doctor says what’s safe. Sudden breathlessness, chest pain, or coughing blood is an emergency. On blood thinners, avoid anything with a risk of falls or knocks.',
  cancer: 'Moving gently often helps during treatment, but their cancer team decides what and when. On bad days, a short walk or nothing is right. With low blood counts they should stay out of crowded gyms, and with a line in the arm or chest, ask before any lifting with that side. Never suggest eating less.',
  pace: 'Doing too much can make them worse a day or two later, so this isn’t about pushing through or adding a little each week. Stop while there’s still energy left, keep days off between, and ask how the next two days were. After a crash, do clearly less or nothing. On a bad day, rest is the plan. Their doctor should know if it’s getting worse.',
  pregnancy: 'Nothing flat on the back for long, especially after 16 weeks, and nothing with a risk of falling or a knock to the bump. They should always be able to talk. Stop for bleeding, dizziness, strong pain, or feeling unwell, and call the midwife or doctor.',
  birth: 'Start with walking, breathing, and pelvic floor work. Heavier training usually waits for the postnatal check. Stop for bleeding, pain, or a heavy feeling in the pelvis.',
  pressure: 'If it isn’t under control, ask them to see a doctor before lifting. ' + breathe,
  bones: 'Good for them, but no bending forward or twisting under load, such as sit-ups or Jefferson curls, and nothing with a risk of falling.',
  hernia: 'Ask what their doctor said about lifting. No straining or breath-holding, and stop if it bulges or hurts.',
  asthma: 'Warm up slowly and for longer, and keep the reliever inhaler within reach. Stop if they wheeze or can’t speak in sentences.',
  sugar: 'Training can lower blood sugar for hours. If they use insulin or tablets that lower it, ask what their care team said about checking it and about eating around training, and keep something sweet nearby.',
  medicine: 'They may eat very little, so protein and lifting matter more to keep muscle. Never add a bigger deficit on top. If they feel weak, dizzy, or can’t keep food down, ask them to call their doctor.',
  drugs: 'Never help with doses, cycles, sources, or how to combine them. Don’t judge. Say once that they can harm the heart, liver, hormones, and mood, and that DNP and insulin for muscle have killed people. Suggest blood tests and an honest talk with a doctor, who is there to help and not to judge, and never stopping suddenly alone. Chest pain, fainting, or a pounding heart is an emergency.',
  other: 'Ask what their doctor said about exercise and follow that.',
};

const longAgo = /\b(?:years? ago|(?:[4-9]|1\d|2\d|four|five|six|seven|eight|nine|ten|eleven) months? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to|as a (?:child|kid))\b/;

// Reads a condition from plain English. The AI names it for every other language.
export function readCondition(text) {
  for (const part of text.toLowerCase().replace(/’/g, "'").split(/[.!?;\n]|,\s|\bbut\b/)) {
    if (aboutOthers.test(part)) continue;
    const found = Object.entries(conditions).find(([name, { words }]) => {
      const match = words && part.match(words);
      // A heart attack matters however long ago it was.
      return match && !denied.test(part.slice(0, match.index)) && (name === 'heart attack or stroke' || name === 'heart condition' || !longAgo.test(part));
    });
    if (found) return found[0];
  }
  return null;
}

export const conditionOf = ({ kind, condition, text }) => (['health', 'condition'].includes(kind) ? condition ?? readCondition(text) ?? (kind === 'condition' ? 'other' : null) : null);
// A doctor's OK to train normally ends the held weights, but not the advice.
export const canBeCleared = limit => { const name = conditionOf(limit); return Boolean(name) && !conditions[name].stop && !conditions[name].light && !limit.cleared && (limit.kind === 'condition' || ['pregnancy', 'after birth'].includes(name)); };
export const stopsTraining = limit => Boolean(conditions[conditionOf(limit)]?.stop) && !limit.cleared;

// What the saved conditions mean for training.
export function trainingCare(limits) {
  const found = [...new Set(limits.map(conditionOf).filter(Boolean))];
  const careful = limits.some(limit => { const name = conditionOf(limit); return name && !conditions[name].light && (conditions[name].stop || !limit.cleared); });
  // Until the check after birth, there's only gentle movement.
  const gentle = limits.some(limit => conditions[conditionOf(limit)]?.gentle && !limit.cleared);
  // With long Covid or ME, doing too much shows a day or two later, so sessions stay small.
  const pacing = limits.some(limit => conditions[conditionOf(limit)]?.pace && !limit.cleared);
  return { conditions: found, careful, gentle, pacing, stopped: limits.filter(stopsTraining).map(conditionOf), tips: [...new Set(found.map(name => tips[conditions[name].tip]))] };
}

const onBack = /\b(?:bench press|floor press|glute bridges?|hip thrusts?|dead bugs?|sit[- ]?ups?|crunch(?:es)?|skull ?crushers?|pull[- ]?overs?|leg raises?|lying|(?:chest|dumbbell|db) fl(?:y|ye|yes|ies))\b/i;
const upright = /\b(?:incline|seated|standing|machine|cable|side-lying|hanging)\b/i;
// Why an exercise doesn't suit a condition, or null when it's fine.
const unsuited = ({ conditions: found }, name) => (found.includes('pregnancy') && onBack.test(name) && !upright.test(name) ? 'not flat on the back during pregnancy' : null);

// What a body can't do for good, which is different from an injury that heals.
const bodies = {
  legs: { not: /\b(?:squats?|lunges?|leg|legs|hamstrings?|quads?|calf|calves|glutes?|hip|step[- ]?ups?|dead ?lifts?|rdls?|romanian|good mornings?|swings?|cleans?|snatch(?:es)?|thrusters?|burpees?|jump\w*|running|run|jog\w*|walk\w*|cycling|bik\w*|elliptical|rower|rowing machine|planks?|push[- ]?ups?|mountain climbers?|bird dogs?|dead bugs?|side-lying|standing|bent[- ]over|barbell rows?|wall sits?|step\w*|stairs?)\b/i, unless: /\b(?:hand|arm|wheelchair|chair)\b/i, why: 'needs their legs' },
  'one leg': { not: /\b(?:squats?|dead ?lifts?|rdls?|romanian|lunges?|step[- ]?ups?|burpees?|jump\w*|running|run|jog\w*|swings?|cleans?|snatch(?:es)?|thrusters?|bird dogs?)\b/i, unless: /\b(?:one|single)[- ]leg(?:ged)?\b/i, why: 'needs both legs' },
  'one arm': { not: /\b(?:barbell|bench|press|rows?|pull[- ]?ups?|chin[- ]?ups?|pull[- ]?downs?|push[- ]?ups?|push[- ]?downs?|dips?|planks?|fly|flyes?|flies|pull[- ]?overs?|cleans?|snatch(?:es)?|burpees?)\b/i, unless: /\b(?:one|single)[- ]arm(?:ed)?\b|\bleg press\b|\bcalf\b/i, why: 'needs both arms' },
  standing: { not: /\b(?:squats?|lunges?|step[- ]?ups?|dead ?lifts?|rdls?|romanian|good mornings?|swings?|cleans?|snatch(?:es)?|thrusters?|burpees?|jump\w*|running|run|jog\w*|walk\w*|standing|bent[- ]over|barbell rows?)\b/i, why: 'needs standing up' },
};
export const bodyTypes = Object.keys(bodies);
const inWheelchair = /\b(?:i'm|i am|i've been|i use|i'm using) (?:always |permanently )?(?:in )?a (?:manual |power |electric )?wheelchair\b|\b(?:i'm|i am) (?:a )?(?:paraplegic|wheelchair user)\b|\bmy legs (?:do not|don't|no longer) work\b|\bparaly[sz]ed (?:from the waist|legs)\b/;
export const bodyOf = ({ details, facts }) => [...new Set([...(details.cannotUse ?? []), ...(details.cannotUse ? [] : facts.some(fact => inWheelchair.test(fact.toLowerCase().replace(/’/g, "'")) && !/\buntil\b/i.test(fact)) ? ['legs'] : [])])];

// Why an exercise isn't for this person, or null when it's fine.
export function unfit(state, name) {
  const body = bodyOf(state).map(part => bodies[part]).find(({ not, unless }) => not.test(name) && !unless?.test(name));
  return unsuited(trainingCare(state.limits), name) ?? body?.why ?? null;
}

// Upper-body and single-side work to fill the places that opened up.
export const fillers = {
  legs: ['Machine chest press', 'Seated cable row', 'Seated dumbbell shoulder press', 'Lat pulldown', 'Dumbbell lateral raise', 'Dumbbell curl', 'Cable triceps pushdown', 'Band row', 'Band chest press', 'Band shoulder press', 'Band pull-apart', 'Band curl', 'Seated chair press-ups', 'Seated side bends', 'Seated arm circles'],
  'one arm': ['One-arm dumbbell row', 'One-arm dumbbell floor press', 'One-arm dumbbell shoulder press', 'One-arm lat pulldown', 'Leg press', 'Goblet squat', 'Bodyweight squat', 'Glute bridge', 'Reverse lunge', 'Dead bug'],
  'one leg': ['Leg press', 'Leg extension', 'Machine chest press', 'Seated cable row', 'Seated dumbbell shoulder press', 'Single-leg glute bridge', 'Dumbbell curl', 'Push-ups', 'Band row'],
  standing: ['Leg press', 'Leg extension', 'Seated leg curl', 'Machine chest press', 'Seated cable row', 'Seated dumbbell shoulder press', 'Glute bridge', 'Seated calf raise', 'Dumbbell curl', 'Push-ups', 'Band row'],
};

// Gentle movement for the first weeks after birth, from NHS advice.
export const gentleMoves = /\b(?:walk\w*|stroll\w*|pelvic|kegels?|breath\w*|stretch\w*|heel slides?|cat[- ]cow)\b/i;
export const gentleStart = {
  title: 'Gentle start', minutes: 20,
  exercises: [
    { exercise: 'Walking', minutes: 10, why: 'An easy pace. Add a few minutes when it feels good.' },
    { exercise: 'Pelvic floor squeezes', sets: 3, reps: '8–10', why: 'Squeeze and lift for a few seconds, then let go fully. Lying, sitting, or standing.' },
    { exercise: 'Pelvic tilts', sets: 2, reps: '8–10', why: 'Lying with bent knees, or standing against a wall. Slow and comfortable.' },
    { exercise: 'Deep belly breathing', sets: 2, reps: '5–8', why: 'Breathe out slowly and gently draw the lower belly in.' },
  ],
  why: 'Until a midwife or doctor has checked them, usually about six weeks after birth, only gentle movement. After a C-section or a hard birth it can take longer. Ask how they feel first.',
};
