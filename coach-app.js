import {
  listCoachRecords, listMeals, listSessions, listSets, saveCoachRecord, saveMeal, saveSession, updateMeal,
} from './storage.js';
import { calorieTarget, dayKey, defaultProfile, goals, movementGroups, planToday } from './planner.js';
import { classify, nutritionLookups, profileFromMessage, restrictionsFromMessage, workoutSets } from './coach-input.js';
import { mealPhotoPrompt, readMealEstimate } from './photo-handoff.js';

const byId = (id) => document.getElementById(id);
const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const loopback = ['localhost', '127.0.0.1'].includes(location.hostname);
const providerName = { openai: 'OpenAI', gemini: 'Google Gemini' };
const welcome = { role: 'coach', text: 'Tell me what you’re working toward and how often you can train. When you’re ready to go to the gym, ask for today’s session. You can also tell me what you ate or attach a meal photo.' };
const state = {
  profile: { ...defaultProfile },
  sets: [], meals: [], sessions: [], chat: [], decisions: {},
  provider: null, localServer: false, ready: false, busy: false, draft: null, photo: null,
};

function make(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function weightLabel(set) {
  return set.weight === 0 ? 'Bodyweight' : format.format(set.weight) + ' ' + set.unit;
}

function plan() {
  return planToday(state.profile, state.sets, state.sessions, state.decisions[dayKey()]);
}

function todayMeals() {
  return state.meals.filter((meal) => meal.day === dayKey()).sort((a, b) => b.loggedAt - a.loggedAt);
}

function mealValue(value, suffix) {
  return value == null ? '—' : format.format(value) + suffix;
}

function totals(meals) {
  return Object.fromEntries(['calories', 'protein', 'carbs', 'fat'].map((key) => {
    const values = meals.map((meal) => meal[key]).filter((value) => value != null);
    return [key, values.length ? values.reduce((sum, value) => sum + value, 0) : null];
  }));
}

function renderPlan() {
  const today = plan();
  byId('plan-title').textContent = today.title;
  byId('plan-detail').textContent = today.detail;
  byId('plan-status').textContent = {
    setup: 'Get started', train: 'Training', rest: 'Rest', completed: 'Logged', hold: 'Paused',
  }[today.type];
  byId('training-count').hidden = !state.profile.goal;
  byId('training-count').textContent = today.completed + ' of ' + today.weeklyGoal + ' sessions this week';
  byId('resume-training').hidden = state.decisions[dayKey()] !== 'rest' || state.profile.paused;
  byId('plan-rows').hidden = !today.exercises.length;
  byId('plan-rows').replaceChildren(...today.exercises.map((entry) => {
    const row = make('li');
    row.append(make('strong', entry.name), make('span', entry.sets + ' × ' + entry.reps));
    if (entry.previous) row.append(make('small', 'Last logged: ' + weightLabel(entry.previous) + ' × ' + entry.previous.reps));
    return row;
  }));
}

function renderNutrition() {
  const meals = todayMeals();
  const total = totals(meals);
  const target = calorieTarget(state.profile);
  const unknown = meals.filter((meal) => meal.calories == null).length;
  const shownCalories = total.calories == null && meals.length > 0 ? '—' : format.format(total.calories ?? 0);
  byId('calorie-count').replaceChildren(
    document.createTextNode(shownCalories + (target ? ' / ' + format.format(target.calories) : '')),
    make('span', ' kcal'),
  );
  byId('calorie-detail').textContent = unknown
    ? 'Some logged meals are missing calories.'
    : target?.label ?? 'Set a calorie target in your profile.';
  byId('nutrition-macros').textContent = [
    ['Protein', total.protein], ['Carbs', total.carbs], ['Fat', total.fat],
  ].map(([label, value]) => label + ' ' + mealValue(value, ' g')).join('  ·  ');
  byId('meal-list').hidden = !meals.length;
  byId('meal-list').replaceChildren(...meals.slice(0, 4).map((meal) => {
    const row = make('li');
    row.append(make('strong', meal.label), make('span', mealValue(meal.calories, ' kcal')));
    if (meal.estimated) row.append(make('small', 'Estimate'));
    return row;
  }));
}

function renderMemory() {
  const output = byId('memory-content');
  if (!state.profile.goal && !state.profile.restrictionNotes && !state.profile.calorieOverride) {
    output.replaceChildren(make('p', 'Tell me your goal or add training limits in Profile.'));
    return;
  }
  const goal = make('p');
  goal.append(make('strong', goals[state.profile.goal] ?? 'Goal not set'), document.createTextNode(
    ' · ' + state.profile.workoutDays + ' workouts/week',
  ));
  output.replaceChildren(goal);
  if (state.profile.restrictionNotes) output.append(make('p', state.profile.restrictionNotes));
  if (state.profile.blockedGroups.length) {
    output.append(make('p', 'Avoid: ' + state.profile.blockedGroups.map((key) => movementGroups[key]).join(', ')));
  }
  if (state.profile.paused) output.append(make('p', 'Workout suggestions paused'));
}

function openHistory() {
  const meals = [...state.meals].sort((first, second) => second.loggedAt - first.loggedAt);
  const mealHistory = meals.map((meal) => {
    const row = make('li');
    const edit = make('button', 'Edit meal', 'text-button');
    edit.type = 'button';
    edit.addEventListener('click', () => {
      byId('history-dialog').close();
      if (state.draft || state.busy) {
        byId('composer-status').textContent = 'Finish the current entry before editing a meal.';
        return;
      }
      state.draft = { ...meal, kind: 'meal' };
      renderDraft();
      byId('review-fields').querySelector('input').focus();
    });
    row.append(make('strong', meal.label), edit, make('small', meal.day + ' · ' + mealValue(meal.calories, ' kcal')));
    return row;
  });
  const notes = [...state.sessions].sort((first, second) => second.loggedAt - first.loggedAt).map((session) => {
    const row = make('li');
    row.append(make('strong', session.day), make('small', session.note, 'history-note'));
    return row;
  });
  byId('meal-history').replaceChildren(...(mealHistory.length ? mealHistory : [make('li', 'No meals logged.')]));
  byId('workout-history').replaceChildren(...(notes.length ? notes : [make('li', 'No workout notes logged.')]));
  byId('history-dialog').showModal();
}

function renderChat() {
  const log = byId('transcript');
  log.replaceChildren(...[welcome, ...state.chat].map(({ role, text }) => {
    const row = make('div', null, 'chat-message ' + role);
    if (role === 'coach') {
      const mark = make('span', 'GT', 'chat-mark');
      mark.setAttribute('aria-hidden', 'true');
      row.append(mark);
    }
    const bubble = make('div', null, 'chat-bubble');
    bubble.append(make('span', role === 'coach' ? 'Coach: ' : 'You: ', 'sr-only'), document.createTextNode(text));
    row.append(bubble);
    return row;
  }));
  log.scrollTop = log.scrollHeight;
  byId('clear-chat').hidden = !state.chat.length;
}

function render() {
  const now = new Date();
  byId('coach-date').dateTime = dayKey(now);
  byId('coach-date').textContent = dateFormat.format(now);
  renderPlan();
  renderNutrition();
  renderMemory();
  byId('send-message').disabled = !state.ready || state.busy;
  byId('composer-status').textContent = state.provider
    ? 'Photo estimates use ' + providerName[state.provider] + ' when you send an attachment.'
    : 'For meal photos, bring an estimate from your ChatGPT or Claude chat.';
}

async function remember(update) {
  const profile = { ...state.profile, ...update };
  await saveCoachRecord('profile', profile);
  state.profile = profile;
}

async function appendMessages(...messages) {
  const history = [...state.chat, ...messages].slice(-60);
  await saveCoachRecord('chat', history);
  state.chat = history;
  renderChat();
}

async function setDecision(value) {
  const decisions = { ...state.decisions, [dayKey()]: value };
  await saveCoachRecord('decisions', decisions);
  state.decisions = decisions;
}

function openProfile(showRestrictions = false) {
  const form = byId('profile-form');
  for (const name of ['goal', 'workoutDays', 'age', 'height', 'weight', 'equation', 'activity', 'calorieOverride', 'restrictionNotes']) {
    form.elements.namedItem(name).value = state.profile[name];
  }
  form.elements.namedItem('paused').checked = state.profile.paused;
  byId('movement-choices').replaceChildren(...Object.entries(movementGroups).map(([name, label]) => {
    const row = make('label', null, 'checkbox');
    const check = make('input');
    check.type = 'checkbox';
    check.name = 'blockedGroups';
    check.value = name;
    check.checked = state.profile.blockedGroups.includes(name);
    row.append(check, document.createTextNode(label));
    return row;
  }));
  byId('restrictions-section').open = showRestrictions;
  byId('profile-dialog').showModal();
}

function editable(label, name, value, options = {}) {
  const field = make('label', label);
  const input = make('input');
  input.name = name;
  input.value = value ?? '';
  Object.assign(input, options);
  field.append(input);
  return field;
}

function mealDraft(text, estimate = null, photo = null) {
  const label = text.trim()
    .replace(/^(?:i\s+(?:ate|had|drank|am eating)|log (?:my|a) meal)\s*/i, '')
    .replace(/\s*[,;(]\s*(?:about\s+)?\d[\d,.]*\s*(?:kcal|calories?|cals?)\b.*$/i, '').slice(0, 120);
  const values = nutritionLookups(text);
  return {
    kind: 'meal',
    label: estimate?.label || label || (photo ? 'Meal from photo' : 'Meal'),
    calories: estimate?.calories ?? values.calories,
    protein: estimate?.protein ?? values.protein,
    carbs: estimate?.carbs ?? values.carbs,
    fat: estimate?.fat ?? values.fat,
    estimated: Boolean(estimate),
    assumption: estimate?.assumption ?? '',
    photoUrl: photo ? URL.createObjectURL(photo) : null,
    photoNote: photo ? text : '',
  };
}

function renderPhotoHandoff(draft) {
  const section = make('section', null, 'photo-handoff');
  const actions = make('div', null, 'photo-handoff-actions');
  const status = make('p');
  status.setAttribute('role', 'status');
  const instructions = make('p', 'Paste the prompt into your chat, add the photo, then paste the reply here.');
  const prompt = mealPhotoPrompt(draft.photoNote);
  const copyPrompt = make('button', 'Copy prompt', 'secondary-button');
  copyPrompt.type = 'button';
  const copyPhoto = make('button', 'Copy photo', 'secondary-button');
  copyPhoto.type = 'button';
  const viewPrompt = make('details');
  const promptText = make('textarea');
  promptText.readOnly = true;
  promptText.rows = 4;
  promptText.value = prompt;
  promptText.setAttribute('aria-label', 'Meal estimate prompt');
  viewPrompt.append(make('summary', 'View prompt'), promptText);

  copyPrompt.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      status.textContent = 'Prompt copied.';
    } catch {
      viewPrompt.open = true;
      promptText.select();
      status.textContent = 'Copy the selected prompt.';
    }
  });
  copyPhoto.addEventListener('click', async () => {
    try {
      const png = fetch(draft.photoUrl).then((response) => response.blob())
        .then((blob) => resizePhoto(blob, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      status.textContent = 'Photo copied. Paste it into your chat.';
    } catch {
      status.textContent = 'Attach the original photo in your chat.';
    }
  });

  actions.append(copyPrompt);
  if (navigator.clipboard?.write && typeof ClipboardItem === 'function') actions.append(copyPhoto);
  for (const [name, url] of [['ChatGPT', 'https://chatgpt.com/'], ['Claude', 'https://claude.ai/new']]) {
    const link = make('a', 'Open ' + name, 'text-button');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    actions.append(link);
  }

  const inputLabel = make('label', 'Paste chat estimate');
  const input = make('textarea');
  input.rows = 2;
  input.maxLength = 8000;
  input.placeholder = 'Paste the JSON reply here';
  inputLabel.append(input);
  const load = make('button', 'Load estimate', 'secondary-button');
  load.type = 'button';
  load.addEventListener('click', () => {
    try {
      const estimate = readMealEstimate(input.value);
      state.draft = { ...draft, ...estimate, label: estimate.label || draft.label, estimated: true };
      renderDraft();
      byId('review-fields').querySelector('[name="calories"]').focus();
    } catch (error) {
      status.textContent = error.message;
      input.focus();
    }
  });
  section.append(make('h4', 'Estimate in your own chat'), instructions, actions, viewPrompt, inputLabel, load, status);
  return section;
}

function renderDraft() {
  const { draft } = state;
  const panel = byId('review-panel');
  panel.hidden = !draft;
  if (!draft) return;
  const fields = byId('review-fields');
  fields.replaceChildren();
  const isMeal = draft.kind === 'meal';
  byId('review-title').textContent = isMeal ? 'Review meal' : 'Review workout';
  byId('confirm-review').textContent = isMeal ? 'Save meal' : 'Save workout';
  if (isMeal) {
    byId('review-detail').textContent = draft.estimated
      ? 'Photo estimate. Check the portions before saving. ' + draft.assumption
      : 'Check the entry before saving. Leave any unknown numbers blank.';
    if (draft.photoUrl) {
      const preview = make('img', null, 'review-photo');
      preview.src = draft.photoUrl;
      preview.alt = 'Attached meal for this estimate';
      fields.append(preview);
      if (!draft.estimated && !state.provider) fields.append(renderPhotoHandoff(draft));
    }
    fields.append(editable('Meal', 'label', draft.label, { required: true, maxLength: 120 }));
    const grid = make('div', null, 'review-grid');
    for (const [key, label] of [['calories', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)']]) {
      grid.append(editable(label, key, draft[key], {
        type: 'number', min: 0, max: key === 'calories' ? 10000 : 1500, step: '.1', placeholder: 'Unknown',
      }));
    }
    fields.append(grid);
    return;
  }

  byId('review-detail').textContent = draft.sets.length
    ? 'Check the sets I recognized. I’ll save your original workout note too.'
    : 'I couldn’t find complete set numbers. Save this as a workout note, or add a set.';
  const entries = make('div', null, 'review-sets');
  for (const [index, entry] of draft.sets.entries()) {
    const row = make('div', null, 'review-set');
    const units = make('label', 'Unit');
    const select = make('select');
    select.name = 'unit';
    for (const unit of ['kg', 'lb']) {
      const option = make('option', unit);
      option.value = unit;
      option.selected = entry.unit === unit;
      select.append(option);
    }
    units.append(select);
    const remove = make('button', 'Remove', 'text-button');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      captureWorkoutDraft();
      draft.sets.splice(index, 1);
      renderDraft();
    });
    row.append(
      editable('Exercise', 'exercise', entry.exercise, { required: true, maxLength: 80 }),
      editable('Weight', 'weight', entry.weight, { type: 'number', min: 0, max: 9999, step: '.01', required: true }),
      units,
      editable('Reps', 'reps', entry.reps, { type: 'number', min: 1, max: 999, step: 1, required: true }),
      remove,
    );
    entries.append(row);
  }
  const add = make('button', '+ Add set', 'text-button');
  add.type = 'button';
  add.addEventListener('click', () => {
    captureWorkoutDraft();
    if (draft.sets.length >= 40) return;
    draft.sets.push({ exercise: '', weight: '', unit: 'kg', reps: '' });
    renderDraft();
    fields.querySelectorAll('[name="exercise"]')[draft.sets.length - 1].focus();
  });
  fields.append(entries, add);
}

