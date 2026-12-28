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
  'weak bones': { words: /\bosteo(?:porosis|penia)\b/, tip: 'bones', not: /\b(?:sit[- ]?ups?|crunch(?:es)?|russian twists?|v[- ]?ups?|jefferson\w*|toe touches)\b/i, why: 'bends or twists the spine under load' },
  'joint replacement': { words: /\b(?:hip|knee|shoulder|joint) replacement\b|\breplaced my (?:hip|knee|shoulder)\b|\b(?:new|artificial|prosthetic) (?:hip|knee|shoulder)\b/, tip: 'joint', always: true, until: true,
    not: /\b(?:jump\w*|hops?|hopping|skipping|burpees?|sprints?|running|run|jog\w*|leg press|hack squat|deep|pistol)\b/i, why: 'not until their surgeon or physio says it’s fine for the new joint' },
  'pelvic organ prolapse': { words: /\bprolapsed? (?:of the )?(?:uterus|womb|bladder|bowel|vagina\w*|organ|pelvic)\b|\b(?:pelvic organ|uterine|bladder|vaginal|rectal|womb) prolapse\b|\b(?:cystocele|rectocele)\b|^(?!.*\b(?:disc|disk|valve)\b).*\bprolapse\b/, tip: 'prolapse', until: true,
    not: /\b(?:jump\w*|hops?|hopping|skipping|burpees?|sprints?|running|run|jog\w*|trampoline?\w*|sit[- ]?ups?|crunch(?:es)?|leg raises?|v[- ]?ups?)\b/i, why: 'strains the pelvic floor' },
  stoma: { words: /\b(?:stoma|ostomy|colostomy|ileostomy|urostomy)\b/, tip: 'stoma', always: true, until: true, not: /\b(?:sit[- ]?ups?|crunch(?:es)?|leg raises?|v[- ]?ups?|russian twists?|hanging)\b/i, why: 'puts pressure on the stoma' },
  'sickle cell disease': { words: /\bsickle[- ]cell\b(?! trait)|\bsickle\b(?=.*\b(?:anaemia|anemia|crisis|disease)\b)/, tip: 'sickle' },
  'sciatica or a slipped disc': { light: true, words: /\bsciatica\b|\b(?:slipped|herniated|bulging|prolapsed) dis[ck]s?\b|\bdis[ck] (?:herniation|bulge|prolapse)\b/, tip: 'disc', until: true,
    not: /\b(?:dead ?lifts?|good mornings?|rdls?|romanian|bent[- ]over|barbell rows?|sit[- ]?ups?|crunch(?:es)?|barbell squats?|back squats?|kettlebell swings?)\b/i, unless: /\b(?:single-leg|one-leg)\b/i, why: 'bends or loads the lower back a lot' },
  epilepsy: { light: true, words: /\bepilep\w*\b|\bseizures?\b/, tip: 'epilepsy', until: true, not: /\b(?:bench press|incline\b.*\bpress|floor press|skull ?crushers?|lying triceps|(?:overhead|military) press|dumbbell fl(?:y|ye|yes|ies)|swimming|treadmill)\b/i, unless: /\bmachine\b/i, why: 'no weight over the face or head, and no swimming alone, until seizures are well controlled' },
  POTS: { light: true, words: /\bpots\b(?! (?:and|of|with))|\bpostural (?:orthostatic )?tachycardia\b|\borthostatic (?:hypotension|intolerance)\b/, tip: 'upright' },
  'lung disease': { light: true, words: /\bcopd\b|\bemphysema\b|\bchronic bronchitis\b|\b(?:lung|pulmonary) (?:disease|fibrosis)\b|\bcystic fibrosis\b|\bbronchiectasis\b/, tip: 'lungs' },
  glaucoma: { light: true, words: /\bglaucoma\b|\bhigh eye pressure\b|\bdetached retina\b|\bretinal detachment\b/, tip: 'eyes', not: /\b(?:handstands?|headstands?|shoulder stands?|inver(?:ted|sion)s?(?! rows?)|decline|pike|downward dog)\b/i, why: 'head below the heart raises the pressure in the eyes' },
  arthritis: { light: true, words: /\barthriti\w*\b|\bosteoarthriti\w*\b|\blupus\b|\bankylosing\b|\bspondyl\w*\b|\bgout\b/, tip: 'arthritis' },
  hypermobility: { light: true, words: /\bhypermobil\w*\b|\behlers\b|\beds\b/, tip: 'bendy' },
  'nerve condition': { light: true, words: /\bmultiple sclerosis\b|^\W*(?:i have |i've got )?ms\W*$|\bparkinson\w*\b|\bneuropathy\b|\bcerebral palsy\b|\bmyasthenia\b|\bmuscular dystrophy\b/, tip: 'nerves' },
  fibromyalgia: { light: true, words: /\bfibromyalgia\b|\bchronic pain\b/, tip: 'fibro' },
  anaemia: { light: true, words: /\banaemi[ac]\b|\banemi[ac]\b|\biron deficien\w*\b|\blow iron\b/, tip: 'iron' },
  'kidney or liver disease': { light: true, words: /\b(?:kidney|renal|liver) (?:disease|failure|problems?|stones?|transplant)\b|\bdialysis\b|\bcirrhosis\b|\bfatty liver\b|\bhepatitis\b/, tip: 'organs' },
  hernia: { words: /\bhernia\b/, tip: 'hernia' },
  asthma: { light: true, words: /\basthma(?:tic)?\b/, tip: 'asthma' },
  diabetes: { light: true, words: /\bdiabet\w*\b/, tip: 'sugar' },
  'weight-loss medicine': { light: true, words: /\b(?:ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|liraglutide|saxenda|glp-?1)\b/, tip: 'medicine' },
  'performance drugs': { light: true, words: /\b(?:anabolic|steroid cycle|on steroids|take steroids|taking steroids|trenbolone|tren|dianabol|dbol|winstrol|anavar|deca|sarms?|clenbuterol|clen|dnp|growth hormone|hgh)\b/, tip: 'drugs' },
  // These don't get in the way of training. Only read when someone reports them, not from a goal.
  'everyday condition': { light: true, reported: true, words: /\bmenopaus\w*\b|\bperimenopaus\w*\b|\bpcos\b|\bpolycystic\b|\bendometriosis\b|\bthyroid\w*\b|\bhypothyroid\w*\b|\bhashimoto\w*\b|\bcholesterol\b|\badhd\b|\bautis\w*\b|\bdepress\w*\b|\banxiety\b|\bpanic attacks?\b|\bbipolar\b|\bptsd\b|\bmigraines?\b|\bscoliosis\b|\bibs\b|\birritable bowel\b|\bcrohn\w*\b|\bcolitis\b|\bibd\b|\breflux\b|\bgerd\b|\bintoleran\w*\b|\bcoeliac\b|\bceliac\b|\becze?ma\b|\bpsoriasis\b|\bflat feet\b|\blow blood pressure\b|\binsomnia\b|\bsleep apno?ea\b|\bhay ?fever\b|\bsickle[- ]cell trait\b|\ballerg\w*\b/, tip: 'everyday' },
  other: { light: true, tip: 'other' },
};
// A condition nobody here knows only holds training back when a doctor has said something about it.
const toldToHold = /\b(?:doctors?|dr|gp|physio\w*|surgeon|cardiologist|specialist|consultant|nurse|hospital)\b[^.]*\b(?:not|no(?! (?:problems?|limits?|restrictions?|issues?|worr))|avoid|careful|limit\w*|light|stop|wait|don't|shouldn't|only|gentle)\b|\b(?:not allowed|not supposed|shouldn't|should not|mustn't)\b|\b(?:marfan|aort\w*|long qt|tumou?r|transplant)\b/i;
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
  joint: 'Ask how long ago it was and what the surgeon or physio said. For the first weeks to months, usually no bending the new hip past 90 degrees, no crossing the legs, and no twisting on it. Low impact is easier on it for good: walking, cycling, swimming, and lifting with control.',
  prolapse: 'Strength training is still good for them. Breathe out with the effort, never hold the breath or strain, and keep weights where nothing drags or bulges. Walking, cycling, and swimming instead of running and jumping. Pelvic floor exercises help, and a pelvic health physio can check them.',
  stoma: 'The risk is a hernia next to it. No straining or breath-holding, build core strength slowly, empty the bag first, drink enough, and ask the stoma nurse about a support belt. Stop for a new bulge or pain.',
  sickle: 'Ask their care team before starting anything hard. Drink plenty, keep warm, take long rests, build up slowly, and never go to exhaustion, especially in heat, cold, or at altitude. Pain, weakness, or breathlessness means stop, and severe pain, chest pain, or fever means urgent help.',
  disc: 'Keep moving, because rest makes it worse. Choose exercises that don’t bring on pain down the leg, with the back supported. Numbness between the legs, trouble peeing, or a weak leg is an emergency.',
  epilepsy: 'Exercise is good for them. Until seizures are well controlled, nobody should lift over the face or head, use a treadmill, or swim alone, so choose machines and a training partner. Tiredness, heat, missed meals, and missed medicine can set one off. Ask what triggers theirs.',
  upright: 'Start with what’s done sitting or lying: recumbent bike, rower, swimming, seated machines, floor work. Stand up slowly between exercises, drink and eat salt the way their doctor said, and keep cool. Sit down straight away when dizzy.',
  lungs: 'Getting a little breathless is normal and safe for them. Use longer rests, breathe out through pursed lips on the effort, and keep the reliever with them. Pulmonary rehab is worth asking the doctor about. Stop for chest pain or if the breath doesn’t come back within a few minutes.',
  eyes: 'Cardio and moderate weights are good for them. Never hold the breath or strain, no all-out single lifts, and nothing with the head below the heart. Their eye doctor can say more.',
  arthritis: 'Strength training helps joints. Use a range that doesn’t hurt, lighter weights with more reps, and thicker or softer grips for sore hands. Some ache is fine if it’s gone by the next day. In a flare, with hot or swollen joints, only move gently.',
  bendy: 'Strength around the joints is what helps. Slow, controlled reps, stop just short of fully straight or fully stretched, no stretching to the limit, and small steps in weight.',
  nerves: 'Exercise is one of the best things for them. Plan it for their best time of day, or when the medicine works. Keep cool, rest longer, hold on or sit when balance is poor, and check feet for sores if they’re numb. On a bad day, do half.',
  fibro: 'Start clearly below what they could do and add very little at a time. The same small amount on good and bad days works better than a lot on the good ones. Some extra ache for a day is common; if it lasts longer, do less next time.',
  iron: 'Being tired and breathless is the iron, not laziness, so go easier until it’s treated. Ask if a doctor is treating it, and never suggest iron tablets without a blood test.',
  organs: 'Training usually helps, and heavy fatigue on some days is normal. How much protein, salt, and fluid is for their care team to say, so never set those.',
  everyday: 'It doesn’t change the training plan.',
  held: 'Weights stay where they are, and sessions are a little shorter, until a doctor or physio says they can train normally. Ask exactly what they were told to avoid, and save those movements with report_limit.',
  other: 'It doesn’t change the training by itself. Ask once whether a doctor told them to hold back with anything, and follow that.',
};
// A line for the common ones, picked by their own words.
const everyday = [
  [/menopaus/i, 'Around menopause, lifting matters even more, for muscle and bones. Hot flushes and bad sleep make some days harder, so adjust those days.'],
  [/pcos|polycystic/i, 'With PCOS, lifting, walking, and enough protein help more than strict diets. Weight can move slowly, and that isn’t their fault.'],
  [/thyroid|hashimoto/i, 'With treated thyroid problems, training works normally. Unusual tiredness or weight change is a reason to have the levels checked.'],
  [/cholesterol/i, 'Regular cardio, lifting, oats, beans, and less saturated fat all help cholesterol. Muscle pain all over while on statins is one for the doctor.'],
  [/depress|anxiety|panic|bipolar|ptsd/i, 'Moving helps, and so does making it small: ten minutes counts. Never use guilt, celebrate showing up, and ask kindly how they are. If they talk about not wanting to live, put training aside and help them reach someone now.'],
  [/adhd|autis/i, 'Keep it simple: one clear next step, the same routine, and short sessions when focus is low.'],
  [/migraine/i, 'Drink and eat before training, warm up slowly, and skip it during an attack. A sudden, worst-ever headache is an emergency.'],
  [/scoliosis/i, 'With scoliosis, all the usual exercises are fine. One-sided work helps when sides differ in strength.'],
  [/endometriosis/i, 'On painful days, walking, stretching, or a rest is fine. Plan the harder sessions for the better weeks.'],
  [/ibs|irritable|crohn|colitis|ibd|reflux|gerd/i, 'Leave two to three hours after a big meal, and learn which foods upset them. In a Crohn’s or colitis flare, rest and see the doctor.'],
  [/intoleran|coeliac|celiac|allerg/i, 'Save the food itself under allergies in save_details, so meal ideas leave it out.'],
  [/sickle/i, 'With sickle cell trait, build up slowly, drink enough, and don’t go all-out in heat or at altitude. Cramping, weakness, or breathlessness that comes early means stop and rest.'],
  [/low blood pressure/i, 'Stand up slowly, drink enough, and don’t stop suddenly after a hard set or run.'],
  [/apno?ea|insomnia/i, 'After bad nights, tell the coach how they slept and it makes the session easier.'],
];

