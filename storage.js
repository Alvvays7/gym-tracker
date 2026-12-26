const databaseName = 'gym-tracker-workouts';

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open(databaseName, 2);

  request.onupgradeneeded = ({ oldVersion }) => {
    const connection = request.result;
    if (oldVersion < 1) connection.createObjectStore('sets', { keyPath: 'id', autoIncrement: true });
    if (oldVersion < 2) {
      connection.createObjectStore('coach', { keyPath: 'key' });
      connection.createObjectStore('meals', { keyPath: 'id', autoIncrement: true });
      connection.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
    }
  };
  request.onsuccess = () => {
    const connection = request.result;
    connection.onversionchange = () => connection.close();
    resolve(connection);
  };
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('Close other Gym Tracker tabs and reload to update storage.'));
});

async function transact(stores, mode, operation) {
  const connection = await database;
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction(stores, mode);
    const request = operation(transaction);
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error ?? request?.error ?? new Error('Storage operation aborted.'));
  });
}

const readAll = (store) => transact(store, 'readonly', (tx) => tx.objectStore(store).getAll());
const insert = (store, item) => transact(store, 'readwrite', (tx) => tx.objectStore(store).add(item));

export const listSets = () => readAll('sets');
export const saveSet = (set) => insert('sets', set);
export const listMeals = () => readAll('meals');
export const saveMeal = (meal) => insert('meals', meal);
export const updateMeal = (meal) => transact('meals', 'readwrite', (tx) => tx.objectStore('meals').put(meal));
export const deleteMeal = (id) => transact('meals', 'readwrite', (tx) => tx.objectStore('meals').delete(id));
export const listSessions = () => readAll('sessions');
export const listCoachRecords = () => readAll('coach');
export const saveCoachRecord = (key, value) => saveCoachRecords({ [key]: value });
export const saveCoachRecords = (records) => transact('coach', 'readwrite', (tx) => {
  for (const [key, value] of Object.entries(records)) tx.objectStore('coach').put({ key, value });
});

// Finishing an open workout clears it in the same step, so it can't be saved twice.
export function saveSession(session, sets, finishesWorkout = false) {
  return transact(['sets', 'sessions', 'coach'], 'readwrite', (transaction) => {
    if (finishesWorkout) transaction.objectStore('coach').put({ key: 'active-workout', value: null });
    for (const set of sets) transaction.objectStore('sets').add(set);
    return transaction.objectStore('sessions').add(session);
  });
}
