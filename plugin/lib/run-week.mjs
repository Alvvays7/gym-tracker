// A runner's week: one longer run, one or two faster ones, and easy runs between them.
import { dayFromNumber, dayNumber } from './progress.js';

export const runKinds = ['easy', 'long', 'intervals', 'tempo', 'goal pace', 'sprint'];
const fastKinds = runKinds.slice(2);
const clock = seconds => Math.floor(Math.round(seconds) / 60) + ':' + String(Math.round(seconds) % 60).padStart(2, '0');
const between = (value, low, high) => Math.max(low, Math.min(high, value));
const half = value => Math.round(value * 2) / 2;

// Riegel's formula turns one distance into another. The best recent run says the most.
const over = (seconds, km, wanted) => seconds * (wanted / km) ** 1.06;
export function fiveKmPace(sessions) {
  const times = sessions.flatMap(({ sets, everySet = sets, distanceKm, seconds }) => [...everySet, { distanceKm, seconds }]).filter(set => set.distanceKm >= 3 && set.seconds).map(set => over(set.seconds, set.distanceKm, 5) / 5);
  return times.length ? Math.min(...times) : null;
}

// The longest run that training for a race needs.
export const longEnough = km => (km >= 15 ? km * 0.8 : km > 5 ? 15 : 10);

// Three hours is long enough for any training run. For a slow runner, the kilometres of a fast one would take five, and only wear them out.
const longestTime = 3 * 3600;
export function timeCap(sessions) {
  const paces = sessions.filter(({ distanceKm, seconds }) => distanceKm >= 5 && seconds).slice(-8).map(({ distanceKm, seconds }) => seconds / distanceKm).sort((first, second) => first - second);
  return paces.length ? Math.floor(longestTime / paces[Math.floor(paces.length / 2)]) : Infinity;
}

// Short goals against the clock, such as 3 km in 12 minutes or a 2 km row: one longer easy day, one fast one, and the rest easy.
const pieces = {
  running: km => (km < 0.8 ? 200 : km < 4 ? 400 : km <= 6 ? 800 : 1000), 'rowing machine': km => (km < 1 ? 250 : km < 5 ? 500 : 1000), swimming: km => (km <= 0.1 ? 25 : km <= 0.4 ? 50 : km <= 1.5 ? 100 : 200),
};
export function shortGoalDay({ kind, goal, best, fastest, turn, weeks, perWeek, felt, tenths }) {
  const km = goal.distanceKm;
  const [wanted, now] = [goal.minutes * 60 / km, fastest / km];
  const round = value => (tenths ? Math.round(value * 10) / 10 : Math.round(value * 20) / 20);
  const status = 'They can do ' + km + ' km, in ' + clock(fastest) + ' at best lately. The goal is ' + clock(goal.minutes * 60) + '. ';
  // The shorter the race, the more the longer days go past it.
  const most = kind === 'running' ? between(km * 2, 5, longEnough(km)) : Math.max(km * 1.25, Math.min(km * 4, 2400 / (now * 1.25)));
  const easy = why => ({ run: 'easy', value: round(Math.min(best * 0.7, Math.max(km, best * 0.5))), change: 'same', why: status + (why ?? 'An easy day, slow enough to talk. It lets the fast day work.') });
  if (felt === 'hard') return easy('The last one felt hard, so keep this one easy and short.');
  const metres = pieces[kind](km);
  const target = Math.max(wanted, now * 0.96);
  // With one day a week, the fast day does the most.
  const day = perWeek < 1.5 ? 1 : turn;
  if (day === 1 && weeks % 4 === 3) return { run: 'goal pace', value: km, change: 'same', why: status + 'Test day: warm up well, then do the whole ' + km + ' km as fast as they can hold evenly, and save the time.', parts: { warmUp: '10 minutes easy with a few faster bits', work: km + ' km for time', coolDown: '5 to 10 minutes easy' } };
  if (day === 1) {
    const times = Math.round(between(3 + weeks * 0.5 + Math.min(2, km), 3, Math.max(4, Math.min(metres >= 1000 ? 6 : 8, km * 1200 / metres), km < 0.8 ? 6 : 0)));
    const [warm, rest] = kind === 'running' ? [1, 0.2] : [0, 0];
    return {
      run: 'intervals', value: round(Math.min(times * (metres / 1000 + rest) + warm, Math.max(best * 1.3, km, kind === 'running' ? 2.5 : kind === 'swimming' ? 0.2 : 1))), change: 'same',
      why: status + 'Fast day: ' + times + ' times ' + metres + ' m in ' + clock(target * metres / 1000) + ' each, with 2 minutes easy between.' + (wanted < now * 0.96 ? ' The goal is still a good way off, so this is a step towards it.' : ' That’s the pace the goal needs.') + ' If it falls apart, stop early.',
      parts: { warmUp: '10 minutes easy with a few faster bits', work: times + ' x ' + metres + ' m in ' + clock(target * metres / 1000), betweenThem: '2 minutes easy', coolDown: '5 minutes easy' },
    };
  }
  if (day > 1) return easy();
  const further = Math.min(Math.max(best * 1.1, km * 1.15), most);
  return { run: 'long', value: round(Math.max(further, km)), change: further > best * 1.01 ? 'up' : 'same', why: status + 'The longer one of the week, slow enough to talk. Going past the distance easily is what makes it feel short.' };
}

