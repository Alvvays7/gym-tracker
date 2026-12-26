export const movementGroups = {
  back: 'Pulling and back-loading',
  knees: 'Knee-dominant movements',
  shoulders: 'Overhead and shoulder loading',
  impact: 'Impact and jumping',
};

export const goals = {
  lean: 'Lean build',
  strength: 'Build strength',
  maintain: 'Maintain',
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

export const defaultProfile = {
  goal: '',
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

export function calorieTarget(profile) {
  const manual = Number(profile.calorieOverride);
  if (Number.isFinite(manual) && manual >= 1200 && manual <= 7000) {
    return { calories: manual, label: 'Your daily target' };
  }
  const { age, height, weight, equation, activity, goal } = profile;
  if (!goal || !['female', 'male'].includes(equation) || !['1.2', '1.4', '1.6', '1.75'].includes(activity)) return null;
  if (!(age >= 19 && age <= 78 && height >= 120 && height <= 230 && weight >= 40 && weight <= 250)) return null;

  // Adult resting energy estimate, then an activity multiplier. See README for the reference.
  const resting = 10 * Number(weight) + 6.25 * Number(height) - 5 * Number(age)
    + (equation === 'male' ? 5 : -161);
  const maintenance = resting * Number(activity);
  // Avoid offering a reduction for people who are already below this screening range.
  const bodyMassIndex = Number(weight) / (Number(height) / 100) ** 2;
  if (goal === 'lean' && bodyMassIndex < 18.5) return null;
  const adjustment = goal === 'lean' ? -Math.min(250, maintenance * .10) : goal === 'strength' ? 150 : 0;
  const calories = Math.round((maintenance + adjustment) / 50) * 50;
  return calories >= 1500 ? { calories, label: 'Estimated starting target' } : null;
}

export function planToday(profile, sets, sessions, decision, now = new Date()) {
  const today = dayKey(now);
  const days = trainingDays(sets, sessions);
  const completed = days.filter((day) => day >= startOfWeek(now) && day <= today).length;
  const base = { completed, weeklyGoal: profile.workoutDays, exercises: [] };
  if (!profile.goal) {
    return { ...base, type: 'setup', title: 'Set your goal', detail: 'Tell me your goal and how often you can train. I’ll build one session at a time.' };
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

  const rotation = days.filter((day) => day < today).length % workouts.length;
  const blocks = new Set(profile.blockedGroups);
  const work = workouts[rotation].filter((move) => move.groups.every((group) => !blocks.has(group)));
  if (work.length < 2) {
    return { ...base, type: 'hold', title: 'Training plan on hold', detail: 'There are too few exercises within your saved movement limits. Review those limits before choosing a session.' };
  }
  return {
    ...base,
    type: 'train',
    title: blocks.size ? 'Modified session' : 'Full-body session',
    detail: blocks.size ? 'I left out movements that match your saved limits.' : 'Start with a comfortable load and leave a few reps in reserve.',
    exercises: work.map((move) => ({
      ...move,
      sets: 2,
      previous: sets.filter((set) => set.exercise.toLowerCase() === move.name.toLowerCase())
        .sort((a, b) => b.loggedAt - a.loggedAt)[0],
    })),
  };
}
