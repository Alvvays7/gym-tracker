import {
  deleteMeal, listCoachRecords, listMeals, listSessions, listSets, saveCoachRecord, saveCoachRecords, saveMeal, saveSession, updateMeal,
} from './storage.js';
import {
  calorieSteps, careNotes, continueIntake, emptyIntake, equipmentNames, habitHistory, milestoneDates, needsCare, planLines, proposeGoal, readPlan, saysWhat, suggestedMilestones, updateGoal,
} from './plugin/lib/goal.js';
import {
  applyChanges, asksCheckIn, daysUntilCheckIn, emptyCheckIns, feelings, finishCheckIn, mentionsPain, readChanges, recordedGoalProgress, reviewWeek, suggestChanges,
} from './plugin/lib/check-in.js';
import { addNotes, coachRequest } from './coach-ai.js';
import {
  allowedMoves, calorieTarget, dayKey, defaultProfile, movementGroups, planToday, proteinTarget, withCoachSession,
} from './plugin/lib/planner.js';
import { classify, isQuestion, nutritionLookups, profileFromMessage, restrictionsFromMessage, workoutSets } from './coach-input.js';
import {
  createFood, foodTotals, foodValue, hasSavedMeal, nutrients, plainFoods, portions, reusableMeal, scaleFoods,
  setFoodValue, withSavedMeal, withoutSavedMeal,
} from './plugin/lib/meal-foods.js';
import { mealPhotoPrompt, mealTextPrompt, readMealEstimate } from './photo-handoff.js';
import {
  carryWeight, completedSets, createExercise, createWorkout, improvements, isComplete, mergeSession, workoutNote,
} from './plugin/lib/workout-log.js';
import { convert, emptyWeights, isBodyWeight, progressSummary, withWeight, withoutWeight } from './plugin/lib/progress.js';
import { createProgress } from './progress-view.js';
import { createScanner } from './barcode-view.js';
import { photoProviders, readApiKey, requestCoachReply, requestMealEstimate } from './photo-provider.js';

const byId = (id) => document.getElementById(id);
const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const loopback = ['localhost', '127.0.0.1'].includes(location.hostname);
const localProviders = ['openai', 'gemini'];
const welcome = { role: 'coach', text: 'Hi, I’m your coach. What do you want to change? Say it however you like. If you’re not sure, that’s fine. Tell me what’s been bothering you and we’ll work it out together.' };
const state = {
  profile: { ...defaultProfile },
  goalProgress: {}, goalProgressSaving: false,
  goalFollowUp: null,
  sets: [], meals: [], savedMeals: [], sessions: [], chat: [], decisions: {},
  provider: null, apiKey: null, aiCoach: false, coachSession: null, workout: null, weights: emptyWeights, intake: null, proposal: null, checkIns: emptyCheckIns, localServer: false, ready: false, busy: false, draft: null, photo: null,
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
  const { profile, sets } = state;
  const decision = state.decisions[dayKey()];
  return withCoachSession(planToday(profile, sets, state.sessions, decision), state.coachSession, { profile, sets, decision });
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
  const training = state.workout?.day === dayKey();
  byId('start-workout').hidden = !state.workout && today.type !== 'train';
  byId('start-workout').disabled = !state.ready;
  byId('start-workout').textContent = state.workout ? 'Back to your workout' : 'Start workout';
  byId('plan-status').textContent = training ? 'In progress' : {
    setup: 'Get started', train: 'Training', rest: 'Rest', completed: 'Logged', hold: 'Paused',
  }[today.type];
  byId('training-count').hidden = !state.profile.goal;
  byId('training-count').textContent = today.completed + ' of ' + today.weeklyGoal + ' sessions this week';
  byId('resume-training').hidden = state.decisions[dayKey()] !== 'rest' || state.profile.paused;
  byId('plan-rows').hidden = !today.exercises.length;
  byId('plan-rows').replaceChildren(...today.exercises.map((entry) => {
    const row = make('li');
    row.append(make('strong', entry.name), make('span', entry.sets + ' × ' + entry.reps + (entry.weight ? ' · ' + entry.weight : '')));
    if (entry.note) row.append(make('small', entry.note));
    if (entry.previous) row.append(make('small', 'Last logged: ' + weightLabel(entry.previous) + ' × ' + entry.previous.reps));
    return row;
  }));
}

function storeWorkout() {
  return saveCoachRecord('active-workout', state.workout).catch(() => {
    byId('live-status').textContent = 'This browser couldn’t save your last change. Keep this page open and try again.';
  });
}

function isBlocked(name) {
  return state.profile.paused || !allowedMoves([{ name }], state.profile.blockedGroups).allowed.length;
}

function setsLeft() {
  return state.workout.exercises.filter(({ name }) => !isBlocked(name))
    .reduce((count, { sets }) => count + sets.filter((set) => !set.done).length, 0);
}

function renderWorkoutCount() {
  const sets = state.workout.exercises.flatMap((exercise) => exercise.sets);
  byId('live-count').textContent = sets.filter((set) => set.done).length + ' of ' + sets.length + ' sets done';
}

function renderWorkout() {
  const { workout } = state;
  byId('live-workout').hidden = !workout;
  if (!workout) return;
  byId('live-heading').textContent = workout.title;
  const notices = [
    workout.day === dayKey() ? '' : 'You started this workout on ' + workout.day + '. It will be saved to that day.',
    state.profile.paused ? 'Training is paused because of a limit you told me about. You can finish and save the sets you already did.' : '',
  ].filter(Boolean);
  byId('live-notice').hidden = !notices.length;
  byId('live-notice').textContent = notices.join(' ');
  byId('live-exercises').replaceChildren(...workout.exercises.map(renderExercise));
  byId('exercise-names').replaceChildren(...[...new Set(state.sets.map((set) => set.exercise))].sort().map((name) => {
    const option = make('option');
    option.value = name;
    return option;
  }));
  byId('live-add').elements.exercise.disabled = state.profile.paused;
  renderWorkoutCount();
}

function renderExercise(exercise) {
  const blocked = isBlocked(exercise.name);
  const card = make('section', null, 'live-exercise');
  card.setAttribute('aria-label', exercise.name);
  card.append(make('h3', exercise.name));
  if (exercise.target) card.append(make('p', 'Target: ' + exercise.target));
  if (exercise.last.length) {
    card.append(make('p', 'Last time: ' + exercise.last.map((set) => weightLabel(set) + ' × ' + set.reps).join(', ')));
  }
  if (exercise.note) card.append(make('p', exercise.note));
  if (blocked && !state.profile.paused) card.append(make('p', 'Off because of your saved limits.', 'live-blocked'));

  const heading = make('div', null, 'live-set live-set-heading');
  const unit = make('select');
  unit.setAttribute('aria-label', 'Weight unit');
  for (const name of ['kg', 'lb']) unit.append(make('option', name));
  unit.value = exercise.unit;
  unit.addEventListener('change', () => {
    exercise.unit = unit.value;
    storeWorkout();
  });
  heading.append(make('span', 'Done'), make('span', 'Set'), unit, make('span', 'Reps'));
  card.append(heading);

  const weightInputs = [];
  exercise.sets.forEach((set, index) => {
    const row = make('div', null, 'live-set');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Set ' + (index + 1));
    const tick = make('input');
    tick.type = 'checkbox';
    tick.setAttribute('aria-label', 'Done');
    const numberInput = (key, label, options) => {
      const input = make('input');
      Object.assign(input, { type: 'number', min: 0, step: 'any', value: set[key], ...options });
      input.setAttribute('aria-label', label);
      input.disabled = blocked && !set.done;
      input.addEventListener('focus', () => input.select());
      input.addEventListener('input', () => {
        set[key] = input.value === '' ? '' : Number(input.value);
        // A set only counts while its numbers are usable.
        if (set.done && !isComplete(set)) set.done = null;
        showDone();
        storeWorkout();
      });
      return input;
    };
    const weight = numberInput('weight', 'Weight', { max: 9999, inputMode: 'decimal' });
    const reps = numberInput('reps', 'Reps', { min: 1, max: 999, step: 1, inputMode: 'numeric' });
    let before;
    weight.addEventListener('focus', () => { before = set.weight; });
    weight.addEventListener('change', () => {
      if (set.weight === '') return;
      carryWeight(exercise, index, before);
      before = set.weight;
      weightInputs.forEach((input, position) => { input.value = exercise.sets[position].weight; });
      storeWorkout();
    });
    weightInputs.push(weight);
    const showDone = () => {
      tick.checked = Boolean(set.done);
      tick.disabled = blocked && !set.done;
      row.classList.toggle('done', Boolean(set.done));
      renderWorkoutCount();
    };
    tick.addEventListener('change', () => {
      if (tick.checked && !isComplete(set)) {
        const missing = isComplete({ ...set, reps: 1 }) ? reps : weight;
        byId('live-status').textContent = missing === weight
          ? 'Enter the weight for ' + exercise.name + ' first. Use 0 for bodyweight.'
          : 'Enter the reps for ' + exercise.name + ' first, as a whole number.';
        showDone();
        missing.focus();
        return;
      }
      byId('live-status').textContent = '';
      set.done = tick.checked ? Date.now() : null;
      showDone();
      storeWorkout();
    });
    row.append(tick, make('span', String(index + 1)), weight, reps);
    card.append(row);
    tick.checked = Boolean(set.done);
    tick.disabled = blocked && !set.done;
    row.classList.toggle('done', Boolean(set.done));
  });

  const actions = make('div', null, 'live-actions');
  const change = (label, spoken, action) => {
    const button = make('button', label, 'text-button');
    button.type = 'button';
    button.setAttribute('aria-label', spoken + ' ' + exercise.name);
    button.addEventListener('click', () => {
      action();
      storeWorkout();
      renderWorkout();
    });
    actions.append(button);
  };
  if (!blocked && exercise.sets.length < 20) {
    change('+ Set', 'Add a set of', () => exercise.sets.push({ ...exercise.sets.at(-1), done: null }));
  }
  if (exercise.sets.length > 1 && !exercise.sets.at(-1).done) {
    change('− Set', 'Remove the last set of', () => exercise.sets.pop());
  }
  if (!exercise.sets.some((set) => set.done)) {
    change('Skip', 'Skip', () => state.workout.exercises.splice(state.workout.exercises.indexOf(exercise), 1));
  }
  card.append(actions);
  return card;
}

