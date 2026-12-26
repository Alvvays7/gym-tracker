const databaseName = 'gym-tracker-workouts';
const storeName = 'sets';

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open(databaseName, 1);

  request.onupgradeneeded = () => {
    request.result.createObjectStore(storeName, { keyPath: 'id', autoIncrement: true });
  };
  request.onsuccess = () => {
    const connection = request.result;
    connection.onversionchange = () => connection.close();
    resolve(connection);
  };
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('Workout storage is being updated in another tab.'));
});

async function transact(mode, operation) {
  const connection = await database;
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

export function listSets() {
  return transact('readonly', (store) => store.getAll());
}

export function saveSet(set) {
  return transact('readwrite', (store) => store.add(set));
}
