// A goal is whatever the person says it is. The plan beside it holds the numbers the app acts on,
// so any mix of goals can shape training and food without choosing from a list.

export const focusAreas = ['chest', 'back', 'shoulders', 'arms', 'legs', 'glutes', 'core', 'calves', 'forearms', 'neck'];
// What people call them. Null when it isn't a muscle the sessions can train more.
const focusNames = {
  core: /^(?:abs?|abdominals?|six[- ]?pack|obliques?|stomach|belly|midsection)$/, arms: /^(?:arm|biceps?|triceps?|guns)$/, chest: /^(?:pecs?|pectorals?|upper chest)$/, back: /^(?:lats?|upper back|traps?)$/, shoulders: /^(?:shoulder|delts?|(?:side|rear|front) delts?)$/,
  legs: /^(?:leg|quads?|hamstrings?|thighs?)$/, glutes: /^(?:glute|butt|booty|bum)$/, calves: /^(?:calf|calf muscles?)$/, forearms: /^(?:forearm|grip|grip strength|wrists)$/,
};
export function focusArea(said) {
  const area = String(said).trim().toLowerCase();
  return focusAreas.includes(area) ? area : Object.keys(focusNames).find((name) => focusNames[name].test(area)) ?? null;
}
export const equipmentNames = { gym: 'Gym', dumbbells: 'Dumbbells', bodyweight: 'No equipment' };
export const calorieSteps = [-20, -15, -10, -5, 0, 5, 10, 15];
const experiences = ['new', 'some', 'experienced'];
const bodyweightGoal = /\b(?:push|pull|chin|muscle|sit)[- ]?ups?\b|\bdips?\b|\bpistol\b|\bhandstand\b|\bburpees?\b|\bbodyweight\b|\binverted rows?\b/i;

export const defaultPlan = {
  reason: '', calories: 0, protein: 1.6, sets: 3, reps: [8, 12], rest: 90,
  focus: [], equipment: 'gym', experience: 'some', track: 'strength', habits: [], by: null, milestones: [],
};

const between = (value, low, high, fallback) => {
  const number = Number(value);
  return value != null && value !== '' && Number.isFinite(number) ? Math.min(high, Math.max(low, number)) : fallback;
};
const words = (value, length) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, length) : '');
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);

const labels = (value, length) => Array.isArray(value)
  ? [...new Set(value.map((label) => words(label, length)).filter(Boolean))].slice(0, 3)
  : [];

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

export const suggestedMilestones = ['Record where I’m starting', 'Review progress and adjust my plan'];

export function milestoneDates(plan, start) {
  if (!plan.by || !validDate(start)) return [];
  const day = 86_400_000;
  const from = Date.parse(start);
  const days = Math.max(0, (Date.parse(plan.by) - from) / day);
  return plan.milestones.map((label, index) => {
    const offset = Math.ceil(days * (index + 1) / (plan.milestones.length + 1));
    const due = days ? new Date(from + offset * day).toISOString().slice(0, 10) : plan.by;
    return { label, due };
  });
}

export function habitHistory(progress) {
  const legacyDay = validDate(progress.day);
  return {
    ...(legacyDay && Array.isArray(progress.habits) ? { [legacyDay]: progress.habits } : {}),
    ...progress.habitsByDay,
  };
}

// Plans come from the AI, the built-in questions, or the form. All of them pass through these limits.
// Practice for goals that lifting and cardio don't cover, such as a handstand or touching their toes.
function readPractice(practice) {
  const moves = (Array.isArray(practice?.moves) ? practice.moves : []).flatMap((move) => {
    const name = words(move?.name, 80);
    if (!name) return [];
    const pair = Array.isArray(move.reps) && move.reps.length ? move.reps.map((count) => Math.round(between(count, 1, 100, 10))) : null;
    const seconds = between(move.seconds, 3, 1800, null);
    return [{
      name, sets: Math.round(between(move.sets, 1, 10, 2)), ...(seconds || !pair ? { seconds: Math.round(seconds ?? 30) } : { reps: [Math.min(...pair), Math.max(...pair)] }),
      ...(move.perSide === true ? { perSide: true } : {}),
    }];
  }).slice(0, 10);
  if (!moves.length) return null;
  return { days: Math.round(between(practice.days, 1, 7, 3)), moves, ...(practice.first === true ? { first: true } : {}), ...(practice.only === true ? { only: true } : {}) };
}

