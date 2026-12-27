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
  pregnancy: { words: /\bpregnan\w*\b/, tip: 'pregnancy' },
  'after birth': { words: /\bpost-?partum\b|\bgave birth\b/, tip: 'birth' },
  'heart condition': { words: /\bheart (?:disease|condition|problems?|failure|surgery|murmur)\b|\b(?:angina|arrhythmia|a-?fib|atrial fibrillation|cardiomyopathy|aneurysm|pacemaker|heart stents?|beta[- ]?blockers?)\b/, tip: 'heart' },
  'high blood pressure': { words: /\bhigh blood pressure\b|\bblood pressure is (?:too |very |really )?high\b|\bhypertensi(?:on|ve)\b/, tip: 'pressure' },
  'weak bones': { words: /\bosteo(?:porosis|penia)\b/, tip: 'bones' },
  hernia: { words: /\bhernia\b/, tip: 'hernia' },
  asthma: { light: true, words: /\basthma(?:tic)?\b/, tip: 'asthma' },
  diabetes: { light: true, words: /\bdiabet\w*\b/, tip: 'sugar' },
  'weight-loss medicine': { light: true, words: /\b(?:ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|liraglutide|saxenda|glp-?1)\b/, tip: 'medicine' },
  other: { tip: 'other' },
};
export const conditionTypes = Object.keys(conditions);

const breathe = 'Breathe out on the hard part and never hold the breath. Warm up and cool down for longer. Stop for chest pain, dizziness, or unusual breathlessness, and get urgent help if it doesn’t pass.';
const tips = {
  heart: 'Ask what their doctor said about exercise. With beta blockers the pulse stays low, so go by how hard it feels. ' + breathe,
  surgery: 'Follow the surgeon’s limits on lifting. Stop if the wound hurts, pulls, or bleeds.',
  pregnancy: 'Nothing flat on the back for long, especially after 16 weeks, and nothing with a risk of falling or a knock to the bump. They should always be able to talk. Stop for bleeding, dizziness, strong pain, or feeling unwell, and call the midwife or doctor.',
  birth: 'Start with walking, breathing, and pelvic floor work. Heavier training usually waits for the postnatal check. Stop for bleeding, pain, or a heavy feeling in the pelvis.',
  pressure: 'If it isn’t under control, ask them to see a doctor before lifting. ' + breathe,
  bones: 'Good for them, but no bending forward or twisting under load, such as sit-ups or Jefferson curls, and nothing with a risk of falling.',
  hernia: 'Ask what their doctor said about lifting. No straining or breath-holding, and stop if it bulges or hurts.',
  asthma: 'Warm up slowly and for longer, and keep the reliever inhaler within reach. Stop if they wheeze or can’t speak in sentences.',
  sugar: 'Training can lower blood sugar for hours. If they use insulin or tablets that lower it, ask what their care team said about checking it and about eating around training, and keep something sweet nearby.',
  medicine: 'They may eat very little, so protein and lifting matter more to keep muscle. Never add a bigger deficit on top. If they feel weak, dizzy, or can’t keep food down, ask them to call their doctor.',
  other: 'Ask what their doctor said about exercise and follow that.',
};

const longAgo = /\b(?:years? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to|as a (?:child|kid))\b/;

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

const conditionOf = ({ kind, condition, text }) => (['health', 'condition'].includes(kind) ? condition ?? readCondition(text) ?? (kind === 'condition' ? 'other' : null) : null);
// A doctor's OK to train normally ends the held weights, but not the advice.
export const canBeCleared = limit => { const name = conditionOf(limit); return Boolean(name) && !conditions[name].stop && !conditions[name].light && !limit.cleared && (limit.kind === 'condition' || ['pregnancy', 'after birth'].includes(name)); };
export const stopsTraining = limit => Boolean(conditions[conditionOf(limit)]?.stop) && !limit.cleared;

// What the saved conditions mean for training.
export function trainingCare(limits) {
  const found = [...new Set(limits.map(conditionOf).filter(Boolean))];
  const careful = limits.some(limit => { const name = conditionOf(limit); return name && !conditions[name].light && (conditions[name].stop || !limit.cleared); });
  return { conditions: found, careful, stopped: limits.filter(stopsTraining).map(conditionOf), tips: [...new Set(found.map(name => tips[conditions[name].tip]))] };
}

const onBack = /\b(?:bench press|floor press|glute bridges?|hip thrusts?|dead bugs?|sit[- ]?ups?|crunch(?:es)?|skull ?crushers?|pull[- ]?overs?|leg raises?|lying|(?:chest|dumbbell|db) fl(?:y|ye|yes|ies))\b/i;
const upright = /\b(?:incline|seated|standing|machine|cable|side-lying|hanging)\b/i;
// Why an exercise doesn't suit a condition, or null when it's fine.
export const unsuited = ({ conditions: found }, name) => (found.includes('pregnancy') && onBack.test(name) && !upright.test(name) ? 'not flat on the back during pregnancy' : null);