// Ask for a second tap before anything that is hard to take back.
function needsSecondTap(button, question) {
  const label = button.dataset.label ?? button.textContent;
  clearTimeout(Number(button.dataset.timer));
  const reset = () => {
    button.textContent = label;
    delete button.dataset.label;
  };
  if (button.dataset.label) {
    reset();
    return false;
  }
  button.dataset.label = label;
  button.textContent = question;
  button.dataset.timer = setTimeout(reset, 4000);
  return true;
}

function startWorkout() {
  if (!state.ready || state.busy) return;
  if (!state.workout) {
    const today = plan();
    if (today.type !== 'train') return;
    state.workout = createWorkout(today.title, today.exercises, state.sets);
    byId('live-status').textContent = '';
    storeWorkout();
    renderWorkout();
    render();
  }
  byId('live-workout').scrollIntoView({ block: 'start' });
  byId('live-heading').focus({ preventScroll: true });
}

async function finishWorkout() {
  const { workout } = state;
  if (!workout || state.busy) return;
  const completed = completedSets(workout);
  if (!completed.length) {
    byId('live-status').textContent = 'Tick at least one set first.';
    return;
  }
  const left = setsLeft();
  if (left && needsSecondTap(byId('finish-workout'), 'Finish with ' + left + (left === 1 ? ' set' : ' sets') + ' left?')) return;
  state.busy = true;
  try {
    const better = improvements(completed, state.sets);
    await saveSession({
      day: workout.day, loggedAt: Math.max(...completed.map((set) => set.loggedAt)), kind: 'workout',
      note: workoutNote(workout, completed),
    }, completed, true);
    state.workout = null;
    byId('live-status').textContent = '';
    renderWorkout();
    [state.sets, state.sessions] = await Promise.all([listSets(), listSessions()]);
    const count = new Set(completed.map((set) => set.exercise)).size;
    await appendMessages({
      role: 'coach',
      text: 'Workout saved: ' + completed.length + (completed.length === 1 ? ' set' : ' sets') + ' across '
        + count + (count === 1 ? ' exercise.' : ' exercises.')
        + (better.length ? '\n\nUp from last time: ' + better.join(', ') + '.' : ''),
    });
  } catch {
    byId('coach-error').textContent = 'The workout couldn’t be saved. Reload to check your log before trying again.';
    byId('coach-error').hidden = false;
  } finally {
    state.busy = false;
    render();
  }
}

function discardWorkout() {
  if (!state.workout || state.busy) return;
  const done = completedSets(state.workout).length;
  if (done && needsSecondTap(byId('discard-workout'), 'Lose ' + done + (done === 1 ? ' ticked set?' : ' ticked sets?'))) return;
  state.workout = null;
  storeWorkout();
  renderWorkout();
  render();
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
    ['Protein', total.protein, proteinTarget(state.profile)], ['Carbs', total.carbs], ['Fat', total.fat],
  ].map(([label, value, goal]) => label + ' ' + (goal ? format.format(value ?? 0) + ' / ' + goal + ' g' : mealValue(value, ' g'))).join('  ·  ');
  byId('meal-list').hidden = !meals.length;
  byId('meal-list').replaceChildren(...meals.slice(0, 4).map((meal) => {
    const row = make('li');
    row.append(make('strong', meal.label), make('span', mealValue(meal.calories, ' kcal')));
    if (meal.estimated) row.append(make('small', 'Estimate'));
    return row;
  }));
}

function renderSavedMeals() {
  byId('saved-meals').hidden = !state.savedMeals.length;
  byId('saved-meals-help').hidden = Boolean(state.savedMeals.length);
  byId('saved-meals').replaceChildren(...state.savedMeals.map((meal) => {
    const row = make('li');
    const log = make('button', state.justLogged === meal.label ? 'Logged' : 'Log', 'secondary-button');
    log.type = 'button';
    log.disabled = !state.ready || state.justLogged === meal.label;
    log.setAttribute('aria-label', log.textContent + ' ' + meal.label);
    log.addEventListener('click', () => logSavedMeal(meal));
    const remove = make('button', '×', 'text-button saved-remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove ' + meal.label + ' from saved meals');
    remove.addEventListener('click', () => removeSavedMeal(meal));
    row.append(make('strong', meal.label), make('span', mealValue(meal.calories, ' kcal')), log, remove);
    return row;
  }));
}

function showSavedStatus(text, undo) {
  const status = byId('saved-meals-status');
  status.replaceChildren(document.createTextNode(text));
  if (!undo) return;
  const button = make('button', 'Undo', 'text-button');
  button.type = 'button';
  button.addEventListener('click', () => savedMealAction(async () => {
    await undo();
    showSavedStatus('Undone.');
  }));
  status.append(' ', button);
}

async function savedMealAction(action) {
  if (!state.ready || state.busy) return;
  state.busy = true;
  try {
    await action();
  } catch {
    showSavedStatus('That didn’t work. Reload and try again.');
  } finally {
    state.busy = false;
    render();
  }
}

async function storeSavedMeals(meals) {
  await saveCoachRecord('saved-meals', meals);
  state.savedMeals = meals;
}

function logSavedMeal(meal) {
  return savedMealAction(async () => {
    const now = new Date();
    const id = await saveMeal({ ...reusableMeal(meal), day: dayKey(now), loggedAt: now.getTime() });
    state.meals = await listMeals();
    // Briefly turn the button off so a double tap logs one meal.
    state.justLogged = meal.label;
    setTimeout(() => {
      state.justLogged = null;
      renderSavedMeals();
    }, 1500);
    showSavedStatus('Logged ' + meal.label + ' for today.', async () => {
      await deleteMeal(id);
      state.justLogged = null;
      state.meals = await listMeals();
    });
  });
}

function removeSavedMeal(meal) {
  return savedMealAction(async () => {
    await storeSavedMeals(withoutSavedMeal(state.savedMeals, meal.label));
    showSavedStatus('Removed ' + meal.label + ' from saved meals.', () => (
      storeSavedMeals(withSavedMeal(state.savedMeals, meal))
    ));
  });
}

let habitDayTimer;

function renderMemory() {
  clearTimeout(habitDayTimer);
  const output = byId('memory-content');
  if (!state.profile.goal && !state.profile.restrictionNotes && !state.profile.calorieOverride && !state.profile.coachNotes) {
    output.replaceChildren(make('p', 'Tell me your goal or add training limits in Profile.'));
    return;
  }
  const goal = make('p');
  goal.append(make('strong', state.profile.goal || 'Goal not set'), document.createTextNode(
    ' · ' + state.profile.workoutDays + ' workouts/week',
  ));
  output.replaceChildren(goal);
  if (state.profile.goal) {
    const list = make('ul');
    list.append(...planLines(state.profile.plan, { habits: false }).map((line) => make('li', line)));
    output.append(list);
    renderGoalProgress(output);
  }
  if (state.profile.coachNotes) output.append(make('p', state.profile.coachNotes));
  if (state.profile.restrictionNotes) output.append(make('p', state.profile.restrictionNotes));
  if (state.profile.blockedGroups.length) {
    output.append(make('p', 'Avoid: ' + state.profile.blockedGroups.map((key) => movementGroups[key]).join(', ')));
  }
  if (state.profile.paused) output.append(make('p', 'Workout suggestions paused'));
}

function renderGoalProgress(output) {
  const { goal, plan: goalPlan, goalStarted } = state.profile;
  const day = dayKey();
  if (goalPlan.habits.length) {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    habitDayTimer = setTimeout(renderMemory, midnight.getTime() - Date.now());
  }
  const saved = state.goalProgress.goal === goal ? state.goalProgress : {};
  const groups = make('fieldset', null, 'goal-progress');
  groups.append(make('legend', 'Goal progress'));
  groups.disabled = state.goalProgressSaving;
  const status = make('p');
  status.setAttribute('role', 'status');

  function checklist(title, items, checked, key) {
    if (!items.length) return;
    groups.append(make('h3', title));
    for (const { label, id, due } of items) {
      const field = make('label');
      const input = make('input');
      input.type = 'checkbox';
      input.checked = checked.includes(id);
      input.addEventListener('change', async () => {
        if (key === 'habits' && day !== dayKey()) {
          renderMemory();
          return;
        }
        const latest = state.goalProgress.goal === goal ? state.goalProgress : {};
        const habitsByDay = habitHistory(latest);
        const previous = key === 'habits' ? habitsByDay[day] ?? [] : latest.milestones ?? [];
        const selected = input.checked ? [...previous, id] : previous.filter((item) => item !== id);
        const progress = {
          goal, habitsByDay,
          milestones: key === 'milestones' ? selected : latest.milestones ?? [],
        };
        if (key === 'habits') {
          if (selected.length) habitsByDay[day] = selected;
          else delete habitsByDay[day];
        }
        groups.disabled = state.goalProgressSaving = true;
        try {
          await saveCoachRecord('goal-progress', progress);
          state.goalProgress = progress;
          status.textContent = '';
        } catch {
          input.checked = !input.checked;
          status.textContent = 'Couldn’t save your progress. Try again.';
        } finally {
          state.goalProgressSaving = false;
          const current = byId('memory-content').querySelector('.goal-progress');
          if (current === groups) groups.disabled = false;
          else renderMemory();
        }
      });
      field.append(input, document.createTextNode(due ? label + ' · ' + due : label));
      const discuss = make('button', 'Talk about', 'text-button');
      discuss.type = 'button';
      discuss.setAttribute('aria-label', 'Talk about ' + (key === 'habits' ? 'habit ' : 'milestone ') + label);
      discuss.addEventListener('click', () => {
        if (state.busy || !state.ready) return;
        if (state.draft) {
          byId('composer-status').textContent = 'Save or discard the current draft before starting this follow-up.';
          byId('composer-status').scrollIntoView({ block: 'nearest' });
          return;
        }
        const followUp = { goal, key, label };
        send('Let’s talk about “' + label + '”.', null, followUp);
        byId('message').focus();
      });
      const row = make('div', null, 'goal-progress-row');
      row.append(field, discuss);
      groups.append(row);
    }
  }

  checklist('Today’s habits', goalPlan.habits.map((label) => ({ id: label, label })), habitHistory(saved)[day] ?? [], 'habits');
  if (goalPlan.by) {
    const milestones = milestoneDates(goalPlan, goalStarted).map(({ label, due }) => ({ label, due, id: label }));
    checklist('Milestones', milestones, saved.milestones ?? [], 'milestones');
    groups.append(make('p', 'Target date: ' + goalPlan.by));
  }
  if (goalPlan.habits.length || goalPlan.by) output.append(groups, status);
}

