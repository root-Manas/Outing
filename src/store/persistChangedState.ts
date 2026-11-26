import { createJSONStorage, type PersistStorage, type StateStorage, type StorageValue } from 'zustand/middleware';

// Zustand calls storage.setItem for transient changes too. Compare the selected
// immutable fields before JSON encoding the account's profile and chat history.
export function persistChangedState<S extends object>(raw: StateStorage): PersistStorage<S> {
  const storage = createJSONStorage<S>(() => raw)!;
  let previous: { name: string; value: StorageValue<S>; write: Promise<unknown> } | undefined;
  return {
    getItem: storage.getItem,
    removeItem(name) {
      if (previous?.name === name) previous = undefined;
      return storage.removeItem(name);
    },
    setItem(name, value) {
      if (previous?.name === name && previous.value.version === value.version) {
        const saved = previous.value.state;
        const fields = Object.keys(value.state) as (keyof S)[];
        if (fields.length === Object.keys(saved).length && fields.every(key =>
          Object.prototype.hasOwnProperty.call(saved, key) && Object.is(saved[key], value.state[key]))) {
          return previous.write;
        }
      }
      const write = Promise.resolve(storage.setItem(name, value)).catch(error => {
        if (previous?.value === value) previous = undefined;
        throw error;
      });
      previous = { name, value, write };
      return write;
    },
  };
}
