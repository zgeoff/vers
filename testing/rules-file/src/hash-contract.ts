export function hashContract(inventory: unknown) {
  if (
    inventory === null ||
    typeof inventory !== 'object' ||
    !('types' in inventory) ||
    inventory.types === null ||
    typeof inventory.types !== 'object'
  ) {
    throw new TypeError('Missing inventory');
  }

  const types: Record<string, string> = {};

  for (const [key, value] of Object.entries(inventory.types)) {
    if (typeof value !== 'string') {
      throw new TypeError('Invalid type');
    }

    types[key] = value;
  }

  const names = new Set(['Rules']);

  const rows = Object.entries(types);

  const selected = new Map<string, string>();

  for (const name of names) {
    for (const [path, value] of rows) {
      if (path.split('/')[1]?.match(/^\w+/u)?.[0] === name) {
        selected.set(path, value);

        if (/^[A-Z]\w*$/u.test(value)) {
          names.add(value);
        }
      }
    }
  }

  if (selected.size === 0) {
    throw new Error('Missing Rules in the compiler inventory');
  }

  return new Bun.CryptoHasher('sha256')
    .update(JSON.stringify([...selected].toSorted(([left], [right]) => (left < right ? -1 : 1))))
    .digest('hex');
}