function openHistory() {
  const meals = [...state.meals].sort((first, second) => second.loggedAt - first.loggedAt);
  const mealHistory = meals.map(mealRow);
  const notes = [...state.sessions].sort((first, second) => second.loggedAt - first.loggedAt).map((session) => {
    const row = make('li');
    row.append(make('strong', session.day), make('small', session.note, 'history-note'));
    return row;
  });
  byId('meal-history').replaceChildren(...(mealHistory.length ? mealHistory : [make('li', 'No meals logged.')]));
  byId('workout-history').replaceChildren(...(notes.length ? notes : [make('li', 'No workout notes logged.')]));
  byId('history-dialog').showModal();
}

function mealRow(meal) {
  const row = make('li');
  const edit = make('button', 'Edit meal', 'text-button');
  edit.type = 'button';
  edit.addEventListener('click', () => {
    byId('history-dialog').close();
    goToCoach();
    if (state.draft || state.busy) {
      byId('composer-status').textContent = 'Finish the current entry before editing a meal.';
      return;
    }
    state.draft = { ...meal, kind: 'meal' };
    renderDraft();
    byId('review-fields').querySelector('input').focus();
  });
  const actions = make('span', null, 'meal-actions');
  const again = make('button', 'Log again', 'text-button');
  again.type = 'button';
  again.addEventListener('click', async () => {
    byId('history-dialog').close();
    goToCoach();
    await logSavedMeal(meal);
    byId('saved-meals-status').scrollIntoView({ block: 'nearest' });
  });
  const remove = make('button', 'Delete', 'text-button');
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Delete ' + meal.label + ' from ' + meal.day);
  const details = make('small', meal.day + ' · ' + mealValue(meal.calories, ' kcal'));
  remove.addEventListener('click', async () => {
    if (state.draft?.id === meal.id) {
      details.textContent = 'This meal is open for editing. Save or discard it first.';
      return;
    }
    remove.disabled = true;
    if (await changeMeals(() => deleteMeal(meal.id), details)) row.replaceWith(deletedRow(meal));
    else remove.disabled = false;
    byId('meal-history').querySelector('[data-undo="' + meal.id + '"]')?.focus();
  });
  actions.append(again, edit, remove);
  row.append(make('strong', meal.label), actions, details);
  return row;
}

// The deleted meal leaves an Undo in its place until History closes.
function deletedRow(meal) {
  const row = make('li', null, 'meal-deleted');
  const message = make('span', 'Deleted ' + meal.label + '.');
  const undo = make('button', 'Undo', 'text-button');
  undo.type = 'button';
  undo.dataset.undo = meal.id;
  undo.setAttribute('aria-label', 'Undo deleting ' + meal.label);
  undo.addEventListener('click', async () => {
    undo.disabled = true;
    if (await changeMeals(() => updateMeal(meal), message)) {
      const restored = mealRow(meal);
      row.replaceWith(restored);
      restored.querySelector('button').focus();
    } else undo.disabled = false;
  });
  row.append(message, undo);
  return row;
}

async function changeMeals(action, message) {
  try {
    await action();
    state.meals = await listMeals();
    // An older Undo under Saved meals may point at the same entry.
    showSavedStatus('');
    render();
    return true;
  } catch {
    message.textContent = 'That didn’t work. Reload and try again.';
    return false;
  }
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
  renderCheckIn();
  renderNutrition();
  renderSavedMeals();
  renderMemory();
  byId('send-message').disabled = !state.ready || state.busy;
  byId('composer-status').textContent = state.provider
    ? (state.aiCoach ? 'Your coach and meal estimates use ' : 'Meal estimates use ') + photoProviders[state.provider].name + '.'
    : 'Add your AI key in AI setup for real coaching and one-step meal estimates.';
  progress.render();
}

function setGoalFollowUp(followUp) {
  state.goalFollowUp = followUp;
  byId('goal-follow-up').hidden = !followUp;
  byId('goal-follow-up-label').textContent = followUp ? 'Talking about “' + followUp.label + '”' : '';
}

function goalFollowUpReply(text, followUp, opening) {
  const { goal, plan: goalPlan, goalStarted, workoutDays } = state.profile;
  const { key, label } = followUp;
  if (goal !== followUp.goal || !goalPlan?.[key].includes(label)) {
    setGoalFollowUp(null);
    return 'Choose a habit or milestone from your current Goal progress to continue.';
  }
  const name = '“' + label + '”';
  const { habits, milestones } = recordedGoalProgress(state.profile, state.goalProgress);
  let status;
  let question;
  if (key === 'habits') {
    const habit = habits.find((item) => item.label === label);
    const today = habit.checkedToday ? 'You’ve checked off ' + name + ' today.' : 'There’s no check-off for ' + name + ' today.';
    status = today + ' It’s recorded on ' + habit.daysCheckedLast7 + ' of the past 7 days.';
    question = habit.checkedToday ? 'What helped today, and what would you like to do next time?'
      : 'What would make this easier to start today?';
  } else {
    const { due } = milestoneDates(goalPlan, goalStarted).find((item) => item.label === label);
    const completed = milestones.completed.includes(label);
    if (completed) {
      status = 'You marked ' + name + ' complete.';
      question = 'What did you learn from reaching it, and what would you like to do next?';
    } else {
      const overdue = due < dayKey();
      status = name + ' is still open. Its due date ' + (overdue ? 'was ' : 'is ') + due + '.';
      question = overdue ? 'What got in the way, and what feels doable now?' : 'What’s one step toward it that feels doable?';
    }
  }
  if (opening) return status + '\n\n' + question;

  const replacement = text.match(/^change to\s+(.+)/is)?.[1].trim();
  if (replacement) {
    const plan = readPlan({ ...goalPlan, [key]: goalPlan[key].map((item) => item === label ? replacement : item) });
    const index = goalPlan[key].indexOf(label);
    if (plan[key].length !== goalPlan[key].length || plan[key][index] === label) {
      return 'What distinct wording would you like to try for ' + name + '?';
    }
    state.draft = { kind: 'goal', goal, plan, workoutDays };
    setGoalFollowUp(null);
    return 'Would you like to replace ' + name + ' with “' + plan[key][index]
      + '”? Previous check-offs stay with the original wording. Choose Use this plan to approve the change.';
  }
  if (/^(?:i (?:don’t|don't|do not) know|not sure|unsure|i’m stuck|i'm stuck)[.!?]*$/i.test(text)) {
    return 'Think of the last time you tried ' + name + '. What made it easier or harder to get started?';
  }
  if (/\b(?:change|replace|rename)\b/i.test(text) && /\b(?:habit|milestone|plan|it)\b/i.test(text)) {
    return 'What wording would you like for ' + name + '? Start your message with “Change to” to review it before saving.';
  }
  if (/^(?:i[’']ll|i (?:will|could|can|plan to|want to)|my next step)\b/i.test(text)) {
    return 'Your next step for ' + name + ', in your words: “' + text
      + '”\n\nWhat could remind you when it’s time to try it?';
  }
  return 'Thinking about ' + name + ', you said “' + text + '”\n\nWhat’s one thing you’d like to try?';
}

async function remember(update) {
  const profile = { ...state.profile, ...update };
  if (profile.foodHold && profile.plan?.calories) profile.plan = { ...profile.plan, calories: 0 };
  // Weekly check-ins only judge a calorie target from the day it started.
  const food = ({ plan: goalPlan, calorieOverride, foodHold }) => [goalPlan?.calories, calorieOverride, foodHold].join();
  if (food(profile) !== food(state.profile)) profile.foodSince = dayKey();
  // A new body weight in the profile is also today's weigh-in.
  const kg = Number(profile.weight);
  const weights = isBodyWeight(kg) && kg !== Number(state.profile.weight)
    ? { ...state.weights, entries: withWeight(state.weights.entries, dayKey(), kg) } : state.weights;
  await saveCoachRecords({ profile, 'body-weight': weights });
  Object.assign(state, { profile, weights });
  // A new limit has to reach a workout that is already open.
  renderWorkout();
}

// The newest weigh-in is the one Profile and the calorie estimate use.
async function storeWeights(entries) {
  try {
    const latest = entries.at(-1);
    const profile = latest && latest !== state.weights.entries.at(-1)
      ? { ...state.profile, weight: Number(latest.kg.toFixed(1)) } : state.profile;
    const weights = { ...state.weights, entries };
    await saveCoachRecords({ profile, 'body-weight': weights });
    Object.assign(state, { profile, weights });
    render();
    return true;
  } catch {
    byId('weight-status').textContent = 'This browser couldn’t save that change. Try again.';
    return false;
  }
}

const progress = createProgress({
  state,
  saveWeight: (day, kg) => storeWeights(withWeight(state.weights.entries, day, kg)),
  removeWeight: (day) => storeWeights(withoutWeight(state.weights.entries, day)),
  saveUnit: async (unit) => {
    state.weights = { ...state.weights, unit };
    await storeWeights(state.weights.entries);
  },
});

function showView() {
  const onProgress = location.hash === '#progress';
  byId('coach-view').hidden = onProgress;
  byId('progress-view').hidden = !onProgress;
  byId('nav-coach').toggleAttribute('aria-current', !onProgress);
  byId('nav-progress').toggleAttribute('aria-current', onProgress);
  for (const link of document.querySelectorAll('nav [aria-current]')) link.setAttribute('aria-current', 'page');
  document.title = (onProgress ? 'Progress' : 'Coach') + ' · Gym Tracker';
  progress.render();
}

function goToCoach() {
  if (location.hash === '#progress') location.hash = 'coach';
  showView();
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
  byId('profile-goal').textContent = state.profile.goal || 'Not set yet';
  byId('adjust-goal').hidden = !state.profile.goal;
  for (const name of ['workoutDays', 'age', 'height', 'weight', 'equation', 'activity', 'calorieOverride', 'restrictionNotes', 'coachNotes']) {
    form.elements.namedItem(name).value = state.profile[name];
  }
  form.elements.namedItem('paused').checked = state.profile.paused;
  form.elements.namedItem('foodHold').checked = state.profile.foodHold;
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
    items: estimate?.items,
    assumption: estimate?.assumption ?? '',
    photo,
    photoUrl: photo ? URL.createObjectURL(photo) : null,
    note: text,
  };
}

function renderHandoff(draft) {
  const section = make('section', null, 'photo-handoff');
  const actions = make('div', null, 'photo-handoff-actions');
  const status = make('p');
  status.setAttribute('role', 'status');
  const instructions = make('p', draft.photo
    ? 'Paste the prompt into your chat, add the photo, then paste the reply here.'
    : 'Paste the prompt into your chat, then paste the reply here.');
  const prompt = draft.photo ? mealPhotoPrompt(draft.note) : mealTextPrompt(draft.note);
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
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': resizePhoto(draft.photo, 'image/png') })]);
      status.textContent = 'Photo copied. Paste it into your chat.';
    } catch {
      status.textContent = 'Attach the original photo in your chat.';
    }
  });

  actions.append(copyPrompt);
  if (draft.photo && navigator.clipboard?.write && typeof ClipboardItem === 'function') actions.append(copyPhoto);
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
  input.maxLength = 20000;
  input.placeholder = 'Paste the JSON reply here';
  inputLabel.append(input);
  const load = make('button', 'Load estimate', 'secondary-button');
  load.type = 'button';
  load.addEventListener('click', () => {
    try {
      const estimate = readMealEstimate(input.value);
      state.draft = { ...draft, ...estimate, label: estimate.label || draft.label, estimated: true };
      renderDraft();
      byId('review-fields').querySelector('[name="calories"], .food-row input').focus();
    } catch (error) {
      status.textContent = error.message;
      input.focus();
    }
  });
  section.append(make('h4', 'Estimate in your own chat'), instructions, actions, viewPrompt, inputLabel, load, status);
  return section;
}