function captureWorkoutDraft() {
  const data = new FormData(byId('review-form'));
  const weights = data.getAll('weight');
  const units = data.getAll('unit');
  const reps = data.getAll('reps');
  state.draft.sets = data.getAll('exercise').map((exercise, index) => ({
    exercise, weight: weights[index], unit: units[index], reps: reps[index],
  }));
}

function discardDraft() {
  if (state.draft?.photoUrl) URL.revokeObjectURL(state.draft.photoUrl);
  state.draft = null;
  renderDraft();
}

function showToday() {
  const today = plan();
  if (today.type !== 'train') return today.detail;
  return today.title + ' for today\n\n'
    + today.exercises.map((move) => move.name + ' · ' + move.sets + ' sets of ' + move.reps).join('\n')
    + '\n\n' + today.detail;
}

function nutritionReply(showMeals = false) {
  const target = calorieTarget(state.profile);
  const meals = todayMeals();
  const count = totals(meals).calories;
  const intake = count == null ? 'You haven’t logged any calories today.' : 'You’ve logged about ' + format.format(count) + ' kcal today.';
  const targetText = target
    ? target.label + ': ' + format.format(target.calories) + ' kcal per day.'
    : 'Add the details in Profile for a starting calorie estimate, or tell me your own target.';
  const items = showMeals && meals.length ? '\n\n' + meals.slice(0, 8).map((meal) => meal.label
    + (meal.calories != null ? ' · ' + mealValue(meal.calories, ' kcal') : '')).join('\n') : '';
  return targetText + ' ' + intake + items;
}

