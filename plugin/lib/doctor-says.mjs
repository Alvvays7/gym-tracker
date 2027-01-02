// What a doctor or physio ruled out without a number: no training at all, or some exercises. And when their time is up.
import { capIn } from './weight-cap.mjs';
import { dayFromNumber, dayNumber } from './progress.js';

const addDays = (day, days) => dayFromNumber(dayNumber(day) + days);

const plain = text => text.toLowerCase().replace(/’/g, "'");
const doctor = /\b(?:doctors?|doc|dr|gp|physician|cardiologist|surgeon|midwife|consultant|specialist|physio\w*|physical therapist|nurse|hospital|arzt|ärztin|orthopäd\w*|m[eé]dic[oa]s?|doctora?|docteur|dottor\w*|dokter|huisarts|lekar\w*|daktar|daaktar|hebamme)\b|médecin|डॉक्टर|डाक्टर/;
const told = /\b(?:told|allowed|ordered|supposed|forbid\w*|forbade|banned|advised|signed off)\b/;
const lasting = /\bfor (?:the next |another |at least |about |a |an )?(?:few |couple of )?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)? ?(?:more )?(?:days?|weeks?|months?)\b/;
const no = "(?:no|not|never|avoid|stop|without|cannot|n't)";
const training = '(?:lifting|lift(?! (?:heavy|more|over|anything (?:over|heav|more|above|bigger)))|train(?:ing)?|exercis(?:e|es|ing)|work(?:ing)?[- ]?outs?|gym|sports?|physical activity|activity|weights|weight training|strength training)\\b(?! (?:with(?!out a)|when|while|in the|on an?|before|alone|too|so|if|every day|daily|twice|more than))';
const rests = [
  new RegExp("\\b(?:no|avoid|stop|without)\\b (?:all |any |more |doing |going to the |the )?" + training),
  new RegExp("(?:\\bnot|\\bcannot|n't|\\bnever)\\b(?: (?:be |to |allowed |supposed |do |doing |any |go |going |the |yet|at all)+)? ?" + training),
  /\bbed ?rest\b|\bsigned off (?:sport|training|exercise|the gym)\b/,
];
const toRest = /\b(?:told|says?|said|wants?|needs?|ordered|advised|must|should|have|has)\b[^.;]{0,20}\b(?:rest|take it off|stay in bed|stay off my feet)\b(?! (?:day|days|between|of|period))/;
const onlyGentle = /\bonly (?:allowed |do |to |go |some |gentle |light |easy )*(?:walk\w*|swim\w*|cycl\w*|stretch\w*|yoga|gentle|stroll\w*)\b/;
// The same in the languages people are most likely to use. Anything else, the AI writes in English next to it.
const restElsewhere = /\b(?:nicht|kein\w*) (?:\S+ ){0,2}(?:trainieren|sport|training|heben|fitness\w*)\b|\bsportverbot\b|\b(?:no|sin) (?:\S+ ){0,2}(?:entrenar|entrene|ejercicio|hacer deporte|haga deporte|levantar (?:peso|pesas))\b|\breposo\b|\b(?:pas|plus|interdit|arrêter|sans) (?:\S+ ){0,3}(?:sport|musculation|entraînement|m'entraîner)|\brepos\b|\b(?:niente|non|nessun\w*) (?:\S+ ){0,2}(?:sport|allenamento|allenarmi|palestra|esercizi\w*)\b|\bsem (?:\S+ ){0,2}(?:treinar|treino|exercícios?)\b|\bnão (?:\S+ ){0,2}(?:treinar|levantar peso)\b|\b(?:geen|niet) (?:\S+ ){0,2}(?:sport\w*|trainen|tillen)\b|\bzakaz ćwicze|\bnie (?:\S+ ){0,2}ćwiczy|\b(?:exercise|gym|kasrat|workout) (?:mat|nahi|nahin|band)\b|(?:व्यायाम|कसरत|जिम|एक्सरसाइज).{0,15}(?:मना|नहीं|मत|बंद)/;
const fine = /\b(?:no|not (?:a|any)) (?:problems?|issues?|reasons?|worries|limits?|restrictions?|harm)\b|(?:\bnot|n't|\bnever) (?:\w+ )?stop\b|\bno need\b/;

// No training at all for now. Without a doctor it only counts when it's reported and has a time on it.
export function restIn(text) {
  const words = plain(text);
  if (capIn(text) || fine.test(words) || /\b(?:heavy|hard|intense|strenuous|overhead|legs?|upper|lower) (?:\w+ )?(?:lifting|training|exercises?|workouts?|sports?|weights)\b/.test(words)) return false;
  const from = doctor.test(words) || told.test(words);
  return (rests.some(pattern => pattern.test(words)) && (from || lasting.test(words))) || (doctor.test(words) && (toRest.test(words) || onlyGentle.test(words) || restElsewhere.test(words)));
}

const moves = [
  [/\bsquat\w*|\bkneel\w*/, 'Squat'], [/\bdead ?lift\w*|\bbend\w*|\btwist\w*|\brow(?:s|ing)\b/, 'Deadlift'], [/\blung\w*|\bstep[- ]?ups?/, 'Lunge'], [/\bleg press\w*/, 'Leg press'],
  [/\boverhead\b|\bover (?:my |the )?head\b|\babove (?:my |the )?(?:shoulders?|head)\b|\bshoulder press\w*/, 'Overhead press'], [/\bbench\w*|\bpush-?ups?|\bpress-?ups?|\bdips\b/, 'Bench press'], [/\bpull-?ups?|\bchin-?ups?/, 'Pull-ups'],
  [/\brunning\b|\brun\b|\bjog\w*|\bjump\w*|\bimpact\b|\bhop\w*|\bskipping\b|\bsprint\w*/, 'impact'], [/\bweight[- ]?bearing\b|\bweight on (?:my |the )/, 'feet'],
];
// “No squats or deadlifts” says which exercises, so the rest goes on.
export function movesIn(text, reported = false) {
  const words = plain(text);
  if (capIn(text) || fine.test(words) || !(reported || doctor.test(words) || told.test(words) || lasting.test(words) || /^no /.test(words.trim()))) return [];
  const clause = words.match(new RegExp('(?:\\b(?:no|not|never|avoid|stop|without|cannot)\\b|n\'t\\b)([^.;]*)'))?.[1].split(/\bbut\b|\bunless\b|\bonly\b|\bexcept\b/)[0];
  if (!clause || /\b(?:below|deep|deeper|past|parallel|too (?:many|much|fast|long)|over \d|more than|heavy|heavier|hurts?|pain\w*)\b/.test(clause)) return [];
  return moves.filter(([pattern]) => pattern.test(clause)).map(([, name]) => name);
}

const counts = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
// Until when it holds, counted from the day they said it.
export function untilWhen({ text, reportedOn }) {
  const time = plain(text).match(/\bfor (?:the next |another |at least |about )?(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve) (?:more )?(day|week|month)s?\b/);
  return time && reportedOn ? addDays(reportedOn, (Number(time[1]) || counts[time[1]]) * { day: 1, week: 7, month: 30 }[time[2]]) : null;
}
const ruled = limit => !limit.cleared && !capIn(limit.text) && (limit.condition === 'told not to train' || restIn(limit.text) || movesIn(limit.text).length > 0 || (doctor.test(plain(limit.text)) && /\b(?:no|not|avoid|stop|only|rest|cast|boot|crutches|sling|brace|off)\b|n't\b/.test(plain(limit.text))));
export const timeIsUp = (limit, today) => { const until = untilWhen(limit); return Boolean(until) && today >= until; };

// When the weeks are over, somebody has to ask. Nothing opens up by itself.
export const doctorNotes = (limits, today) => limits.filter(ruled).flatMap(limit => {
  const until = untilWhen(limit);
  if (!until) return [];
  return today >= until ? 'Ask before anything else: “' + limit.text + '” was until about ' + until + '. What does the doctor or physio say now? If it’s over, clear it with their words, and the plan starts light. If there’s a new limit, report that and clear this one. If nobody has checked and it still hurts, they should have it looked at first.'
    : ['“' + limit.text + '” holds until about ' + until + '. Ask then what the doctor says.'];
});