function renderKeep(draft) {
  const label = make('label', null, 'keep-meal');
  const input = make('input');
  input.type = 'checkbox';
  input.checked = Boolean(draft.keep);
  input.addEventListener('change', () => { draft.keep = input.checked; });
  label.append(input, document.createTextNode('Keep in saved meals for one-tap logging'));
  return label;
}

const nutrientLabels = { calories: 'kcal', protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };

function foodInput(label, value, options) {
  const field = make('label');
  const input = make('input');
  Object.assign(input, options);
  input.value = value ?? '';
  field.append(make('span', label), input);
  return { field, input };
}

function renderFoods(draft) {
  const section = make('section', null, 'foods');
  const total = make('p', null, 'food-total');
  total.setAttribute('role', 'status');
  const rows = make('div', null, 'food-rows');
  const refreshers = [];
  const refreshTotal = () => {
    const sum = foodTotals(draft.foods);
    total.replaceChildren(
      make('strong', mealValue(sum.calories, ' kcal')),
      document.createTextNode(' Protein ' + mealValue(sum.protein, ' g') + '  ·  Carbs '
        + mealValue(sum.carbs, ' g') + '  ·  Fat ' + mealValue(sum.fat, ' g')),
    );
  };

  for (const food of draft.foods) {
    const row = make('div', null, 'food-row');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', food.name || 'New food');
    const name = foodInput('Food', food.name, { required: true, maxLength: 80 });
    name.input.addEventListener('input', () => { food.name = name.input.value; });
    const amount = foodInput('Amount', null, { type: 'number', min: .01, max: 100000, step: 'any', required: true });
    amount.field.className = 'food-amount';
    amount.field.append(make('span', food.unit, 'food-unit'));
    const showAmount = () => { amount.input.value = Math.round(food.amount * 100) / 100; };
    const values = nutrients.map((key) => {
      const { field, input } = foodInput(nutrientLabels[key], null, {
        type: 'number', min: 0, max: 100000, step: 'any', placeholder: '—', required: key === 'calories',
      });
      input.addEventListener('input', () => {
        if (!input.validity.valid && input.value) return;
        setFoodValue(food, key, input.value === '' ? null : Number(input.value));
        refreshTotal();
      });
      return { field, show: () => { input.value = foodValue(food, key) ?? ''; } };
    });
    const showValues = () => values.forEach(({ show }) => show());
    amount.input.addEventListener('input', () => {
      // Keep the last usable amount while the field is empty or half typed.
      if (!amount.input.validity.valid) return;
      food.amount = Number(amount.input.value);
      showValues();
      refreshTotal();
    });
    const remove = make('button', '×', 'secondary-button food-remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove ' + (food.name || 'food'));
    remove.addEventListener('click', () => {
      draft.foods.splice(draft.foods.indexOf(food), 1);
      if (!draft.foods.length) for (const key of nutrients) draft[key] = null;
      redrawFoods();
      (byId('review-fields').querySelector('.food-add') ?? byId('review-fields').querySelector('input')).focus();
    });
    row.append(name.field, amount.field, ...values.map(({ field }) => field), remove);
    rows.append(row);
    const refresh = () => { showAmount(); showValues(); };
    refresh();
    refreshers.push(refresh);
  }

  const portionRow = make('div', null, 'portion-row');
  portionRow.setAttribute('role', 'group');
  portionRow.setAttribute('aria-label', 'How much of the meal you ate');
  portionRow.append(make('span', 'Portion'));
  const buttons = portions.map((portion) => {
    const button = make('button', portion + '×', 'secondary-button');
    button.type = 'button';
    button.addEventListener('click', () => {
      scaleFoods(draft.foods, portion / (draft.portion ?? 1));
      draft.portion = portion;
      refreshers.forEach((refresh) => refresh());
      refreshTotal();
      showPortion();
    });
    return button;
  });
  const showPortion = () => buttons.forEach((button, index) => {
    button.setAttribute('aria-pressed', String(portions[index] === (draft.portion ?? 1)));
  });
  showPortion();
  const add = make('button', '+ Add food', 'text-button food-add');
  add.type = 'button';
  add.addEventListener('click', () => {
    addFood(createFood(), 'input');
  });
  const scan = make('button', '+ Scan', 'text-button');
  scan.type = 'button';
  scan.setAttribute('aria-label', 'Scan another barcode into this meal');
  scan.addEventListener('click', openScanner);
  portionRow.append(...buttons, add, scan);
  refreshTotal();
  section.append(rows, portionRow, total, renderFix(draft));
  return section;
}

function renderFix(draft) {
  const section = make('div', null, 'food-fix');
  if (!state.provider) {
    const setup = make('button', 'Add your AI key to fix foods by typing', 'text-button');
    setup.type = 'button';
    setup.addEventListener('click', () => byId('provider-dialog').showModal());
    section.append(setup);
    return section;
  }
  const { field, input } = foodInput('Something wrong? Type the fix', draft.fixText, {
    maxLength: 300, placeholder: 'That was brown rice, not white',
  });
  const fix = make('button', 'Fix', 'secondary-button');
  fix.type = 'button';
  const undo = make('button', 'Undo', 'text-button');
  undo.type = 'button';
  undo.hidden = !draft.beforeFix;
  const status = make('p', draft.fixStatus);
  status.setAttribute('role', 'status');

  const submit = async () => {
    const text = input.value.trim();
    if (!text || draft.fixing) return;
    const form = byId('review-form');
    const before = {
      label: form.elements.label.value, foods: structuredClone(draft.foods), portion: draft.portion,
      assumption: draft.assumption, estimated: draft.estimated,
    };
    draft.fixing = true;
    draft.fixText = text;
    // Hold edits while the list is out for correction, but keep Discard available.
    byId('review-fields').inert = true;
    byId('confirm-review').disabled = true;
    status.textContent = 'Updating the foods…';
    try {
      const estimate = await askProvider({
        image: draft.photo ? await resizePhoto(draft.photo) : undefined,
        fix: { label: before.label, items: plainFoods(draft.foods).filter((food) => food.name), text },
      });
      Object.assign(draft, {
        label: estimate.label || before.label, foods: estimate.items.map(createFood), portion: 1,
        assumption: estimate.assumption, estimated: true,
        beforeFix: before, fixText: '', fixStatus: 'Updated. Check the foods before saving.',
      });
    } catch (error) {
      draft.label = before.label;
      draft.fixStatus = 'Nothing changed. ' + error.message;
    }
    draft.fixing = false;
    // The user may have discarded this meal, or opened another, while waiting.
    if (state.draft !== draft) return;
    renderDraft();
    byId('review-fields').querySelector('.food-fix input')?.focus();
  };
  fix.addEventListener('click', submit);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    submit();
  });
  undo.addEventListener('click', () => {
    Object.assign(draft, draft.beforeFix, { beforeFix: null, fixStatus: 'Put back the way it was.' });
    renderDraft();
    byId('review-fields').querySelector('.food-fix input').focus();
  });
  const row = make('div', null, 'food-fix-row');
  row.append(field, fix, undo);
  section.append(row, status);
  return section;
}

function addFood(food, field) {
  const { draft } = state;
  if (draft.foods.length >= 30) return;
  // The current amounts become the new 1x portion.
  draft.portion = 1;
  draft.foods.push(food);
  redrawFoods();
  byId('review-fields').querySelector('.food-row:last-child ' + field).focus();
}

function openScanner() {
  if (!state.ready || state.busy || state.draft?.fixing) return;
  if (state.draft && !state.draft.foods?.length) {
    byId('composer-status').textContent = 'Save or discard the current draft before scanning.';
    return;
  }
  scanner.open();
}

const labelHelp = 'Type the numbers from the label for the amount shown, then change the amount to what you had.';