function workoutReply() {
  const days = [
    ...state.sets.map((entry) => dayKey(new Date(entry.loggedAt))),
    ...state.sessions.map((entry) => entry.day),
  ].sort();
  const latest = days.at(-1);
  if (!latest) return 'You haven’t logged a workout yet. Tell me what you did when you get back.';
  const sets = state.sets.filter((entry) => dayKey(new Date(entry.loggedAt)) === latest);
  const exerciseNames = [...new Set(sets.map((entry) => entry.exercise))];
  const notes = state.sessions.filter((entry) => entry.day === latest).map((entry) => entry.note);
  return 'Last workout · ' + latest + '\n\n' + (exerciseNames.length
    ? exerciseNames.map((name) => name + ': ' + sets.filter((entry) => entry.exercise === name)
      .map((entry) => weightLabel(entry) + ' × ' + entry.reps).join(', ')).join('\n')
    : notes.join('\n')).slice(0, 1400);
}

async function api(path, data) {
  const options = data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  };
  const response = await fetch('./api/' + path, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.message ?? 'The provider request failed.');
  return payload;
}

async function resizePhoto(photo, type = 'image/jpeg') {
  const bitmap = await createImageBitmap(photo);
  try {
    const factor = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * factor));
    canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (type === 'image/png') {
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not copy the photo.')), type);
      });
    }
    return canvas.toDataURL(type, .78);
  } finally {
    bitmap.close();
  }
}