// 100 or 200 m is about speed, so there's no jogging in it: short sprints with full rest, longer ones at nearly full speed, and never two such days in a row.
export function sprintDay({ goal, fastest, turn, weeks, felt, back }) {
  const metres = Math.round(goal.distanceKm * 1000);
  const status = fastest ? 'Their best ' + metres + ' m lately is ' + (Math.round(fastest * 10) / 10) + ' seconds' + (goal.minutes ? ', and the goal is ' + Math.round(goal.minutes * 600) / 10 : '') + '. ' : 'There’s no time for ' + metres + ' m yet, so ask for one or time it once they’ve warmed up well. ';
  const parts = (work, betweenThem) => ({ warmUp: '10 minutes of easy jogging, leg swings, and high knees, then 3 runs that get faster bit by bit', work, betweenThem, coolDown: '5 minutes easy' });
  const care = ' Stop as soon as they get slower or a hamstring feels tight.';
  const day = (times, length, speed, betweenThem, why, change = 'same') => ({ run: 'sprint', value: times * length / 1000, change, why: status + why + care, parts: parts(times + ' x ' + length + ' m ' + speed, betweenThem) });
  if (back || felt === 'hard') return day(4, Math.min(60, metres), 'at about 80%', '2 to 3 minutes of walking', back ? 'It’s been a while, so nothing at full speed today.' : 'The last one felt hard, so a relaxed one today.', 'down');
  if (weeks < 2) return day(5 + weeks, Math.min(60, metres), 'at about 85 to 90%', '2 to 3 minutes of walking', 'The first two weeks stay just under full speed, because hamstrings need time to get used to sprinting.');
  if (turn === 1 && weeks % 4 === 3) return day(1, metres, 'as fast as they can, for time', 'nothing after it', 'Test day: warm up very well, then one all-out ' + metres + ' m, and save the time.');
  if (turn % 2 === 1) return day(Math.min(5, 3 + Math.floor(weeks / 4)), metres > 150 ? 150 : metres + 20, 'at about 95%', '5 to 6 minutes of walking', 'Longer sprints, to hold the speed to the end.');
  return day(Math.min(8, 5 + Math.floor(weeks / 3)), 30, 'as fast as they can from standing', '2 to 3 minutes of walking', 'Short sprints, for a fast start.', 'up');
}

// What their best recent run says about the whole distance, in seconds.
export const raceEstimate = (sessions, km) => { const pace = fiveKmPace(sessions); return pace && over(pace * 5, 5, km); };

// Ready for faster running: about two runs a week for three weeks, and not new to it.
export function runsOften(sessions, today, goal, experience) {
  const from = dayFromNumber(dayNumber(today) - 21);
  const recent = sessions.filter(({ day, off }) => day >= from && !off);
  const steady = recent.length >= 6 && Math.max(...recent.map(({ distanceKm }) => distanceKm)) >= 4;
  return steady && experience !== 'new' && Boolean(goal.distanceKm && (goal.minutes || goal.distanceKm >= 15 || experience === 'experienced'));
}

