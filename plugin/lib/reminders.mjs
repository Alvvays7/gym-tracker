import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { gymDays, hidesNumbers } from './coaching.mjs';
import { fileProblem, readUserPath, replaceFile } from './files.mjs';
import { dayKey } from './planner.js';
import { dayFromNumber, dayNumber, weekdayOf, weekdays } from './progress.js';
import { choice, date, flag, list, object, problem, string, text, tool } from './schema.mjs';

const titles = {
  workout: 'Training', food: 'Log your food', 'weigh-in': 'Weigh in', 'check-in': 'Weekly check-in', water: 'Drink some water', sleep: 'Time to wind down', measure: 'Measure your progress', shopping: 'Food shopping', other: 'Reminder',
};
const fields = { about: choice(Object.keys(titles)), text: text(200), time: { ...text(5), description: 'Local 24-hour time, such as 07:30.' }, weekdays: list(choice(weekdays), 1, 7), place: choice(['claude', 'codex', 'calendar']), taskId: text(200) };

export const reminderTools = [
  tool('save_reminder', 'Save a reminder the user asked for, and get the exact schedule and prompt to give this app’s own scheduler. This tool can’t send anything itself. After scheduling, call again with the id and the scheduler’s taskId. '
    + 'For place calendar, give a folder and it writes a calendar file to open there. text says what an “other” reminder is about. Leave weekdays out for every day. To change one give its id; to end one use stop.',
  object({ id: string, ...fields, folder: text(1000), stop: flag })),
  tool('check_reminder', 'For a scheduled reminder: find out whether to remind them now, and what to say. It stays quiet on rest days, when they’re ill, or when it’s already done.', object({ id: string }, ['id'])),
];
reminderTools[1].annotations.readOnlyHint = true;
export const storedReminders = list(object({ id: string, ...fields, since: date }, ['id', 'about', 'time', 'place', 'since']), 0, Infinity);

// With an eating disorder, nothing should push them to count food or step on a scale.
export const unwise = (state, about) => hidesNumbers(state) && ['food', 'weigh-in'].includes(about);

const cronFor = ({ time, weekdays: on }) => {
  const [hour, minute] = time.split(':').map(Number);
  const days = (on ?? []).map(name => (weekdays.indexOf(name) + 1) % 7).sort();
  return minute + ' ' + hour + ' * * ' + (days.length && days.length < 7 ? days.join(',') : '*');
};

const promptFor = ({ id }, person) => 'Call the Gym Coach plugin’s check_reminder tool with id "' + id + '"' + (person ? ' and person ' + JSON.stringify(person) : '')
  + '. If remind is true, write one or two short, friendly sentences from what it returns. If remind is false, reply only “Nothing to do right now.” Don’t save, log, or change anything, and don’t use other tools.';

// Calendar text needs escaping, and long lines are folded at 75 bytes.
const escaped = words => words.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function folded(line) {
  const parts = [''];
  let size = 0;
  for (const letter of line) {
    const bytes = Buffer.byteLength(letter);
    if (size + bytes > 73) { parts.push(' '); size = 1; }
    parts[parts.length - 1] += letter;
    size += bytes;
  }
  return parts.join('\r\n');
}

export function calendarFile(reminder, person, now) {
  const title = (reminder.about === 'other' ? reminder.text : titles[reminder.about]) + (person ? ' (' + person + ')' : '');
  const on = reminder.weekdays ?? weekdays;
  // The first one has to fall on a chosen weekday.
  let first = dayNumber(dayKey(now));
  while (!on.includes(weekdayOf(dayFromNumber(first)))) first++;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym Coach//Reminders//EN', 'BEGIN:VEVENT', 'UID:' + reminder.id + '@gym-coach', 'DTSTAMP:' + stamp, 'SEQUENCE:' + Math.floor(now.getTime() / 1000 - 1_700_000_000),
    'DTSTART:' + dayFromNumber(first).replaceAll('-', '') + 'T' + reminder.time.replace(':', '') + '00', 'DURATION:PT15M',
    'RRULE:FREQ=WEEKLY;BYDAY=' + on.map(name => name.slice(0, 2).toUpperCase()).join(','), 'SUMMARY:' + escaped(title), 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + escaped(title), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(folded).join('\r\n') + '\r\n';
}

