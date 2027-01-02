import { defaultPlan } from './goal.js';

export const movementGroups = {
  back: 'Pulling and back-loading',
  knees: 'Knee-dominant movements',
  shoulders: 'Overhead and shoulder loading',
  impact: 'Impact and jumping',
};

const exercise = (name, area, groups, reps = '8–12') => ({ name, area, groups, reps });
const workouts = [
  [
    exercise('Dumbbell bench press', 'Chest', ['shoulders']),
    exercise('Leg press', 'Legs', ['knees']),
    exercise('Chest-supported row', 'Back', ['back']),
    exercise('Seated leg curl', 'Hamstrings', []),
    exercise('Cable triceps pushdown', 'Arms', []),
  ],
  [
    exercise('Neutral-grip lat pulldown', 'Back', ['back', 'shoulders']),
    exercise('Machine chest press', 'Chest', ['shoulders']),
    exercise('Supported split squat', 'Legs', ['knees']),
    exercise('Standing calf raise', 'Calves', [], '12–15'),
    exercise('Dumbbell curl', 'Arms', []),
  ],
  [
    exercise('Incline dumbbell press', 'Chest', ['shoulders']),
    exercise('Seated cable row', 'Back', ['back']),
    exercise('Leg extension', 'Legs', ['knees'], '10–15'),
    exercise('Lying leg curl', 'Hamstrings', []),
    exercise('Cable curl', 'Arms', []),
  ],
  [
    exercise('Step-up', 'Legs', ['knees']),
    exercise('Machine chest fly', 'Chest', ['shoulders']),
    exercise('One-arm supported row', 'Back', ['back']),
    exercise('Seated calf raise', 'Calves', [], '12–15'),
    exercise('Rope triceps pushdown', 'Arms', []),
  ],
];

const homeWorkouts = {
  dumbbells: [
    [
      exercise('Dumbbell floor press', 'Chest', ['shoulders']),
      exercise('Goblet squat', 'Legs', ['knees', 'back']),
      exercise('One-arm dumbbell row', 'Back', ['back']),
      exercise('Dumbbell glute bridge', 'Glutes', []),
      exercise('Dumbbell curl', 'Arms', []),
    ],
    [
      exercise('Dumbbell shoulder press', 'Shoulders', ['shoulders']),
      exercise('Dumbbell Romanian deadlift', 'Hamstrings', ['back']),
      exercise('Dumbbell split squat', 'Legs', ['knees']),
      exercise('Lying triceps extension', 'Arms', []),
      exercise('Standing calf raise', 'Calves', [], '12–15'),
    ],
  ],
  bodyweight: [
    [
      exercise('Push-ups', 'Chest', ['shoulders']),
      exercise('Bodyweight squat', 'Legs', ['knees']),
      exercise('Glute bridge', 'Glutes', []),
      exercise('Dead bug', 'Core', []),
      exercise('Standing calf raise', 'Calves', [], '12–15'),
    ],
    [
      exercise('Incline push-ups', 'Chest', ['shoulders']),
      exercise('Reverse lunge', 'Legs', ['knees']),
      exercise('Single-leg glute bridge', 'Glutes', []),
      exercise('Side-lying leg raise', 'Glutes', []),
      exercise('Bird dog', 'Core', []),
    ],
  ],
};

