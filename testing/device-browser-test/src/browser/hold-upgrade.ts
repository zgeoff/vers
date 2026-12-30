// Holds the next new database in its first upgrade, until something outside ends it.
export function holdUpgrade(): Promise<null> {
  const prototype = IDBDatabase.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, 'createObjectStore');
  const held = Promise.withResolvers<null>();

  if (!original) {
    throw new Error('This browser has no IDBDatabase.createObjectStore');
  }

  Object.defineProperty(prototype, 'createObjectStore', {
    ...original,
    value(this: IDBDatabase, ...input: Parameters<IDBDatabase['createObjectStore']>) {
      Object.defineProperty(prototype, 'createObjectStore', original);

      const store = this.createObjectStore(...input);

      const keepOpen = () => {
        held.resolve(null);
        store.count().addEventListener('success', keepOpen);
      };

      store.count().addEventListener('success', keepOpen);

      return store;
    },
  });

  return held.promise;
}
