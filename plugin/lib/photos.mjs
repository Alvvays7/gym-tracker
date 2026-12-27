// Progress photos stay on this computer, in the coach's own folder.
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, openSync, readSync, closeSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { onDay } from './clock.mjs';
import { hidesNumbers } from './coaching.mjs';
import { fileProblem, readUserPath } from './files.mjs';
import { dayKey } from './planner.js';
import { dayNumber } from './progress.js';
import { choice, date, flag, list, object, problem, string, text, tool } from './schema.mjs';

const views = ['front', 'side', 'back', 'other'];
export const photoTools = [
  tool('save_photo', 'Copy a progress photo from a file on this computer into the coach’s private folder, or delete one. Give from, the full path, and the view. A photo pasted into the chat has no path, so ask them to save it as a file first. To delete, give remove with its photoId, and confirm once they’ve said yes; that can’t be undone.',
    object({ from: text(1000), view: choice(views), day: date, note: text(200), remove: string, confirm: flag }), true),
  tool('get_photos', 'List their progress photos with dates and file paths, and the first and latest of each view to compare. Only when they ask about photos or how they’ve changed.', object({ view: choice(views) })),
];
photoTools[1].annotations.readOnlyHint = true;
export const storedPhotos = list(object({ id: string, day: date, view: choice(views), file: { type: 'string', minLength: 1, maxLength: 80 }, note: text(200) }, ['id', 'day', 'view', 'file']), 0, Infinity);
export const photoFolder = dataDir => join(dataDir, 'photos');

function kindOf(path) {
  const bytes = Buffer.alloc(12);
  const file = openSync(path, 'r');
  try { readSync(file, bytes, 0, 12, 0); } finally { closeSync(file); }
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8) === 'WEBP') return 'webp';
  return /^ftyp(?:hei[cxms]|he[iv]c|hevx|mif1|msf1|avif)$/.test(bytes.toString('latin1', 4)) ? 'heic' : null;
}

function requireAdult(state) {
  if (state.details.age < 18) throw new Error('The coach doesn’t keep body photos of anyone under 18. Suggest noticing strength, energy, and how things feel instead.');
  if (hidesNumbers(state)) throw new Error('With an eating disorder, don’t keep or compare body photos. Say so kindly, and talk about how they feel and what they can do instead.');
}

// A stored name can't point outside the folder.
const pathOf = (dataDir, { file }) => join(photoFolder(dataDir), file.replace(/[^\w.-]/g, ''));

export function savePhoto(state, args, now, { dataDir }) {
  const found = problem(photoTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { from, view, note, remove, confirm } = args;
  if (Boolean(from) === Boolean(remove)) throw new Error('Give from to save a photo, or remove to delete one.');
  if (remove) {
    const photo = state.log.photos.find(({ id }) => id === remove);
    if (!photo) throw new Error('No photo has that ID.');
    if (!confirm) return { deleted: false, photo: { day: photo.day, view: photo.view }, next: 'Nothing is deleted yet. Ask if this photo should go for good, then call again with confirm.' };
    rmSync(pathOf(dataDir, photo), { force: true });
    state.log.photos = state.log.photos.filter(other => other !== photo);
    return { deleted: true, day: photo.day, view: photo.view };
  }
  requireAdult(state);
  if (!view) throw new Error('Say which view it is: ' + views.join(', ') + '.');
  const path = readUserPath(from);
  let kind;
  try {
    const { size } = statSync(path);
    if (!statSync(path).isFile()) throw new Error('That path isn’t a file.');
    if (size > 60_000_000) throw new Error('That file is too big for a photo.');
    kind = kindOf(path);
  } catch (error) {
    throw fileProblem(error, 'photo');
  }
  if (!kind) throw new Error('That isn’t a photo the coach can keep. Use JPEG, PNG, HEIC, or WebP.');
  const day = onDay(args.day, dayKey(now));
  const id = randomUUID();
  const file = day + '-' + view + '-' + id.slice(0, 8) + '.' + kind;
  mkdirSync(photoFolder(dataDir), { recursive: true, mode: 0o700 });
  try {
    copyFileSync(path, join(photoFolder(dataDir), file));
    chmodSync(join(photoFolder(dataDir), file), 0o600);
  } catch (error) {
    throw fileProblem(error, 'photo');
  }
  state.log.photos = [...state.log.photos, { id, day, view, file, ...(note ? { note } : {}) }].sort((first, second) => first.day.localeCompare(second.day));
  const earlier = state.log.photos.filter(other => other.view === view && other.day < day).at(-1);
  return { saved: true, photoId: id, day, view, ...(earlier ? { lastOne: earlier.day } : {}), note: 'It’s only on this computer and isn’t part of the backup. The original stays where it was.' };
}

// Undoing a save takes the copy away too. A deleted photo is gone, so undoing that can't bring it back.
export function undonePhoto(before, after, dataDir) {
  for (const photo of before.log.photos) if (!after.log.photos.some(({ id }) => id === photo.id)) rmSync(pathOf(dataDir, photo), { force: true });
  const here = after.log.photos.filter(photo => existsSync(pathOf(dataDir, photo)));
  if (here.length === after.log.photos.length) return {};
  after.log.photos = here;
  return { undone: false, note: 'A deleted photo can’t come back. The original file may still be where it was.' };
}

export function getPhotos(state, args, dataDir) {
  const found = problem(photoTools[1].inputSchema, args);
  if (found) throw new Error(found);
  // Photos from before still have to be deletable.
  if (state.details.age < 18 || hidesNumbers(state)) return { photos: [], ...(state.log.photos.length ? { onlyForDeleting: state.log.photos.map(({ id, day, view }) => ({ photoId: id, day, view })) } : {}), hint: 'Don’t show, compare, or suggest body photos. Offer to delete any that are here.' };
  const photos = state.log.photos.filter(({ view }) => !args.view || view === args.view).map(({ file, ...photo }) => ({ ...photo, path: pathOf(dataDir, { file }) })).filter(({ path }) => existsSync(path));
  const compare = views.flatMap(view => {
    const same = photos.filter(photo => photo.view === view);
    return same.length > 1 ? [{ view, first: { day: same[0].day, path: same[0].path }, latest: { day: same.at(-1).day, path: same.at(-1).path }, weeksBetween: Math.round((dayNumber(same.at(-1).day) - dayNumber(same[0].day)) / 7) }] : [];
  });
  return { photos: photos.slice(-20).reverse().map(({ id, ...photo }) => ({ photoId: id, ...photo })), total: photos.length, compare, ...(photos.length ? {} : { hint: 'No photos yet. One every four weeks, in the same light, place, and pose, shows change best.' }) };
}
