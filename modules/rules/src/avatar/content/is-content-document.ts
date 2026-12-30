import type { ContentDocument } from '../types';

// only the parts, because a rules file reads the content of its own version
export function isContentDocument(value: object): value is ContentDocument {
  const parts = [
    'activities',
    'contentVersion',
    'counted',
    'drops',
    'encounter',
    'items',
  ] satisfies Array<keyof ContentDocument>;

  return parts.every((name) => Object.hasOwn(value, name));
}