// One extra move for an area the person cares about, when the day has nothing for it.
const extraMoves = {
  chest: { gym: exercise('Machine chest fly', 'Chest', ['shoulders']), dumbbells: exercise('Dumbbell fly', 'Chest', ['shoulders']), bodyweight: exercise('Push-ups', 'Chest', ['shoulders']) },
  back: { gym: exercise('Seated cable row', 'Back', ['back']), dumbbells: exercise('Chest-supported dumbbell row', 'Back', ['back']) },
  shoulders: { gym: exercise('Lateral raise', 'Shoulders', ['shoulders']), dumbbells: exercise('Dumbbell lateral raise', 'Shoulders', ['shoulders']), bodyweight: exercise('Pike push-ups', 'Shoulders', ['shoulders']) },
  arms: { gym: exercise('Cable curl', 'Arms', []), dumbbells: exercise('Hammer curl', 'Arms', []) },
  legs: { gym: exercise('Leg extension', 'Legs', ['knees']), dumbbells: exercise('Dumbbell split squat', 'Legs', ['knees']), bodyweight: exercise('Bodyweight squat', 'Legs', ['knees']) },
  glutes: { gym: exercise('Hip thrust', 'Glutes', ['back']), dumbbells: exercise('Dumbbell glute bridge', 'Glutes', []), bodyweight: exercise('Glute bridge', 'Glutes', []) },
  core: { gym: exercise('Dead bug', 'Core', []), dumbbells: exercise('Dead bug', 'Core', []), bodyweight: exercise('Dead bug', 'Core', []) },
};
export const plannedMoves = [workouts, homeWorkouts.dumbbells, homeWorkouts.bodyweight].flat(2)
  .concat(Object.values(extraMoves).flatMap((moves) => Object.values(moves))).map((move) => move.name);
export const sessionsFor = (equipment) => homeWorkouts[equipment] ?? workouts;
const mainLifts = ['Chest', 'Back', 'Legs', 'Shoulders'];
const bodyParts = { hamstrings: 'legs', calves: 'legs' };

export const defaultProfile = {
  // The goal is the person's own words. The plan holds the numbers behind it.
  goal: '',
  plan: null,
  workoutDays: 3,
  age: '',
  height: '',
  weight: '',
  equation: '',
  activity: '1.4',
  calorieOverride: '',
  restrictionNotes: '',
  blockedGroups: [],
  paused: false,
  coachNotes: '',
  // Set when someone mentions something that makes calorie changes a question for a professional.
  foodHold: false,
  foodSince: '',
};

export function dayKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

export function startOfWeek(date) {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dayKey(monday);
}

export function trainingDays(sets, sessions) {
  return [...new Set([
    ...sets.map((set) => dayKey(new Date(set.loggedAt))),
    ...sessions.filter((session) => session.kind === 'workout').map((session) => session.day),
  ])].sort();
}

export function isUnderweight({ height, weight }) {
  return height > 0 && weight > 0 && weight / (height / 100) ** 2 < 18.5;
}

export function calorieTarget(profile) {
  const manual = Number(profile.calorieOverride);
  // A doctor or dietitian can set less than anyone should choose alone.
  if (Number.isFinite(manual) && manual >= (profile.prescribed ? 600 : 1200) && manual <= 7000) {
    return { calories: manual, label: 'Your daily target' };
  }
  const { age, height, weight, equation, activity, goal, plan } = profile;
  if (!goal || !['female', 'male'].includes(equation) || !['1.2', '1.4', '1.6', '1.75'].includes(activity)) return null;
  if (!(age >= 19 && age <= 78 && height >= 120 && height <= 230 && weight >= 40 && weight <= 250)) return null;

  // Adult resting energy estimate, then an activity multiplier. See README for the reference.
  const resting = 10 * Number(weight) + 6.25 * Number(height) - 5 * Number(age)
    + (equation === 'male' ? 5 : -161);
  // Long runs and rides use more than any activity level covers.
  // What their own food and weight showed counts more than the formula.
  const maintenance = (resting * Number(activity) + (profile.extraBurn ?? 0)) * (profile.needsShare ?? 1);
  // Avoid offering a reduction for people who are already below this screening range.
  const share = profile.foodHold ? 0 : plan?.calories ?? 0;
  if (share < 0 && isUnderweight(profile)) return null;
  const adjustment = Math.max(-500, Math.min(400, maintenance * share / 100));
  const calories = Math.round((maintenance + adjustment) / 50) * 50;
  const label = 'Estimated starting target';
  // About 1200 for women and 1500 for men is the least to eat without a doctor. Someone small who sits a lot can be close to that already.
  const least = Math.min(profile.leastCalories ?? (equation === 'female' ? 1200 : 1500), Math.floor(maintenance / 50) * 50);
  if (calories >= least) return { calories, label };
  return { calories: least, label, lowest: least < (equation === 'female' ? 1200 : 1500) ? 'as much as they use' : 'the least' };
}