const described = ({ id, about, text: words, time, weekdays: on, place, taskId }) => ({ id, about, ...(words ? { text: words } : {}), time, ...(on ? { weekdays: on } : {}), place, ...(taskId ? { taskId } : {}) });
export const reminderSummary = state => state.log.reminders.map(described);

export function saveReminder(state, args, now = new Date(), { person } = {}) {
  const found = problem(reminderTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { id, stop, folder, ...given } = args;
  const { reminders } = state.log;
  const before = id && reminders.find(entry => entry.id === id);
  if (id && !before) throw new Error('No saved reminder has that ID. The coaching context lists them.');
  if (stop) {
    if (!before) throw new Error('Give the id of the reminder to stop.');
    state.log.reminders = reminders.filter(entry => entry !== before);
    return { stopped: true, ...described(before), next: before.place === 'calendar' ? 'They need to delete it from their calendar themselves.' : 'Delete the scheduled task ' + (before.taskId ?? 'for it') + ' in ' + before.place + ' too.' };
  }
  const entry = { ...(before ?? { id: randomUUID(), since: dayKey(now) }), ...given };
  for (const key of ['about', 'time', 'place']) if (!entry[key]) throw new Error('A new reminder needs ' + key + '.');
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(entry.time)) throw new Error('time must be like 07:30.');
  if (entry.about === 'other' && !entry.text) throw new Error('Say in text what the reminder is about.');
  if (unwise(state, entry.about)) throw new Error('Don’t set this one. Their saved limits mean no reminders about counting food or weighing themselves.');
  const free = gymDays(state.details);
  if (!before && entry.about === 'workout' && !given.weekdays && state.details.trainingDays && free.length) entry.weekdays = free;
  if (entry.weekdays) entry.weekdays = weekdays.filter(name => entry.weekdays.includes(name));
  if (before && given.place && given.place !== before.place) delete entry.taskId;
  const calendar = entry.place === 'calendar';
  if (folder && !calendar) throw new Error('folder is only for a calendar file.');
  const again = !before && reminders.find(other => ['about', 'time', 'text', 'place'].every(key => other[key] === entry[key]) && String(other.weekdays) === String(entry.weekdays));
  if (again) return { saved: false, alreadySaved: again.id, hint: 'The same reminder is already set.' };
  // Saving the scheduler's ID changes nothing about when it runs.
  if (calendar && entry.about === 'workout' && !entry.weekdays) throw new Error('Ask which days they train and give weekdays, because a calendar can’t skip rest days.');
  const onlyId = before && Object.keys(given).join() === 'taskId';
  let file;
  if (calendar && !onlyId) {
    if (!folder) throw new Error('Ask which folder the calendar file should go in.');
    try {
      const path = readUserPath(folder);
      if (!statSync(path).isDirectory()) throw new Error('That path isn’t a folder.');
      file = join(path, 'gym-coach-' + entry.about + '-' + entry.id.slice(0, 8) + '.ics');
      replaceFile(file, calendarFile(entry, person, now));
    } catch (error) {
      throw fileProblem(error, 'folder');
    }
  }
  state.log.reminders = before ? reminders.map(other => (other === before ? entry : other)) : [...reminders, entry];
  const base = { saved: true, ...described(entry) };
  if (onlyId) return base;
  if (calendar) return { ...base, file, next: 'They open this file to add it to their calendar. It repeats, rings even when the computer is off if their phone shares that calendar, and can’t skip rest days.' };
  return { ...base, title: 'Gym Coach: ' + (entry.about === 'other' ? entry.text : titles[entry.about]), cron: cronFor(entry), prompt: promptFor(entry, person), next: (entry.taskId ? 'Update the scheduled task ' + entry.taskId : 'Create a scheduled task') + ' with this schedule and prompt' + (entry.taskId ? '.' : ', then save its ID here as taskId.') };
}