const longAgo = /\b(?:years? ago|(?:[4-9]|1\d|2\d|four|five|six|seven|eight|nine|ten|eleven) months? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to|as a (?:child|kid))\b/;

// Reads a condition from plain English. The AI names it for every other language.
export function readCondition(text, reported = false) {
  for (const part of text.toLowerCase().replace(/’/g, "'").split(/[.!?;\n]|,\s|\bbut\b/)) {
    if (aboutOthers.test(part)) continue;
    const found = Object.entries(conditions).find(([name, { words, always, reported: only }]) => {
      if (only && !reported) return false;
      const match = words && part.match(words);
      // A heart attack matters however long ago it was.
      return match && !denied.test(part.slice(0, match.index)) && (always || name === 'heart attack or stroke' || name === 'heart condition' || !longAgo.test(part));
    });
    if (found) return found[0];
  }
  return null;
}

const illness = /\b(?:flu|influenza|fever(?:ish)?|high temperature|stomach (?:bug|flu)|vomit\w*|throwing up|food poisoning|gastro\w*|norovirus|chest infection|bronchitis|pneumonia|covid(?:-19)?|corona(?:virus)?|tonsillitis|strep throat|(?:sinus|ear|throat|kidney|urinary) infection|mono(?:nucleosis)?|glandular fever)\b/;
// A few days ill, a mere cold, or null for anything that lasts.
export function illnessIn(text) {
  const words = text.toLowerCase().replace(/’/g, "'");
  const found = words.match(illness) ?? words.match(/\b(?:a|the|bad|head) cold\b|\brunny nose\b/);
  if (!found || denied.test(words.slice(0, found.index)) || aboutOthers.test(words) || longAgo.test(words) || /\blast (?:week|month|year)\b|\bweeks? ago\b|\b(?:better|over|recovered|fine) (?:now|it|from)\b|\b(?:hay ?fever|chronic|long[- ](?:covid|haul)|(?:since|after|post)[- ](?:my |having )?(?:covid|flu|corona)|myocarditis)\b/.test(words) || readCondition(text)) return null;
  return illness.test(words) ? /pneumonia|mono|glandular/.test(words) ? 'long' : 'days' : 'cold';
}