const scanner = createScanner({
  async readLabel(photo) {
    if (!state.provider) return null;
    return askProvider({ label: true, image: await resizePhoto(photo, 'image/jpeg', 1800) });
  },
  onProduct({ name, food, link, complete, mismatch, sourceNote }) {
    const source = {
      link,
      text: sourceNote ?? (!complete ? 'This product has no calories listed. ' + labelHelp
        : mismatch ? 'The calories don’t match the protein, carbs, and fat listed. Check them against the label.'
          : 'Check the numbers against the label, then set how much you had.'),
    };
    if (state.draft?.foods?.length) {
      state.draft.source = source;
      addFood(food, '.food-amount input');
      return;
    }
    state.draft = { kind: 'meal', label: name, foods: [food], estimated: false, assumption: '', source };
    renderDraft();
    byId('review-panel').scrollIntoView({ block: 'nearest' });
    byId('review-fields').querySelector('.food-amount input').focus({ preventScroll: true });
  },
  onManual() {
    if (state.draft?.foods?.length) {
      addFood(createFood({ amount: 100, unit: 'g' }), 'input');
      return;
    }
    state.draft = {
      kind: 'meal', label: '', foods: [createFood({ amount: 100, unit: 'g' })], estimated: false, assumption: '',
      source: { text: labelHelp },
    };
    renderDraft();
    byId('review-fields').querySelector('input').focus();
  },
});

function redrawFoods() {
  // Rebuilding the form should not lose a meal name that was just typed.
  state.draft.label = byId('review-form').elements.label.value;
  renderDraft();
}