// What to ask for, or why an estimate wouldn’t be honest.
export function whyNoTarget({ age, height, weight, equation, activity }) {
  const missing = [!age && 'age', !height && 'height', !weight && 'weight', !['female', 'male'].includes(equation) && 'sex for the calorie equation', !activity && 'activity'].filter(Boolean);
  return missing.length ? 'ask for ' + missing.join(', ') + '.' : 'the estimate only works for adults from 19 to 78 years, 120 to 230 cm, and 40 to 250 kg.';
}

// Grams per day, from a healthy weight for the person's height when it is known.
export function proteinTarget({ weight, height, plan, restrictionNotes, proteinOverride }) {
  if (proteinOverride) return proteinOverride;
  if (!plan || !(weight >= 40 && weight <= 250) || /kidney|renal/i.test(restrictionNotes ?? '')) return null;
  const ceiling = height >= 120 && height <= 230 ? 27 * (height / 100) ** 2 : 100;
  return Math.round(Math.min(weight, ceiling) * plan.protein / 5) * 5;
}

// "Morning run", "Jogging", and "Treadmill" are all running, so their history belongs together.
const cardio = {
  walking: /^(?:(?:brisk|easy|evening|morning|long|incline|power|nordic|treadmill) )*(?:walk|walks|walking|hike|hikes|hiking)(?: \(?treadmill\)?)?$/i,
  running: /\b(?:run|runs|running|jog|jogs|jogging|treadmill|parkrun)\b/i,
  cycling: /\b(?:cycling|cycle|bike|biking|bicycling|spinning|spin class)\b/i,
  swimming: /\b(?:swim|swims|swimming)\b/i,
  'rowing machine': /^(?:(?:easy|long|indoor) )*rowing(?: \(?(?:machine|erg|ergometer)\)?)?$|\b(?:rower|erg|ergometer)\b/i,
  elliptical: /\b(?:elliptical|cross[- ]?trainer)\b/i,
};
export const cardioKind = (name) => Object.keys(cardio).find((kind) => cardio[kind].test(name.trim())) ?? null;