async function respond(text, photo) {
  if (photo) {
    let estimation = null;
    if (state.provider) {
      try {
        const image = await resizePhoto(photo);
        estimation = await api('meal-photo', { image, note: text });
      } catch (error) {
        state.draft = mealDraft(text, null, photo);
        return 'I couldn’t estimate that photo. ' + error.message + ' You can still add a meal estimate below.';
      }
    }
    state.draft = mealDraft(text, estimation, photo);
    return estimation
      ? 'Here’s a rough estimate from the photo. Review the amounts and correct anything I guessed before you save.'
      : 'Your photo is attached. Bring an estimate from your ChatGPT or Claude chat, or enter the calories yourself.';
  }
  switch (classify(text)) {
    case 'today':
      return showToday();
    case 'rest':
      await setDecision('rest');
      return 'I’ve marked today as a rest day. Your next workout stays in the rotation.';
    case 'workout':
      state.draft = { kind: 'workout', sets: workoutSets(text), note: text };
      return state.draft.sets.length
        ? 'I pulled out ' + state.draft.sets.length + ' ' + (state.draft.sets.length === 1 ? 'set' : 'sets') + '. Review the entries below and save them when they match.'
        : 'I can save this as a workout note. To log sets, try “Bench press 60 kg × 8” or add them below.';
    case 'meal':
      state.draft = mealDraft(text);
      return 'Here’s the meal I picked up from your message. Fill in any numbers you know, then save it to today.';
    case 'nutrition':
      return nutritionReply(true);
    case 'workout-summary':
      return workoutReply();
    case 'ambiguous-calories':
      return 'Is that a meal entry or your daily calorie target? Try “I ate a meal, 500 calories” or “Set my daily target to 2,300 calories.”';
    case 'calorie-target': {
      const { calories } = nutritionLookups(text);
      if (!Number.isInteger(calories) || calories < 1200 || calories > 7000) {
        return 'Enter an adult calorie target between 1,200 and 7,000 kcal. If you need a plan outside that range, use a target set with a qualified professional.';
      }
      await remember({ calorieOverride: calories });
      return 'I’ll remember your target of ' + format.format(calories) + ' kcal per day.';
    }
    case 'restriction':
      await remember(restrictionsFromMessage(text, state.profile));
      return 'I’ve saved that restriction and paused workout suggestions. In Profile you can confirm the specific movement limits and resume only when you know what activity is appropriate for you.';
    case 'profile': {
      const update = profileFromMessage(text);
      if (!Object.keys(update).length) return 'Tell me whether you want a lean build, more strength, or to maintain. You can add your schedule and limits in Profile too.';
      await remember(update);
      const goal = goals[state.profile.goal];
      return (goal ? 'I’ll remember your goal of ' + goal.toLowerCase() + ' and '
        + state.profile.workoutDays + ' workouts a week. Ask me on a gym day and I’ll give you that day’s session.'
        : 'I’ve saved those profile details. Tell me your goal to plan workouts around it.')
        + (calorieTarget(state.profile) ? ' ' + nutritionReply() : ' Add your details in Profile for a starting calorie estimate.');
    }
    default:
      return 'Tell me your goal, ask what to train today, or describe a meal or workout to log. For workout sets, you can write “Squat 80 kg × 5”.';
  }
}

