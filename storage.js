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
export const listSessions = () => readAll('sessions');
export const listCoachRecords = () => readAll('coach');
export const saveCoachRecord = (key, value) => transact(
  'coach', 'readwrite', (tx) => tx.objectStore('coach').put({ key, value }),
);

export function saveSession(session, sets) {
  return transact(['sets', 'sessions'], 'readwrite', (transaction) => {
    for (const set of sets) transaction.objectStore('sets').add(set);
    return transaction.objectStore('sessions').add(session);
  });
}
