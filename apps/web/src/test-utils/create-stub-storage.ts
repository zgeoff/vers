// a tab's or a browser's storage that one test has to itself
export function createStubStorage(): Pick<Storage, 'getItem' | 'removeItem' | 'setItem'> {
  const saved = new Map<string, string>();

  return {
    getItem: (key) => saved.get(key) ?? null,
    removeItem: (key) => {
      saved.delete(key);
    },
    setItem: (key, value) => {
      saved.set(key, value);
    },
  };
}