// A number of their own, such as how far their fingertips are from the floor.
function readMeasure(measure) {
  const name = words(measure?.name, 60);
  const unit = words(measure?.unit, 20);
  const target = between(measure?.target, -100_000, 100_000, null);
  return name && unit ? { name, unit, ...(target === null ? {} : { target }), ...(measure.lessIsBetter === true ? { lessIsBetter: true } : {}) } : null;
}

// A weight of 0 is for bodyweight, where the reps are the goal, such as a first pull-up.
function readLift(raw) {
  const exercise = words(raw?.exercise, 80);
  if (!exercise || !(raw.weight > 0 || (raw.weight === 0 && bodyweightGoal.test(exercise)))) return null;
  return {
    exercise, weight: raw.weight ? between(raw.weight, 1, 1000, null) : 0, unit: oneOf(raw.unit, ['kg', 'lb'], 'kg'),
    reps: Math.round(between(raw.reps, 1, raw.weight ? 30 : 200, 1)),
  };
}

export function readPlan(raw, base = defaultPlan) {
  const plan = raw && typeof raw === 'object' ? raw : {};
  const [low, high] = Array.isArray(plan.reps) ? plan.reps : [];
  const first = Math.round(between(low, 1, 25, base.reps[0]));
  const last = Math.round(between(high, 1, 30, base.reps[1]));
  const experience = oneOf(plan.experience, experiences, base.experience);
  const reps = [Math.min(first, last), Math.max(first, last)];
  // Very heavy sets need practice first.
  if (experience === 'new') reps[0] = Math.max(5, reps[0]);
  reps[1] = Math.max(reps[0], reps[1]);
  const by = validDate(plan.by);
  // Someone who wants to run, swim, or ride further needs that in the plan, not only lifting.
  const activity = words(plan.cardio?.activity, 60);
  const cardio = activity ? {
    activity,
    ...(plan.cardio.distanceKm > 0 ? { distanceKm: between(plan.cardio.distanceKm, 0.02, 500, null) } : {}),
    ...(plan.cardio.minutes > 0 ? { minutes: between(plan.cardio.minutes, 0.05, 1440, null) } : {}),
    // How many days a week they want it, when they say so.
    ...(plan.cardio.days > 0 ? { days: Math.round(between(plan.cardio.days, 1, 7, null)) } : {}),
    // For hikes and mountains, the climb and the backpack matter as much as the distance.
    ...(plan.cardio.climbM > 0 ? { climbM: Math.round(between(plan.cardio.climbM, 50, 9000, null)) } : {}),
    ...(plan.cardio.packKg > 0 ? { packKg: between(plan.cardio.packKg, 1, 60, null) } : {}),
  } : null;
  // Numbers the person wants to reach, so progress can be compared with the date.
  const targetLift = readLift(plan.targetLift);
  const moreLifts = Array.isArray(plan.moreLifts) ? plan.moreLifts.slice(0, 3).map(readLift).filter(Boolean) : [];
  const targetWeight = between(plan.targetWeight, 30, 300, null);
  const practice = readPractice(plan.practice);
  const measure = readMeasure(plan.measure);
  // Eating more until spring and less after it is one plan, with a date for each part.
  const parts = Array.isArray(plan.phases) ? plan.phases.slice(0, 6).filter((part) => part && Number.isFinite(part.calories)).map((part) => ({
    ...(validDate(part.until) ? { until: validDate(part.until) } : {}), calories: Math.round(between(part.calories, -20, 15, 0) / 5) * 5,
  })) : [];
  const phases = parts.length > 1 && parts.every(({ until }, index) => (index === parts.length - 1 || until) && (!index || !until || until > parts[index - 1].until)) ? parts : null;
  return {
    reason: words(plan.reason, 300) || base.reason,
    calories: Math.round(between(plan.calories, -20, 15, base.calories) / 5) * 5,
    protein: Math.round(between(plan.protein, 1, 2.2, base.protein) * 10) / 10,
    sets: Math.round(between(plan.sets, 1, experience === 'new' ? 3 : 5, Math.min(base.sets, experience === 'new' ? 3 : 5))),
    reps,
    rest: Math.round(between(plan.rest, 30, 300, base.rest) / 15) * 15,
    focus: Array.isArray(plan.focus) ? [...new Set(plan.focus.map(focusArea))].filter(Boolean).slice(0, 3) : base.focus,
    equipment: oneOf(equipmentKind(plan.equipment, base.equipment), Object.keys(equipmentNames), base.equipment),
    experience,
    track: oneOf(plan.track, ['strength', 'weight', 'calories'], base.track),
    habits: Array.isArray(plan.habits) ? labels(plan.habits, 90) : base.habits,
    by,
    milestones: by ? labels(plan.milestones ?? suggestedMilestones, 120) : [],
    ...(cardio ? { cardio } : {}),
    ...(targetLift ? { targetLift } : {}),
    ...(targetLift && moreLifts.length ? { moreLifts } : {}),
    ...(plan.foodOnly === true ? { foodOnly: true } : {}),
    ...(targetWeight ? { targetWeight } : {}),
    ...(practice ? { practice } : {}),
    ...(measure ? { measure } : {}),
    ...(plan.event === true && by ? { event: true } : {}),
    ...(phases ? { phases } : {}),
    ...(plan.hyrox === true ? { hyrox: true } : {}),
  };
}