async function send(text, photo = null) {
  if (!state.ready || state.busy || (!text && !photo)) return;
  if (state.draft) {
    byId('composer-status').textContent = 'Save or discard the current draft before sending a new message.';
    return;
  }
  state.busy = true;
  byId('send-message').disabled = true;
  byId('composer-status').textContent = photo && state.provider ? 'Estimating your meal…' : 'Working…';
  try {
    await appendMessages({ role: 'user', text: [text, photo ? 'Meal photo attached' : ''].filter(Boolean).join('\n') });
    const reply = await respond(text, photo);
    await appendMessages({ role: 'coach', text: reply });
    renderDraft();
  } catch {
    byId('coach-error').textContent = 'The coach couldn’t save this update. Reload and try again.';
    byId('coach-error').hidden = false;
  } finally {
    state.busy = false;
    render();
  }
}

function resetPhoto() {
  state.photo = null;
  if (byId('meal-preview').src.startsWith('blob:')) URL.revokeObjectURL(byId('meal-preview').src);
  byId('meal-preview').removeAttribute('src');
  byId('meal-photo').value = '';
  byId('photo-preview').hidden = true;
}

function numeric(data, key) {
  const value = data.get(key);
  return value === '' ? null : Number(value);
}

byId('review-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.draft || state.busy) return;
  const data = new FormData(event.currentTarget);
  state.busy = true;
  byId('confirm-review').disabled = true;
  try {
    const now = new Date();
    if (state.draft.kind === 'meal') {
      const label = data.get('label').trim();
      if (!label) {
        event.currentTarget.elements.label.focus();
        return;
      }
      const item = {
        label, day: state.draft.day ?? dayKey(now), loggedAt: state.draft.loggedAt ?? now.getTime(),
        calories: numeric(data, 'calories'), protein: numeric(data, 'protein'),
        carbs: numeric(data, 'carbs'), fat: numeric(data, 'fat'), estimated: state.draft.estimated,
        assumption: state.draft.assumption,
      };
      const id = state.draft.id;
      if (id) {
        await updateMeal({ ...item, id });
      } else {
        await saveMeal(item);
      }
      discardDraft();
      state.meals = await listMeals();
      await appendMessages({
        role: 'coach',
        text: (id ? 'Updated ' : 'Saved ') + label + '. ' + nutritionReply(),
      });
    } else {
      captureWorkoutDraft();
      const sets = state.draft.sets.map((set) => ({
        exercise: set.exercise.trim(), weight: Number(set.weight), reps: Number(set.reps), unit: set.unit,
        loggedAt: now.getTime(),
      }));
      if (sets.some((set) => !set.exercise)) {
        byId('review-detail').textContent = 'Enter an exercise name for each set.';
        return;
      }
      await saveSession({ day: dayKey(now), loggedAt: now.getTime(), kind: 'workout', note: state.draft.note }, sets);
      discardDraft();
      [state.sets, state.sessions] = await Promise.all([listSets(), listSessions()]);
      await appendMessages({
        role: 'coach',
        text: sets.length
          ? 'Saved ' + sets.length + ' ' + (sets.length === 1 ? 'set' : 'sets') + ' and marked today’s workout complete.'
          : 'Saved the workout note and marked today’s workout complete.',
      });
    }
  } catch {
    byId('coach-error').textContent = 'The log couldn’t be updated. Reload to check whether your entry was saved.';
    byId('coach-error').hidden = false;
  } finally {
    state.busy = false;
    byId('confirm-review').disabled = false;
    render();
  }
});

