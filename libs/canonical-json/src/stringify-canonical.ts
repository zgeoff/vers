import type { Json } from './types';

type Part = string | { value: unknown } | { close: string; container: object };

export function stringifyCanonical(value: Json): string {
  const parts: Array<Part> = [{ value }];

  const ancestors = new Set<object>();

  const output: Array<string> = [];

  while (parts.length > 0) {
    const part = parts.pop();

    if (part === undefined) {
      break;
    }

    if (typeof part === 'string') {
      output.push(part);
    } else if ('close' in part) {
      ancestors.delete(part.container);
      output.push(part.close);
    } else {
      const current = part.value;

      if (current === null || typeof current !== 'object') {
        output.push(formatScalar(current));
        continue;
      }

      if (ancestors.has(current)) {
        throw new TypeError('Cyclic JSON');
      }

      ancestors.add(current);

      const array = Array.isArray(current);
      const prototype: unknown = Object.getPrototypeOf(current);

      if (!array && !isPlainPrototype(prototype)) {
        throw new TypeError('Expected a plain JSON object');
      }

      const keys = Object.keys(current);

      if (
        Reflect.ownKeys(current).length !== keys.length + Number(array) ||
        (array && current.length !== keys.length)
      ) {
        throw new TypeError('Expected only JSON fields and no array holes');
      }

      if (!array) {
        keys.sort((left, right) => (left < right ? -1 : 1));
      }

      const open = array ? '[' : '{';

      output.push(open);
      parts.push({ close: array ? ']' : '}', container: current });

      for (let index = keys.length - 1; index >= 0; index--) {
        const key = keys[index];

        if (key === undefined || (array && key !== String(index))) {
          throw new TypeError('Invalid array index');
        }

        const field = Object.getOwnPropertyDescriptor(current, key);

        if (!field || !('value' in field)) {
          throw new TypeError('Expected a JSON value');
        }

        parts.push({ value: field.value });

        if (!array) {
          parts.push(`${formatScalar(key)}:`);
        }

        if (index !== 0) {
          parts.push(',');
        }
      }
    }
  }

  return output.join('');
}

function formatScalar(value: unknown): string {
  if (typeof value === 'string') {
    if (/[\uD800-\uDFFF]/u.test(value)) {
      throw new TypeError('Malformed Unicode');
    }
  } else if (value !== null && typeof value !== 'boolean' && !Number.isSafeInteger(value)) {
    throw new TypeError('Expected a JSON scalar with only safe integers');
  }

  return JSON.stringify(value);
}

function isPlainPrototype(prototype: unknown): boolean {
  if (prototype === null || prototype === Object.prototype) {
    return true;
  }

  const constructor: unknown = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value;

  return (
    Object.getPrototypeOf(prototype) === null &&
    typeof constructor === 'function' &&
    constructor.name === 'Object' &&
    constructor.prototype === prototype
  );
}
