import { calorieTarget, dayKey } from './plugin/lib/planner.js';
import {
  between, calorieAverage, calorieBars, calorieDays, change, chartDates, convert, dayFromNumber, dayNumber,
  isBodyWeight, localDate, niceTicks, strengthHistory, weightTrend,
} from './plugin/lib/progress.js';

const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const signed = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const monthDate = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const show = (formatter, day) => formatter.format(localDate(day));

function make(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function draw(tag, attributes, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text != null) element.textContent = text;
  return element;
}

const height = 220;
const top = 12;
const bottom = 26;

// Draws dots with a trend line, or bars, on a shared date axis.
// Each mark is { start, end, value, dot, tip: { value, detail } }.
function chart(container, { marks, dates, label, kind, reference, format }) {
  const width = Math.max(container.clientWidth, 240);
  const left = 46;
  const right = reference ? 56 : 14;
  const values = marks.flatMap(({ value, dot }) => (dot == null ? [value] : [value, dot]));
  if (reference) values.push(reference.value);
  let low = kind === 'bars' ? 0 : Math.min(...values);
  let high = Math.max(...values);
  if (kind === 'line') {
    // Keep small wobbles from filling the whole chart.
    const padding = Math.max((high - low) * 0.1, high * 0.015, 1);
    low = Math.max(0, low - padding);
    high += padding;
  }
  const ticks = niceTicks(low, high || 1);
  [low, high] = [ticks[0], ticks.at(-1)];
  const first = dayNumber(dates.start);
  const days = dayNumber(dates.end) - first + 1;
  const plot = width - left - right;
  const x = (day) => left + ((day - first) / days) * plot;
  const y = (value) => top + (1 - (value - low) / (high - low)) * (height - top - bottom);
  const middle = (mark) => (x(dayNumber(mark.start)) + x(dayNumber(mark.end) + 1)) / 2;

  const svg = draw('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', tabindex: 0, 'aria-label': label });
  for (const tick of ticks) {
    svg.append(
      draw('line', { class: 'chart-grid', x1: left, x2: left + plot, y1: y(tick), y2: y(tick) }),
      draw('text', { class: 'chart-text', x: left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, format(tick)),
    );
  }
  const labels = Math.max(2, Math.min(Math.floor(plot / 90) + 1, 7));
  for (let index = 0; index < labels; index += 1) {
    const day = Math.round((index * (days - 1)) / (labels - 1));
    const anchor = index === 0 ? 'start' : index === labels - 1 ? 'end' : 'middle';
    const position = index === 0 ? left : index === labels - 1 ? left + plot : x(first + day + 0.5);
    svg.append(draw('text', { class: 'chart-text', x: position, y: height - 6, 'text-anchor': anchor },
      show(days > 366 ? monthDate : shortDate, dayFromNumber(first + day))));
  }

  const guide = draw('line', { class: 'chart-guide', y1: top, y2: height - bottom, visibility: 'hidden' });
  const shapes = [];
  if (kind === 'bars') {
    for (const mark of marks) {
      const slot = x(dayNumber(mark.end) + 1) - x(dayNumber(mark.start));
      const size = Math.max(1.5, Math.min(24, slot - 2));
      const start = middle(mark) - size / 2;
      const base = y(0);
      const tip = Math.min(y(mark.value), base - 1);
      const curve = Math.min(4, size / 2, base - tip);
      shapes.push(draw('path', {
        class: 'chart-bar' + (mark.partial ? ' partial' : ''),
        d: `M${start} ${base}V${tip + curve}Q${start} ${tip} ${start + curve} ${tip}H${start + size - curve}`
          + `Q${start + size} ${tip} ${start + size} ${tip + curve}V${base}Z`,
      }));
    }
    svg.append(...shapes);
  } else {
    svg.append(guide);
    const line = marks.map((mark, index) => (index ? 'L' : 'M') + middle(mark) + ' ' + y(mark.value)).join('');
    const dots = marks.some(({ dot }) => dot != null);
    if (dots) {
      svg.append(...marks.map((mark) => draw('circle', { class: 'chart-raw', cx: middle(mark), cy: y(mark.dot), r: 3.5 })));
    }
    svg.append(draw('path', { class: 'chart-line', d: line }));
    marks.forEach((mark, index) => {
      // With many points the line carries the shape, so only the last one needs a marker.
      const quiet = index < marks.length - 1 && (dots || plot / marks.length < 14);
      shapes.push(draw('circle', { class: 'chart-dot' + (quiet ? ' quiet' : ''), cx: middle(mark), cy: y(mark.value), r: 4.5 }));
    });
    svg.append(...shapes);
  }
  if (reference) {
    const level = y(reference.value);
    svg.append(
      draw('line', { class: 'chart-reference', x1: left, x2: left + plot, y1: level, y2: level }),
      draw('text', { class: 'chart-text', x: left + plot + 6, y: level - 2 }, reference.name),
      draw('text', { class: 'chart-text strong', x: left + plot + 6, y: level + 12 }, format(reference.value)),
    );
  }

  const tooltip = make('div', null, 'chart-tooltip');
  tooltip.setAttribute('role', 'status');
  tooltip.hidden = true;
  let active = -1;
  const select = (index) => {
    shapes[active]?.classList.remove('active');
    active = index;
    tooltip.hidden = index < 0;
    guide.setAttribute('visibility', index < 0 ? 'hidden' : 'visible');
    if (index < 0) return;
    const mark = marks[index];
    shapes[index].classList.add('active');
    const center = middle(mark);
    guide.setAttribute('x1', center);
    guide.setAttribute('x2', center);
    tooltip.replaceChildren(make('strong', mark.tip.value), ...mark.tip.details.map((detail) => make('span', detail)));
    const half = tooltip.offsetWidth / 2;
    tooltip.style.left = Math.min(Math.max(center, half), width - half) + 'px';
    const above = y(Math.max(mark.value, mark.dot ?? mark.value)) - tooltip.offsetHeight - 12;
    tooltip.style.top = Math.max(above, -tooltip.offsetHeight + top) + 'px';
  };
  const nearest = (event) => {
    const position = event.clientX - svg.getBoundingClientRect().left;
    const distances = marks.map((mark) => Math.abs(middle(mark) - position));
    select(distances.indexOf(Math.min(...distances)));
  };
  svg.addEventListener('pointermove', nearest);
  svg.addEventListener('pointerdown', nearest);
  svg.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') select(-1); });
  svg.addEventListener('blur', () => select(-1));
  svg.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === 'Escape') select(-1);
    if (!step) return;
    event.preventDefault();
    select(active < 0 ? marks.length - 1 : Math.min(Math.max(active + step, 0), marks.length - 1));
  });
  container.replaceChildren(svg, tooltip);
}