byId('cancel-review').addEventListener('click', () => {
  if (state.busy) return;
  discardDraft();
  byId('message').focus();
});
byId('chat-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!state.ready || state.busy) return;
  const input = byId('message');
  const text = input.value.trim();
  const photo = state.photo;
  if (!state.draft) {
    input.value = '';
    resetPhoto();
  }
  send(text, photo);
});
byId('meal-photo').addEventListener('change', (event) => {
  const [photo] = event.currentTarget.files;
  resetPhoto();
  if (!photo) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 12_000_000) {
    byId('composer-status').textContent = 'Choose a JPEG, PNG, or WebP photo under 12 MB.';
    return;
  }
  state.photo = photo;
  byId('meal-preview').src = URL.createObjectURL(photo);
  byId('photo-name').textContent = photo.name;
  byId('photo-preview').hidden = false;
});
byId('remove-photo').addEventListener('click', resetPhoto);
byId('open-history').addEventListener('click', openHistory);
byId('open-profile').addEventListener('click', () => openProfile());
byId('edit-memory').addEventListener('click', () => openProfile(Boolean(state.profile.restrictionNotes)));
byId('open-provider').addEventListener('click', () => byId('provider-dialog').showModal());
byId('clear-chat').addEventListener('click', async () => {
  if (state.busy) return;
  await saveCoachRecord('chat', []);
  state.chat = [];
  renderChat();
});
byId('resume-training').addEventListener('click', async () => {
  if (state.busy) return;
  await setDecision(null);
  await appendMessages({ role: 'coach', text: showToday() });
  render();
});
for (const button of document.querySelectorAll('[data-prompt]')) {
  button.addEventListener('click', () => send(button.dataset.prompt));
}
for (const button of document.querySelectorAll('[data-fill]')) {
  button.addEventListener('click', () => {
    byId('message').value = button.dataset.fill;
    byId('message').focus();
    byId('message').setSelectionRange(byId('message').value.length, byId('message').value.length);
  });
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => byId(button.dataset.close).close());
}

