import { createJSONStorage, type PersistStorage, type StateStorage, type StorageValue } from 'zustand/middleware';

// Zustand calls storage.setItem for transient changes too. Compare the selected
// immutable fields before JSON encoding the account's profile and chat history.
export function persistChangedState<S extends object>(raw: StateStorage): PersistStorage<S> {
  const storage = createJSONStorage<S>(() => raw)!;
  const latest = new Map<string, { value: StorageValue<S>; write: Promise<unknown> }>();
  let tail: Promise<unknown> | undefined;
  function queue(operation: () => Promise<unknown> | unknown) {
    const write = tail ? tail.then(operation, operation) : Promise.resolve().then(operation);
    tail = write;
    const finish = () => { if (tail === write) tail = undefined; };
    write.then(finish, finish);
    return write;
  }
  return {
    getItem: storage.getItem,
    removeItem(name) {
      latest.delete(name);
      return queue(() => storage.removeItem(name));
    },
    setItem(name, value) {
      const previous = latest.get(name);
      if (previous && previous.value.version === value.version) {
        const saved = previous.value.state;
        const fields = Object.keys(value.state) as (keyof S)[];
        if (fields.length === Object.keys(saved).length && fields.every(key =>
          Object.prototype.hasOwnProperty.call(saved, key) && Object.is(saved[key], value.state[key]))) {
          return previous.write;
        }
      }
      // Delay queued serialization until native storage can accept it. Newer
      // snapshots for this store replace intermediate ones, in submission order.
      const wasIdle = !tail;
      const write = queue(() => {
        if (wasIdle || latest.get(name)?.value === value) return storage.setItem(name, value);
      });
      write.catch(() => {
        if (latest.get(name)?.value === value) latest.delete(name);
      });
      latest.set(name, { value, write });
      return write;
    },
  };
}
