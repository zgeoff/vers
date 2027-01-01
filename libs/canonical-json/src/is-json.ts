import type { Json } from '@vers/canonical-json';

export function isJson(value: unknown): value is Json {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Number.isSafeInteger(value) ||
    (typeof value === 'object' && Object.values(value).every((entry) => isJson(entry)))
  );
}
