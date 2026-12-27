import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { replaceFile } from './files.mjs';
import { flag, isRecord, object, problem, text, tool } from './schema.mjs';

const name = text(40);
export const peopleTools = [
  tool('manage_people', 'Let several people share this computer, each with their own separate data. add saves a new person; the first time, also give yourName, the person whose data is already here. rename changes a name to newName. remove takes someone off, and needs confirm after they agree. Leave everything out to list them.',
    object({ add: name, yourName: name, rename: name, newName: name, remove: name, confirm: flag })),
];
export const personField = { type: 'string', description: 'Only when several people share this computer: who this is for.' };

const listPath = home => join(home, 'people.json');
const plain = words => words.trim().normalize('NFC').toLocaleLowerCase();
const find = (people, wanted) => people.find(person => plain(person.name) === plain(wanted));

// Guessing here could save one person's health details as someone else's, so a broken list stops everything.
export function readPeople(home) {
  if (!existsSync(listPath(home))) return [];
  let people;
  try {
    ({ people } = JSON.parse(readFileSync(listPath(home), 'utf8')));
  } catch { /* Checked below. */ }
  const fine = Array.isArray(people) && people.length && people.every(person => isRecord(person) && typeof person.name === 'string' && person.name.trim() && (person.folder === null || /^[0-9a-f]{8}$/.test(person.folder)));
  if (!fine || new Set(people.map(person => plain(person.name))).size < people.length || new Set(people.map(({ folder }) => folder)).size < people.length) throw new Error('Cannot read ~/.gym-coach/people.json because it is damaged, so it’s not clear whose data is whose.');
  return people;
}

export const folderOf = (home, { folder }) => (folder === null ? home : join(home, 'people', folder));

export function whoFor(home, wanted) {
  if (wanted !== undefined && (typeof wanted !== 'string' || !wanted.trim())) throw new Error('person must be a name.');
  const people = readPeople(home);
  const names = people.map(person => person.name);
  if (!people.length) {
    if (wanted) throw new Error('Only one person uses the coach on this computer. Leave person out, or add someone with manage_people.');
    return { dataDir: home, person: null, names };
  }
  const found = wanted ? find(people, wanted) : people.length === 1 ? people[0] : null;
  if (!found) throw new Error((wanted ? 'Nobody called ' + wanted.trim() + ' uses this coach. ' : 'Several people share this coach. Ask who you’re talking to, then pass person on every call. ') + 'Saved: ' + names.join(', ') + '.');
  return { dataDir: folderOf(home, found), person: people.length > 1 ? found.name : null, names };
}

const save = (home, people) => {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  replaceFile(listPath(home), JSON.stringify({ version: 1, people }, null, 2) + '\n');
};

// The first person's data stays where it always was, so nothing has to move.
export async function managePeople(home, args, lock, now = new Date()) {
  const found = problem(peopleTools[0].inputSchema, args);
  if (found) throw new Error(found);
  const { add, yourName, rename, newName, remove, confirm } = args;
  if ([add, rename, remove].filter(Boolean).length > 1) throw new Error('Do one change at a time.');
  if (yourName && !add) throw new Error('yourName goes with add.');
  if (Boolean(rename) !== Boolean(newName)) throw new Error('Give both rename and newName.');
  return lock(home, async () => {
    const people = readPeople(home);
    const listed = () => people.map(person => person.name);
    const free = wanted => { if (find(people, wanted)) throw new Error('There’s already someone called ' + wanted.trim() + '. Use a name that tells them apart.'); };
    if (add) {
      if (!people.length) {
        if (!yourName) throw new Error('Also give yourName: the name of the person whose data is already saved here.');
        people.push({ name: yourName.trim(), folder: null });
      } else if (yourName) throw new Error('Everyone already has a name: ' + listed().join(', ') + '. Leave yourName out.');
      free(add);
      people.push({ name: add.trim(), folder: randomUUID().slice(0, 8) });
      save(home, people);
      return { added: add.trim(), people: listed(), next: 'From now on, pass person on every call. Reminders made before this don’t say who they’re for, so save and schedule those again.', privacy: 'Anyone using this computer account can read everyone’s data. Separate computer accounts keep it private.' };
    }
    if (!rename && !remove) return { people: listed(), ...(people.length ? {} : { note: 'One person uses this coach.' }) };
    const person = find(people, rename ?? remove);
    if (!person) throw new Error('Nobody called ' + (rename ?? remove).trim() + ' uses this coach.' + (people.length ? ' Saved: ' + listed().join(', ') + '.' : ''));
    if (rename) {
      if (plain(rename) !== plain(newName)) free(newName);
      person.name = newName.trim();
      save(home, people);
      return { renamed: true, people: listed(), next: 'Reminders with the old name need to be saved and scheduled again.' };
    }
    if (people.length === 1) throw new Error('That’s the only person here, so there’s nobody to remove.');
    if (!confirm) return { removed: false, next: 'Nothing has changed yet. Say that ' + person.name + ' will be taken off, and that a copy of their data stays on this computer. Call again with confirm once they agree.' };
    const folder = folderOf(home, person);
    const take = () => {
      const data = join(folder, 'data.json');
      const kept = existsSync(data) ? join(folder, 'removed-' + now.getTime() + '.json') : null;
      save(home, people.filter(other => other !== person));
      if (kept) renameSync(data, kept);
      rmSync(join(folder, 'backup.json'), { force: true });
      return { removed: person.name, people: listed().filter(other => other !== person.name), ...(kept ? { copyStaysIn: kept } : {}), next: 'Delete their scheduled reminders too.' };
    };
    return folder === home ? take() : lock(folder, take);
  });
}