export const conditionOf = ({ kind, condition, text }) => (['health', 'condition'].includes(kind) ? condition ?? readCondition(text) ?? (kind === 'condition' ? readCondition(text, true) ?? 'other' : null) : null);
// A doctor's OK to train normally ends the held weights, but not the advice.
export const canBeCleared = limit => { const name = conditionOf(limit); return Boolean(name) && !conditions[name].stop && (isCareful(limit) || conditions[name].until) && !limit.cleared && (limit.kind === 'condition' || ['pregnancy', 'after birth'].includes(name)); };
export const stopsTraining = limit => Boolean(conditions[conditionOf(limit)]?.stop) && !limit.cleared;

const healed = limit => conditionOf(limit) === 'joint replacement' && /\byears? ago\b|\bin (?:19|20)\d\d\b/i.test(limit.text);
const isCareful = limit => {
  const name = conditionOf(limit);
  if (!name || (limit.cleared && !conditions[name].stop)) return false;
  // A joint that was replaced years ago has long healed.
  if (healed(limit)) return false;
  return name === 'other' ? toldToHold.test(limit.text.replace(/’/g, "'")) : !conditions[name].light;
};

// What the saved conditions mean for training.
export function trainingCare(limits) {
  const found = [...new Set(limits.map(conditionOf).filter(Boolean))];
  const careful = limits.some(isCareful);
  const own = limits.filter(limit => conditionOf(limit) === 'everyday condition').flatMap(({ text }) => everyday.filter(([pattern]) => pattern.test(text)).map(([, tip]) => tip));
  // What a condition rules out. Some of it only until a doctor or physio has said it's fine.
  const not = limits.flatMap(limit => { const known = conditions[conditionOf(limit)]; return known?.not && !(known.until && (limit.cleared || healed(limit))) ? [known] : []; });
  // Until the check after birth, there's only gentle movement.
  const gentle = limits.some(limit => conditions[conditionOf(limit)]?.gentle && !limit.cleared);
  // With long Covid or ME, doing too much shows a day or two later, so sessions stay small.
  const pacing = limits.some(limit => conditions[conditionOf(limit)]?.pace && !limit.cleared);
  // Ones without a name of their own go by what the person said.
  const names = [...new Set(limits.flatMap(limit => { const name = conditionOf(limit); return !name ? [] : ['other', 'everyday condition'].includes(name) ? ['“' + limit.text + '”'] : [name]; }))];
  return { conditions: found, names, careful, gentle, pacing, stopped: limits.filter(stopsTraining).map(conditionOf), not, tips: [...new Set([...found.map(name => tips[name === 'other' && limits.some(limit => conditionOf(limit) === 'other' && isCareful(limit)) ? 'held' : conditions[name].tip]), ...own])] };
}

const onBack = /\b(?:bench press|floor press|glute bridges?|hip thrusts?|dead bugs?|sit[- ]?ups?|crunch(?:es)?|skull ?crushers?|pull[- ]?overs?|leg raises?|lying|(?:chest|dumbbell|db) fl(?:y|ye|yes|ies))\b/i;
const upright = /\b(?:incline|seated|standing|machine|cable|side-lying|hanging)\b/i;
// Why an exercise doesn't suit a condition, or null when it's fine.
const unsuited = ({ conditions: found, not }, name) => (found.includes('pregnancy') && onBack.test(name) && (!upright.test(name) || /\bcrunch/i.test(name)) ? 'not flat on the back during pregnancy'
  : not.find(known => known.not.test(name) && !known.unless?.test(name))?.why ?? null);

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