byId('profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const blockedGroups = data.getAll('blockedGroups');
  const restrictionNotes = data.get('restrictionNotes').trim();
  try {
    await remember({
      ...Object.fromEntries(data),
      workoutDays: Number(data.get('workoutDays')),
      paused: data.has('paused') || Boolean(restrictionNotes && !blockedGroups.length),
      blockedGroups,
      restrictionNotes,
    });
    byId('profile-dialog').close();
    await appendMessages({ role: 'coach', text: 'Your profile is updated. ' + nutritionReply() });
    render();
  } catch {
    byId('coach-error').textContent = 'I couldn’t save your profile. Check browser storage and try again.';
    byId('coach-error').hidden = false;
  }
});

function showProviderStatus() {
  byId('provider-form').hidden = !state.localServer;
  byId('provider-docs').hidden = state.localServer;
  byId('provider-help').hidden = state.localServer;
  byId('disconnect-provider').hidden = !state.provider;
  byId('provider-status').textContent = state.provider ? providerName[state.provider] + ' connected.' : '';
}

byId('provider-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    ({ provider: state.provider } = await api('provider', Object.fromEntries(data)));
    form.elements.apiKey.value = '';
    showProviderStatus();
    render();
  } catch (error) {
    byId('provider-status').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
byId('disconnect-provider').addEventListener('click', async () => {
  try {
    await api('provider', { disconnect: true });
    state.provider = null;
    showProviderStatus();
    render();
  } catch (error) {
    byId('provider-status').textContent = error.message;
  }
});

if (location.hash === '#workout' || location.hash === '#history') {
  location.replace('./workout.html' + location.hash);
} else {
  renderChat();
  render();
  try {
    const [records, sets, meals, sessions] = await Promise.all([
      listCoachRecords(), listSets(), listMeals(), listSessions(),
    ]);
    const saved = Object.fromEntries(records.map(({ key, value }) => [key, value]));
    Object.assign(state, { sets, meals, sessions });
    state.profile = { ...defaultProfile, ...saved.profile };
    state.chat = saved.chat ?? [];
    state.decisions = saved.decisions ?? {};
    state.ready = true;
    renderChat();
    render();
  } catch {
    byId('coach-error').textContent = 'This browser couldn’t open your saved coach data. Allow site storage and reload.';
    byId('coach-error').hidden = false;
  }
  if (loopback) {
    try {
      ({ provider: state.provider } = await api('status'));
      state.localServer = true;
    } catch {
      // The static desktop preview still supports typed logs and manual meal estimates.
    }
    showProviderStatus();
    render();
  }
}