function renderDraft() {
  const { draft } = state;
  const panel = byId('review-panel');
  panel.hidden = !draft;
  byId('review-fields').inert = false;
  byId('confirm-review').disabled = false;
  if (!draft) return;
  const fields = byId('review-fields');
  fields.replaceChildren();
  if (draft.kind === 'goal') {
    renderGoalDraft(draft, fields);
    return;
  }
  if (draft.kind === 'check-in') {
    renderCheckInDraft(draft, fields);
    return;
  }
  if (draft.kind === 'session') {
    byId('review-title').textContent = 'Review today’s workout';
    byId('review-detail').textContent = 'Apply this suggestion to change today’s session.';
    byId('confirm-review').textContent = 'Use this workout';
    fields.append(make('h3', draft.session.title), make('ul'));
    const list = fields.lastElementChild;
    for (const exercise of draft.session.exercises) list.append(make('li', sessionLines([exercise])));
    return;
  }
  const isMeal = draft.kind === 'meal';
  byId('review-title').textContent = isMeal ? 'Review meal' : 'Review workout';
  byId('confirm-review').textContent = isMeal ? 'Save meal' : 'Save workout';
  if (isMeal) {
    byId('review-detail').textContent = draft.estimated
      ? (draft.photoUrl ? 'Photo estimate' : 'Estimate') + '. Check the portions before saving. ' + draft.assumption
      : draft.foods?.length ? '' : 'Check the entry before saving. Leave any unknown numbers blank.';
    if (draft.source) {
      byId('review-detail').append((draft.estimated ? ' ' : '') + draft.source.text);
      if (draft.source.link) {
        const link = make('a', 'Open Food Facts');
        Object.assign(link, { href: draft.source.link, target: '_blank', rel: 'noopener noreferrer' });
        byId('review-detail').append(' Data from ', link, '.');
      }
    }
    if (draft.photoUrl) {
      const preview = make('img', null, 'review-photo');
      preview.src = draft.photoUrl;
      preview.alt = 'Attached meal for this estimate';
      fields.append(preview);
    }
    // Offer the chat backup for a new meal that still has no calories.
    if (!draft.estimated && (draft.photo || (draft.note && draft.calories == null))) fields.append(renderHandoff(draft));
    fields.append(editable('Meal', 'label', draft.label, { required: true, maxLength: 120 }));
    if (draft.items?.length && !draft.foods) draft.foods = draft.items.map(createFood);
    if (draft.foods?.length) {
      fields.append(renderFoods(draft), renderKeep(draft));
      return;
    }
    const grid = make('div', null, 'review-grid');
    for (const [key, label] of [['calories', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)']]) {
      grid.append(editable(label, key, draft[key], {
        type: 'number', min: 0, max: key === 'calories' ? 10000 : 1500, step: '.1', placeholder: 'Unknown',
      }));
    }
    fields.append(grid, renderKeep(draft));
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
  // A goal waiting for a check comes back after a meal or workout is dealt with.
  state.draft = state.draft?.kind === 'goal' || !state.proposal ? null : { kind: 'goal', ...state.proposal };
  renderDraft();
}

function saveGoalChat(intake, proposal) {
  Object.assign(state, { intake, proposal });
  return saveCoachRecord('goal-chat', { intake, proposal });
}

function openGoal() {
  if (!state.ready || state.busy) return;
  goToCoach();
  if (state.draft && state.draft.kind !== 'goal') {
    byId('composer-status').textContent = 'Save or discard the current draft before changing your goal.';
    return;
  }
  const { goal, plan: goalPlan, workoutDays } = state.profile;
  setGoalFollowUp(null);
  state.draft ??= { kind: 'goal', goal, plan: goalPlan, workoutDays };
  renderDraft();
  byId('review-panel').scrollIntoView({ block: 'nearest' });
}

function chooser(label, name, options, value) {
  const field = make('label', label);
  const select = make('select');
  select.name = name;
  for (const [key, text] of options) {
    const option = make('option', text);
    option.value = key;
    select.append(option);
  }
  select.value = value;
  field.append(select);
  return field;
}

function calorieLabel(share) {
  return share ? Math.abs(share) + '% ' + (share < 0 ? 'less' : 'more') : 'Maintenance';
}

function renderGoalDraft(draft, fields) {
  const { plan: goalPlan } = draft;
  byId('review-title').textContent = 'Here’s what I understood';
  byId('confirm-review').textContent = 'Use this plan';
  byId('review-detail').textContent = [goalPlan.reason, 'Change anything below, or just tell me what I got wrong.'].filter(Boolean).join(' ');
  const section = make('section', null, 'goal-review');
  const grid = make('div', null, 'goal-fields');
  const count = (label, name, value, min, max, step = 1) => editable(label, name, value, { type: 'number', min, max, step, required: true });
  grid.append(
    count('Workouts a week', 'workoutDays', draft.workoutDays, 1, 7),
    count('Sets on main lifts', 'sets', goalPlan.sets, 1, 5),
    count('Reps, from', 'repsLow', goalPlan.reps[0], 1, 25),
    count('Reps, to', 'repsHigh', goalPlan.reps[1], 1, 30),
    count('Rest (seconds)', 'rest', goalPlan.rest, 30, 300, 15),
    chooser('Calories', 'calories', calorieSteps.map((share) => [share, calorieLabel(share)]), goalPlan.calories),
    chooser('Where you train', 'equipment', Object.entries(equipmentNames), goalPlan.equipment),
    chooser('Lifting experience', 'experience', [['new', 'New to it'], ['some', 'Some'], ['experienced', 'Experienced']], goalPlan.experience),
    editable('Extra focus', 'focus', goalPlan.focus.join(', '), { maxLength: 80, placeholder: 'shoulders, glutes' }),
  );
  grid.querySelector('[name=calories]').disabled = state.profile.foodHold;
  section.append(editable('Your goal', 'goal', draft.goal, { required: true, maxLength: 120 }), grid);
  const target = editable('Target date (optional)', 'by', goalPlan.by, { type: 'date' });
  const details = make('div', null, 'goal-fields');
  const milestones = goalPlan.by ? goalPlan.milestones ?? suggestedMilestones : suggestedMilestones;
  for (let index = 0; index < 3; index += 1) {
    details.append(editable('Daily habit ' + (index + 1), 'habit', goalPlan.habits[index], { maxLength: 90 }));
  }
  const milestoneFields = make('div', null, 'goal-fields');
  for (let index = 0; index < 3; index += 1) {
    milestoneFields.append(editable('Milestone ' + (index + 1), 'milestone', milestones[index], { maxLength: 120 }));
  }
  const milestoneHint = make('p', 'Milestone dates are spaced across your plan. Leave a milestone blank to skip it.');
  function showMilestones() {
    const hasDate = Boolean(target.querySelector('input').value);
    milestoneFields.hidden = milestoneHint.hidden = !hasDate;
  }
  target.addEventListener('change', showMilestones);
  showMilestones();
  section.append(details, target, milestoneHint, milestoneFields);
  fields.append(section);
}

function captureGoalDraft() {
  const data = new FormData(byId('review-form'));
  if (!data.has('repsLow')) return;
  Object.assign(state.draft, {
    goal: data.get('goal').trim().replace(/\s+/g, ' ') || state.draft.goal,
    workoutDays: Math.min(7, Math.max(1, Math.round(Number(data.get('workoutDays'))) || state.draft.workoutDays)),
    plan: readPlan({
      ...state.draft.plan, sets: data.get('sets'), reps: [data.get('repsLow'), data.get('repsHigh')], rest: data.get('rest'),
      calories: data.get('calories'), equipment: data.get('equipment'), experience: data.get('experience'),
      habits: data.getAll('habit'), by: data.get('by'), milestones: data.getAll('milestone'),
      focus: data.get('focus').split(/[,;]|\band\b/).map((area) => area.trim()).filter(Boolean),
    }),
  });
}

async function saveGoalDraft() {
  captureGoalDraft();
  const { goal, plan: goalPlan, workoutDays } = state.draft;
  // A new goal starts a new week, so the first check-in has something to look at.
  if (goal !== state.profile.goal) await storeCheckIns({ ...state.checkIns, last: dayKey() });
  const sameSchedule = goal === state.profile.goal && goalPlan.by === state.profile.plan?.by;
  const goalStarted = sameSchedule ? state.profile.goalStarted ?? dayKey() : dayKey();
  await remember({ goal, plan: goalPlan, workoutDays, goalStarted });
  await saveGoalChat(null, null);
  state.draft = null;
  renderDraft();
  const target = calorieTarget(state.profile);
  const food = Number(state.profile.calorieOverride) ? 'Your own calorie target of ' + format.format(state.profile.calorieOverride) + ' kcal still applies. Clear it in Profile to use this plan’s estimate.'
    : target ? target.label + ': ' + format.format(target.calories) + ' kcal per day.'
      : goalPlan.calories ? 'To turn this into a daily calorie target, tell me your age, height, weight, and male or female for the formula, like “30 years old, 178 cm, 80 kg, male”. That’s optional.' : '';
  await appendMessages({
    role: 'coach',
    text: ['Got it. We’re working toward this: ' + goal + '.', planLines(goalPlan).join('\n'), food,
      state.profile.paused ? 'Workouts stay paused until you review your limits in Profile.' : 'Ask me what to do today whenever you’re ready.'].filter(Boolean).join('\n\n'),
  });
}

async function showProposal(proposal, intake) {
  if (state.profile.foodHold) proposal = { ...proposal, plan: { ...proposal.plan, calories: 0 } };
  await saveGoalChat(intake, proposal);
  state.draft = { kind: 'goal', ...proposal };
}

async function storeCheckIns(checkIns) {
  await saveCoachRecord('check-ins', checkIns);
  state.checkIns = checkIns;
}

function renderCheckIn() {
  const days = daysUntilCheckIn(state);
  byId('check-in-card').hidden = days == null;
  if (days == null) return;
  const last = state.checkIns.log.at(-1);
  byId('check-in-status').hidden = days > 0;
  byId('check-in-status').textContent = 'Ready';
  byId('check-in-detail').textContent = [
    days ? 'Next one in ' + days + (days === 1 ? ' day.' : ' days.') : 'Look back at your week and see whether your plan still fits.',
    last ? 'Last time: ' + (last.labels.join('; ') || 'no changes') + '.' : '',
  ].filter(Boolean).join(' ');
  const button = byId('start-check-in');
  button.textContent = days ? 'Check in now' : 'Start check-in';
  button.className = days ? 'text-button' : 'primary-button';
}

function startCheckIn() {
  if (!state.profile.goal) return 'Let’s find your goal first, so there’s something to check in on. What do you want to change?';
  if (state.draft) return 'Save or discard what’s open below first, then we’ll check in.';
  state.draft = { kind: 'check-in', review: reviewWeek(state), changes: null };
  return 'Here’s your week. How did training feel?';
}

function renderCheckInDraft({ review, changes }, fields) {
  const section = make('section', null, 'check-in');
  if (changes) {
    byId('review-title').textContent = 'Suggested changes';
    byId('review-detail').textContent = 'Select the changes you approve, then save your check-in.';
    byId('confirm-review').textContent = 'Save check-in';
    section.append(...changes.map(({ key, label, why }) => {
      const row = make('label', null, 'change');
      const check = make('input');
      Object.assign(check, { type: 'checkbox', name: 'change', value: key });
      row.append(check, make('strong', label), make('small', why));
      return row;
    }));
  } else {
    byId('review-title').textContent = 'Your week';
    byId('review-detail').textContent = '';
    byId('confirm-review').textContent = 'Review my week';
    const facts = make('ul');
    facts.append(...[...review.facts, ...review.missing].map((fact) => make('li', fact)));
    section.append(facts, chooser('How did training feel?', 'feeling', Object.entries(feelings), 'right'),
      editable('Anything else I should know?', 'note', '', { maxLength: 400, placeholder: 'Optional: travel, sleep, what hurt' }));
  }
  fields.append(section);
}

async function reviewCheckIn(data) {
  const { review } = state.draft;
  const note = data.get('note').trim();
  const feeling = mentionsPain(note) ? 'pain' : Object.hasOwn(feelings, data.get('feeling')) ? data.get('feeling') : 'right';
  const parts = [];
  await appendMessages({ role: 'user', text: 'Weekly check-in: ' + feelings[feeling].toLowerCase() + '.' + (note ? ' ' + note : '') });
  const held = await holdFood(note);
  if (feeling === 'pain') await remember(restrictionsFromMessage(note || 'Something hurt during training.', state.profile));
  const suggested = suggestChanges(state.profile, review, feeling);
  let changes = suggested;
  if (state.provider && state.aiCoach) {
    byId('composer-status').textContent = 'Your coach is reviewing your week…';
    try {
      const request = coachRequest({
        ...state, plan: plan(),
        checkIn: { facts: review.facts, missing: review.missing, feeling: feelings[feeling], note: note || null, suggested: suggested.map(({ key, from, to, why }) => ({ key, from, to, why })) },
      });
      const answer = state.localServer
        ? await api('coach', request)
        : await requestCoachReply({ provider: state.provider, apiKey: state.apiKey, ...request });
      changes = readChanges(answer.changes, state.profile, { review, suggested, feeling });
      parts.push(answer.reply);
    } catch (error) {
      parts.push('I couldn’t reach your AI coach. ' + error.message + ' Here’s what you logged.', review.facts.join(' '));
    }
  }
  if (!parts.length) parts.push(review.facts.join(' '));
  if (feeling === 'pain') parts.push(pausedReply);
  parts.push(held);
  if (changes.length) {
    state.draft = { ...state.draft, changes };
    renderDraft();
    parts.push('I’ve put ' + (changes.length === 1 ? 'one suggestion' : changes.length + ' suggestions') + ' below for you to approve.');
  } else {
    await storeCheckIns(finishCheckIn(state.checkIns, dayKey(), []));
    discardDraft();
    parts.push(state.profile.paused ? 'No other changes to your plan. See you next week.' : 'I’d keep your plan as it is. See you next week.');
  }
  await appendMessages({ role: 'coach', text: parts.filter(Boolean).join('\n\n') });
}

async function saveCheckIn(data) {
  const picked = new Set(data.getAll('change'));
  const chosen = state.draft.changes.filter(({ key }) => picked.has(key));
  const { workoutDays, calorieOverride, plan: goalPlan } = applyChanges(state.profile, chosen);
  if (chosen.length) await remember({ workoutDays, calorieOverride, plan: goalPlan });
  await storeCheckIns(finishCheckIn(state.checkIns, dayKey(), chosen));
  discardDraft();
  await appendMessages({
    role: 'coach',
    text: chosen.length ? 'Done. Your plan now has:\n' + chosen.map(({ label }) => label).join('\n') + '\n\nSee you next week.'
      : 'Your plan stays as it is. See you next week.',
  });
}

const noLimits = /^\s*(?:no|none|nope|nah|nothing|n\/a|i['’]?m (?:fine|good|healthy|ok(?:ay)?)|all good|not really)\b(?!.*\b(?:but|except|though)\b)/i;

// The built-in version of the goal conversation, for people without an AI key.
async function goalReply(text, kind) {
  const { workoutDays: days, ...facts } = profileFromMessage(text);
  if (Object.keys(facts).length) await saveProfileMessage(facts);
  const { profile } = state;
  let intake = state.intake;
  if (!intake) {
    // Changing a goal keeps the answers that rarely change.
    const known = profile.goal
      ? { days: profile.workoutDays, experience: profile.plan.experience, equipment: profile.plan.equipment, limits: true }
      : { limits: Boolean(profile.restrictionNotes) };
    intake = { ...emptyIntake, known, asked: kind === 'help' ? 'goal' : null };
    // “Help me find my goal” starts the questions without answering one.
    if (!saysWhat(text) && ['goal', 'today'].includes(kind)) {
      const first = { ...intake, asked: 'goal' };
      await saveGoalChat(first, null);
      return continueIntake(intake, '', {}).question;
    }
  }
  let paused = '';
  if (kind === 'restriction' ? !noLimits.test(text) : intake.asked === 'limits' && !noLimits.test(text) && !/\b(?:skip|not sure)\b/i.test(text)) {
    await remember(restrictionsFromMessage(text, profile));
    intake = { ...intake, known: { ...intake.known, limits: true } };
    paused = pausedReply;
  }
  const next = continueIntake(intake, text, { days, weight: state.profile.weight });
  if (next.question) {
    await saveGoalChat(next.intake, null);
    return [paused, next.question].filter(Boolean).join('\n\n');
  }
  await showProposal(proposeGoal(next.intake, state.profile.weight), next.intake);
  return [paused, 'I think I’ve got it. Check what I understood below. Change anything, or just tell me what I got wrong.'].filter(Boolean).join('\n\n');
}

// Someone reacting to the proposal is correcting it, so blend that in and show it again.
async function refineGoal(text, kind) {
  const { draft } = state;
  const limited = kind === 'restriction' && !noLimits.test(text);
  if (limited) await remember(restrictionsFromMessage(text, state.profile));
  const { workoutDays, ...facts } = profileFromMessage(text);
  if (Object.keys(facts).length) await saveProfileMessage(facts);
  const before = state.intake ?? { ...emptyIntake, said: [draft.goal], about: [draft.goal], known: {} };
  const base = { ...before, asked: 'goal', tries: 0, known: { limits: true, days: workoutDays ?? draft.workoutDays, goal: true } };
  const { intake } = continueIntake(base, text, { days: workoutDays, weight: state.profile.weight });
  intake.known = { ...intake.known, experience: intake.known.experience ?? draft.plan.experience, equipment: intake.known.equipment ?? draft.plan.equipment };
  await showProposal({ ...proposeGoal(intake, state.profile.weight), workoutDays: workoutDays ?? draft.workoutDays }, intake);
  return [limited ? pausedReply : '', 'Thanks, I’ve updated it. Is this closer?'].filter(Boolean).join('\n\n');
}

// Logging and questions still work in the middle of the goal conversation.
function changesSubject(kind, text) {
  return isQuestion(text) || workoutSets(text).length > 0
    || ['nutrition', 'progress', 'workout-summary', 'calorie-target', 'ambiguous-calories', 'meal'].includes(kind);
}

function showToday() {
  const today = plan();
  const session = today.type === 'train'
    ? today.title + ' for today\n\n' + sessionLines(today.exercises) + '\n\n' + today.detail
    : today.detail;
  if (today.type === 'hold' || today.type === 'setup') return session;
  const { habits, milestones } = recordedGoalProgress(state.profile, state.goalProgress);
  const habit = habits.find(({ checkedToday }) => !checkedToday) ?? habits[0];
  const habitNote = habit && (habit.checkedToday
    ? 'You’ve already checked off “' + habit.label + '” today.'
    : 'Any progress on “' + habit.label + '” today? You’ve checked it off on ' + habit.daysCheckedLast7
      + ' of the past 7 days.');
  const next = milestones.next;
  const milestoneNote = next && ('Your next milestone is “' + next.label + '” (due ' + next.due + ').');
  const completedNote = milestones.total > 0 && !next && 'You’ve marked all your milestones complete.';
  return [session, milestoneNote || completedNote, habitNote].filter(Boolean).join('\n\n');
}

function sessionLines(exercises) {
  return exercises.map((move) => move.name + ' · ' + move.sets + ' sets of ' + move.reps
    + (move.weight ? ' · ' + move.weight : '') + (move.note ? '\n  ' + move.note : '')).join('\n');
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

function weightReply(update) {
  if (!update.weight) return '';
  const { unit } = state.weights;
  return 'Logged ' + format.format(convert(update.weight, 'kg', unit)) + ' ' + unit + ' as today’s body weight.';
}

function progressReply() {
  const { strengthLast12Weeks: lifts, bodyWeightLast4Weeks: body, caloriesLast4Weeks: food } = progressSummary(state);
  const lines = [
    ...lifts.slice(0, 4).map((lift) => lift.exercise + ': ' + lift.change),
    body ? 'Body weight: ' + body.sevenDayAverage + ' seven-day average' + (body.change ? ', ' + body.change : '') : '',
    food ? 'Calories: about ' + format.format(food.averagePerLoggedDay) + ' kcal a day on ' + food.daysLogged + ' logged '
      + (food.daysLogged === 1 ? 'day' : 'days') + (food.target ? ', target ' + format.format(food.target) : '') : '',
  ].filter(Boolean);
  return lines.length
    ? 'Here’s how the last few weeks look.\n\n' + lines.join('\n') + '\n\nThe charts are on your Progress page.'
    : 'There isn’t enough logged yet to show a trend. Log the same exercise on two different days, your body weight, or a full day of meals, and I’ll track it from there.';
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

async function resizePhoto(photo, type = 'image/jpeg', largest = 960) {
  const bitmap = await createImageBitmap(photo);
  try {
    const factor = Math.min(1, largest / Math.max(bitmap.width, bitmap.height));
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

const pausedReply = 'I’ve saved that restriction and paused workout suggestions. In Profile you can confirm the specific movement limits and resume only when you know what activity is appropriate for you.';

function usesCoach(kind, text) {
  if (!state.provider || !state.aiCoach || kind === 'calorie-target') return false;
  if (isQuestion(text)) return true;
  // The app already handles meals and complete set notes without a conversation.
  return !['meal', 'ambiguous-calories'].includes(kind) && !(kind === 'workout' && workoutSets(text).length);
}

// Remembered for good, so a later suggestion can't bring a deficit back.
async function holdFood(text) {
  const care = needsCare(text);
  if (!care || state.profile.foodHold) return '';
  await remember({ foodHold: true });
  if (state.proposal) await saveGoalChat(state.intake, { ...state.proposal, plan: { ...state.proposal.plan, calories: 0 } });
  if (state.draft?.kind === 'goal') state.draft.plan = { ...state.draft.plan, calories: 0 };
  return careNotes[care] + ' I’ll remember that. You can change it in Profile, under Daily calorie target.';
}

async function saveProfileMessage(update) {
  await remember(update);
  // Weighing the same as last time still counts as a weigh-in.
  if (update.weight) await storeWeights(withWeight(state.weights.entries, dayKey(), update.weight));
}

async function coachReply(text, kind) {
  // Save limits before asking, so the coach never plans around an old profile.
  if (kind === 'restriction') await remember(restrictionsFromMessage(text, state.profile));
  if (kind === 'profile' && !isQuestion(text)) await saveProfileMessage(profileFromMessage(text));
  if (kind === 'goal' && !isQuestion(text)) {
    const { workoutDays, ...details } = profileFromMessage(text);
    await saveProfileMessage(details);
  }
  byId('composer-status').textContent = 'Your coach is thinking…';
  let answer;
  try {
    const request = coachRequest({ ...state, plan: plan() });
    answer = state.localServer
      ? await api('coach', request)
      : await requestCoachReply({ provider: state.provider, apiKey: state.apiKey, ...request });
  } catch (error) {
    const problem = 'I couldn’t get an answer from your AI coach. ' + error.message;
    if (kind === 'restriction') return problem + '\n\n' + pausedReply;
    if (kind === 'help' || (kind === 'rest' && isQuestion(text))) return problem;
    return problem + ' Here’s what I can do without it.\n\n' + await ruleReply(text, kind);
  }
  return applyCoachAnswer(answer, text, kind);
}

async function saveSuggestedSession(session) {
  const { allowed } = allowedMoves(session.exercises, state.profile.blockedGroups);
  if (session.day !== dayKey() || state.profile.paused || allowed.length !== session.exercises.length) {
    discardDraft();
    await appendMessages({ role: 'coach', text: 'Today’s workout suggestion is out of date. Ask me for a fresh one.' });
    return;
  }
  await saveCoachRecord('coach-session', session);
  state.coachSession = session;
  if (state.decisions[session.day] === 'rest') await setDecision(null);
  const live = state.workout?.day === session.day;
  if (live) {
    state.workout = mergeSession(state.workout, session.title, allowed, state.sets);
    storeWorkout();
    renderWorkout();
  }
  discardDraft();
  await appendMessages({ role: 'coach', text: live
    ? 'Your open workout is updated. Sets you ticked are still there.'
    : 'Your workout for today is updated.' });
}

async function applyCoachAnswer(answer, text, kind) {
  const parts = [answer.reply];
  const { added, notes } = addNotes(state.profile.coachNotes, answer.remember);
  const newLimit = answer.limit && kind !== 'restriction' && !state.profile.restrictionNotes.includes(text.slice(0, 600));
  const update = {
    ...answer.details,
    ...(added.length ? { coachNotes: notes } : {}),
    ...(newLimit ? restrictionsFromMessage(text, state.profile) : {}),
  };
  if (Object.keys(update).length) await remember(update);

  if (answer.workout && state.profile.paused) {
    // The app decides this, whatever the AI says.
    parts.splice(0, 1, 'Workout suggestions are paused because of a limit you told me about. Review it in Profile when you know what activity is appropriate for you.');
  } else if (answer.workout) {
    const { allowed, removed } = allowedMoves(answer.workout.exercises, state.profile.blockedGroups);
    if (allowed.length && !answer.log && !answer.goal) {
      const session = { day: dayKey(), title: answer.workout.title, exercises: allowed };
      state.draft = { kind: 'session', session };
      parts.push('Review the suggested workout below. Use it if you want to change today’s session.');
    }
    if (removed.length) {
      parts.push('I left out ' + removed.map((move) => move.name).join(', ') + ' because of your saved limits.');
    }
  } else if (answer.rest && kind === 'rest' && !isQuestion(text)) {
    await setDecision('rest');
  }
  if (answer.log) {
    state.draft = { kind: 'workout', sets: answer.log, note: text };
    parts.push('Check the entries below and save them when they match.');
  }
  const { goal, plan: goalPlan } = state.profile;
  if (answer.goal && !answer.log && JSON.stringify([answer.goal.goal, answer.goal.plan]) !== JSON.stringify([goal, goalPlan])) {
    await showProposal({ ...answer.goal, workoutDays: answer.workoutDays ?? profileFromMessage(text).workoutDays ?? state.draft?.workoutDays ?? state.profile.workoutDays }, null);
    parts.push('Check what I understood below. Change anything, or just tell me what I got wrong.');
  }
  if (kind === 'restriction' || newLimit) parts.push(pausedReply);
  if (['profile', 'goal'].includes(kind)) parts.push(weightReply(profileFromMessage(text)));
  if (added.length) parts.push('I’ll remember: ' + added.join('; ') + '.');
  return parts.filter(Boolean).join('\n\n');
}

function askProvider(request) {
  return state.localServer
    ? api('meal-photo', request)
    : requestMealEstimate({ provider: state.provider, apiKey: state.apiKey, ...request });
}

async function respond(text, photo) {
  if (photo) {
    let estimation = null;
    if (state.provider) {
      try {
        estimation = await askProvider({ image: await resizePhoto(photo), note: text });
      } catch (error) {
        state.draft = mealDraft(text, null, photo);
        return 'I couldn’t estimate that photo. ' + error.message + ' You can use your ChatGPT or Claude chat below, or enter the calories yourself.';
      }
    }
    state.draft = mealDraft(text, estimation, photo);
    return estimation
      ? 'Here’s a rough estimate from the photo. Review the amounts and correct anything I guessed before you save.'
      : 'Your photo is attached. Bring an estimate from your ChatGPT or Claude chat, or enter the calories yourself.';
  }
  if (asksCheckIn(text)) return startCheckIn();
  const kind = classify(text);
  if (usesCoach(kind, text)) return coachReply(text, kind);
  return ruleReply(text, kind);
}

async function ruleReply(text, kind) {
  if (!changesSubject(kind, text)) {
    if (state.draft?.kind === 'goal') return refineGoal(text, kind);
    if (state.intake?.asked || kind === 'goal') return goalReply(text, kind);
    if (!state.profile.goal && !state.profile.paused && ['help', 'today'].includes(kind)) return goalReply(text, kind);
  } else if (kind === 'today' && !state.profile.goal && !state.profile.paused && !state.draft) {
    return goalReply(text, kind);
  }
  switch (kind) {
    case 'today':
      return showToday();
    case 'rest':
      if (isQuestion(text)) return showToday() + '\n\nIf you decide to rest, tell me to mark today as a rest day.';
      await setDecision('rest');
      return 'I’ve marked today as a rest day. Your next workout stays in the rotation.';
    case 'workout':
      state.draft = { kind: 'workout', sets: workoutSets(text), note: text };
      return state.draft.sets.length
        ? 'I pulled out ' + state.draft.sets.length + ' ' + (state.draft.sets.length === 1 ? 'set' : 'sets') + '. Review the entries below and save them when they match.'
        : 'I can save this as a workout note. To log sets, try “Bench press 60 kg × 8” or add them below.';
    case 'meal':
      // Skip the AI when the user already knows the calories.
      if (state.provider && nutritionLookups(text).calories == null && !isQuestion(text)) {
        byId('composer-status').textContent = 'Estimating your meal…';
        try {
          state.draft = mealDraft(text, await askProvider({ text }));
          return 'Here’s a rough estimate of what you ate. Check the foods and amounts before you save.';
        } catch (error) {
          state.draft = mealDraft(text);
          return 'I couldn’t estimate that meal. ' + error.message + ' You can use your ChatGPT or Claude chat below, or enter the calories yourself.';
        }
      }
      state.draft = mealDraft(text);
      return 'Here’s the meal I picked up from your message. Fill in any numbers you know, then save it to today.';
    case 'nutrition':
      return nutritionReply(true);
    case 'workout-summary':
      return workoutReply();
    case 'progress':
      return progressReply();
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
      return pausedReply;
    case 'profile': {
      const update = profileFromMessage(text);
      await saveProfileMessage(update);
      if (Object.keys(update).join() === 'weight') return weightReply(update) + ' You can see the trend on your Progress page.';
      return (state.profile.goal ? 'I’ve saved that: ' + state.profile.workoutDays + ' workouts a week toward “' + state.profile.goal + '”.'
        : 'I’ve saved those details. Tell me what you want to change and I’ll build a plan around it.')
        + (calorieTarget(state.profile) ? ' ' + nutritionReply() : ' Add your details in Profile for a starting calorie estimate.');
    }
    default:
      return 'Ask what to train today, tell me if your goal has changed, or describe a meal or workout to log. For workout sets, you can write “Squat 80 kg × 5”.';
  }
}

async function send(text, photo = null, followUp = null) {
  if (!state.ready || state.busy || (!text && !photo)) return;
  if (state.draft?.kind === 'goal') captureGoalDraft();
  else if (state.draft) {
    byId('composer-status').textContent = 'Save or discard the current draft before sending a new message.';
    return;
  }
  state.busy = true;
  byId('send-message').disabled = true;
  byId('composer-status').textContent = photo && state.provider ? 'Estimating your meal…' : 'Working…';
  try {
    const opening = followUp && followUp !== state.goalFollowUp;
    setGoalFollowUp(followUp);
    await appendMessages({ role: 'user', text: [text, photo ? 'Meal photo attached' : ''].filter(Boolean).join('\n') });
    const held = opening ? '' : await holdFood(text);
    const restriction = followUp && !opening && (classify(text) === 'restriction' || mentionsPain(text));
    const reply = restriction ? await ruleReply(text, 'restriction')
      : followUp ? goalFollowUpReply(text, followUp, opening) : await respond(text, photo);
    await appendMessages({ role: 'coach', text: [reply, held].filter(Boolean).join('\n\n') });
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
  if (!state.draft || state.draft.fixing || state.busy) return;
  const data = new FormData(event.currentTarget);
  state.busy = true;
  byId('confirm-review').disabled = true;
  try {
    const now = new Date();
    if (state.draft.kind === 'goal') {
      await saveGoalDraft();
    } else if (state.draft.kind === 'check-in') {
      await (state.draft.changes ? saveCheckIn(data) : reviewCheckIn(data));
    } else if (state.draft.kind === 'session') {
      await saveSuggestedSession(state.draft.session);
    } else if (state.draft.kind === 'meal') {
      const label = data.get('label').trim();
      if (!label) {
        event.currentTarget.elements.label.focus();
        return;
      }
      const { foods } = state.draft;
      const item = {
        label, day: state.draft.day ?? dayKey(now), loggedAt: state.draft.loggedAt ?? now.getTime(),
        ...(foods?.length
          ? { ...foodTotals(foods), items: plainFoods(foods) }
          : Object.fromEntries(nutrients.map((key) => [key, numeric(data, key)]))),
        estimated: state.draft.estimated,
        assumption: state.draft.assumption,
      };
      const { id, keep } = state.draft;
      if (id) {
        await updateMeal({ ...item, id });
      } else {
        await saveMeal(item);
      }
      // An older Undo could otherwise delete the entry that was just edited.
      showSavedStatus('');
      let kept = '';
      if (keep) {
        kept = hasSavedMeal(state.savedMeals, label) ? ' I updated it in Saved meals too.' : ' It’s in Saved meals for next time.';
        await storeSavedMeals(withSavedMeal(state.savedMeals, item));
      }
      discardDraft();
      state.meals = await listMeals();
      await appendMessages({
        role: 'coach',
        text: (id ? 'Updated ' : 'Saved ') + label + '.' + kept + ' ' + nutritionReply(),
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
  if (state.draft?.kind === 'goal') saveGoalChat(null, null).catch(() => {});
  discardDraft();
  byId('message').focus();
});
byId('chat-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!state.ready || state.busy) return;
  const input = byId('message');
  const text = input.value.trim();
  const photo = state.photo;
  if (!state.draft || state.draft.kind === 'goal') {
    input.value = '';
    resetPhoto();
  }
  send(text, photo, photo ? null : state.goalFollowUp);
});
byId('end-goal-follow-up').addEventListener('click', () => {
  if (state.busy) return;
  setGoalFollowUp(null);
  byId('message').focus();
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
byId('open-barcode').addEventListener('click', openScanner);
byId('open-history').addEventListener('click', openHistory);
byId('open-profile').addEventListener('click', () => openProfile());
byId('edit-memory').addEventListener('click', () => openProfile(Boolean(state.profile.restrictionNotes)));
byId('start-check-in').addEventListener('click', () => {
  goToCoach();
  if (state.draft) byId('composer-status').textContent = 'Save or discard the current draft before checking in.';
  else send('Weekly check-in');
});
byId('talk-goal').addEventListener('click', () => {
  byId('profile-dialog').close();
  goToCoach();
  send('I want to change my goal.');
});
byId('adjust-goal').addEventListener('click', () => {
  byId('profile-dialog').close();
  openGoal();
});
byId('open-provider').addEventListener('click', () => byId('provider-dialog').showModal());
byId('clear-chat').addEventListener('click', async () => {
  if (state.busy) return;
  await saveCoachRecord('chat', []);
  state.chat = [];
  setGoalFollowUp(null);
  renderChat();
});
byId('start-workout').addEventListener('click', startWorkout);
byId('finish-workout').addEventListener('click', finishWorkout);
byId('discard-workout').addEventListener('click', discardWorkout);
byId('live-add').addEventListener('submit', (event) => {
  event.preventDefault();
  const { exercise } = event.currentTarget.elements;
  const name = exercise.value.trim().replace(/\s+/g, ' ');
  if (!name || !state.workout) return;
  if (isBlocked(name)) {
    byId('live-status').textContent = name + ' matches a limit you saved, so I left it out.';
    return;
  }
  if (state.workout.exercises.length >= 30) return;
  state.workout.exercises.push(createExercise({ name }, state.sets, state.workout.exercises.at(-1)?.unit));
  exercise.value = '';
  byId('live-status').textContent = 'Added ' + name + '.';
  storeWorkout();
  renderWorkout();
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
    setGoalFollowUp(null);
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
      foodHold: data.has('foodHold'),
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
  const select = byId('provider-form').elements.provider;
  for (const option of select.options) {
    option.hidden = option.disabled = state.localServer && !localProviders.includes(option.value);
  }
  if (state.provider) select.value = state.provider;
  else if (select.selectedOptions[0]?.disabled !== false) select.value = localProviders[0];
  byId('key-storage').textContent = state.localServer
    ? 'The desktop server holds the key in memory until it stops.'
    : 'Your key is saved unencrypted in this browser and sent only to the provider you choose. Don’t save it on a shared computer.';
  byId('ai-coach').checked = state.provider ? state.aiCoach : true;
  byId('disconnect-provider').hidden = !state.provider;
  byId('provider-status').textContent = state.provider ? photoProviders[state.provider].name + ' key saved.' : '';
  showProviderNote();
}

function showProviderNote() {
  const provider = photoProviders[byId('provider-form').elements.provider.value];
  byId('provider-note').textContent = provider.note;
  byId('provider-key-link').href = provider.keyUrl;
  byId('provider-key-link').textContent = 'Get a key from ' + provider.name;
}

async function connectProvider(choice) {
  if (state.localServer) {
    ({ provider: state.provider } = await api('provider', choice ?? { disconnect: true }));
    return;
  }
  const saved = choice && { provider: choice.provider, apiKey: readApiKey(choice.apiKey) };
  try {
    await saveCoachRecord('photo-provider', saved);
  } catch {
    throw new Error('This browser couldn’t update the saved key. Try again.');
  }
  state.provider = saved?.provider ?? null;
  state.apiKey = saved?.apiKey ?? null;
}

async function setAiCoach(enabled) {
  await saveCoachRecord('ai-coach', enabled);
  state.aiCoach = enabled;
}

byId('provider-form').elements.provider.addEventListener('change', showProviderNote);
byId('ai-coach').addEventListener('change', async (event) => {
  if (!state.provider) return;
  await setAiCoach(event.currentTarget.checked);
  render();
});

byId('provider-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await connectProvider(Object.fromEntries(data));
    await setAiCoach(byId('ai-coach').checked);
    if (state.draft?.foods?.length && !state.draft.fixing) redrawFoods();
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
    await connectProvider(null);
    if (state.draft?.foods?.length && !state.draft.fixing) redrawFoods();
    showProviderStatus();
    render();
  } catch (error) {
    byId('provider-status').textContent = error.message;
  }
});

if (location.hash === '#workout' || location.hash === '#history') {
  location.replace('./workout.html' + location.hash);
} else {
  addEventListener('hashchange', () => {
    showView();
    scrollTo(0, 0);
  });
  showView();
  renderChat();
  render();
  try {
    const [records, sets, meals, sessions] = await Promise.all([
      listCoachRecords(), listSets(), listMeals(), listSessions(),
    ]);
    const saved = Object.fromEntries(records.map(({ key, value }) => [key, value]));
    Object.assign(state, { sets, meals, sessions });
    state.profile = updateGoal({ ...defaultProfile, ...saved.profile });
    if (state.profile.plan?.by && !state.profile.goalStarted) {
      state.profile.goalStarted = dayKey();
      await saveCoachRecord('profile', state.profile);
    }
    state.goalProgress = saved['goal-progress'] ?? {};
    Object.assign(state, saved['goal-chat']);
    if (state.proposal) state.draft = { kind: 'goal', ...state.proposal };
    state.chat = saved.chat ?? [];
    state.decisions = saved.decisions ?? {};
    state.checkIns = saved['check-ins'] ?? emptyCheckIns;
    state.savedMeals = saved['saved-meals'] ?? [];
    state.coachSession = saved['coach-session'] ?? null;
    state.workout = saved['active-workout'] ?? null;
    state.weights = saved['body-weight'] ?? emptyWeights;
    state.aiCoach = saved['ai-coach'] ?? false;
    const connection = saved['photo-provider'];
    if (Object.hasOwn(photoProviders, connection?.provider ?? '')) Object.assign(state, connection);
    state.ready = true;
    renderChat();
    renderDraft();
    renderWorkout();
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
  }
  showProviderStatus();
  render();
}
