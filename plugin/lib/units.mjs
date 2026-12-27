// Everything is saved in kilometres. People who think in miles give and get miles.
const kmPerMile = 1.609344;
const isPlain = value => value && typeof value === 'object';
const tidy = value => (value < 1 ? Math.round(value * 100) / 100 : Math.round(value * 10) / 10);

export function milesToKm(value) {
  if (Array.isArray(value)) return value.map(milesToKm);
  if (!isPlain(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => (key === 'distanceMiles' && typeof entry === 'number' && !Object.hasOwn(value, 'distanceKm')
    ? ['distanceKm', Math.round(entry * kmPerMile * 1000) / 1000] : [key, milesToKm(entry)])));
}

// Their own words stay as they said them.
const theirs = new Set(['text', 'facts', 'fact', 'goals', 'label', 'labels', 'note', 'title', 'name', 'goal', 'habits', 'milestones', 'revisions', 'reason', 'weekday', 'event', 'reports', 'place', 'assumption']);
const names = { distanceKm: 'distanceMiles', totalKm: 'totalMiles', longestKm: 'longestMiles', km: 'miles', speedKmh: 'speedMph' };
const pace = (_, minutes, seconds) => { const all = (Number(minutes) * 60 + Number(seconds)) * kmPerMile; return Math.floor(Math.round(all) / 60) + ':' + String(Math.round(all) % 60).padStart(2, '0') + ' per mile'; };
const words = value => value.replace(/(\d+):(\d\d) per km\b/g, pace)
  .replace(/(\d+(?:\.\d+)?) km\/h\b/g, (_, km) => tidy(Number(km) * kmToMiles) + ' mph')
  .replace(/(\d+(?:\.\d+)?) km\b/g, (_, km) => { const miles = tidy(Number(km) * kmToMiles); return miles + (miles === 1 ? ' mile' : ' miles'); });
const kmToMiles = 1 / kmPerMile;

export function inMiles(value, key = '') {
  if (typeof value === 'string') return theirs.has(key) ? value : words(value);
  if (Array.isArray(value)) return value.map(entry => (typeof entry === 'string' && theirs.has(key) ? entry : inMiles(entry, isPlain(entry) ? '' : key)));
  if (!isPlain(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([name, entry]) => {
    if (Object.hasOwn(names, name) && typeof entry === 'number') return [names[name], tidy(entry * kmToMiles)];
    if (name === 'pacePerKm' && typeof entry === 'string') return ['pacePerMile', words(entry + ' per km').replace(' per mile', '')];
    return [name, inMiles(entry, name)];
  }));
}