// What the next run is for. sessions are the normal ones since the last break, oldest first.
export function nextRun({ sessions, today, goal, runsAWeek, best, startedOn }) {
  const ago = day => dayNumber(today) - dayNumber(day);
  const recent = sessions.filter(({ day }) => ago(day) <= 28);
  // What the run was saved as says it best. Without that, the distance and the order do.
  const isLong = ({ run, distanceKm }) => (run ? run === 'long' : distanceKm >= best * 0.78);
  const long = Math.max(0, recent.findLastIndex(isLong));
  const inTime = timeCap(recent);
  const cap = Math.min(longEnough(goal.distanceKm), inTime);
  const enough = inTime < longEnough(goal.distanceKm) ? half(cap) + ' km takes them about three hours, and longer than that only wears them out. On race day, short walk breaks from the start carry them the rest of the way.' : half(cap) + ' km is as far as training for ' + goal.distanceKm + ' km needs to go.';
  const last = sessions.at(-1);
  const fast = fiveKmPace(sessions.filter(({ day }) => ago(day) <= 56));
  // Fewer kilometres on the easy days when there are more of them.
  const share = runsAWeek >= 5 ? 0.45 : runsAWeek === 4 ? 0.5 : 0.6;
  const easyKm = half(between(best * share, Math.min(best, 3), 12));
  const weeks = Math.max(0, Math.floor(ago(startedOn ?? sessions[0].day) / 7));
  const easyPace = fast ? { pacePerKm: clock(fast * 1.25) + '–' + clock(fast * 1.42) } : {};
  const easy = why => ({ run: 'easy', distanceKm: easyKm, change: 'same', ...easyPace, why: (why ?? '') + 'An easy run. They should be able to talk in full sentences the whole way. Easy days make the fast ones work.' });
  if (last.felt === 'hard') return easy('The last one felt hard. ');
  if (ago(recent[long].day) >= 6 && ago(last.day) >= 1) {
    // Every fourth week is a step back, so the legs catch up.
    if (weeks % 4 === 3 && best >= 8) return { run: 'long', distanceKm: half(best * 0.8), change: 'same', ...easyPace, why: 'The long run, shorter this week on purpose. Every fourth week is a lighter one, and then it goes further again.' };
    const further = Math.min(Math.max(best * 1.1, best + 0.5), cap);
    return further > best * 1.01
      ? { run: 'long', distanceKm: half(further), change: 'up', ...easyPace, why: 'The long run of the week, a little further than ' + half(best) + ' km. Slow enough to talk.' + (further >= 16 ? ' Past about 90 minutes, practise eating and drinking, 30 to 60 g of carbs an hour.' : '') }
      : { run: 'long', distanceKm: half(Math.min(best, cap)), change: 'same', ...easyPace, why: 'The long run of the week. ' + enough + ' Slow enough to talk.' };
  }
  // The day after the long run is easy or off, and hard days never follow each other.
  const first = runsAWeek >= 4 ? 1 : 0;
  let easyRuns = 0;
  let fastRuns = 0;
  let previous = recent[long].day;
  const isFast = day => fastRuns < (runsAWeek >= 6 ? 2 : 1) && easyRuns >= first && dayNumber(day) - dayNumber(fastRuns ? previous : recent[long].day) >= 2;
  for (const { day, run } of recent.slice(long + 1)) {
    if (run ? fastKinds.includes(run) : isFast(day)) [fastRuns, easyRuns, previous] = [fastRuns + 1, 0, day];
    else easyRuns += 1;
  }
  if (!fast || !isFast(today)) return easy();

  // Never much longer than what they already run.
  const most = Math.max(best * 0.75, 5.5);
  const warm = best < 9 ? 2.5 : 4;
  const wanted = goal.minutes ? goal.minutes * 60 / goal.distanceKm : null;
  // A goal far ahead of today's shape comes closer step by step.
  const now = over(fast * 5, 5, goal.distanceKm) / goal.distanceKm;
  const target = wanted ? Math.max(wanted, now * 0.96) : now;
  const goalNote = wanted ? (wanted < now * 0.96 ? ' The goal needs ' + clock(wanted) + ' per km, which is still a good way off, so this is a step towards it.' : ' That’s the pace their goal needs.') : '';
  const turn = weeks % 2;
  const built = (run, distance, pace, why, parts) => ({ run, distanceKm: half(Math.min(distance, Math.max(most, warm + 1))), change: 'same', pacePerKm: clock(pace), parts: { warmUp: '10 to 15 minutes easy, then 4 relaxed 20-second faster bits', ...parts, coolDown: '10 minutes easy' }, why: why + goalNote + ' If it falls apart, slow down or stop early. One missed fast day costs nothing.' });
  if (goal.distanceKm >= 15 && turn === 0) {
    const km = Math.round(between((goal.distanceKm > 30 ? 6 : 4) + weeks * 0.75, 4, Math.min(most - warm, goal.distanceKm > 30 ? 18 : 12)));
    return built('goal pace', km + warm, target, 'Goal-pace day: ' + km + ' km at ' + clock(target) + ' per km in the middle of the run.', { work: km + ' km at ' + clock(target) + ' per km' });
  }
  if (goal.distanceKm < 15 && turn === 0) {
    // Three to five minutes each builds the most speed for a 5 or 10 km.
    const metres = goal.distanceKm <= 6 ? 800 : 1000;
    const times = Math.round(between(4 + weeks * 0.5, 3, Math.min(goal.distanceKm <= 6 ? 6 : 7, Math.max(3, Math.floor((most - warm) / (metres / 1000 + 0.35))))));
    return built('intervals', times * metres / 1000 + times * 0.35 + warm, target, 'Interval day: ' + times + ' times ' + metres + ' m at ' + clock(target) + ' per km (' + clock(target * metres / 1000) + ' each), with 2 minutes of slow jogging between.', { work: times + ' x ' + metres + ' m at ' + clock(target) + ' per km', betweenThem: '2 minutes slow jog' });
  }
  const pace = fast * 1.08;
  const minutes = Math.round(between(15 + weeks * 1.5, 10, Math.min(35, Math.max(10, (most - warm) * pace / 60))) / 5) * 5;
  return { ...built('tempo', minutes * 60 / pace + warm, pace, 'Tempo day: ' + minutes + ' minutes at ' + clock(pace) + ' per km, hard enough that they can only say a few words.', { work: minutes + ' minutes at ' + clock(pace) + ' per km' }), why: 'Tempo day: ' + minutes + ' minutes at ' + clock(pace) + ' per km, hard enough that they can only say a few words. It raises the pace they can hold for long. If it falls apart, slow down or stop early.' };
}