const older = {
  lean: ['Lean build', { calories: -10, protein: 2, track: 'weight' }],
  strength: ['Build strength', { calories: 5, protein: 1.8, sets: 4, reps: [4, 8], rest: 150 }],
  maintain: ['Maintain', {}],
};

// Earlier versions stored one of three labels.
export function updateGoal(profile) {
  if (Object.hasOwn(older, profile.goal)) {
    const [goal, plan] = older[profile.goal];
    return { ...profile, goal, plan: readPlan(plan) };
  }
  return { ...profile, plan: profile.goal ? readPlan(profile.plan) : null };
}

const signals = {
  lose: /\b(?:los(?:e|ing)|drop|shed|burn)\b[^.]*\b(?:weight|fat|kgs?|kilos?|lbs?|pounds?|belly|stomach|inches)\b|\b(?:cut|cutting|lean(?:er)?|shred(?:ded)?|slim(?:mer)?|ripped|fat loss|overweight|belly|love handles|defin(?:ed|ition))\b/,
  gain: /\b(?:bulk\w*|bigger|mass|size|skinny|underweight|gain\w*\s+(?:\S+\s+){0,2}(?:weight|muscle|size|kgs?|kilos?|lbs?)|put on|(?:build\w*|add\w*|more)\s+(?:\S+\s+)?muscle|hypertrophy|muscular)\b/,
  strength: /\b(?:strong(?:er|est)?|strength|powerlift\w*|1rm|dead ?lifts?|bench|squats?|(?:pull|push|chin)[- ]?ups?|lift (?:more|heav\w+))\b/,
  look: /\b(?:aesthetics?|physique|look\w*|toned?|abs|six[- ]pack|v[- ]taper|mirror|beach|wedding|confiden\w*|clothes|shirtless|photos?)\b/,
  health: /\b(?:health\w*|fit(?:ter|ness)?(?! in)|energy|energetic|tired|stamina|endurance|cardio|run(?:ning)?|marathon|\d+ ?k|stairs|breath\w*|active|sleep|stress\w*|mobility|posture|kids|older|blood pressure|cholesterol|sports?|football|cricket|tennis|badminton|hik(?:e|ing)|feel better)\b/,
};
const focusWords = {
  chest: /\b(?:chest|pecs?)\b/, back: /\b(?:lats?|v[- ]taper|(?:wider|bigger|broad\w*|stronger) back)\b/, shoulders: /\b(?:shoulders?|delts?|v[- ]taper)\b/,
  arms: /\b(?:arms?|biceps?|triceps?)\b/, legs: /\b(?:legs?|quads?|thighs?)\b/, calves: /\bcalves\b|\bcalf muscles?\b/, forearms: /\bforearms?\b|\bgrip strength\b/, neck: /\b(?:thick|big|strong)(?:er)? neck\b/, glutes: /\b(?:glutes?|butt|booty|hips?)\b/, core: /\b(?:abs|core|six[- ]pack)\b/,
};
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function plainWish(text) {
  return text.toLowerCase().replace(/[’]/g, "'")
    .replace(/\b(?:without|not|don't)\b[^.,;]{0,20}\blos\w+[^.,;]{0,12}\b(?:muscle|strength|size)\b/g, ' strength ')
    .replace(/\b(?:don't|do not|not|without|never)\b[^.,;]{0,25}\b(?:bulky|bulk\w*|bigger|big|huge|muscular)\b/g, ' toned ')
    .replace(/\btoo (?:slim|thin|skinny|light)\b/g, ' underweight ');
}

export function readSignals(text, weight) {
  const wish = plainWish(text);
  const found = Object.fromEntries(Object.entries(signals).map(([name, pattern]) => [name, pattern.test(wish)]));
  // "I'm 90 kg and want to be 80" says which way without saying lose.
  const target = wish.match(/\b(?:to|be|reach|weigh|hit)\s+(\d{2,3}(?:\.\d+)?)\s*(kg|kilos?|lbs?|pounds?)?/);
  const current = Number(wish.match(/\b(?:i'm|i am|weigh|currently|from)\s+(\d{2,3}(?:\.\d+)?)\s*(?:kg|kilos?|lbs?|pounds?)/)?.[1]) || Number(weight);
  if (target && current && (target[2] || /\bweigh\b/.test(wish)) && Math.abs(target[1] - current) < current * 0.5) {
    if (Number(target[1]) < current) found.lose = true;
    if (Number(target[1]) > current) found.gain = true;
  }
  return found;
}

const hasSignal = (found) => Object.values(found).some(Boolean);
export const saysWhat = (text) => hasSignal(readSignals(text));

// Food changes are not something an app should suggest in these cases.
export const aboutOthers = /\b(?:my|a|his|her|their)\s+(?:mom|mum|mother|dad|father|parents?|wife|husband|partner|girlfriend|boyfriend|sister|brother|son|daughter|kids?|child|friend|uncle|aunt|cousin|grand\w+|dog|cat)\b|\b(?:mom|mum|mother|dad|father|grand(?:ma|pa|mother|father|dad|mum)|sister|brother|uncle|aunt) (?:died|had|has|got|was|is|passed)\b|\b(?:runs?|common|history) (?:of [\w ]+ )?in (?:my|our|the) family\b|\bfamily history\b/;
// Where one thought ends. “My dad had a stroke and I have chest pain” is about two people.
export const clauses = /[.!?;\n]|,\s|\bbut\b|\band (?=(?:i|i'm|i've)\b|(?:had|have|get|getting) chest\b)/;
// Being pregnant now. Wanting a baby, or the weight left from a pregnancy, is something else.
export const pregnantNow = new RegExp([
  '(?<!\\b(?:trying|try|hoping|hope|plan|planning|want|wanting|like|ready) to (?:get|be|become|fall) )',
  '(?<!\\b(?:before|prior to|so (?:that )?i can|so i could|until i|if i|once i|when i|(?:when|while) i was|i can|i could) (?:get |getting |be |being |become |becoming |fall |falling )?)',
  '(?<!\\b(?:after|since|before|post|between)[ -](?:(?:my|the|a|first|second|third|last|two|three|four|both|having|being) ){0,2})',
  '\\bpregnan(?:t|cy)\\b(?! (?:weight|belly|pounds|kilos|kgs?|fat|body|pouch)\\b(?! gain))',
].join(''));
// “My wife and I are pregnant” is about her body.
export const notMine = words => words.replace(/\b(?:my (?:wife|girlfriend|partner|fianc\S+) and (?:i|me)|(?:i|me) and my (?:wife|girlfriend|partner|fianc\S+))(?: are|'re| am)?(?: \w+)? (pregnant|expecting|having a baby)\b/, 'my wife is $1');
// Only someone who carries the baby counts down to their own C-section.
export const beforeBirth = /\b(?:before|until|till|by) (?:my |the )?(?:(?:planned|scheduled) )?(?:c[- ]?section|caesarean|cesarean|due date)\b|\b(?:my due date|(?:my |a )?(?:planned|scheduled) (?:c[- ]?section|caesarean|cesarean))\b|\b(?:c[- ]?section|caesarean|cesarean) (?:is )?(?:in \w+ (?:days|weeks|months)|next (?:week|month))\b|\bbefore (?:i give|giving) birth\b/;
export const denied = /\b(?:no|not|never|without|don't have|do not have|haven't|isn't)\b[^.,;]{0,20}$/;

export function needsCare(text) {
  // Every message is checked, so skip what is about someone else or being ruled out.
  for (const part of notMine(text.toLowerCase().replace(/’/g, "'")).split(clauses)) {
    if (aboutOthers.test(part)) continue;
    const says = (pattern) => {
      const found = part.match(pattern);
      return Boolean(found) && !denied.test(part.slice(0, found.index));
    };
    const age = Number(part.match(/\b(?:i'?m|i am|aged?)\s+(\d{1,2})(?=\s*(?:$|and\b|so\b|years?(?! in)|yo\b|y\/o|male\b|female\b|boy\b|girl\b))/)?.[1]
      ?? part.match(/\b(1\d)[\s-]*(?:years?[\s-]old|yo\b|y\/o)/)?.[1]);
    if (age && age < 18) return 'young';
    if (says(/\b(?:anorexi\w*|bulimi\w*|eating disorders?|bing(?:e|ed|ing)(?! ?-?watch\w*)|purg(?:e|ed|ing)|(?:make|making|made) myself (?:throw up|sick|vomit|puke)|(?:starve|starving|starved) myself)\b/)) return 'eating';
    if (says(pregnantNow) || says(beforeBirth)) return 'medical';
    if (says(/\b(?:postpartum|breast ?feeding|diabet\w*|(?:take|taking|use|using|need|inject\w*|on) (?:my )?insulin|insulin pump|kidney|renal|heart (?:disease|condition|problem\w*))\b/)) return 'medical';
  }
  return null;
}

export const careNotes = {
  young: 'You’re still growing, so I kept food at maintenance.',
  eating: 'I kept calories at maintenance and won’t suggest a deficit. A doctor or dietitian who knows your history is the right person for food goals.',
  medical: 'I kept calories at maintenance. Check your training and food plans with your doctor first.',
};

export function wantsGoal(text) {
  const wish = plainWish(text);
  if (/\b(?:set|change|update|find|figure out|work out|choose|pick|new|talk about|help (?:me )?with)\s+(?:\S+\s+){0,2}goals?\b|\bwhat should my goal be\b/.test(wish)) return true;
  if (/\?\s*$/.test(wish) || /\b(?:workout|session|today)\b/.test(wish)) return false;
  return /\b(?:want|wanna|i'd like|i would like|i need to|my goal|goal is|trying to|hoping to|aiming (?:to|for)|i wish|sick of|tired of)\b|^\s*(?:lose|drop|shed|burn|gain|build|bulk|cut|get|look)\b/.test(wish)
    && (hasSignal(readSignals(text)) || /\bgoal\b/.test(wish));
}

function readDate(text, now) {
  const wish = text.toLowerCase();
  const match = [...wish.matchAll(/\b(\d{4}-\d{2}-\d{2})\b|\b(?:in|within|next)\s+(\d{1,2})\s*(week|month)s?\b|\b(?:by|in|before|for)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g)].at(-1);
  if (!match) return null;
  const [, exact, count, unit, monthName] = match;
  if (exact) return validDate(exact);
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (unit === 'week') date.setDate(date.getDate() + 7 * count);
  else if (unit === 'month') {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + Number(count));
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
  } else {
    const month = months.indexOf(monthName);
    date.setFullYear(date.getFullYear() + (month <= date.getMonth() ? 1 : 0), month, 1);
  }
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

const mean = (values) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);

// Blends everything the person said into one plan instead of choosing a category.
export function shapePlan(text, { experience = 'some', equipment = 'gym', weight, about = text, now = new Date() } = {}) {
  const found = readSignals(text, weight);
  const care = needsCare(about);
  const styles = [
    found.strength && { reps: [4, 6], sets: 4, rest: 180 },
    (found.look || found.gain) && { reps: [8, 12], sets: 3, rest: 90 },
    found.health && { reps: [10, 15], sets: 2, rest: 60 },
  ].filter(Boolean);
  if (!styles.length) styles.push({ reps: [8, 12], sets: 3, rest: 90 });
  const both = found.lose && found.gain;
  const calories = care ? 0 : both ? -5 : found.lose ? -10 : found.gain ? (found.look ? 5 : 10) : 0;
  const why = [
    both ? 'calories just under maintenance, so you can lose fat while building muscle' : found.lose ? 'a small calorie deficit' : found.gain ? 'a small calorie surplus' : '',
    found.strength ? 'heavier sets with longer rests' : '',
    (found.look || found.gain) && !both ? 'enough sets to build muscle' : '',
    found.health ? 'some easy cardio for fitness' : '',
  ].filter(Boolean).filter((piece) => !care || !/calor/.test(piece));
  const list = why.length > 1 ? why.slice(0, -1).join(', ') + ' and ' + why.at(-1) : why[0];
  return readPlan({
    reason: [list ? 'I’d use ' + list + '.' : 'I’d start balanced and adjust as we learn what matters to you.', careNotes[care]].filter(Boolean).join(' '),
    calories,
    protein: care ? 1.4 : found.lose ? 2 : found.gain || found.strength || found.look ? 1.8 : 1.4,
    sets: mean(styles.map(({ sets }) => sets)),
    reps: [0, 1].map((end) => mean(styles.map(({ reps }) => reps[end]))),
    rest: mean(styles.map(({ rest }) => rest)),
    focus: Object.keys(focusWords).filter((area) => focusWords[area].test(text.toLowerCase())),
    equipment, experience,
    track: !care && (found.lose || found.gain) ? 'weight' : 'strength',
    habits: [
      found.lose && !care ? 'Walk 20 to 30 minutes on most days' : '',
      found.health ? 'Two easy cardio sessions a week' : '',
      found.gain && !care ? 'Protein at every meal' : '',
    ],
    by: readDate(text, now),
  });
}

function readExperience(text) {
  if (/\b(?:never|beginner|newbie|just start\w*|starting out|first time|brand new|new to|no experience)\b|^\s*(?:new|none|zero)\b/i.test(text)) return 'new';
  if (/\b(?:advanced|experienced|(?:[2-9]|[1-9]\d|two|three|four|five|many|several)\+? years?)\b/i.test(text)) return 'experienced';
  return /\b(?:months?|a year|1 year|one year|on and off|intermediate|used to (?:lift|train)|some experience|a bit|a little)\b|^\s*some\b/i.test(text) ? 'some' : null;
}

// The plan only knows three places, but people write “none”, “dumbbells only”, or “resistance bands”.
function equipmentKind(value, otherwise) {
  if (typeof value !== 'string' || Object.hasOwn(equipmentNames, value)) return value || otherwise;
  const words = value.toLowerCase().replace(/’/g, "'");
  const there = words.replace(/\b(?:no|without|not|don't have|can't use)\b(?: an?y?\b| a\b)?[^,.;]*?(?=$|[,.;]|\b(?:but|only|just)\b)/g, ' ');
  if (/\b(?:barbells?|racks?|machines?|cables?|smith)\b|\b(?<!home )(?<!garage )gym\b|fitness|studio/.test(there)) return 'gym';
  if (/\b(?:dumb ?bells?|kettle ?bells?|db|dbs|kb|kbs|weights|hanteln?|kurzhanteln?|mancuernas?|halt[eè]res?|home gym|garage gym)\b/.test(there)) return 'dumbbells';
  // Bands, bars, and straps are added by what's saved for the place.
  return /\b(?:none|nothing|no|without|body ?-?weight|calisthenics|bands?|pull-?up bar|mat|home|park|floor|ohne|keine?|sin|sans|aucun|ninguno|nada)\b/.test(words) ? 'bodyweight' : otherwise;
}

function readEquipment(text) {
  if (/\b(?:no equipment|nothing|bodyweight|body weight only|no weights)\b/i.test(text)) return 'bodyweight';
  if (/\b(?:dumbbells?|kettlebells?|home gym|bands?)\b/i.test(text) && !/\bgym\b(?<!home gym)/i.test(text)) return 'dumbbells';
  return /\bgym\b/i.test(text) ? 'gym' : null;
}

const questions = {
  goal: 'What do you want to change? Say it however you like. If you’re not sure, tell me what’s been bothering you, or what made you open this today.',
  dig: 'Let’s find it together. Picture yourself three months from now and this has worked. What’s the first thing you notice: something about how you look, what you can lift or do, how you feel day to day, or a number on the scale?',
  days: 'How many days a week can you realistically train?',
  experience: 'How much lifting have you done before? Never, a few months, or years?',
  equipment: 'Where will you train: a gym, at home with dumbbells, or with no equipment?',
  limits: 'Last one. Any injuries, pain, or medical limits I should plan around? Say “no” if there’s nothing.',
};
const order = ['goal', 'days', 'experience', 'equipment', 'limits'];

// `said` is what they want. `about` is everything they mentioned, including limits.
export const emptyIntake = { said: [], about: [], asked: null, tries: 0, known: {} };

// Takes one answer and returns the updated notes plus the next question, or null when it knows enough.
// `days` is a weekly frequency found in the text, if any.
export function continueIntake(intake, text, { days, weight } = {}) {
  const { asked } = intake;
  const known = { ...intake.known };
  const unsure = /\b(?:not sure|no idea|don.?t know|dunno|idk|skip|whatever|you (?:decide|choose|pick))\b/i.test(text);
  const about = [...intake.about, text.slice(0, 600)].slice(-12);
  const dateAnswer = /^(?:by |in |within |before |\d{4}-)/i.test(text.trim()) && readDate(text, new Date());
  const addsToGoal = !asked || asked === 'goal' || wantsGoal(text) || dateAnswer;
  const said = addsToGoal ? [...intake.said, text.slice(0, 600)].slice(-6) : intake.said;
  let { tries } = intake;

  known.goal ||= hasSignal(readSignals(said.join('. '), weight));
  known.days ??= days ?? null;
  known.experience ??= readExperience(text);
  known.equipment ??= readEquipment(text);
  if (asked === 'goal') tries += 1;
  // After two tries, start balanced instead of asking forever.
  if (tries >= 3) known.goal = true;
  if (asked === 'days' && !known.days) {
    const count = Number(text.match(/\b([1-7])\b/)?.[1]);
    known.days = count || (/every ?day/i.test(text) ? 6 : unsure ? 3 : null);
  }
  if (asked === 'experience' && !known.experience) known.experience = unsure ? 'new' : /\byears?\b/i.test(text) ? 'experienced' : 'some';
  if (asked === 'equipment' && !known.equipment) known.equipment = /\bhome\b/i.test(text) ? 'bodyweight' : 'gym';
  if (asked === 'limits') known.limits = true;

  const next = order.find((step) => !known[step]) ?? null;
  const question = next === 'goal' && tries ? questions.dig : questions[next];
  return { intake: { said, about, asked: next, tries, known }, question: question ?? null };
}

// Keeps the goal in the person's own words.
export function describeGoal(said, weight) {
  const line = said.find((text) => hasSignal(readSignals(text, weight))) ?? '';
  const wish = line.split(/[.!?\n]/).find((part) => hasSignal(readSignals(part, weight))) ?? line;
  const short = wish.replace(/^\s*(?:well|so|hi|hey|ok(?:ay)?)[,\s]+/i, '')
    .replace(/^.*?\b(?:want|wanna|i['’]d like|i would like|i need|my goal is|trying|hoping|aiming)\s+(?:to\s+)?/i, '').trim();
  const goal = words(short || wish, 120);
  return goal ? goal[0].toUpperCase() + goal.slice(1) : 'Build a balanced base';
}

// Turns the finished conversation into a version the person can check.
export function proposeGoal({ said, about, known }, weight) {
  return {
    goal: describeGoal(said, weight),
    plan: shapePlan(said.join('. '), { experience: known.experience, equipment: known.equipment, about: about.join('. '), weight }),
    workoutDays: known.days ?? 3,
  };
}

export function planLines(plan, { habits = true } = {}) {
  const minutes = plan.rest >= 120 ? Number((plan.rest / 60).toFixed(1)) + ' minutes' : plan.rest + ' seconds';
  return [
    plan.sets + ' sets of ' + plan.reps.join('–') + ' on main lifts, resting about ' + minutes,
    plan.focus.length ? 'Extra work for ' + plan.focus.join(' and ') : '',
    plan.calories ? Math.abs(plan.calories) + '% ' + (plan.calories < 0 ? 'below' : 'above') + ' maintenance calories' : 'Calories around maintenance',
    ...(habits ? plan.habits : []),
  ].filter(Boolean);
}