// "Pushups", "push-ups", and "push ups" are one exercise, and so are "bench press" and "bench presses".
// What people call lifts in the gym. "Bench" and "RDL" belong to the full name's history.
const shortNames = [
  [/^ohp$|^(?:(?:standing|strict|barbell) )*(?:military|strict|overhead) press$/, 'overhead press'], [/\brdls?\b/, 'romanian deadlift'], [/\bsldls?\b/, 'stiff leg deadlift'], [/^cgbp$/, 'close grip bench press'], [/^bss$/, 'bulgarian split squat'],
  [/^((?:(?:flat|incline|decline|barbell|dumbbell|smith|smith machine|machine|paused|close grip|wide grip) )*)bench$/, '$1bench press'], [/^(incline|decline) dumbbell bench(?: press)?$|^dumbbell (incline|decline) bench(?: press)?$/, '$1$2 dumbbell press'],
  [/^(?:barbell )?(?:(?:high|low) bar )?(?:back )?squats?$/, 'squat'], [/^(?:conventional|regular) (?:barbell )?deadlifts?$/, 'deadlift'], [/^(?:lat )?pull ?downs?$|^lat pulls?$/, 'lat pulldown'], [/\blat(?=(?:eral)? raises?\b|s? raises?\b)\w*/, 'lateral'], [/\bleg ext\b/, 'leg extension'], [/^bi curls?$/, 'biceps curl'],
  [/^bulgarians?$/, 'bulgarian split squat'], [/^deads$/, 'deadlift'], [/^(?:weighted )?chins$/, 'chin up'], [/^(incline|decline) (?:dumbbells?|dumbbell press)$|^dumbbells? (incline|decline)$/, '$1$2 dumbbell press'], [/^flat dumbbells?$/, 'dumbbell bench press'], [/^romanians?$/, 'romanian deadlift'], [/\bsmith (?!machine\b)/, 'smith machine '],
];
export function fullName(name) {
  const plain = name.toLowerCase().replace(/\bdb\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell').replace(/\bkb\b/g, 'kettlebell').replace(/\bdead[\s-]+lift/g, 'deadlift').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  const full = shortNames.reduce((said, [pattern, long]) => said.replace(pattern, long), plain);
  return full === plain ? null : full;
}
// One exercise with two everyday names shares one history. It keeps the name they use.
const sameThing = [
  // A shoulder press or a leg curl can be several things, so those stay as they are.
  [/^(?:barbell )?bent over (?:barbell )?rows?$|^bent rows?$/, 'barbell row'], [/^(?:machine )?calf raises?$/, 'standing calf raise'], [/^(?:dumbbell |standing )*(?:(?:side|lateral) raises?|(?:side )?laterals)$/, 'lateral raise'],
  [/^(?:seated )?(?:cable )?rows? cable$|^(?:seated|cable|low|seated low|low cable) rows?$/, 'seated cable row'], [/^(?:cable )?(?:triceps? )?(?:push|press)[ ]?downs?(?: cable)?$/, 'cable triceps pushdown'], [/^(?:triceps? )?rope (?:triceps? )?(?:push|press)[ ]?downs?$|^triceps? (?:push|press)[ ]?downs? rope$/, 'rope triceps pushdown'],
  [/^(?:ez bar |barbell )?(?:skull ?crushers?|lying triceps? extensions?)$/, 'skull crusher'], [/^(?:pec ?(?:deck|dec)|butterfly|butterfly machine|(?:pec|chest) fl(?:y|ye|yes|ies) machine|machine (?:pec |chest )?fl(?:y|ye|yes|ies)|pec deck fl(?:y|ye|yes|ies))$/, 'machine chest fly'],
  [/^(?:reverse (?:pec ?(?:deck|dec)|butterfly|machine fl(?:y|ye|yes|ies)|fl(?:y|ye|yes|ies) machine)|rear delt (?:machine|fl(?:y|ye|yes|ies) machine|machine fl(?:y|ye|yes|ies))|machine (?:reverse|rear delt) fl(?:y|ye|yes|ies))$/, 'reverse machine fly'],
  [/^(?:stiff|straight)(?: ?legg?(?:ed)?)? deadlifts?$/, 'stiff leg deadlift'], [/^hyper ?extensions?$|^back raises?$/, 'back extension'], [/^farmers? s? ?(?:walks?|carr(?:y|ies))$/, 'farmer carry'], [/^(?:kettlebell|dumbbell) goblet squats?$/, 'goblet squat'],
  [/^(?:hip )?abduct(?:or|ors|ion|ions)(?: machine)?$|^machine hip abductions?$/, 'hip abduction machine'], [/^(?:hip )?adduct(?:or|ors|ion|ions)(?: machine)?$|^machine hip adductions?$/, 'hip adduction machine'], [/^((?:seated |lying )?leg (?:press|curls?|extensions?)|hack squat|lat pulldown) machine$|^machine ((?:seated |lying )?leg (?:press|curls?|extensions?)|hack squat|lat pulldown)$/, '$1$2'],
  [/^dumbbell (?:chest |flat )?fl(?:y|ye|yes|ies)$|^chest fl(?:y|ye|yes|ies) dumbbells?$/, 'dumbbell fly'], [/^(?:cable )?(?:chest )?cross ?overs?(?: cable)?$|^(?:cable chest|cable) fl(?:y|ye|yes|ies)$/, 'cable fly'], [/^(?:seated )?chest press(?: machine)?$|^seated machine chest press$/, 'machine chest press'],
  [/^dumbbell biceps? curls?$|^biceps? curls? dumbbells?$/, 'dumbbell curl'], [/^barbell biceps? curls?$/, 'barbell curl'], [/^ez(?: bar)? (?:biceps? )?curls?$/, 'ez bar curl'],
  [/^(?:cable |rope )face pulls?$/, 'face pull'], [/^(?:(?:one|single) arm )?dumbbell rows?$/, 'one arm dumbbell row'], [/^dumbbell hammer curls?$/, 'hammer curl'], [/^ez bar preacher curls?$/, 'preacher curl'],
  [/^(?:flat )?dumbbell (?:chest |flat )press(?:es)?$|^flat dumbbell press(?:es)?$/, 'dumbbell bench press'], [/^(?:glute drive|hip thrust machine|machine hip thrusts?)(?: machine)?$/, 'hip thrust machine'], [/^cable side raises?$/, 'cable lateral raise'],
  [/^(?:ham|hammy|hamstring) curls?$/, 'leg curl'], [/^(seated|lying|standing|machine) (?:ham|hammy|hamstring) curls?$/, '$1 leg curl'], [/^(?:dumbbell |bent over |standing )*(?:rev(?:erse)? fl(?:y|ye|yes|ies|ys)|rear delt (?:fl(?:y|ye|yes|ies|ys)|raises?))$/, 'reverse fly'],
  [/^t ?bar rows?$/, 't bar row'], [/^(?:hex|trap) bar (?:dead ?lifts?|dl)$/, 'trap bar deadlift'], [/^(seated |standing )?dumbbell (?:overhead|shoulder|military) press(?:es)?$/, '$1dumbbell shoulder press'], [/^(?:trx|suspension(?: trainer)?) (\w+?)s?$/, 'trx $1'],
  [/^(?:dumbbell |cable )?(?:triceps? )kick ?backs?$|^kick ?backs?$/, 'triceps kickback'], [/^(?:air|body ?weight|free) squats?$/, 'bodyweight squat'],
  [/^planks? holds?$/, 'plank'], [/^ab wheel roll ?outs?$|^ab roll ?outs?$/, 'ab wheel'], [/^(?:bodyweight|triceps?|parallel bar|chest) dips?$/, 'dip'], [/^(?:ab )?crunch(?:es)? machine$|^machine (?:ab )?crunch(?:es)?$/, 'machine crunch'], [/^nordic (?:hamstring )?curls?$/, 'nordic curl'],
];
const everydayName = (name) => {
  const plain = name.toLowerCase().replace(/\bdb\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell').replace(/\bkb\b/g, 'kettlebell').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  const [pattern, same] = sameThing.find(([words]) => words.test(plain)) ?? [];
  return pattern ? plain.replace(pattern, same) : name;
};
const splitName = (name) => everydayName(fullName(name) ?? name).toLowerCase().replace(/\bdb\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell')
  .replace(/\bkb\b/g, 'kettlebell').replace(/\bsingle[\s-]+(arm|leg)/g, 'one $1').replace(/\bpress[\s-]*(ups?)\b/g, 'push $1').replace(/\b(push|pull|chin|sit|step|muscle)[\s-]*(ups?|downs?|overs?)\b/g, '$1 $2').replace(/\bdead[\s-]+lift/g, 'deadlift')
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const singular = (word) => (/(?:ss|sh|ch|x)es$/.test(word) ? word.slice(0, -2) : /[^s]s$/.test(word) && word.length > 2 ? word.slice(0, -1) : word);
export const nameWords = (name) => splitName(name).map(singular);

// "DB Bench Press" and "Bench press, dumbbells" are the same exercise.
const keys = new Map();
export function exerciseKey(name) {
  // A long log asks about the same few names thousands of times.
  if (!keys.has(name)) {
    if (keys.size > 5000) keys.clear();
    keys.set(name, keyOf(name));
  }
  return keys.get(name);
}

function keyOf(name) {
  const kind = cardioKind(name);
  if (kind) return kind;
  const words = splitName(name);
  const said = words.map(singular).sort();
  // Someone who only says bench press, squat, or deadlift means the barbell one. A plain curl or row could be anything.
  const barbellLift = /\b(?:bench press|deadlift|squat|overhead press|military press|hip thrust|bent over row)/.test(words.join(' ')) && !said.includes('split');
  return said.filter((word) => !barbellLift || (word !== 'barbell' && word !== 'flat')).join(' ')
    || name.toLowerCase();
}

function previousSet(sets, name) {
  const key = exerciseKey(name);
  return sets.filter((set) => exerciseKey(set.exercise) === key)
    .sort((a, b) => b.loggedAt - a.loggedAt)[0];
}

// The AI coach can name any exercise, so match broadly and prefer leaving out too much.
// A sore joint takes away only what loads it. The chat plugin uses these next to the four broad groups.
export const jointGroups = {
  elbows: 'Curls, triceps work, pull-ups, dips, and heavy gripping',
  wrists: 'Weight on a bent wrist',
  hips: 'Squats, lunges, hip hinges, and hip lifts',
  feet: 'Loading the foot and ankle',
};
const movementNames = {
  elbows: /(?<!\bleg )(?<!\bhamstring )(?<!\blegs )\bcurls?\b|\b(?:triceps?|push[- ]?downs?|press[- ]?downs?|skull[- ]?crushers?|kick[- ]?backs?|dips?|pull[- ]?ups?|chin[- ]?ups?|muscle[- ]?ups?|upright rows?|dead[- ]?hangs?|hangs?|rope climbs?|dead[- ]?lifts?|swings?|cleans?|snatch(?:es)?|jerks?|farmer\S* (?:walks?|carry|carries)|suitcase (?:walks?|carry|carries)|close[- ]?grip|diamond|wrist|tennis|padel|squash|badminton)\b/i,
  wrists: /^(?:bench|incline bench|flat bench) press|\b(?:barbell (?:bench|incline|shoulder|overhead|curls?)|overhead press|military|push press|push[- ]?ups?|handstands?|burpees?|front squats?|overhead squats?|cleans?|snatch(?:es)?|jerks?|dips?|muscle[- ]?ups?|crow|planche|bear crawls?|crawls?|mountain climbers?|wrist|kettlebell press|wall[- ]?balls?|thrusters?|barbell curls?|skull[- ]?crushers?|high planks?|straight[- ]?arm planks?|tennis|padel|squash|badminton)\b/i,
  hips: /\b(?:squats?|lunges?|leg press(?:es)?|step[- ]?ups?|step[- ]?downs?|pistols?|hip|glutes?|thrusts?|dead[- ]?lifts?|rdls?|good[- ]?mornings?|back extensions?|hyper[- ]?extensions?|swings?|cleans?|snatch(?:es)?|thrusters?|wall[- ]?balls?|burpees?|abduct\w*|adduct\w*|clamshells?|copenhagen|leg raises?|knee raises?|sit[- ]?ups?|v[- ]?ups?|mountain climbers?|sled|stairs?|stair\w*|sprints?|run(?:ning|s)?|jog(?:ging|s)?|jump\w*|frog|splits?)\b/i,
  feet: /\b(?:calf|calves|squats?|lunges?|leg press(?:es)?|step[- ]?ups?|step[- ]?downs?|pistols?|sled|stairs?|stair\w*|hik\w*|treadmill|toe raises?|tiptoes?|run(?:ning|s)?|jog(?:ging|s)?|parkrun|sprints?|jump\w*|hops?|hopping|skipping|skips?|burpees?|bounds?|bounding|skaters?|double[- ]?unders?|high knees|mountain climbers?|cleans?|snatch(?:es)?|jerks?|thrusters?|wall[- ]?balls?|farmer\S* (?:walks?|carry|carries))\b/i,
  back: /\bneck (?:curls?|extensions?|harness)\b|\b(?:(?:block|deficit|sumo|conventional|trap[- ]?bar|clean|snatch|deadlift|high) pulls?|reverse hypers?|hypers?|pull[- ]?throughs?|jefferson|sand[- ]?bags?|atlas|stones?|t[iy]re flips?|log (?:lifts?|press|cleans?)|yoke|sled (?:pulls?|drags?)|suitcase|windmills?|turkish|get[- ]?ups?|sit[- ]?ups?|russian twists?|glute[- ]?ham|ghd|battle ropes?|slams?|wood[- ]?chop\w*|toes[- ]to[- ]bar|hanging leg raises?|(?:box|safety bar|hack|smith machine) squats?)\b|\b(?:rows?|rowing|rower|pull[- ]?downs?|pull[- ]?ups?|pull[- ]?overs?|chin[- ]?ups?|muscle[- ]?ups?|face pulls?|rack pulls?|dead[- ]?lifts?|rdls?|good[- ]?mornings?|back extensions?|hyper[- ]?extensions?|supermans?|(?:barbell|back|front|goblet|zercher|overhead) squats?|shrugs?|swings?|cleans?|snatch(?:es)?|thrusters?|farmer\S* (?:walks?|carry|carries))\b/i,
  knees: /\b(?:squats?|lunges?|leg press(?:es)?|leg extensions?|step[- ]?ups?|step[- ]?downs?|pistols?|wall[- ]?sits?|wall[- ]?balls?|burpees?|thrusters?|sled|jump\w*|hops?|skaters?|sprints?|run(?:ning|s)?|jog(?:ging|s)?|treadmill|parkrun|stairs?|stair\w*|cycl\w*|bikes?|cleans?|snatch(?:es)?)\b/i,
  shoulders: /\bneck (?:curls?|extensions?|harness)\b|\b(?:pec[- ]?(?:deck|dec)|butterfl(?:y|ies)(?! stretch)|(?:cable |chest )?cross[- ]?overs?(?! (?:step|lunge))|turkish|get[- ]?ups?|battl(?:e|ing) ropes?|rope climbs?|slams?|windmills?|halos?|cleans?|planche|levers?|dead[- ]?hangs?|skin the cat|crawls?|(?:high|side) planks?|throw\w*|pitch(?:ing)?|tennis|padel|squash|badminton|volleyball|handball|swim\w*|freestyle|crucifix|face pulls?|high pulls?|rear delts?|delts?|laterals|renegade|man makers?|ski ?erg)\b|(?<!\bleg )(?<!\bcalf )\bpress(?:es)?\b|\b(?:push[- ]?ups?|bench|overhead|ohp|military|shoulders?|dips?|(?:lateral|front|side|rear|arm|delt|y|t) raises?|fly|flys|flyes|flies|upright rows?|pull[- ]?downs?|pull[- ]?ups?|pull[- ]?overs?|chin[- ]?ups?|muscle[- ]?ups?|snatch(?:es)?|jerks?|thrusters?|wall[- ]?balls?|handstands?|burpees?|swings?)\b/i,
  impact: /\b(?:run(?:ning|s)?|jog(?:ging|s)?|treadmill|parkrun|sprints?|jump\w*|hops?|hopping|skipping|skips?|burpees?|plyo\w*|bounds?|bounding|skaters?|double[- ]?unders?|high knees)\b/i,
};

export function allowedMoves(exercises, blockedGroups) {
  const blocked = (move) => blockedGroups.some((group) => movementNames[group]?.test(move.name));
  return { allowed: exercises.filter((move) => !blocked(move)), removed: exercises.filter(blocked) };
}

// Limits are checked again every time, so a change in Profile also applies to a saved session.
export function withCoachSession(base, session, { profile, sets, decision, today = dayKey() }) {
  if (session?.day !== today || profile.paused || decision === 'rest' || base.type === 'completed') return base;
  const { allowed } = allowedMoves(session.exercises, profile.blockedGroups);
  if (!allowed.length) return base;
  return {
    ...base,
    type: 'train',
    title: session.title,
    detail: 'Planned by your coach. Stop if something hurts, and tell me so I can adjust.',
    exercises: allowed.map((move) => ({ ...move, previous: previousSet(sets, move.name) })),
  };
}

export function planToday(profile, sets, sessions, decision, now = new Date()) {
  const today = dayKey(now);
  const days = trainingDays(sets, sessions);
  const completed = days.filter((day) => day >= startOfWeek(now) && day <= today).length;
  const base = { completed, weeklyGoal: profile.workoutDays, exercises: [] };
  if (!profile.goal) {
    return { ...base, type: 'setup', title: 'Let’s find your goal', detail: 'Tell me what you want to change, in your own words. I’ll ask what I need and build a plan around it.' };
  }
  if (profile.paused) {
    return { ...base, type: 'hold', title: 'Training plan on hold', detail: 'Your saved restriction pauses workout suggestions. Update it only when you know what activity is appropriate for you.' };
  }
  if (decision === 'rest') {
    return { ...base, type: 'rest', title: 'Rest day', detail: 'Today is marked as a rest day. Your next workout stays in the rotation.' };
  }
  if (days.includes(today)) {
    return { ...base, type: 'completed', title: 'Workout logged', detail: 'Today’s training is in your log. I’ll use it for your next session.' };
  }
  if (completed >= profile.workoutDays) {
    return { ...base, type: 'rest', title: 'Weekly goal reached', detail: 'You’ve already logged your planned sessions this week.' };
  }

  const goalPlan = profile.plan ?? defaultPlan;
  const { equipment, focus } = goalPlan;
  const choices = homeWorkouts[equipment] ?? workouts;
  const rotation = days.filter((day) => day < today).length % choices.length;
  const blocks = new Set(profile.blockedGroups);
  const possible = (move) => move.groups.every((group) => !blocks.has(group));
  const inFocus = (move) => focus.includes(bodyParts[move.area.toLowerCase()] ?? move.area.toLowerCase());
  const work = choices[rotation].filter(possible);
  for (const area of focus) {
    const extra = extraMoves[area]?.[equipment];
    const covered = work.some((move) => (bodyParts[move.area.toLowerCase()] ?? move.area.toLowerCase()) === area);
    if (extra && !covered && possible(extra) && work.length < 7) work.push(extra);
  }
  // Do what matters most to the person while they are fresh.
  work.sort((first, second) => inFocus(second) - inFocus(first));
  if (work.length < 2) {
    return { ...base, type: 'hold', title: 'Training plan on hold', detail: 'There are too few exercises within your saved movement limits. Review those limits before choosing a session.' };
  }
  return {
    ...base,
    type: 'train',
    title: blocks.size ? 'Modified session' : 'Full-body session',
    detail: blocks.size ? 'I left out movements that match your saved limits.'
      : 'Rest about ' + (goalPlan.rest >= 120 ? Number((goalPlan.rest / 60).toFixed(1)) + ' minutes' : goalPlan.rest + ' seconds')
        + ' between main lifts. Pick a load that leaves two or three reps in reserve.',
    exercises: work.map((move) => ({
      ...move,
      sets: Math.min(5, (mainLifts.includes(move.area) ? goalPlan.sets : Math.min(goalPlan.sets, 3)) + (inFocus(move) ? 1 : 0)),
      reps: mainLifts.includes(move.area) && equipment !== 'bodyweight' ? goalPlan.reps.join('–')
        : [Math.max(8, goalPlan.reps[0]), Math.max(12, goalPlan.reps[1])].join('–'),
      previous: previousSet(sets, move.name),
    })),
  };
}