function table(container, headings, rows) {
  const head = make('tr');
  head.append(...headings.map((heading) => {
    const cell = make('th', heading);
    cell.scope = 'col';
    return cell;
  }));
  const body = make('tbody');
  body.append(...rows.map((cells) => {
    const row = make('tr');
    row.append(...cells.map((content) => {
      const cell = make('td');
      cell.append(content);
      return cell;
    }));
    return row;
  }));
  const header = make('thead');
  header.append(head);
  container.replaceChildren(header, body);
}

// Shows either the chart with its numbers, or one line saying what to log.
function fill(name, ready, message = '') {
  byId(name + '-chart').hidden = !ready;
  byId(name + '-numbers').hidden = !ready;
  byId(name + '-empty').hidden = ready;
  byId(name + '-empty').textContent = message;
}

const amount = (value, unit) => number.format(value) + ' ' + unit;
const setLabel = ({ weight, unit, reps }) => (weight > 0 ? amount(weight, unit) + ' × ' + reps : reps + ' reps');

// `state` is the coach's own data. `saveWeight(day, kg)` and `saveUnit` store changes and refresh the page.
export function createProgress({ state, saveWeight, removeWeight, saveUnit }) {
  let range = 'quarter';
  let chosen = null;
  const form = byId('weight-form');
  const { day: dayInput, weight: weightInput, unit: unitInput } = form.elements;

  function renderStrength(history, dates) {
    const shown = history.map((exercise) => ({ ...exercise, points: between(exercise.points, dates.start, dates.end) }))
      .filter((exercise) => exercise.points.length);
    // Start on something with a line to show.
    const exercise = shown.find(({ key }) => key === chosen) ?? shown.find(({ points }) => points.length > 1) ?? shown[0];
    fill('strength', Boolean(exercise), 'Log a workout and your lifts will show up here.');
    byId('strength-list').hidden = shown.length === 0;
    byId('strength-title').textContent = exercise?.name ?? '';
    byId('strength-detail').textContent = '';
    if (!exercise) return;

    const { points, unit } = exercise;
    const reps = unit === 'reps';
    const difference = change(points);
    byId('strength-detail').textContent = (reps
      ? 'Most reps in one set: ' + points.at(-1).value
      : 'Estimated one-rep max: ' + amount(points.at(-1).value, unit))
      + (difference ? ' · ' + signed.format(difference.value) + ' ' + unit + ' since ' + show(shortDate, points[0].day)
        : ' · Log it on another day to see a change');
    chart(byId('strength-chart'), {
      kind: 'line', dates, format: (value) => number.format(value),
      label: exercise.name + ', ' + byId('strength-detail').textContent + '. Use the arrow keys to read each day.',
      marks: points.map(({ day, value, set }) => ({
        start: day, end: day, value,
        tip: {
          value: reps ? value + ' reps' : amount(value, unit) + ' estimated',
          details: [...(reps ? [] : ['Best set ' + setLabel(set)]), show(fullDate, day)],
        },
      })),
    });
    table(byId('strength-table'), ['Date', 'Best set', ...(reps ? [] : ['Estimated max'])],
      [...points].reverse().map(({ day, value, set }) => [show(fullDate, day), setLabel(set), ...(reps ? [] : [amount(value, unit)])]));

    const focused = document.activeElement?.closest('#strength-list') ? document.activeElement.dataset.key : null;
    byId('strength-list').replaceChildren(...shown.map((entry) => {
      const row = make('li');
      const button = make('button');
      const moved = change(entry.points);
      button.type = 'button';
      button.dataset.key = entry.key;
      button.setAttribute('aria-pressed', String(entry.key === exercise.key));
      button.append(
        make('strong', entry.name),
        make('span', moved ? signed.format(moved.value) + ' ' + entry.unit : 'One day so far'),
      );
      button.addEventListener('click', () => {
        chosen = entry.key;
        render();
      });
      row.append(button);
      return row;
    }));
    if (focused) byId('strength-list').querySelector('[data-key="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
  }

  function renderWeight(dates) {
    const { entries, unit } = state.weights;
    const points = between(weightTrend(entries, unit), dates.start, dates.end);
    fill('weight', points.length > 0, 'Log your weight below, or tell the coach “I weigh 80 kg”.');
    byId('weight-legend').hidden = !points.length;
    byId('weight-detail').textContent = '';
    unitInput.value = unit;
    if (!points.length) return;

    const latest = points.at(-1);
    const difference = change(points);
    byId('weight-detail').textContent = 'Seven-day average: ' + amount(latest.value, unit)
      + (difference ? ' · ' + signed.format(difference.value) + ' ' + unit + ' since ' + show(shortDate, points[0].day) : '');
    chart(byId('weight-chart'), {
      kind: 'line', dates, format: (value) => number.format(value),
      label: 'Body weight. ' + byId('weight-detail').textContent + '. Use the arrow keys to read each day.',
      marks: points.map(({ day, weight, value }) => ({
        start: day, end: day, value, dot: weight,
        tip: { value: amount(weight, unit), details: ['Seven-day average ' + amount(value, unit), show(fullDate, day)] },
      })),
    });
    table(byId('weight-table'), ['Date', 'Weight', '7-day avg', ''], [...points].reverse().map(({ day, weight, value }) => {
      const remove = make('button', 'Remove', 'text-button');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove weight from ' + show(fullDate, day));
      remove.addEventListener('click', async () => {
        const { kg } = entries.find((entry) => entry.day === day);
        if (!await removeWeight(day)) return;
        const undo = make('button', 'Undo', 'text-button');
        undo.type = 'button';
        undo.addEventListener('click', async () => {
          if (await saveWeight(day, kg)) say('Put back ' + amount(weight, unit) + '.');
        });
        say('Removed ' + amount(weight, unit) + ' from ' + show(shortDate, day) + '. ', undo);
        undo.focus();
      });
      return [show(fullDate, day), amount(weight, unit), amount(value, unit), remove];
    }));
  }

  function renderCalories(days, dates) {
    const { period, bars } = calorieBars(days, dates.start, dates.end);
    const shown = between(days, dates.start, dates.end);
    const { average, days: counted } = calorieAverage(shown);
    const target = calorieTarget(state.profile)?.calories;
    const missing = shown.filter((day) => day.unknown).length;
    fill('calories', bars.length > 0, shown.length
      ? (missing ? 'Your logged meals here are missing calories.' : 'Weekly averages start once a full day is logged.')
      : 'Log a meal and your daily calories will show up here.');
    byId('calories-detail').textContent = counted
      ? 'Average ' + whole.format(average) + ' kcal on ' + counted + ' logged ' + (counted === 1 ? 'day' : 'days')
        + (target ? ' · Target now ' + whole.format(target) : '')
      : '';
    const unfinished = [
      period === 'day' && bars.at(-1)?.day === dates.end ? 'today so far' : '',
      missing ? missing + (missing === 1 ? ' day' : ' days') + ' with a meal missing calories' : '',
    ].filter(Boolean).join(' and ');
    byId('calories-note').textContent = unfinished
      ? 'Left out of the average' + (period === 'day' ? ' (lighter bars)' : '') + ': ' + unfinished + '.' : '';
    if (!bars.length) return;

    const name = (bar) => (period === 'day' ? show(fullDate, bar.start)
      : period === 'week' ? show(shortDate, bar.start) + ' – ' + show(fullDate, bar.end) : show(monthDate, bar.start));
    const detail = (bar) => (period === 'day'
      ? [bar.day === dates.end ? 'So far today' : '', bar.unknown ? 'Some meals have no calories' : ''].filter(Boolean)
      : ['Average of ' + bar.days + ' logged ' + (bar.days === 1 ? 'day' : 'days')]);
    chart(byId('calories-chart'), {
      kind: 'bars', dates, format: (value) => whole.format(value),
      reference: target ? { name: 'Target', value: target } : null,
      label: (period === 'day' ? 'Calories per day. ' : 'Average daily calories per ' + period + '. ')
        + byId('calories-detail').textContent + '. Use the arrow keys to read each bar.',
      marks: bars.map((bar) => ({
        ...bar, partial: period === 'day' && !bar.complete,
        tip: { value: whole.format(bar.value) + ' kcal', details: [...detail(bar), name(bar)] },
      })),
    });
    table(byId('calories-table'), [{ day: 'Date', week: 'Week', month: 'Month' }[period], period === 'day' ? 'Calories' : 'Daily average', 'Notes'],
      [...bars].reverse().map((bar) => [name(bar), whole.format(bar.value) + ' kcal', detail(bar).join('. ')]));
  }

  function say(text, ...extra) {
    byId('weight-status').replaceChildren(document.createTextNode(text), ...extra);
  }

  function render() {
    if (byId('progress-view').hidden || !state.ready) return;
    const today = dayKey();
    const strength = strengthHistory(state.sets);
    const days = calorieDays(state.meals, today);
    const firstLift = strength.map(({ points }) => points[0].day).sort()[0];
    const dates = chartDates(range, [firstLift, state.weights.entries[0]?.day, days[0]?.day], today);
    const { goal, plan } = state.profile;
    byId('progress-goal').textContent = goal
      ? 'Your goal: ' + goal + (plan?.by && plan.by >= today ? ' · ' + (dayNumber(plan.by) - dayNumber(today)) + ' days to go' : '')
      : 'What you’ve logged, over time.';
    // The chart that matters most for this goal comes first.
    for (const name of ['strength', 'weight', 'calories']) {
      byId(name + '-heading').closest('.progress-card').style.order = goal && plan?.track === name ? -1 : 0;
    }
    dayInput.max = today;
    if (!dayInput.value) dayInput.value = today;
    renderStrength(strength, dates);
    renderWeight(dates);
    renderCalories(days, dates);
  }

  for (const option of document.querySelectorAll('[name="progress-range"]')) {
    option.addEventListener('change', () => {
      range = option.value;
      render();
    });
  }
  unitInput.addEventListener('change', async () => {
    // Convert what is already typed, so 82 kg never turns into 82 lb.
    const typed = Number(weightInput.value);
    if (typed) weightInput.value = Number(convert(typed, state.weights.unit, unitInput.value).toFixed(1));
    await saveUnit(unitInput.value);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const unit = unitInput.value;
    const kg = convert(Number(weightInput.value), unit, 'kg');
    if (!isBodyWeight(kg)) {
      say('Enter a weight between ' + (unit === 'kg' ? '40 and 250 kg.' : '89 and 551 lb.'));
      weightInput.focus();
      return;
    }
    const before = calorieTarget(state.profile)?.calories;
    const day = dayInput.value;
    if (!await saveWeight(day, kg)) return;
    const after = calorieTarget(state.profile)?.calories;
    say('Saved ' + amount(Number(weightInput.value), unit) + ' for ' + show(shortDate, day) + '.'
      + (before && after && before !== after ? ' Your calorie target is now ' + whole.format(after) + ' kcal.' : ''));
    weightInput.value = '';
    dayInput.value = dayKey();
  });
  // Charts are drawn to fit, so redraw them when the page changes width.
  let drawnWidth = 0;
  new ResizeObserver(([{ contentRect }]) => {
    if (Math.round(contentRect.width) === drawnWidth) return;
    drawnWidth = Math.round(contentRect.width);
    render();
  }).observe(byId('progress-view'));

  return { render };
}
