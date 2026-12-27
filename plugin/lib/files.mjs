import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';

export function readUserPath(path) {
  const full = path.trim().replace(/^~(?=$|[\\/])/, () => homedir());
  if (!isAbsolute(full)) throw new Error('Give the full path, such as ~/Downloads/workouts.csv.');
  return full;
}

export function fileProblem(error, what) {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Error('There’s no ' + what + ' at that path.');
  if (error.code === 'EACCES' || error.code === 'EPERM') return new Error('This computer doesn’t let the coach open that ' + what + '. Try another folder, or allow access in the system’s privacy settings.');
  return error;
}

// Written next to the real file first, so a crash never leaves half of one.
export function replaceFile(path, words) {
  const temporary = path + '.' + process.pid + '.tmp';
  try {
    writeFileSync(temporary, words, { mode: 0o600, flush: true });
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
