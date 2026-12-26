import { listSets, saveSet } from './storage.js';

const exerciseExamples = [
  'Barbell bench press',
  'Barbell squat',
  'Deadlift',
  'Dumbbell row',
  'Lat pulldown',
  'Leg press',
  'Overhead press',
  'Pull-up',
  'Push-up',
  'Romanian deadlift',
];

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric',
});
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

const byId = (id) => document.getElementById(id);
const form = byId('set-form');
const exerciseInput = byId('exercise');
const weightInput = byId('weight');
const repsInput = byId('reps');
const saveButton = byId('save-set');
const repeatButton = byId('repeat-set');
const filterInput = byId('exercise-filter');
const saveStatus = byId('save-status');
const storageError = byId('storage-error');
const notifications = typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('gym-tracker-workouts')
  : null;

let sets = [];
let storageReady = false;
let saving = false;
let revision = 0;

function normalize(name) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function displayWeight(set) {
  return set.weight === 0 ? 'Bodyweight' : numberFormat.format(set.weight) + ' ' + set.unit;
}

function displaySetCount(count) {
  return numberFormat.format(count) + (count === 1 ? ' set' : ' sets');
}

function renderRows(target, entries, formatter) {
  const rows = entries.map((entry) => {
    const row = document.createElement('tr');
    const cells = [
      entry.exercise,
      displayWeight(entry),
      numberFormat.format(entry.reps),
      formatter.format(entry.loggedAt),
    ];
    for (const value of cells) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  target.replaceChildren(...rows);
}

function updateLastSet() {
  const name = normalize(exerciseInput.value);
  const previous = name ? sets.find((entry) => normalize(entry.exercise) === name) : sets[0];
  const title = byId('last-set');
  const detail = byId('last-detail');

  repeatButton.hidden = !previous;
  repeatButton.disabled = !storageReady || saving;
  title.classList.toggle('has-set', Boolean(previous));
  title.textContent = previous?.exercise
    ?? (name ? 'No earlier sets for this exercise.' : 'Your most recent set will appear here.');
  detail.hidden = !previous;
  detail.textContent = previous
    ? displayWeight(previous) + ' × ' + previous.reps + ' reps · ' + dateTimeFormat.format(previous.loggedAt)
    : '';
  return previous;
}

function renderHistory() {
  const query = normalize(filterInput.value);
  const filtered = query ? sets.filter((entry) => normalize(entry.exercise).includes(query)) : sets;

  byId('history-tools').hidden = sets.length === 0;
  byId('history-empty').hidden = filtered.length > 0;
  byId('history-table').hidden = filtered.length === 0;
  byId('history-empty-title').textContent = query ? 'No matching sets' : 'No sets saved yet';
  byId('history-empty-detail').textContent = query
    ? 'Try a different exercise name.'
    : 'When you log a set, it’ll be here.';
  byId('history-count').textContent = query
    ? filtered.length + ' of ' + displaySetCount(sets.length)
    : displaySetCount(sets.length);
  renderRows(byId('history-rows'), filtered, dateTimeFormat);
}

function render() {
  const now = new Date();
  const date = byId('today-date');
  const today = sets.filter((entry) => new Date(entry.loggedAt).toDateString() === now.toDateString());
  const totalReps = today.reduce((total, entry) => total + entry.reps, 0);
  const exerciseCount = new Set(today.map((entry) => normalize(entry.exercise))).size;
  const exerciseNames = new Map(
    exerciseExamples.map((name) => [normalize(name), name])
  );
  for (const entry of sets) {
    exerciseNames.set(normalize(entry.exercise), entry.exercise);
  }

  date.textContent = dateFormat.format(now);
  date.dateTime = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
  byId('today-count').textContent = numberFormat.format(today.length);
  byId('today-reps').textContent = numberFormat.format(totalReps);
  byId('today-exercises').textContent = numberFormat.format(exerciseCount);
  byId('today-table').hidden = today.length === 0;
  byId('today-empty').hidden = today.length > 0;
  byId('exercise-list').replaceChildren(...[...exerciseNames.values()].sort().map((name) => {
    const option = document.createElement('option');
    option.value = name;
    return option;
  }));
  saveButton.disabled = !storageReady || saving;
  updateLastSet();
  renderRows(byId('today-rows'), today, timeFormat);
  renderHistory();
}

async function refreshSets() {
  const currentRevision = ++revision;
  try {
    const entries = await listSets();
    if (currentRevision !== revision) return;
    sets = entries.sort((first, second) => second.loggedAt - first.loggedAt || second.id - first.id);
    storageReady = true;
    storageError.hidden = true;
  } catch {
    if (currentRevision !== revision) return;
    storageReady = false;
    storageError.textContent = 'Workout storage is unavailable. Allow site storage in this browser and reload to try again.';
    storageError.hidden = false;
  }
  render();
}

function setStatus(message, isError = false) {
  saveStatus.textContent = message;
  saveStatus.dataset.error = String(isError);
}

function selectView(focusHeading) {
  const view = location.hash === '#history' ? 'history' : 'workout';
  byId('workout').hidden = view !== 'workout';
  byId('history').hidden = view !== 'history';
  for (const link of document.querySelectorAll('[data-view]')) {
    if (link.dataset.view === view) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
  document.title = (view === 'history' ? 'History' : 'Workout') + ' · Gym Tracker';
  if (focusHeading) byId(view + '-heading').focus();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saving || !storageReady || !form.reportValidity()) return;

  const exercise = exerciseInput.value.trim().replace(/\s+/g, ' ');
  if (!exercise) {
    exerciseInput.setCustomValidity('Enter an exercise name.');
    exerciseInput.reportValidity();
    return;
  }

  const fields = new FormData(form);
  const entry = {
    exercise: sets.find((set) => normalize(set.exercise) === normalize(exercise))?.exercise ?? exercise,
    weight: weightInput.valueAsNumber,
    unit: fields.get('unit'),
    reps: repsInput.valueAsNumber,
    loggedAt: Date.now(),
  };

  saving = true;
  saveButton.disabled = true;
  setStatus('Saving…');
  try {
    await saveSet(entry);
  } catch {
    saving = false;
    saveButton.disabled = !storageReady;
    setStatus('This set could not be saved. Check your browser storage and try again.', true);
    return;
  }

  exerciseInput.value = entry.exercise;
  repsInput.value = '';
  saving = false;
  setStatus('Saved ' + entry.exercise + ' to your history.');
  notifications?.postMessage('saved');
  repsInput.focus();
  await refreshSets();
});

repeatButton.addEventListener('click', () => {
  const previous = updateLastSet();
  if (!previous) return;
  exerciseInput.value = previous.exercise;
  exerciseInput.setCustomValidity('');
  weightInput.value = String(previous.weight);
  repsInput.value = String(previous.reps);
  byId('unit-' + previous.unit).checked = true;
  repsInput.focus();
});

exerciseInput.addEventListener('input', () => {
  exerciseInput.setCustomValidity('');
  updateLastSet();
});
filterInput.addEventListener('input', renderHistory);
window.addEventListener('hashchange', () => selectView(true));
window.addEventListener('focus', refreshSets);
notifications?.addEventListener('message', refreshSets);

selectView(false);
render();
refreshSets();
