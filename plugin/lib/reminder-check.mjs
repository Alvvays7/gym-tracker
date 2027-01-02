import { coachNow } from './clock.mjs';
import { coachingContext, hidesNumbers, liveGoals } from './coaching.mjs';
import { dailyTargets } from './daily.mjs';
import { canEat, fastingOn } from './fasting.mjs';
import { planSummary, shoppingList } from './meal-plan.mjs';
import { dayKey } from './planner.js';
import { dayNumber } from './progress.js';
import { reminderTools, unwise } from './reminders.mjs';
import { problem } from './schema.mjs';
import { getToday } from './training.mjs';
import { checkInStatus } from './weekly.mjs';

export function checkReminder(state, args, now = coachNow()) {
  const found = problem(reminderTools[1].inputSchema, args);
  if (found) throw new Error(found);
  const entry = state.log.reminders.find(({ id }) => id === args.id);
  if (!entry) return { remind: false, why: 'This reminder was stopped, so its scheduled task can be deleted.' };
  const { about } = entry;
  const today = dayKey(now);
  const quiet = why => ({ remind: false, about, why });
  const remind = more => ({ remind: true, about, ...more });
  if (unwise(state, about)) return quiet('Their saved limits mean no reminders about this.');
  const { log } = state;
  if (about === 'workout') {
    if (coachingContext(state).limits.trainingPaused) return quiet('Training is paused.');
    const { type, title, minutes, exercises = [], practice, why, event, soFar } = getToday(state, {}, now);
    if (soFar) return quiet('They already started today.');
    if (type === 'class') return remind({ title, minutes });
    if (type === 'train') return remind({ title, minutes, exercises: exercises.map(({ exercise }) => exercise).slice(0, 6), ...(practice ? { practice: practice.flatMap(({ moves }) => moves.map(({ exercise }) => exercise)) } : {}) });
    if (type !== 'completed' && practice) return remind({ title: 'Practice', practice: practice.flatMap(({ moves }) => moves.map(({ exercise }) => exercise)) });
    if (type === 'event') return remind({ event, say: 'Wish them well for today. No training.' });
    return quiet(why ?? 'There’s no training today.');
  }
  const fast = fastingOn(state, today);
  if (fast && !canEat(fast, new Date()) && (about === 'food' || (about === 'water' && fast.noWater))) return quiet('They’re fasting until ' + fast.eatFrom + '.');
  if (about === 'food') {
    const logged = log.meals.filter(({ day }) => day === today).length;
    const planned = planSummary(state, today)?.today.map(({ label }) => label) ?? [];
    return logged >= 3 && !planned.length ? quiet('Today’s food is logged.') : remind({ mealsLogged: logged, ...(planned.length ? { stillPlanned: planned } : {}) });
  }
  if (about === 'weigh-in') return log.weights.some(({ day }) => day === today) ? quiet('They already weighed in today.') : remind({ say: 'In the morning, before eating, is best.' });
  if (about === 'check-in') {
    const status = checkInStatus(state, now);
    return status?.dueInDays === 0 ? remind({ say: 'Ask them to open a chat for a short check-in.' }) : quiet(status ? 'The check-in isn’t due yet.' : 'There’s no goal to check in on.');
  }
  if (about === 'water') {
    const { waterMl = 0 } = log.days.find(({ day }) => day === today) ?? {};
    const target = dailyTargets(state).waterMl;
    return target && waterMl >= target ? quiet('They’ve reached their water target.') : remind({ drunkMl: waterMl, ...(target ? { targetMl: target } : {}) });
  }
  if (about === 'measure') {
    const wanted = liveGoals(state).find(({ plan }) => plan.measure);
    const last = [...(hidesNumbers(state) ? [] : log.measurements), ...log.results].map(({ day }) => day).sort().at(-1);
    if (hidesNumbers(state) && !wanted) return quiet('Their saved limits mean no reminders about this.');
    return last && dayNumber(today) - dayNumber(last) < 12 ? quiet('They measured on ' + last + '.') : remind({ what: wanted?.plan.measure.name ?? 'waist', ...(last ? { last } : {}) });
  }
  if (about === 'shopping') {
    const until = planSummary(state, today)?.until ?? today;
    const { buy, alsoBuy = [] } = shoppingList(state, today, until);
    const things = [...buy.map(({ item, amount }) => item + ' ' + amount), ...alsoBuy];
    return things.length ? remind({ count: things.length, buy: things.slice(0, 15) }) : quiet('There’s nothing left to buy.');
  }
  return remind(entry.text ? { text: entry.text } : {});
}
